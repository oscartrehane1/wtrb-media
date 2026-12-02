import { validPublicKey } from "../media-paths.ts";
import manifest from "../migration/media-manifest.json" with { type: "json" };
import { dearEvanHansenMediaApproved } from "../../src/content/dear-evan-hansen.ts";
import { privateHeaders, HttpError, type Env } from "./env.ts";
import { assetRecord, readRecord } from "./storage.ts";
import type { R2Bucket } from "@cloudflare/workers-types";
export type Publication = {
  version: 1;
  projects: Record<string, { published: boolean; assets: string[] }>;
  assets: Record<
    string,
    {
      key: string;
      bucket: "public" | "private";
      mime: string;
      enabled: boolean;
    }
  >;
};
export function parsePublication(value: unknown): Publication {
  const p = value as Publication;
  if (
    !p ||
    p.version !== 1 ||
    !p.projects ||
    !p.assets ||
    typeof p.projects !== "object" ||
    typeof p.assets !== "object" ||
    Array.isArray(p.assets) ||
    Object.keys(p.assets).length > 2000
  )
    throw Error("Publication unavailable");
  for (const [path, a] of Object.entries(p.assets)) {
    if (
      !path.startsWith("/api/") ||
      path.includes("..") ||
      !a ||
      !["public", "private"].includes(a.bucket) ||
      !validPublicKey(a.key) ||
      a.key.includes("..") ||
      /[?#\\\x00-\x20]/.test(a.key) ||
      ![
        "video/mp4",
        "video/webm",
        "image/jpeg",
        "image/webp",
        "image/png",
      ].includes(a.mime) ||
      typeof a.enabled !== "boolean"
    )
      throw Error("Invalid publication");
  }
  for (const [slug, pj] of Object.entries(p.projects))
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      !pj ||
      typeof pj.published !== "boolean" ||
      !Array.isArray(pj.assets) ||
      pj.assets.some((path) => !p.assets[path])
    )
      throw Error("Invalid project");
  // Full-show/client-library keys can never be addressed by this public API.
  return p;
}
export async function publication(env: Env) {
  const r = await readRecord(
    env,
    env.ENVIRONMENT === "staging"
      ? "control/publication.staging.json"
      : "control/publication.json",
    256000,
  );
  if (!r) throw new HttpError(503, "Publication state unavailable.");
  return parsePublication(r.value);
}
export async function streamObject(
  request: Request,
  bucket: R2Bucket,
  key: string,
  mime: string,
  privateMedia = true,
) {
  if (!["GET", "HEAD"].includes(request.method))
    throw new HttpError(405, "Method not allowed.");
  const meta = await bucket.head(key);
  if (!meta) throw new HttpError(404, "Media unavailable.");
  if (meta.httpMetadata?.contentType !== mime)
    throw new HttpError(415, "Invalid media format.");
  const headers = new Headers({
    ...privateHeaders,
    "Content-Type": mime,
    "Content-Length": String(meta.size),
    ETag: meta.httpEtag,
    "Accept-Ranges": "bytes",
  });
  if (!privateMedia)
    headers.set("Cache-Control", "public, max-age=300, must-revalidate");
  if (
    request.headers
      .get("if-none-match")
      ?.split(",")
      .map((v) => v.trim())
      .includes(meta.httpEtag)
  ) {
    headers.delete("Content-Length");
    return new Response(null, { status: 304, headers });
  }
  if (request.method === "HEAD") return new Response(null, { headers });
  let range: { offset: number; length: number } | undefined;
  const raw = request.headers.get("range"),
    validator = request.headers.get("if-range");
  if (raw && (!validator || validator === meta.httpEtag)) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(raw);
    const start = m?.[1]
      ? Number(m[1])
      : Math.max(0, meta.size - Number(m?.[2]));
    const end =
      m?.[1] && m[2] ? Math.min(Number(m[2]), meta.size - 1) : meta.size - 1;
    if (
      !m ||
      (!m[1] && !m[2]) ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start >= meta.size ||
      end < start
    ) {
      headers.set("Content-Range", `bytes */${meta.size}`);
      headers.delete("Content-Length");
      return new Response(null, { status: 416, headers });
    }
    range = { offset: start, length: end - start + 1 };
    headers.set("Content-Range", `bytes ${start}-${end}/${meta.size}`);
    headers.set("Content-Length", String(range.length));
  }
  const object = await bucket.get(key, {
    ...(range ? { range } : {}),
    onlyIf: { etagMatches: meta.etag },
  });
  if (!object) throw new HttpError(404, "Media unavailable.");
  if (!("body" in object)) throw new HttpError(409, "Media changed. Retry.");
  return new Response(object.body as unknown as ReadableStream<Uint8Array>, {
    status: range ? 206 : 200,
    headers,
  });
}
export async function publicMedia(request: Request, env: Env) {
  const p = await publication(env),
    path = new URL(request.url).pathname,
    a = p.assets[path];
  const approved = manifest.assets.find(
    (item) => item.route === path && item.approved,
  );
  if (
    !approved ||
    !a ||
    a.key !== approved.destination ||
    a.mime !== approved.mime
  )
    throw new HttpError(404, "Not found.");
  const owner = approved.owner ?? null;
  if (
    owner &&
    (!p.projects[owner]?.published || !p.projects[owner].assets.includes(path))
  )
    throw new HttpError(404, "Not found.");
  if (owner === "dear-evan-hansen-2026" && !dearEvanHansenMediaApproved)
    throw new HttpError(404, "Not found.");
  if (
    !a?.enabled ||
    Object.values(p.projects).some(
      (pj) => pj.assets.includes(path) && !pj.published,
    )
  )
    throw new HttpError(404, "Not found.");
  // These compatibility URLs stay live-gated, including approved theatre films.
  return streamObject(
    request,
    a.bucket === "public" ? env.PUBLIC_MEDIA : env.PRIVATE_MEDIA,
    a.key,
    a.mime,
    true,
  );
}
export async function privateMedia(request: Request, env: Env, id: string) {
  const asset = await assetRecord(env, id);
  if (!asset) throw new HttpError(404, "Not found.");
  return streamObject(
    request,
    env.PRIVATE_MEDIA,
    asset.key,
    asset.contentType,
    true,
  );
}
