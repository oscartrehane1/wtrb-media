import type { R2Bucket } from "@cloudflare/workers-types";
export type Env = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  PUBLIC_MEDIA: R2Bucket;
  PRIVATE_MEDIA: R2Bucket;
  SITE_ORIGIN: string;
  MEDIA_ORIGIN: string;
  ENVIRONMENT: "production" | "development" | "staging";
  RESEND_API_KEY?: string;
  CONTACT_TO_EMAIL?: string;
  CONTACT_FROM_EMAIL?: string;
  RATE_LIMIT_SALT?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  STUDIO_REDIS_REST_URL?: string;
  STUDIO_REDIS_REST_TOKEN?: string;
  AUTH_GITHUB_ID?: string;
  AUTH_GITHUB_SECRET?: string;
  AUTH_SECRET?: string;
  STUDIO_GITHUB_ADMIN_ID?: string;
  R2_ACCOUNT_ID?: string;
  R2_UPLOAD_ACCESS_KEY_ID?: string;
  R2_UPLOAD_SECRET_ACCESS_KEY?: string;
  PRIVATE_BUCKET_NAME?: string;
  MAX_UPLOAD_BYTES: string;
  MAX_LIBRARY_BYTES: string;
};
export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "frame-ancestors 'none'",
  "Cross-Origin-Resource-Policy": "same-origin",
};
export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateHeaders });
}
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function readBody(request: Request, max: number) {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > max))
    throw new HttpError(413, "Request too large.");
  if (!request.body) throw new HttpError(400, "Missing request.");
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new HttpError(413, "Request too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
export function sameOrigin(request: Request, env: Env) {
  return (
    new URL(request.url).origin === env.SITE_ORIGIN &&
    request.headers.get("origin") === env.SITE_ORIGIN
  );
}
export function assertWrite(request: Request, env: Env) {
  if (request.method !== "POST")
    throw new HttpError(405, "Method not allowed.");
  if (!sameOrigin(request, env))
    throw new HttpError(403, "Request not allowed.");
}
export async function sha256(value: string | Uint8Array) {
  return new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      typeof value === "string"
        ? new TextEncoder().encode(value)
        : (value as Uint8Array<ArrayBuffer>),
    ),
  );
}
export const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const token = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
