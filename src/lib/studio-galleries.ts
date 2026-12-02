import { isProjectSlug } from "./project-manifest.ts";
import { parseStudioAsset } from "./studio-assets.ts";
export type Gallery = { slug: string; title: string; description: string; cover: string; status: "draft" | "ready";
  photos: { id: string; caption: string; alt: string }[] };
export function parseGallery(value: unknown): Gallery | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const g = value as Gallery;
  const text = (s: unknown, max: number) => typeof s === "string" && s.length <= max && !/[\u0000-\u001f\u007f]/.test(s);
  if (Object.keys(g).some(key => !["slug", "title", "description", "cover", "status", "photos"].includes(key)) ||
    typeof g.slug !== "string" || !isProjectSlug(g.slug) || !text(g.title, 120) || !g.title.trim() ||
    !text(g.description, 2000) || !["draft", "ready"].includes(g.status) || !Array.isArray(g.photos) || g.photos.length > 100 ||
    new Set(g.photos.map(p => p?.id)).size !== g.photos.length || !g.photos.every(p => p && Object.keys(p).every(k => ["id", "caption", "alt"].includes(k)) &&
      parseStudioAsset(p.id)?.kind === "image" && text(p.caption, 400) && text(p.alt, 240)) ||
    (g.cover !== "" && (parseStudioAsset(g.cover)?.kind !== "image" || !g.photos.some(p => p.id === g.cover)))) return null;
  if (g.status === "ready" && (!g.cover || !g.photos.length || g.photos.some(p => !p.alt.trim()))) return null;
  return g;
}
export async function writeGallery(gallery: unknown, revision: string, write: (path: string, body: string, conditions: { allowOverwrite: false } | { allowOverwrite: true; ifMatch: string }) => Promise<unknown>) {
  const parsed = parseGallery(gallery);
  if (!parsed || (revision && !/^"[^"\r\n]{1,128}"$/.test(revision))) throw Error("Invalid gallery");
  return write("studio-galleries/" + parsed.slug + ".json", JSON.stringify(parsed), revision ? { allowOverwrite: true, ifMatch: revision } : { allowOverwrite: false });
}
