import "server-only";
import { BlobNotFoundError, get, list, put } from "@vercel/blob";
import { isProjectSlug } from "./project-manifest";
import { parseGallery, writeGallery } from "./studio-galleries";
import type { DevMediaStorage } from "./studio-media";
const options = (s: DevMediaStorage) => ({ storeId: s.storeId, ...(s.kind === "development" ? { oidcToken: s.oidcToken } : {}), abortSignal: AbortSignal.timeout(10000) });
export async function readGallery(s: DevMediaStorage, slug: string) {
  if (!isProjectSlug(slug)) return null;
  try {
    const result = await get("studio-galleries/" + slug + ".json", { ...options(s), access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || result.blob.size > 100000) return null;
    const gallery = parseGallery(await new Response(result.stream).json());
    return gallery?.slug === slug ? { gallery, revision: result.blob.etag } : null;
  } catch (e) { if (e instanceof BlobNotFoundError) return null; throw e; }
}
export async function galleryList(s: DevMediaStorage) {
  const slugs = new Set<string>(); const cursors = new Set<string>(); let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const result = await list({ ...options(s), prefix: "studio-galleries/", limit: 100, cursor });
    for (const blob of result.blobs) { const match = /^studio-galleries\/([a-z0-9-]+)\.json$/.exec(blob.pathname); if (match && isProjectSlug(match[1])) slugs.add(match[1]); }
    if (!result.hasMore) return [...slugs].sort();
    if (!result.cursor || cursors.has(result.cursor)) break; cursors.add(result.cursor); cursor = result.cursor;
  }
  throw Error("Gallery inventory incomplete");
}
export function saveGallery(s: DevMediaStorage, gallery: unknown, revision: string) {
  return writeGallery(gallery, revision, (path, body, conditions) => put(path, body, {
    ...options(s), ...conditions, access: "private", addRandomSuffix: false, contentType: "application/json",
  }));
}
