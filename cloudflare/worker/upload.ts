import { privateAssetKey, validSlug } from "../media-paths.ts";
import { parseStudioAsset } from "../../src/lib/studio-assets.ts";
import { readBody, json, HttpError, type Env } from "./env.ts";
import { redis, throttle } from "./redis.ts";
import { assetRecord, writeRecord } from "./storage.ts";
import { signPart } from "./sign.ts";
type Upload = {
  id: string;
  key: string;
  uploadId: string;
  projectSlug: string;
  size: number;
  mime: string;
  expires: number;
};
const partBytes = 32 * 1024 ** 2;
const uploadKey = (env: Env, id: string) =>
  "cf:" + env.ENVIRONMENT + ":upload:" + id;
const quotaKey = (env: Env) =>
  "cf:" + env.ENVIRONMENT + ":library-reserved-bytes";
export async function upload(request: Request, env: Env) {
  const body = JSON.parse(await readBody(request, 100000)) as {
    action: string;
    id?: string;
    filename?: string;
    projectSlug?: string;
    mime?: string;
    size?: number;
    partNumber?: number;
    checksum?: string;
    parts?: { partNumber: number; etag: string }[];
  };
  if (!(await throttle(env, "upload-operations", 1000, 3600)))
    throw new HttpError(429, "Upload limit reached.");
  if (body.action === "start") {
    const id = body.id ?? crypto.randomUUID() + "/" + body.filename,
      a = parseStudioAsset(id),
      size = body.size;
    if (!body.projectSlug || !validSlug(body.projectSlug))
      throw new HttpError(400, "Choose a valid project storage slug.");
    const key = privateAssetKey(body.projectSlug, id);
    if (
      !a ||
      a.mime !== body.mime ||
      !Number.isSafeInteger(size) ||
      size! < 1 ||
      size! > Math.min(a.maxBytes, Number(env.MAX_UPLOAD_BYTES))
    )
      throw new HttpError(400, "Unsupported upload.");
    if ((await assetRecord(env, id)) || (await env.PRIVATE_MEDIA.head(key)))
      throw new HttpError(409, "Asset identity already exists.");
    if (
      (await redis(env, [
        "SET",
        uploadKey(env, id) + ":start",
        "1",
        "NX",
        "EX",
        86400,
      ])) !== "OK"
    )
      throw new HttpError(409, "Upload already started. Resume it.");
    // Capacity must be explicitly seeded after a complete inventory, never guessed as zero.
    const n = await redis(env, [
      "EVAL",
      "local n=redis.call('GET',KEYS[1]); if not n then return -2 end; if tonumber(n)+tonumber(ARGV[1])>tonumber(ARGV[2]) then return -1 end; return redis.call('INCRBY',KEYS[1],ARGV[1])",
      1,
      quotaKey(env),
      size!,
      Number(env.MAX_LIBRARY_BYTES),
    ]);
    if (typeof n !== "number" || n < 0)
      throw new HttpError(503, "Storage budget is unavailable or exhausted.");

    // Reservations remain conservative if initiation/completion is interrupted; operator reconciliation releases them.
    const started = await env.PRIVATE_MEDIA.createMultipartUpload(key, {
      httpMetadata: { contentType: a.mime },
    });
    const saved: Upload = {
      id,
      key,
      projectSlug: body.projectSlug,
      uploadId: started.uploadId,
      size: size!,
      mime: a.mime,
      expires: Date.now() + 86400000,
    };
    await redis(env, [
      "SET",
      uploadKey(env, id),
      JSON.stringify(saved),
      "EX",
      86400,
      "NX",
    ]);
    return json({ id, size, partBytes, complete: false, parts: [] });
  }
  if (!body.id || !parseStudioAsset(body.id))
    throw new HttpError(400, "Invalid asset.");
  const registered = await assetRecord(env, body.id);
  if (body.action === "status" && registered)
    return json({
      id: body.id,
      size: registered.size,
      partBytes,
      complete: true,
      parts: [],
    });
  const raw = await redis(env, ["GET", uploadKey(env, body.id)]);
  if (typeof raw !== "string") throw new HttpError(410, "Upload expired.");
  const s = JSON.parse(raw) as Upload;
  if (s.id !== body.id || s.expires < Date.now())
    throw new HttpError(410, "Upload expired.");
  if (body.action === "status")
    return json({
      id: s.id,
      size: s.size,
      partBytes,
      complete: false,
      parts: [],
    });
  if (body.action === "part") {
    const number = body.partNumber!,
      expected = Math.min(partBytes, s.size - (number - 1) * partBytes);
    if (
      !Number.isSafeInteger(number) ||
      number < 1 ||
      expected <= 0 ||
      !body.checksum ||
      !/^[A-Za-z0-9+/]{43}=$/.test(body.checksum)
    )
      throw new HttpError(400, "Invalid part.");
    if (
      !env.R2_ACCOUNT_ID ||
      !env.R2_UPLOAD_ACCESS_KEY_ID ||
      !env.R2_UPLOAD_SECRET_ACCESS_KEY
    )
      throw new HttpError(503, "Upload signing unavailable.");
    const bucket = env.PRIVATE_BUCKET_NAME;
    if (!bucket) throw new HttpError(503, "Private bucket is not configured.");
    const url = await signPart({
      account: env.R2_ACCOUNT_ID,
      accessKey: env.R2_UPLOAD_ACCESS_KEY_ID,
      secret: env.R2_UPLOAD_SECRET_ACCESS_KEY,
      bucket,
      key: s.key,
      uploadId: s.uploadId,
      part: number,
      size: expected,
      checksum: body.checksum,
    });
    return json({ url });
  }
  if (body.action !== "complete")
    throw new HttpError(400, "Invalid operation.");
  const parts = body.parts,
    expectedParts = Math.ceil(s.size / partBytes);
  if (
    !Array.isArray(parts) ||
    parts.length !== expectedParts ||
    parts.some(
      (p, i) =>
        p.partNumber !== i + 1 ||
        typeof p.etag !== "string" ||
        !/^[a-fA-F0-9"]{32,34}$/.test(p.etag),
    )
  )
    throw new HttpError(400, "Invalid completion.");
  const lock = uploadKey(env, s.id) + ":complete";
  if ((await redis(env, ["SET", lock, "1", "NX", "EX", 60])) !== "OK")
    throw new HttpError(409, "Completion in progress.");
  try {
    let object = await env.PRIVATE_MEDIA.head(s.key);
    if (!object)
      object = await env.PRIVATE_MEDIA.resumeMultipartUpload(
        s.key,
        s.uploadId,
      ).complete(parts);
    if (object.size !== s.size || object.httpMetadata?.contentType !== s.mime)
      throw new HttpError(400, "Uploaded file did not match the grant.");
    const prefix = await env.PRIVATE_MEDIA.get(s.key, {
      range: { offset: 0, length: Math.min(64, s.size) },
    });
    if (!prefix || !("body" in prefix)) throw Error("Verification unavailable");
    const bytes = new Uint8Array(await prefix.arrayBuffer());
    const valid =
      s.mime === "image/jpeg"
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : s.mime === "image/png"
          ? bytes[0] === 137 &&
            new TextDecoder().decode(bytes.slice(1, 4)) === "PNG"
          : s.mime === "image/webp"
            ? new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
              new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
            : s.mime === "video/mp4"
              ? new TextDecoder().decode(bytes.slice(4, 8)) === "ftyp"
              : bytes[0] === 26 &&
                bytes[1] === 69 &&
                bytes[2] === 223 &&
                bytes[3] === 163;
    if (!valid)
      throw new HttpError(
        415,
        "File contents do not match the declared format.",
      );
    const existing = await assetRecord(env, s.id);
    if (!existing)
      await writeRecord(
        env,
        "registry/" + s.id + ".json",
        {
          id: s.id,
          key: s.key,
          projectSlug: s.projectSlug,
          size: s.size,
          contentType: s.mime,
          etag: object.httpEtag,
          displayName: parseStudioAsset(s.id)!.filename,
          uploadedAt: object.uploaded.toISOString(),
        },
        "",
      );
    return json({ id: s.id, complete: true });
  } finally {
    await redis(env, ["DEL", lock]);
  }
}
