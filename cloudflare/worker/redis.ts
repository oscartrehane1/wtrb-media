import type { Env } from "./env.ts";
export async function redis(
  env: Env,
  args: (string | number)[],
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const endpoint = env.STUDIO_REDIS_REST_URL,
    secret = env.STUDIO_REDIS_REST_TOKEN;
  if (
    !endpoint ||
    !secret ||
    endpoint === env.UPSTASH_REDIS_REST_URL ||
    secret === env.UPSTASH_REDIS_REST_TOKEN
  )
    throw Error("Private state unavailable");
  const url = new URL(endpoint);
  if (
    url.protocol !== "https:" ||
    url.origin !== endpoint ||
    url.username ||
    url.password
  )
    throw Error("Invalid private state endpoint");
  const response = await fetcher(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw Error("Private state unavailable");
  const result = (await response.json()) as {
    result?: unknown;
    error?: unknown;
  };
  if (result.error || !Object.hasOwn(result, "result"))
    throw Error("Private state unavailable");
  return result.result;
}
export async function throttle(
  env: Env,
  key: string,
  limit: number,
  seconds: number,
) {
  const n = await redis(env, [
    "EVAL",
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
    1,
    "cf:" + env.ENVIRONMENT + ":rate:" + key,
    seconds,
  ]);
  return (
    typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= limit
  );
}
