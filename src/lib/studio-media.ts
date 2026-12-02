import "server-only";
import { BlobNotFoundError, get, head, issueSignedToken, list, presignUrl, put } from "@vercel/blob";
import { parseStudioAsset, studioAssetPrefix, validDisplayMetadata, type AssetDisplayMetadata } from "./studio-assets";
import type { studioStorage } from "./studio-storage";
import { streamApprovedVideo } from "./private-video";
import { studioS3Config } from "./studio-s3-config";

// Opt-in overlay, never a replacement/fallback for production Blob storage.
async function s3Provider(storage: DevMediaStorage) {
  if (!studioS3Config()) return null;
  if (storage.kind !== "development") throw new Error("S3 POC is development-only");
  return (await import("./studio-s3-runtime")).studioS3();
}

export type DevMediaStorage = NonNullable<ReturnType<typeof studioStorage>>;
type Asset = NonNullable<ReturnType<typeof parseStudioAsset>>;
const options = (storage: DevMediaStorage) => ({ storeId: storage.storeId,
  ...(storage.kind === "development" ? { oidcToken: storage.oidcToken } : {}),
  abortSignal: AbortSignal.timeout(10_000) });
const path = (asset: Asset) => studioAssetPrefix + asset.id;
const missing = async <T>(read: () => Promise<T>) => {
  try { return await read(); } catch (error) { if (error instanceof BlobNotFoundError) return null; throw error; }
};
const metadataPath = (asset: Asset) => "studio-asset-metadata/" + asset.id + ".json";
export async function readAssetDisplay(storage: DevMediaStorage, asset: Asset) {
  const s3 = await s3Provider(storage);
  const registered = await s3?.asset(asset.id);
  if (registered) return { displayName: registered.displayName, revision: registered.revision,
    ...(registered.width && registered.height ? { width: registered.width, height: registered.height } : {}) };
  return readBlobDisplay(storage, asset);
}
async function readBlobDisplay(storage: DevMediaStorage, asset: Asset) {
  const result = await missing(() => get(metadataPath(asset), { ...options(storage), access: "private", useCache: false }));
  if (!result || result.statusCode !== 200) return { displayName: asset.filename, revision: "" };
  if (result.blob.size > 2048) throw new Error("Invalid asset metadata");
  const value: unknown = await new Response(result.stream).json();
  if (!validDisplayMetadata(value)) throw new Error("Invalid asset metadata");
  return { ...value, revision: result.blob.etag };
}
export async function saveAssetDisplay(storage: DevMediaStorage, asset: Asset, value: AssetDisplayMetadata, revision: string) {
  const s3 = await s3Provider(storage);
  if (s3 && await s3.asset(asset.id)) return s3.rename(asset.id, value, revision);
  if (!validDisplayMetadata(value) || !await mediaMetadata(storage, asset)) throw new Error("Invalid asset");
  if (revision && !/^"[^"\r\n]{1,128}"$/.test(revision)) throw new Error("Invalid revision");
  return put(metadataPath(asset), JSON.stringify(value), { ...options(storage), access: "private",
    contentType: "application/json", addRandomSuffix: false,
    ...(revision ? { allowOverwrite: true, ifMatch: revision } : { allowOverwrite: false }) });
}

export async function mediaInventory(storage: DevMediaStorage) {
  const s3 = await s3Provider(storage);
  const registered = s3 ? (await s3.list()).map(record => ({ ...parseStudioAsset(record.id)!, size: record.size,
    uploadedAt: record.uploadedAt, displayName: record.displayName, revision: record.revision,
    ...(record.width && record.height ? { width: record.width, height: record.height } : {}), provider: "s3-poc" as const })) : [];
  const assets = new Map<string, Asset & { size: number; uploadedAt: string }>();
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 8; page++) {
    const result = await list({ ...options(storage), prefix: studioAssetPrefix, limit: 200, cursor });
    for (const entry of result.blobs) {
      if (!entry.pathname.startsWith(studioAssetPrefix)) continue;
      const asset = parseStudioAsset(entry.pathname.slice(studioAssetPrefix.length));
      if (asset && entry.size > 0 && entry.size <= asset.maxBytes) assets.set(asset.id, { ...asset, size: entry.size, uploadedAt: entry.uploadedAt.toISOString() });
    }
    if (!result.hasMore) {
      if (assets.size > 200) throw new Error("Media metadata budget exceeded");
      const entries = [...assets.values()];
      const output = [];
      for (let i = 0; i < entries.length; i += 8) output.push(...await Promise.all(entries.slice(i, i + 8).map(async asset => ({ ...asset, ...await readBlobDisplay(storage, asset) }))));
      return [...output, ...registered];
    }
    if (!result.cursor || seen.has(result.cursor)) break;
    seen.add(result.cursor);
    cursor = result.cursor;
  }
  throw new Error("Media inventory exceeds the listing limit");
}

