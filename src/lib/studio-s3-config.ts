export const pocBucket = "wtrb-media-poc-149706474776-euw2";
export const pocTable = "wtrb-media-poc-registry";
export const pocAccount = "149706474776";
export const pocRegion = "eu-west-2";
export const pocDeveloperArn = `arn:aws:iam::${pocAccount}:user/WtRBPOCDeveloper`;

export function isPocTemporaryCredential(value: { sessionToken?: string; expiration?: Date }) {
  return !!value.sessionToken && value.expiration instanceof Date && value.expiration.getTime() > Date.now() + 60_000;
}
export function isPocRoleIdentity(roleArn: string, account?: string, arn?: string) {
  return account === pocAccount && typeof arn === "string" &&
    arn.startsWith(`arn:aws:sts::${pocAccount}:assumed-role/${roleArn.split("/").pop()}/`) &&
    /^[a-zA-Z0-9_+=,.@-]+$/.test(arn.split("/").pop() ?? "");
}

/** Deliberately unavailable in builds, previews and production. No credential-chain fallback. */
export function studioS3Config(env: Readonly<Record<string, string | undefined>> = process.env) {
  if (env.STUDIO_S3_POC !== "1") return null;
  if (env.NODE_ENV !== "development" || env.STUDIO_LOCAL_DEV !== "1" || env.VERCEL ||
      env.STUDIO_ORIGIN !== "http://localhost:3000" || env.STUDIO_S3_BUCKET !== pocBucket ||
      env.STUDIO_S3_REGION !== pocRegion || env.STUDIO_S3_TABLE !== pocTable ||
      env.AWS_ACCESS_KEY_ID || env.AWS_SECRET_ACCESS_KEY || env.AWS_SESSION_TOKEN ||
      Object.entries(env).some(([key, value]) => key.startsWith("AWS_ENDPOINT_URL") && value)) {
    throw new Error("S3 POC isolation configuration is invalid");
  }
  const loginProfile = env.STUDIO_S3_LOGIN_PROFILE;
  const ssoProfile = env.STUDIO_S3_SSO_PROFILE;
  // Explicit choice only. Never try another provider when login/SSO fails.
  if (loginProfile && ssoProfile) throw new Error("Choose exactly one S3 credential source");
  const credentialSource = loginProfile ? "login" : "sso";
  const profile = loginProfile || ssoProfile;
  if (!profile || !/^[a-zA-Z0-9_-]{1,80}$/.test(profile)) throw new Error("S3 POC requires an explicit temporary login or SSO profile");
  const identities = ["UPLOAD", "VERIFY", "REGISTRY"].map(role => {
    const arn = env[`STUDIO_S3_${role}_ROLE_ARN`];
    if (!arn || !new RegExp(`^arn:aws:iam::${pocAccount}:role/[a-zA-Z0-9_-]{1,64}$`).test(arn)) {
      throw new Error("S3 POC requires explicit temporary role profiles");
    }
    return { profile, arn };
  });
  if (new Set(identities.map(i => i.arn)).size !== 3) throw new Error("S3 POC roles must be separate");
  return { bucket: pocBucket, table: pocTable, region: pocRegion, credentialSource, identities };
}
