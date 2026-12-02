type StorageEnvironment = Readonly<Record<string, string | undefined>>;
export const studioDevProjectName = "wtrb-media-studio-dev";

// Local preflight only; Vercel Blob verifies the token signature and store grant.
export function isStudioDevelopmentIdentity(token: string, projectId: string) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts.every(part => /^[\w-]+$/.test(part))) return false;
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const now = Date.now() / 1000;
    return /^prj_[a-z0-9]+$/i.test(projectId) && claims.project_id === projectId &&
      claims.project === studioDevProjectName && claims.environment === "development" &&
      typeof claims.owner === "string" && /^[a-z0-9-]+$/i.test(claims.owner) &&
      claims.sub === `owner:${claims.owner}:project:${studioDevProjectName}:environment:development` &&
      claims.aud === `https://vercel.com/${claims.owner}` &&
      ["https://oidc.vercel.com", `https://oidc.vercel.com/${claims.owner}`].includes(claims.iss) &&
      Number.isSafeInteger(claims.exp) && claims.exp > now &&
      (claims.nbf === undefined || (Number.isSafeInteger(claims.nbf) && claims.nbf <= now));
  } catch {
    return false;
  }
}

export function studioStorage(env: StorageEnvironment = process.env) {
  if (env.STUDIO_LOCAL_DEV === "1" || env.NODE_ENV !== "production" ||
      env.STUDIO_ORIGIN === "http://localhost:3000") {
    // Never pass ambient credentials into the development SDK path.
    if (env.NODE_ENV !== "development" || env.STUDIO_LOCAL_DEV !== "1" ||
        env.STUDIO_ORIGIN !== "http://localhost:3000" || env.BLOB_STORE_ID ||
        env.BLOB_READ_WRITE_TOKEN || env.VERCEL_OIDC_TOKEN || env.VERCEL) return null;
    const oidcToken = env.STUDIO_DEV_OIDC_TOKEN;
    const projectId = env.STUDIO_DEV_VERCEL_PROJECT_ID;
    const normalise = (id?: string) => id?.trim().replace(/^store_/i, "").toLowerCase();
    const target = normalise(env.STUDIO_DEV_BLOB_STORE_ID);
    const production = normalise(env.STUDIO_PRODUCTION_BLOB_STORE_ID);
    const storeId = env.STUDIO_DEV_BLOB_STORE_ID?.trim();
    if (!oidcToken || !projectId || !storeId || !target || !production ||
      !/^[a-z0-9]+$/.test(target) || !/^[a-z0-9]+$/.test(production) ||
      target === production || !isStudioDevelopmentIdentity(oidcToken, projectId)) return null;
    return { kind: "development", oidcToken, storeId } as const;
  }
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "production" || !env.STUDIO_ORIGIN) return null;
  const origin = URL.parse(env.STUDIO_ORIGIN);
  if (!origin || origin.protocol !== "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) return null;
  // Explicitly pin production workspace operations to the approved project/store.
  if (env.VERCEL_PROJECT_ID !== "prj_hqO0dxGooEESeZCgzdwAtg0AAOfn" ||
    env.STUDIO_PROD_BLOB_STORE_ID !== env.BLOB_STORE_ID ||
    !/^store_[a-z0-9]+$/i.test(env.STUDIO_PROD_BLOB_STORE_ID ?? "") ||
    !env.STUDIO_DEV_BLOB_STORE_ID ||
    env.STUDIO_PROD_BLOB_STORE_ID?.toLowerCase() === env.STUDIO_DEV_BLOB_STORE_ID.toLowerCase() ||
    env.BLOB_READ_WRITE_TOKEN || env.STUDIO_DEV_OIDC_TOKEN) return null;
  return { kind: "production", storeId: env.STUDIO_PROD_BLOB_STORE_ID! } as const;
}
