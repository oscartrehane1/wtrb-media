import "server-only";
import { fromLoginCredentials, fromSSO, fromTemporaryCredentials } from "@aws-sdk/credential-providers";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { studioS3Config, isPocTemporaryCredential, isPocRoleIdentity, pocAccount, pocDeveloperArn } from "./studio-s3-config";
import { s3Media } from "./studio-s3";

let cached: { key: string; expires: number; service: Promise<ReturnType<typeof s3Media>> } | undefined;
export async function studioS3() {
  const config = studioS3Config();
  if (!config) throw new Error("S3 POC is not enabled");
  const key = JSON.stringify(config);
  if (cached?.key === key && cached.expires > Date.now()) return cached.service;
  const service = connect(config);
  cached = { key, expires: Date.now() + 30_000, service };
  try { return await service; } catch (error) { if (cached?.service === service) cached = undefined; throw error; }
}
async function connect(config: NonNullable<ReturnType<typeof studioS3Config>>) {
  const login = config.credentialSource === "login" ? fromLoginCredentials({ profile: config.identities[0].profile }) : null;
  const checkedLogin = async () => {
    if (!login) throw new Error("Console login is not selected");
    const value = await login();
    if (!isPocTemporaryCredential(value)) throw new Error("Temporary browser-login credentials required");
    // Verify the source on every refresh too: selecting root/broader sessions is not permitted.
    const sts = new STSClient({ region: config.region, credentials: value, maxAttempts: 1 });
    const who = await sts.send(new GetCallerIdentityCommand({}), { abortSignal: AbortSignal.timeout(5000) });
    if (who.Account !== pocAccount || who.Arn !== pocDeveloperArn) throw new Error("Unexpected browser-login identity");
    return value;
  };
  const credentials = await Promise.all(config.identities.map(async identity => {
    const source = fromTemporaryCredentials({ masterCredentials: login ? checkedLogin : fromSSO({ profile: identity.profile }),
      params: { RoleArn: identity.arn, RoleSessionName: "wtrb-studio-poc", DurationSeconds: 900 },
      clientConfig: { region: config.region, maxAttempts: 1 } });
    let current: Awaited<ReturnType<typeof source>> | undefined;
    const temporary = async () => {
      const value = current?.expiration && current.expiration.getTime() > Date.now() + 90_000 ? current : await source();
      if (!isPocTemporaryCredential(value)) throw new Error("Temporary role credentials required");
      current = value;
      return value;
    };
    const sts = new STSClient({ region: config.region, credentials: temporary, maxAttempts: 1 });
    const who = await sts.send(new GetCallerIdentityCommand({}), { abortSignal: AbortSignal.timeout(5000) });
    if (!isPocRoleIdentity(identity.arn, who.Account, who.Arn)) throw new Error("Unexpected AWS role identity");
    return temporary;
  }));
  const settings = { region: config.region, maxAttempts: 1,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 15_000 } };
  return s3Media({ upload: new S3Client({ ...settings, credentials: credentials[0] }),
    verify: new S3Client({ ...settings, credentials: credentials[1] }),
    registry: DynamoDBDocumentClient.from(new DynamoDBClient({ ...settings, credentials: credentials[2] })) });
}
