import { assertWrite, json, HttpError, readBody, type Env } from "./env.ts";
import { requireSession, session } from "./auth.ts";
import {
  draft,
  gallery,
  inventory,
  listKeys,
  writeRecord,
  renameAsset,
  assetRecord,
  storageInventory,
} from "./storage.ts";
import { parseGallery } from "../../src/lib/studio-galleries.ts";
import {
  parseProjectManifest,
  isProjectSlug,
  osloSlug,
} from "../../src/lib/project-manifest.ts";
import {
  attachedVideos,
  validAssetReferences,
  assetRolesList,
  type AssetReferences,
} from "../../src/lib/studio-assets.ts";
import { studioProjectSlug } from "../../src/lib/studio-projects.ts";
import { redis } from "./redis.ts";
import { upload } from "./upload.ts";
import { privateMedia, publication } from "./media.ts";
export async function studio(request: Request, env: Env) {
  const url = new URL(request.url),
    path = url.pathname;
  if (path === "/studio/data") {
    if (request.method !== "GET")
      throw new HttpError(405, "Method not allowed.");
    if (!(await session(request, env))) return json({ authenticated: false });
    const keys = await listKeys(env, "studio-projects/"),
      assets = await inventory(env);
    const projects = [];
    for (const key of keys) {
      const item = await draft(env, key.key.slice(16, -5));
      if (!item) throw Error("Invalid draft inventory");
      projects.push({
        slug: item.manifest.slug,
        title: item.manifest.title,
        status: item.manifest.publicationStatus,
        featured: item.manifest.featured,
        updated: Date.parse(key.uploaded.toISOString()),
        cover: null,
        editable: true,
      });
    }
    const control = await publication(env);
    for (const [slug, entry] of Object.entries(control.projects))
      if (entry.published)
        projects.push({
          slug,
          title: slug,
          status: "published",
          featured: false,
          updated: 0,
          cover: null,
          editable: false,
        });
    const galleries = [];
    for (const key of await listKeys(env, "studio-galleries/")) {
      const g = await gallery(env, key.key.slice(17, -5));
      if (!g) throw Error("Invalid gallery inventory");
      galleries.push(g);
    }
    const requested = url.searchParams.get("edit");
    return json({
      authenticated: true,
      assets,
      galleries,
      current: requested ? await draft(env, requested) : null,
      data: {
        kind: "ready",
        projects: projects.sort((a, b) => b.updated - a.updated),
        unreadable: 0,
        media: assets.length,
        bytes: assets.reduce((sum, a) => sum + a.size, 0),
        published: projects.filter((p) => p.status === "published").length,
        drafts: keys.length,
      },
    });
  }
  await requireSession(request, env);
  if (path.startsWith("/studio/media/preview/"))
    return privateMedia(request, env, decodeURIComponent(path.slice(22)));
  assertWrite(request, env);
  if (path === "/studio/storage/seed") {
    const body = JSON.parse(await readBody(request, 512));
    if (body.confirmNoActiveUploads !== true)
      throw new HttpError(400, "Confirm there are no active uploads.");
    const actual = await storageInventory(env);
    if (actual.bytes > Number(env.MAX_LIBRARY_BYTES))
      throw new HttpError(503, "Storage budget already exceeded.");
    const saved = await redis(env, [
      "SET",
      "cf:" + env.ENVIRONMENT + ":library-reserved-bytes",
      actual.bytes,
      "NX",
    ]);
    if (saved !== "OK")
      throw new HttpError(
        409,
        "Inventory already seeded. Reconciliation requires operator review.",
      );
    return json({ seeded: true, ...actual });
  }
  if (path === "/studio/media/r2") {
    if (env.ENVIRONMENT === "staging")
      throw new HttpError(
        503,
        "Uploads are disabled on shared production storage in staging.",
      );
    return upload(request, env);
  }
  if (path === "/studio/media/metadata") {
    const input = JSON.parse(await readBody(request, 2048));
    if (typeof input.id !== "string" || typeof input.revision !== "string")
      throw new HttpError(400, "Invalid metadata.");
    await renameAsset(env, input.id, input.metadata, input.revision);
    return json({ saved: true });
  }
  if (path === "/studio/photography/save") {
    const input = JSON.parse(await readBody(request, 100000)),
      g = parseGallery(input.gallery);
    if (
      !g ||
      typeof input.revision !== "string" ||
      (input.revision && input.originalSlug !== g.slug)
    )
      throw new HttpError(400, "Check gallery fields.");
    for (const p of g.photos)
      if (!(await assetRecord(env, p.id)))
        throw new HttpError(400, "Photograph unavailable.");
    await writeRecord(
      env,
      "studio-galleries/" + g.slug + ".json",
      g,
      input.revision,
    );
    return json({ saved: true, slug: g.slug });
  }
  if (path !== "/studio/drafts") throw new HttpError(404, "Not found.");
  const form = new URLSearchParams(await readBody(request, 98304)),
    field = (k: string) => form.get(k)?.trim() ?? "";
  const etag = field("etag"),
    slug = etag ? field("slug") : studioProjectSlug(field("title"));
  if (!isProjectSlug(slug) || slug === osloSlug)
    throw new HttpError(400, "Invalid draft slug.");
  const current = etag ? await draft(env, slug) : null;
  if (etag && current?.etag !== etag)
    throw new HttpError(409, "Draft changed. Reload before editing.");
  let refs: AssetReferences | undefined = current?.manifest.assetReferences;
  if (form.has("manageAssets")) {
    const raw = Object.fromEntries(
      assetRolesList.map((role) => [role, form.getAll("asset-" + role)]),
    );
    if (!validAssetReferences(raw))
      throw new HttpError(400, "Invalid attachments.");
    refs = raw;
    for (const id of new Set(Object.values(refs).flat()))
      if (!(await assetRecord(env, id)))
        throw new HttpError(400, "Asset unavailable.");
  }
  const primary = form.has("manageAssets")
    ? field("primaryVideo")
    : current?.manifest.primaryVideo;
  if (primary && !attachedVideos(refs).includes(primary))
    throw new HttpError(400, "Primary video must be attached.");
  const m = {
    ...(current?.manifest ?? {}),
    slug,
    ...Object.fromEntries(
      [
        "title",
        "subtitle",
        "sector",
        "projectType",
        "summary",
        "campaignObjective",
        "targetAudience",
        "creativeStrategy",
        "status",
      ].map((k) => [k, field(k)]),
    ),
    projectClass: field("projectClass") || "portfolio",
    deliverables: field("deliverables")
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean),
    featured: field("featured") === "on",
    displayOrder: Number(field("displayOrder")),
    publicationStatus: field("publicationStatus"),
    ...(refs ? { assetReferences: refs } : {}),
    ...(primary ? { primaryVideo: primary } : {}),
    ...(form.has("manageAssets")
      ? {
          photoDetails: Object.fromEntries(
            (refs?.photography ?? []).map((id) => [
              id,
              { caption: field("caption:" + id), alt: field("alt:" + id) },
            ]),
          ),
        }
      : {}),
  };
  if (!primary && "primaryVideo" in m) delete m.primaryVideo;
  const parsed = parseProjectManifest(m, slug);
  if (!parsed || !["draft", "ready"].includes(parsed.publicationStatus))
    throw new HttpError(400, "Check draft fields. Publishing is disabled.");
  if (
    parsed.publicationStatus === "ready" &&
    (!refs?.cover?.length || (!primary && !refs?.photography?.length))
  )
    throw new HttpError(
      400,
      "Ready requires a cover and photography or a primary video.",
    );
  await writeRecord(env, "studio-projects/" + slug + ".json", parsed, etag);
  return new Response(null, {
    status: 303,
    headers: {
      Location: env.SITE_ORIGIN + "/studio?edit=" + slug + "&saved=1",
      "Cache-Control": "private, no-store",
    },
  });
}
