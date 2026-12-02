import { privateAssetKey } from "../media-paths.ts";
import { HttpError, type Env } from "./env.ts";
import {
  parseStudioAsset,
  validDisplayMetadata,
  type AssetDisplayMetadata,
} from "../../src/lib/studio-assets.ts";
import {
  isProjectSlug,
  parseProjectManifest,
} from "../../src/lib/project-manifest.ts";
import { parseGallery } from "../../src/lib/studio-galleries.ts";
const scoped = (env: Env, key: string) =>
  env.ENVIRONMENT === "staging" && !key.startsWith("control/")
    ? "staging/" + key
    : key;
export async function readRecord(env: Env, key: string, max = 100000) {
  const object = await env.PRIVATE_MEDIA.get(scoped(env, key));
  if (!object) return null;
  if (object.size > max) {
    await object.body.cancel();
    throw Error("Record too large");
  }
  return {
    value: JSON.parse(await object.text()) as unknown,
    revision: object.httpEtag,
    uploaded: object.uploaded.toISOString(),
  };
}
export async function writeRecord(
  env: Env,
  key: string,
  value: unknown,
  revision: string,
) {
  if (revision && !/^"[^"\r\n]{1,128}"$/.test(revision))
    throw new HttpError(400, "Invalid revision.");
  const result = await env.PRIVATE_MEDIA.put(
    scoped(env, key),
    JSON.stringify(value),
    {
      httpMetadata: { contentType: "application/json" },
      onlyIf: revision
        ? { etagMatches: revision.slice(1, -1) }
        : { etagDoesNotMatch: "*" },
    },
  );
  if (!result)
    throw new HttpError(409, "Record changed. Reload before editing.");
  return result.httpEtag;
}
export async function listKeys(env: Env, prefix: string, max = 200) {
  const result = await env.PRIVATE_MEDIA.list({
    prefix: scoped(env, prefix),
    limit: max + 1,
  });
  if (result.truncated || result.objects.length > max)
    throw new HttpError(503, "Inventory exceeds configured budget.");
  return result.objects.map((o) => ({
    ...o,
    key:
      env.ENVIRONMENT === "staging" ? o.key.replace(/^staging\//, "") : o.key,
  }));
}
export async function assetRecord(env: Env, id: string) {
  const parsed = parseStudioAsset(id);
  if (!parsed) return null;
  const record = await readRecord(env, "registry/" + id + ".json", 4096);
  if (!record) return null;
  const r = record.value as {
    id?: string;
    key?: string;
    projectSlug?: string;
    size?: number;
    contentType?: string;
    displayName?: string;
    width?: number;
    height?: number;
    uploadedAt?: string;
    etag?: string;
  };
  if (
    r.id !== id ||
    !r.projectSlug ||
    r.key !== privateAssetKey(r.projectSlug, id) ||
    r.contentType !== parsed.mime ||
    !Number.isSafeInteger(r.size) ||
    r.size! < 1 ||
    r.size! > parsed.maxBytes ||
    !r.etag ||
    !r.uploadedAt ||
    !validDisplayMetadata({
      displayName: r.displayName,
      ...(r.width && r.height ? { width: r.width, height: r.height } : {}),
    })
  )
    throw Error("Invalid asset registry");
  return {
    ...parsed,
    ...r,
    id,
    key: r.key,
    size: r.size!,
    contentType: r.contentType,
    etag: r.etag,
    uploadedAt: r.uploadedAt,
    displayName: r.displayName!,
    revision: record.revision,
  };
}
export async function inventory(env: Env) {
  const keys = await listKeys(env, "registry/");
  const assets = [];
  for (let i = 0; i < keys.length; i += 6)
    assets.push(
      ...(await Promise.all(
        keys.slice(i, i + 6).map(async (object) => {
          const item = await assetRecord(env, object.key.slice(9, -5));
          if (!item) throw Error("Inventory incomplete");
          return item;
        }),
      )),
    );
  return assets;
}
export async function draft(env: Env, slug: string) {
  if (!isProjectSlug(slug)) return null;
  const r = await readRecord(env, "studio-projects/" + slug + ".json", 32768);
  const manifest = r && parseProjectManifest(r.value, slug);
  return manifest && manifest.publicationStatus !== "published"
    ? { manifest, etag: r!.revision }
    : null;
}
export async function gallery(env: Env, slug: string) {
  if (!isProjectSlug(slug)) return null;
  const r = await readRecord(env, "studio-galleries/" + slug + ".json");
  const g = r && parseGallery(r.value);
  return g && g.slug === slug ? { gallery: g, revision: r!.revision } : null;
}
export async function renameAsset(
  env: Env,
  id: string,
  metadata: AssetDisplayMetadata,
  revision: string,
) {
  const r = await assetRecord(env, id);
  if (!r || !validDisplayMetadata(metadata))
    throw new HttpError(400, "Invalid asset.");
  if (r.revision !== revision)
    throw new HttpError(409, "Asset changed. Reload.");
  const { revision: _revision, ...saved } = r;
  void _revision;
  await writeRecord(
    env,
    "registry/" + id + ".json",
    { ...saved, ...metadata },
    revision,
  );
}

/** Exact bounded R2 inventory; no guessed totals or partial pagination. */
export async function storageInventory(env: Env) {
  const buckets = await Promise.all([
    env.PUBLIC_MEDIA.list({ limit: 1000 }),
    env.PRIVATE_MEDIA.list({ limit: 1000 }),
  ]);
  if (buckets.some((b) => b.truncated))
    throw new HttpError(
      503,
      "Storage inventory exceeds the reconciliation budget.",
    );
  return {
    objects: buckets.reduce((n, b) => n + b.objects.length, 0),
    bytes: buckets.reduce(
      (n, b) => n + b.objects.reduce((sum, o) => sum + o.size, 0),
      0,
    ),
  };
}
