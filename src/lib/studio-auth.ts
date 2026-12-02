import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { studioRedisConfig } from "./studio-redis-config";

export const sessionCookie = "__Host-wtrb-studio";
export const cookieOptions = { secure: true, httpOnly: true, sameSite: "lax" as const, path: "/" };
export const randomToken = () => randomBytes(32).toString("base64url");
const studioToken = /^[A-Za-z0-9_-]{43}$/;

export function studioConfig() {
  const clientId = process.env.AUTH_GITHUB_ID;
  const clientSecret = process.env.AUTH_GITHUB_SECRET;
  const secret = process.env.AUTH_SECRET;
  const adminId = process.env.STUDIO_GITHUB_ADMIN_ID;
  const origin = process.env.STUDIO_ORIGIN;
  if (!clientId || !clientSecret || !secret || secret.length < 32 || !adminId || !/^[1-9][0-9]*$/.test(adminId) ||
    !origin || !studioRedisConfig()) return null;
  const url = URL.parse(origin);
  if (!url) return null;
  if (url.origin !== origin || (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost"))) return null;
  return { clientId, clientSecret, secret, adminId, origin };
}
export type StudioConfig = NonNullable<ReturnType<typeof studioConfig>>;

export async function studioRedis(...args: (string | number)[]) {
  const config = studioRedisConfig();
  if (!config) throw new Error("Studio storage unavailable");
  const { url, token } = config;
  const response = await fetch(url, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Studio storage unavailable");
  const json = await response.json();
  if (json.error || !Object.hasOwn(json, "result")) throw new Error("Studio storage unavailable");
  return json.result as unknown;
}
const sessionKey = (token: string) => "wtrb:studio:github:session:" + createHash("sha256").update(token).digest("base64url");

export async function rateStudioAuth(kind: "start" | "callback") {
  const count = await studioRedis("EVAL", "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n", 1, `wtrb:studio:rate:${kind}`);
  return typeof count === "number" && Number.isSafeInteger(count) && count >= 1 && count <= 20;
}

export async function studioSession() {
  try {
    const config = studioConfig();
    const token = (await cookies()).get(sessionCookie)?.value;
    if (!config || !token || !studioToken.test(token)) return null;
    const record = await studioRedis("GET", sessionKey(token));
    if (typeof record !== "string") return null;
    const identity = JSON.parse(record);
    return identity.provider === "github" && identity.adminId === config.adminId && identity.clientId === config.clientId &&
      Number.isSafeInteger(identity.expires) && identity.expires > Date.now() ? { token } : null;
  } catch {
    return null;
  }
}
export async function revokeStudioSession(token: string) {
  await studioRedis("DEL", sessionKey(token));
}
export async function createStudioSession(config: StudioConfig, githubId: unknown) {
  if (typeof githubId !== "number" || !Number.isSafeInteger(githubId) || String(githubId) !== config.adminId) return null;
  const token = randomToken();
  const ttl = 3600;
  const result = await studioRedis("SET", sessionKey(token), JSON.stringify({
    provider: "github", adminId: config.adminId, clientId: config.clientId, expires: Date.now() + ttl * 1000,
  }), "EX", ttl, "NX");
  if (result !== "OK") throw new Error("Session creation failed");
  return { token, ttl };
}

