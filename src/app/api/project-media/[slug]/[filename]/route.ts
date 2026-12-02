import { dearEvanHansenMediaApproved, dearEvanHansenMediaSlug, dearEvanHansenManifest } from "@/content/dear-evan-hansen";
import { getLiveManifest, projectAssetStore } from "@/lib/project-blob";
import { serveProjectMedia } from "@/lib/project-media";

export const runtime = "nodejs";

async function serve(request: Request, context: { params: Promise<{ slug: string; filename: string }> }) {
  const { slug, filename } = await context.params;
  if ([dearEvanHansenMediaSlug, "dear-evan-hansen"].includes(slug) && !dearEvanHansenMediaApproved) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return serveProjectMedia(request, slug, filename, {
    manifest: name => name === dearEvanHansenMediaSlug && dearEvanHansenMediaApproved
      ? Promise.resolve({ kind: "valid" as const, manifest: dearEvanHansenManifest, etag: undefined }) : getLiveManifest(name),
    assetStore: (slug, name) => projectAssetStore(slug, name, request.signal),
  });
}

export const GET = serve;
export const HEAD = serve;
