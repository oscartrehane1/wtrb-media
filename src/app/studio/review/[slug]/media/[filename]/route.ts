import { studioSession } from "@/lib/studio-auth";
import { localReviewEnabled, reviewProject, reviewStore } from "@/lib/portfolio-review";
import { streamApprovedVideo } from "@/lib/private-video";
import { streamApprovedThumbnail } from "@/lib/private-thumbnail";
export const dynamic = "force-dynamic";
async function serve(request: Request, { params }: { params: Promise<{ slug: string; filename: string }> }) {
  const deny = (status: number) => new Response(null, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  if (!localReviewEnabled()) return deny(404);
  if (!await studioSession()) return deny(401);
  const { slug, filename } = await params;
  if (!reviewProject(slug)?.files.includes(filename)) return deny(404);
  try {
    const store = reviewStore(slug, filename);
    const response = filename.endsWith('.mp4') ? await streamApprovedVideo(request, filename, store) : await streamApprovedThumbnail(request, filename, store);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex");
    return response;
  } catch { return deny(503); }
}
export const GET = serve;
export const HEAD = serve;
