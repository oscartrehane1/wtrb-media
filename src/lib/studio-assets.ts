export const studioAssetPrefix = "studio-assets/";
export const assetTypes = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", webm: "video/webm",
} as const;
export const assetRoles = { cover: "image", poster: "image", photography: "image", landscape: "video", vertical: "video" } as const;
export type AssetRole = keyof typeof assetRoles;
export type AssetReferences = Partial<Record<AssetRole, string[]>>;
export const assetRolesList = Object.keys(assetRoles) as AssetRole[];
export function attachedVideos(refs?: AssetReferences) {
  return [...new Set([...(refs?.landscape ?? []), ...(refs?.vertical ?? [])])];
}
export type AssetDisplayMetadata = { displayName: string; width?: number; height?: number };
export function validDisplayMetadata(value: unknown): value is AssetDisplayMetadata {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const m = value as Record<string, unknown>;
  return Object.keys(m).every(key => ["displayName", "width", "height"].includes(key)) &&
    typeof m.displayName === "string" && m.displayName.trim().length > 0 && m.displayName.length <= 120 &&
    !/[\u0000-\u001f\u007f]/.test(m.displayName) &&
    ((m.width === undefined && m.height === undefined) || [m.width, m.height].every(n => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= 65536));
}

export function parseStudioAsset(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/([a-zA-Z0-9][a-zA-Z0-9_-]{0,119}\.(jpg|jpeg|png|webp|mp4|webm))$/.exec(value);
  if (!match) return null;
  const mime = assetTypes[match[3] as keyof typeof assetTypes];
  const kind = mime.startsWith("image/") ? "image" : "video";
  return { id: value, filename: match[2], mime, kind, maxBytes: kind === "image" ? 50 * 1024 ** 2 : 20 * 1024 ** 3 };
}

export function uploadAsset(path: unknown, payload: unknown, multipart: unknown) {
  if (typeof path !== "string" || !path.startsWith(studioAssetPrefix) || typeof payload !== "string" || payload.length > 250) return null;
  const asset = parseStudioAsset(path.slice(studioAssetPrefix.length));
  if (!asset) return null;
  try {
    const { size, mime } = JSON.parse(payload);
    if (mime !== asset.mime || !Number.isSafeInteger(size) || size < 1 || size > asset.maxBytes || multipart !== (size > 100 * 1024 ** 2)) return null;
    return { ...asset, size: size as number };
  } catch { return null; }
}

export function validAssetReferences(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([role, ids]) =>
    Object.hasOwn(assetRoles, role) && Array.isArray(ids) &&
    ids.length <= (role === "cover" || role === "poster" ? 1 : 12) &&
    new Set(ids).size === ids.length && ids.every(id => parseStudioAsset(id)?.kind === assetRoles[role as AssetRole]));
}
