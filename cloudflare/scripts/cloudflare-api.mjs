import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
/** Operator-only read API. Uses the official CLI login; never exports/prints credentials. */
export async function cloudflareRead(path) {
  if (
    !path.startsWith("/accounts/06fa0fda0a238d03eb3547cf48e3f45a/") &&
    !path.startsWith("/zones/")
  )
    throw Error("Outside migration account");
  const config = process.env.CLOUDFLARE_API_TOKEN
    ? null
    : await readFile(
        join(homedir(), "Library/Preferences/.wrangler/config/default.toml"),
        "utf8",
      );
  const secret =
    process.env.CLOUDFLARE_API_TOKEN ??
    config?.match(/^oauth_token\s*=\s*"([^"\r\n]+)"/m)?.[1];
  if (!secret) throw Error("Official Cloudflare CLI login required");
  const r = await fetch("https://api.cloudflare.com/client/v4" + path, {
    headers: { Authorization: "Bearer " + secret },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const body = await r.json();
  if (!r.ok || !body.success)
    throw Error(
      "Cloudflare read failed: " +
        r.status +
        " " +
        (body.errors ?? []).map((e) => e.code).join(","),
    );
  return body;
}
