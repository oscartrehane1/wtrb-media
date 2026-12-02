// Explicitly authorised disposable-development feasibility probe. Never imports production settings.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import { put, get, head } from "@vercel/blob";
import { isStudioDevelopmentIdentity } from "../src/lib/studio-storage.ts";
const dir = process.argv[2];
try {
  const env = parseEnv(readFileSync(dir + "/.env.studio-oidc", "utf8"));
  const link = JSON.parse(readFileSync(dir + "/.vercel/project.json", "utf8"));
  if (link.projectName !== "wtrb-media-studio-dev" || env.BLOB_STORE_ID !== "store_LDGNFIqvDgEH7BF2" ||
    !isStudioDevelopmentIdentity(env.VERCEL_OIDC_TOKEN, link.projectId)) throw Error("development identity check failed");
  const options = { storeId: env.BLOB_STORE_ID, oidcToken: env.VERCEL_OIDC_TOKEN, abortSignal: AbortSignal.timeout(10000) };
  const pathname = "feasibility-disposable/" + randomUUID() + ".png";
  const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1kAAAAASUVORK5CYII=", "base64");
  const blob = await put(pathname, bytes, { ...options, access: "private", contentType: "image/png", addRandomSuffix: false, allowOverwrite: false });
  const anonymous = await fetch(blob.url, { redirect: "error", signal: AbortSignal.timeout(10000) });
  await anonymous.body?.cancel();
  console.log("Anonymous private object status:", anonymous.status);
  const range = await get(pathname, { ...options, access: "private", useCache: false, headers: { Range: "bytes=0-7", "If-Match": blob.etag } });
  const data = range?.statusCode === 200 ? new Uint8Array(await new Response(range.stream).arrayBuffer()) : null;
  console.log("Bounded range:", range?.headers.get("content-range"), "bytes:", data?.length, "PNG signature:", data?.[0] === 137);
  const replaced = await put(pathname, bytes, { ...options, access: "private", contentType: "image/png", addRandomSuffix: false, allowOverwrite: true, ifMatch: blob.etag });
  console.log("Privileged conditional replacement accepted:", Boolean(replaced.etag));
  console.log("ETag changed for same-byte replacement:", replaced.etag !== blob.etag);
  const changed = await put(pathname, Buffer.concat([bytes, Buffer.from([0])]), {
    ...options, access: "private", contentType: "image/png", addRandomSuffix: false, allowOverwrite: true, ifMatch: replaced.etag,
  });
  console.log("ETag changed for changed bytes:", changed.etag !== replaced.etag);
  try {
    const stale = await get(pathname, { ...options, access: "private", useCache: false,
      headers: { Range: "bytes=0-7", "If-Match": blob.etag } });
    console.log("Stale conditional read status:", stale?.statusCode, "response ETag matches old:", stale?.blob.etag === blob.etag);
    await stale?.stream?.cancel();
  } catch { console.log("Stale conditional read rejected"); }
  const meta = await head(pathname, options);
  console.log("Authoritative changed size matches:", meta.size === bytes.length + 1, "type matches:", meta.contentType === "image/png");
  console.log("Disposable object retained; no deletion performed:", pathname);
} catch { console.error("Development probe failed; no production fallback attempted."); process.exitCode = 1; }
