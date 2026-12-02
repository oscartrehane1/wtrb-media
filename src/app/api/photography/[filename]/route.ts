import { projectAssetStore } from "@/lib/project-blob";
import { streamApprovedThumbnail } from "@/lib/private-thumbnail";
import { photographyFilenames } from "@/content/photography";

export const runtime = "nodejs";
async function serve(request: Request, context: { params: Promise<{ filename: string }> }) {
  const { filename } = await context.params;
  if (!photographyFilenames.includes(filename)) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return streamApprovedThumbnail(request, filename, projectAssetStore("photography", filename, request.signal), 16 * 1024 * 1024);
}
export const GET = serve;
export const HEAD = serve;
