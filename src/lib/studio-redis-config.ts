type Environment = Readonly<Record<string, string | undefined>>;
function endpoint(value?: string) {
  if (!value || value !== value.trim()) return null;
  const url = URL.parse(value);
  return url && url.protocol === "https:" && !url.username && !url.password &&
    !url.search && !url.hash && url.pathname === "/" ? url.origin : null;
}

/** Production never resolves development or enquiry credentials. No network calls. */
export function studioRedisConfig(env: Environment = process.env) {
  const production = env.NODE_ENV === "production" && env.VERCEL_ENV === "production" && env.VERCEL === "1";
  const development = env.NODE_ENV === "development" && env.STUDIO_LOCAL_DEV === "1" &&
    env.STUDIO_ORIGIN === "http://localhost:3000" && !env.VERCEL;
  if (!production && !development) return null;
  const url = production ? env.STUDIO_PROD_REDIS_REST_URL : env.STUDIO_DEV_REDIS_REST_URL ?? env.UPSTASH_REDIS_REST_URL;
  const token = production ? env.STUDIO_PROD_REDIS_REST_TOKEN : env.STUDIO_DEV_REDIS_REST_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
  // Transitional local fallback is only for the existing isolated dev configuration.
  // Never mix an explicit development pair with legacy credentials.
  if (development && Boolean(env.STUDIO_DEV_REDIS_REST_URL) !== Boolean(env.STUDIO_DEV_REDIS_REST_TOKEN)) return null;
  const origin = endpoint(url);
  if (!origin || !token || token !== token.trim() || /[\r\n]/.test(token)) return null;
  if (production && (
    origin === endpoint(env.UPSTASH_REDIS_REST_URL) || origin === endpoint(env.STUDIO_DEV_REDIS_REST_URL) ||
    token === env.UPSTASH_REDIS_REST_TOKEN || token === env.STUDIO_DEV_REDIS_REST_TOKEN
  )) return null;
  return { url: origin, token, environment: production ? "production" : "development" } as const;
}
