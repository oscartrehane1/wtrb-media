import { hex, sha256 } from "./env.ts";
const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
async function hmac(key: Uint8Array | string, data: string) {
  const bytes = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const imported = await crypto.subtle.importKey(
    "raw",
    bytes as Uint8Array<ArrayBuffer>,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(data)),
  );
}
/** S3 SigV4: short-lived, exact multipart part, length and checksum; no ambient AWS chain. */
export async function signPart(options: {
  account: string;
  accessKey: string;
  secret: string;
  bucket: string;
  key: string;
  uploadId: string;
  part: number;
  size: number;
  checksum: string;
  now?: Date;
}) {
  const date = (options.now ?? new Date())
      .toISOString()
      .replace(/[:-]|\.\d{3}/g, ""),
    day = date.slice(0, 8),
    scope = day + "/auto/s3/aws4_request";
  const host = options.account + ".r2.cloudflarestorage.com";
  const path =
    "/" + options.bucket + "/" + options.key.split("/").map(encode).join("/");
  const names = "content-length;host;x-amz-checksum-sha256";
  const query: Record<string, string> = {
    partNumber: String(options.part),
    uploadId: options.uploadId,
    "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": options.accessKey + "/" + scope,
    "X-Amz-Date": date,
    "X-Amz-Expires": "180",
    "X-Amz-SignedHeaders": names,
  };
  const canonical = Object.entries(query)
    .map(([k, v]) => [encode(k), encode(v)])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => k + "=" + v)
    .join("&");
  const headers = `content-length:${options.size}\nhost:${host}\nx-amz-checksum-sha256:${options.checksum}\n`;
  const request = [
    "PUT",
    path,
    canonical,
    headers,
    names,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const toSign =
    "AWS4-HMAC-SHA256\n" +
    date +
    "\n" +
    scope +
    "\n" +
    hex(await sha256(request));
  const signature = hex(
    await hmac(
      await hmac(
        await hmac(await hmac("AWS4" + options.secret, day), "auto"),
        "s3",
      ),
      "aws4_request",
    ).then((key) => hmac(key, toSign)),
  );
  return `https://${host}${path}?${canonical}&X-Amz-Signature=${signature}`;
}
