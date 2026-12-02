import { studioConfig, studioSession, studioRedis } from "@/lib/studio-auth";
import { studioS3 } from "@/lib/studio-s3-runtime";
import { S3Conflict } from "@/lib/studio-s3";
import { studioS3Config } from "@/lib/studio-s3-config";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers });

/** All operations, including recovery, require a fresh authorised administrator session. */
export async function POST(request: Request) {
  if (!studioConfig() || request.headers.get("origin") !== studioConfig()?.origin) return fail(403, "Request not allowed.");
  if (!await studioSession()) return fail(401, "Sign in to Studio again; the upload can be resumed.");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "JSON required.");
  const reader = request.body?.getReader();
  if (!reader) return fail(400, "Invalid upload request.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 2048) { await reader.cancel(); return fail(413, "Request too large."); }
      chunks.push(part.value);
    }
  } catch { return fail(400, "Invalid request."); } finally { reader.releaseLock(); }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { return fail(400, "Invalid request."); }
  if (!body || typeof body !== "object" || !["start", "status", "part", "complete"].includes(body.action)) return fail(400, "Unknown operation.");
  try {
    if (!studioS3Config()) return fail(503, "S3 development POC is disabled.");
    const count = await studioRedis("EVAL", "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n", 1, "wtrb:studio:development:s3-operations");
    if (typeof count !== "number" || count > 120) return fail(429, "Too many upload operations. Wait a minute and resume.");
    const s3 = await studioS3();
    let result;
    if (body.action === "start") result = await s3.start(body.filename, body.size, body.mime);
    else if (body.action === "status") result = await s3.status(body.id);
    else if (body.action === "part") result = await s3.signPart(body.id, body.partNumber, body.checksum);
    else result = await s3.complete(body.id);
    return Response.json(result, { headers });
  } catch (error) {
    return fail(error instanceof S3Conflict ? 409 : 503, "Upload operation could not finish. Check configuration or sign-in, then resume. Verification recovery may take one minute.");
  }
}
