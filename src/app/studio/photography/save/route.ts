import { BlobPreconditionFailedError } from "@vercel/blob";
import { studioConfig, studioSession } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { parseGallery } from "@/lib/studio-galleries";
import { readGallery, saveGallery } from "@/lib/studio-gallery-store";
import { mediaMetadata, mediaHeaders } from "@/lib/studio-media";
import { parseStudioAsset } from "@/lib/studio-assets";
export async function POST(request: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers: mediaHeaders });
  if (request.headers.get("origin") !== studioConfig()?.origin) return fail(403, "Request not allowed");
  if (!await studioSession()) return fail(401, "Sign in again");
  const s = studioStorage(); if (!s) return fail(403, "Verified storage required");
  const reader = request.body?.getReader(); if (!reader) return fail(400, "Missing form");
  const chunks: Uint8Array[] = []; let size = 0;
  try { for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > 100000) { await reader.cancel(); return fail(413, "Gallery too large"); } chunks.push(part.value); } }
  finally { reader.releaseLock(); }
  try {
    const { gallery: raw, revision, originalSlug } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const gallery = parseGallery(raw);
    if (!gallery || typeof revision !== "string") return fail(400, "Check title, slug, images and alt text. Ready requires a cover and alt text.");
    // Stable saved slugs avoid silent copies or dangling references. No rename/delete workflow.
    if (revision && originalSlug !== gallery.slug) return fail(400, "Saved gallery slugs are stable.");
    if (revision && (await readGallery(s, gallery.slug))?.revision !== revision) return fail(409, "Gallery changed. Reload before saving.");
    for (const photo of gallery.photos) if (!await mediaMetadata(s, parseStudioAsset(photo.id)!)) return fail(400, "A photograph is unavailable");
    await saveGallery(s, gallery, revision);
    return Response.json({ saved: true, slug: gallery.slug }, { headers: mediaHeaders });
  } catch (e) { return fail(e instanceof BlobPreconditionFailedError ? 409 : 503, "Could not save. Check duplicate slug or reload before retrying."); }
}
