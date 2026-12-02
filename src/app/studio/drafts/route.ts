import { NextResponse } from "next/server";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { studioConfig, studioSession } from "@/lib/studio-auth";
import { getStudioManifest, saveStudioDraft } from "@/lib/studio-blob";
import { studioProjectSlug } from "@/lib/studio-projects";
import { studioStorage } from "@/lib/studio-storage";
import { isProjectSlug, osloSlug, parseProjectManifest } from "@/lib/project-manifest";
import { assetRolesList, attachedVideos, parseStudioAsset, validAssetReferences } from "@/lib/studio-assets";
import { mediaMetadata } from "@/lib/studio-media";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const fail = (message: string, status: number) => new Response(message, { status, headers });

export async function POST(request: Request) {
  const config = studioConfig();
  if (!config || request.headers.get("origin") !== config.origin) return fail("Request not allowed.", 403);
  if (!(await studioSession())) return fail("Sign in to Studio first.", 401);
  const storage = studioStorage();
  if (!storage) return fail("No verified Studio project store is configured. Draft writes are disabled.", 503);
  if (!request.body || !request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return fail("Invalid form.", 415);
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, body = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 96 * 1024) { await reader.cancel(); return fail("Draft is too large.", 413); }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } finally { reader.releaseLock(); }
    const form = new URLSearchParams(body);
    const field = (key: string) => form.get(key)?.trim() ?? "";
    const etag = field("etag");
    const slug = etag ? field("slug") : studioProjectSlug(field("title"));
    if (!isProjectSlug(slug) || slug === osloSlug) return fail("Choose a different project title or slug.", 400);
    const current = etag ? await getStudioManifest(storage, slug) : null;
    if (etag && (current?.kind !== "valid" || current.etag !== etag || current.manifest.publicationStatus === "published")) return fail("Draft changed. Return to Studio and reload before editing.", 409);
    let assetReferences = current?.kind === "valid" ? current.manifest.assetReferences : undefined;
    if (form.has("manageAssets")) {
      const refs = Object.fromEntries(assetRolesList.map(role => [role, form.getAll(`asset-${role}`).filter(Boolean)]));
      if (!validAssetReferences(refs)) return fail("Check media types and attachment limits (12 per multi-select slot).", 400);
      const ids = [...new Set(Object.values(refs).flat())];
      for (let i = 0; i < ids.length; i += 6) {
        const assets = await Promise.all(ids.slice(i, i + 6).map(id => mediaMetadata(storage, parseStudioAsset(id)!)));
        if (assets.some(asset => !asset)) return fail("An attached asset is unavailable. Refresh and try again.", 400);
      }
      assetReferences = ids.length ? refs : undefined;
    }
    const manifest = {
      ...(current?.kind === "valid" ? current.manifest : {}),
      projectClass: field("projectClass") || current?.kind === "valid" && current.manifest.projectClass || "portfolio",
      slug, title: field("title"), subtitle: field("subtitle"), sector: field("sector"),
      projectType: field("projectType"), status: field("status"), summary: field("summary"),
      campaignObjective: field("campaignObjective"), targetAudience: field("targetAudience"),
      creativeStrategy: field("creativeStrategy"), deliverables: field("deliverables").split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
      displayOrder: field("displayOrder") ? Number(field("displayOrder")) : NaN,
      featured: field("featured") === "on", publicationStatus: field("publicationStatus") || "draft",
      ...(assetReferences ? { assetReferences } : {}),
      ...(form.has("manageAssets") ? { photoDetails: Object.fromEntries((assetReferences?.photography ?? []).map(id => [id, { caption: field("caption:" + id), alt: field("alt:" + id) }])) } : {}),
    };
    if (!assetReferences && "assetReferences" in manifest) delete manifest.assetReferences;
    if (!["draft", "ready"].includes(manifest.publicationStatus)) return fail("Publishing is not enabled.", 403);
    const primaryVideo = form.has("manageAssets") ? field("primaryVideo") : current?.kind === "valid" ? current.manifest.primaryVideo : undefined;
    if (primaryVideo && !attachedVideos(assetReferences).includes(primaryVideo)) return fail("Primary video must be attached.", 400);
    Object.assign(manifest, { primaryVideo: primaryVideo || undefined });
    if (manifest.publicationStatus === "ready" && (!assetReferences?.cover?.length || (!primaryVideo && !assetReferences?.photography?.length))) return fail("Ready requires a cover and either photography or a primary video.", 400);
    if (!parseProjectManifest(manifest, slug)) return fail("Check the draft fields and try again.", 400);
    await saveStudioDraft(storage, { slug, manifest, edit: etag ? { etag } : undefined });
    return NextResponse.redirect(config.origin + `/studio?edit=${slug}&saved=1`, { status: 303, headers });
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return fail("Draft changed. Reload before editing.", 409);
    return fail("Draft could not be saved. Check for a duplicate title or retry when project storage is available.", 503);
  }
}
