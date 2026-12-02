import { studioConfig, studioSession, studioRedis } from "@/lib/studio-auth";
import { studioStorage } from "@/lib/studio-storage";
import { uploadAsset } from "@/lib/studio-assets";
import { mediaGrant, mediaHeaders } from "@/lib/studio-media";

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: mediaHeaders });

export async function POST(request: Request) {
  const config = studioConfig();
  if (!config || request.headers.get("origin") !== config.origin) return fail(403, "Request not allowed.");
  if (!(await studioSession())) return fail(401, "Sign in to Studio again.");
  const storage = studioStorage();
  if (!storage) return fail(503, "Verified private media storage is unavailable.");
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 0 || length > 2048 || !request.headers.get("content-type")?.startsWith("application/json")) {
    return fail(400, "Invalid upload request.");
  }
  const reader = request.body?.getReader();
  if (!reader) return fail(400, "Invalid upload request.");
  let raw = "", size = 0;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return fail(413, "Upload request is too large."); }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } catch { return fail(400, "Invalid upload request."); }
  finally { reader.releaseLock(); }
  let asset;
  try {
    const body = JSON.parse(raw);
    if (body.type !== "blob.generate-presigned-url") return fail(400, "Invalid upload request.");
    asset = uploadAsset(body.payload.pathname, body.payload.clientPayload, body.payload.multipart);
  } catch { return fail(400, "Invalid upload request."); }
  if (!asset) return fail(400, "File name, format or size is not supported.");
  try {
    const count = await studioRedis("EVAL", "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n", 1, "wtrb:studio:" + storage.kind + ":upload-grants");
    if (typeof count !== "number" || count > 20) return fail(429, "Too many upload requests. Try again in a minute.");
    const presignedUrlPayload = await mediaGrant(storage, asset);
    return Response.json({ type: "blob.generate-presigned-url", presignedUrlPayload }, { headers: mediaHeaders });
  } catch { return fail(503, "Could not authorise this upload. Check your connection and try again."); }
}