export async function mediaMetadata(storage: DevMediaStorage, asset: Asset) {
  const s3 = await s3Provider(storage);
  const registered = await s3?.asset(asset.id);
  if (registered) return { size: registered.size, contentType: registered.contentType, etag: registered.etag };
  const meta = await missing(() => head(path(asset), options(storage)));
  return meta && meta.contentType === asset.mime && meta.size > 0 && meta.size <= asset.maxBytes ? meta : null;
}

export async function mediaGrant(storage: DevMediaStorage, asset: Asset & { size: number }) {
  const token = await issueSignedToken({
    ...options(storage), pathname: path(asset), operations: ["put"], allowedContentTypes: [asset.mime],
    maximumSizeInBytes: asset.size, validUntil: Date.now() + 60 * 60_000,
  });
  const { presignedUrl } = await presignUrl(token, {
    operation: "put", pathname: path(asset), access: "private",
    addRandomSuffix: false, allowOverwrite: false,
  });
  const params = new URL(presignedUrl).searchParams;
  const delegationToken = params.get("vercel-blob-delegation");
  const signature = params.get("vercel-blob-signature");
  if (!delegationToken || !signature || params.get("pathname") !== path(asset)) throw new Error("Invalid upload grant");
  for (const key of ["pathname", "vercel-blob-delegation", "vercel-blob-signature"]) params.delete(key);
  return { delegationToken, signature, params: Object.fromEntries(params) };
}

export const mediaHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex", "Cross-Origin-Resource-Policy": "same-origin" };

export async function previewStudioAsset(request: Request, storage: DevMediaStorage, asset: Asset) {
  const s3 = await s3Provider(storage);
  const registered = await s3?.asset(asset.id);
  if (registered && s3) {
    const read = async (_: string, range?: string) => {
      const body = await s3.read(registered, range);
      return { stream: body.Body?.transformToWebStream() as ReadableStream<Uint8Array> ?? null,
        headers: new Headers({ ...(body.ContentRange ? { "content-range": body.ContentRange } : {}),
          ...(body.ContentLength !== undefined ? { "content-length": String(body.ContentLength) } : {}),
          ...(body.ETag ? { etag: body.ETag } : {}) }) };
    };
    if (asset.kind === "video") {
      const response = await streamApprovedVideo(request, asset.filename, { metadata: async () => ({ size: registered.size, contentType: registered.contentType, etag: registered.etag }), read });
      for (const [key, value] of Object.entries(mediaHeaders)) response.headers.set(key, value);
      return response;
    }
    const body = request.method === "HEAD" ? null : await read(asset.filename);
    return new Response(body?.stream, { headers: { ...mediaHeaders, "Content-Type": asset.mime, "Content-Length": String(registered.size) } });
  }
  const meta = await mediaMetadata(storage, asset);
  if (!meta) return new Response(null, { status: 404, headers: mediaHeaders });
  const read = (range?: string) => missing(() => get(path(asset), {
    ...options(storage), access: "private", useCache: false, ...(range ? { headers: { Range: range } } : {}),
  }));
  if (asset.kind === "video") {
    const response = await streamApprovedVideo(request, asset.filename, { metadata: async () => meta, read: (_, range) => read(range) });
    for (const [key, value] of Object.entries(mediaHeaders)) response.headers.set(key, value);
    return response;
  }
  const body = request.method === "HEAD" ? null : await read();
  if (request.method !== "HEAD" && !body?.stream) return new Response(null, { status: 404, headers: mediaHeaders });
  return new Response(body?.stream, { headers: { ...mediaHeaders, "Content-Type": asset.mime, "Content-Length": String(meta.size) } });
}
