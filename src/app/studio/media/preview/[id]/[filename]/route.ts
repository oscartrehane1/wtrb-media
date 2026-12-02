import { studioSession } from "@/lib/studio-auth";
import { parseStudioAsset } from "@/lib/studio-assets";
import { mediaHeaders, previewStudioAsset } from "@/lib/studio-media";
import { studioStorage } from "@/lib/studio-storage";

async function serve(request: Request, context: { params: Promise<{ id: string; filename: string }> }) {
  const fail = (status: number) => new Response(null, { status, headers: mediaHeaders });
  if (!(await studioSession())) return fail(401);
  const storage = studioStorage();
  if (!storage) return fail(404);
  const { id, filename } = await context.params;
  const asset = parseStudioAsset(id + "/" + filename);
  if (!asset) return fail(404);
  try { return await previewStudioAsset(request, storage, asset); }
  catch { return fail(503); }
}
export const GET = serve;
export const HEAD = serve;
