import { BlobPreconditionFailedError } from "@vercel/blob";
import { studioConfig, studioSession } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { parseStudioAsset, validDisplayMetadata } from "@/lib/studio-assets";
import { mediaHeaders, saveAssetDisplay } from "@/lib/studio-media";

export async function POST(request: Request) {
  const fail = (status: number) => Response.json({ error: "Metadata could not be saved. Reload before retrying." }, { status, headers: mediaHeaders });
  if (request.headers.get("origin") !== studioConfig()?.origin) return fail(403);
  if (!await studioSession()) return fail(401);
  const storage = studioStorage();
  if (!storage) return fail(403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415);
  const reader = request.body?.getReader();
  if (!reader) return fail(400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 2048) { await reader.cancel(); return fail(413); }
      chunks.push(part.value);
    }
  } catch { return fail(400); } finally { reader.releaseLock(); }
  const text = Buffer.concat(chunks).toString("utf8");
  try {
    const { id, revision, metadata } = JSON.parse(text);
    const asset = parseStudioAsset(id);
    if (!asset || typeof revision !== "string" || !validDisplayMetadata(metadata)) return fail(400);
    await saveAssetDisplay(storage, asset, metadata, revision);
    return Response.json({ saved: true }, { headers: mediaHeaders });
  } catch (error) { return fail(error instanceof BlobPreconditionFailedError || (error instanceof Error && error.name === "ConditionalCheckFailedException") ? 409 : 503); }
}
