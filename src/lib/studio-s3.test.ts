import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { S3Client } from "@aws-sdk/client-s3";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { s3Media, S3Conflict } from "./studio-s3.ts";
import { studioS3Config, pocBucket, pocTable, isPocTemporaryCredential, isPocRoleIdentity } from "./studio-s3-config.ts";

const env = { NODE_ENV: "development", STUDIO_LOCAL_DEV: "1", STUDIO_ORIGIN: "http://localhost:3000",
  STUDIO_S3_POC: "1", STUDIO_S3_BUCKET: pocBucket, STUDIO_S3_REGION: "eu-west-2", STUDIO_S3_TABLE: pocTable,
  STUDIO_S3_SSO_PROFILE: "wtrb-poc", STUDIO_S3_UPLOAD_ROLE_ARN: "arn:aws:iam::149706474776:role/WtRBPOCUploadRole",
  STUDIO_S3_VERIFY_ROLE_ARN: "arn:aws:iam::149706474776:role/WtRBPOCVerifyRole", STUDIO_S3_REGISTRY_ROLE_ARN: "arn:aws:iam::149706474776:role/WtRBPOCRegistryRole" };
test("S3 opt-in fails closed outside exact local POC and rejects ambient/static credentials", () => {
  assert.equal(studioS3Config({}), null);
  assert.equal(studioS3Config(env)?.bucket, pocBucket);
  for (const change of [{ NODE_ENV: "production" }, { VERCEL: "1" }, { STUDIO_S3_BUCKET: "production" },
    { STUDIO_S3_TABLE: "production" }, { STUDIO_S3_REGION: "us-east-1" }, { AWS_ACCESS_KEY_ID: "key" },
    { AWS_ENDPOINT_URL_S3: "http://localhost" }, { STUDIO_S3_VERIFY_ROLE_ARN: env.STUDIO_S3_UPLOAD_ROLE_ARN },
    { STUDIO_S3_SSO_PROFILE: "" }, { STUDIO_S3_UPLOAD_ROLE_ARN: "arn:aws:iam::149706474776:root" },
    { STUDIO_S3_UPLOAD_ROLE_ARN: "arn:aws:iam::000000000000:role/Other" }]) assert.throws(() => studioS3Config({ ...env, ...change }));
});
test("temporary identity verification rejects root, other accounts, other roles and expired credentials", () => {
  const role = env.STUDIO_S3_UPLOAD_ROLE_ARN;
  assert.equal(isPocTemporaryCredential({ sessionToken: "temporary", expiration: new Date(Date.now() + 900_000) }), true);
  assert.equal(isPocTemporaryCredential({ expiration: new Date(Date.now() + 900_000) }), false);
  assert.equal(isPocTemporaryCredential({ sessionToken: "temporary", expiration: new Date(0) }), false);
  assert.equal(isPocRoleIdentity(role, "149706474776", "arn:aws:sts::149706474776:assumed-role/WtRBPOCUploadRole/test"), true);
  for (const arn of ["arn:aws:iam::149706474776:root", "arn:aws:sts::149706474776:assumed-role/Other/test", "arn:aws:sts::000000000000:assumed-role/WtRBPOCUploadRole/test"]) assert.equal(isPocRoleIdentity(role, "149706474776", arn), false);
});
test("browser-login configuration is explicit, isolated and never falls back to SSO", () => {
  const login = { ...env, STUDIO_S3_SSO_PROFILE: "", STUDIO_S3_LOGIN_PROFILE: "wtrb-poc" };
  assert.equal(studioS3Config(login)?.credentialSource, "login");
  assert.equal(studioS3Config(login)?.identities[0].profile, "wtrb-poc");
  assert.equal(studioS3Config(env)?.credentialSource, "sso");
  assert.throws(() => studioS3Config({ ...env, STUDIO_S3_LOGIN_PROFILE: "wtrb-poc" }));
  assert.throws(() => studioS3Config({ ...login, STUDIO_S3_LOGIN_PROFILE: "../default" }));
  assert.throws(() => studioS3Config({ ...login, NODE_ENV: "production" }));
  assert.equal(studioS3Config({ ...login, STUDIO_S3_POC: "0" }), null);
});

function fixture() {
  type Row = Record<string, unknown>;
  const rows = new Map<string, Row>(), calls: { name: string; input: Row }[] = [];
  let completed = false, loseCompleteResponse = false, mismatch = false, missingVersion = false, badSignature = false, failRegistry = false;
  const digest = createHash("sha256").update("disposable jpeg").digest("base64");
  const composite = createHash("sha256").update(Buffer.from(digest, "base64")).digest("base64") + "-1";
  let id = "", parts = [{ PartNumber: 1, Size: 20, ETag: '"part"', ChecksumSHA256: digest }];
  const send = async (command: { constructor: { name: string }; input: object }): Promise<Row> => {
    const name = command.constructor.name, input = command.input as Row;
    calls.push({ name, input });
    const key = input.Key as Row | undefined;
    const rowKey = (value: Row) => value.PK + "/" + value.SK;
    if (name === "GetCommand") return { Item: structuredClone(rows.get(rowKey(key!))) };
    if (name === "QueryCommand") return { Items: [...rows.values()].filter(r => r.PK === "STUDIO#S3POC#ASSETS") };
    if (name === "PutCommand") {
      const row = input.Item as Row;
      if (failRegistry && row.PK === "STUDIO#S3POC#ASSETS") throw Error("DynamoDB unavailable");
      if (rows.has(rowKey(row))) throw Error("Conditional conflict");
      rows.set(rowKey(row), structuredClone(row)); return {};
    }
    if (name === "UpdateCommand") {
      const row = rows.get(rowKey(key!))!;
      const values = input.ExpressionAttributeValues as Row;
      if (String(input.ConditionExpression).includes("revision") && row.revision !== values[":revision"]) throw Error("Stale revision");
      if (String(input.ConditionExpression).includes("lease <") && row.phase !== "uploading" && !(row.phase === "verifying" && Number(row.lease) < Number(values[":now"]))) throw Error("Locked");
      if (String(input.ConditionExpression) === "phase = :old" && row.phase !== values[":old"]) throw Error("Stale phase");
      for (const [field, value] of [["uploadId", ":u"], ["phase", ":p"], ["lease", ":lease"], ["expectedChecksum", ":checksum"], ["displayName", ":name"], ["revision", ":next"], ["width", ":w"], ["height", ":h"]]) {
        if (Object.hasOwn(values, value)) row[field] = values[value];
      }
      return {};
    }
    if (name === "CreateMultipartUploadCommand") { id = (input.Metadata as Row)["studio-asset-id"] as string; return { UploadId: "opaque-upload-id" }; }
    if (name === "ListPartsCommand") return { Parts: parts };
    if (name === "CompleteMultipartUploadCommand") {
      completed = true;
      if (loseCompleteResponse) { loseCompleteResponse = false; throw Error("Connection lost after S3 committed"); }
      return { VersionId: missingVersion ? undefined : "version-1" };
    }
    if (name === "HeadObjectCommand") {
      if (!completed) throw Object.assign(Error("Not found"), { $metadata: { httpStatusCode: 404 } });
      return { VersionId: missingVersion ? "null" : "version-1", ContentLength: mismatch ? 99 : 20, ContentType: "image/jpeg",
        ServerSideEncryption: "AES256", ObjectLockMode: "GOVERNANCE", ObjectLockRetainUntilDate: new Date(Date.now() + 86_400_000),
        Metadata: { "studio-asset-id": id }, ETag: '"etag"', ChecksumSHA256: composite, ChecksumType: "COMPOSITE" };
    }
    if (name === "GetObjectCommand") return { ContentRange: "bytes 0-19/20", ContentLength: 20,
      Body: { transformToByteArray: async () => badSignature ? Buffer.from("not a JPEG") : Buffer.from("ffd8ff" + "00".repeat(17), "hex") } };
    throw Error("Unexpected command " + name);
  };
  const client = { send };
  const media = s3Media({ upload: client as unknown as S3Client, verify: client as unknown as S3Client,
    registry: client as unknown as DynamoDBDocumentClient, sign: async command => { calls.push({ name: "sign", input: command.input as unknown as Row }); return "https://example.invalid/part"; } });
  return { media, rows, calls, digest, setParts: (value: typeof parts) => { parts = value; }, mismatch: () => { mismatch = true; },
    lose: () => { loseCompleteResponse = true; }, noVersion: () => { missingVersion = true; }, badSignature: () => { badSignature = true; },
    failRegistry: () => { failRegistry = true; }, recoverRegistry: () => { failRegistry = false; },
    expireLease: () => { for (const row of rows.values()) if (row.lease) row.lease = 0; } };
}

test("multipart admission, registry, reusable ID, rename CAS and exact-version preview", async () => {
  const f = fixture(), session = await f.media.start("sample.jpg", 20, "image/jpeg");
  assert.match(session.id, /^[a-f0-9-]+\/sample.jpg$/);
  assert.deepEqual((await f.media.status(session.id)).parts, [{ number: 1, checksum: f.digest, size: 20 }]);
  await f.media.signPart(session.id, 1, f.digest);
  await assert.rejects(f.media.signPart(session.id, 2, f.digest));
  await assert.rejects(f.media.signPart(session.id, 1, "bad"));
  await f.media.complete(session.id);
  const record = (await f.media.asset(session.id))!;
  assert.equal(record.versionId, "version-1");
  assert.equal(record.checksumType, "COMPOSITE");
  assert.equal((await f.media.list()).length, 1);
  await f.media.read(record, "bytes=0-9");
  assert.equal(f.calls.at(-1)?.input.VersionId, "version-1");
  assert.equal(f.calls.at(-1)?.input.Range, "bytes=0-9");
  await f.media.rename(session.id, { displayName: "Coast" }, record.revision);
  await assert.rejects(f.media.rename(session.id, { displayName: "Stale" }, record.revision));
  const renamed = (await f.media.asset(session.id))!;
  assert.equal(renamed.filename, "sample.jpg"); assert.equal(renamed.displayName, "Coast"); assert.equal(renamed.versionId, record.versionId);
  const writes = f.calls.filter(c => c.name === "CompleteMultipartUploadCommand").length;
  await f.media.complete(session.id);
  assert.equal(f.calls.filter(c => c.name === "CompleteMultipartUploadCommand").length, writes);
  assert.ok(f.calls.every(c => !c.input.Bucket || c.input.Bucket === pocBucket));
  assert.ok(f.calls.every(c => !c.input.TableName || c.input.TableName === pocTable));
});
test("interrupted completion recovers S3 committed version; lock blocks concurrent retry", async () => {
  const f = fixture(), s = await f.media.start("sample.jpg", 20, "image/jpeg");
  f.lose(); await assert.rejects(f.media.complete(s.id));
  assert.equal(await f.media.asset(s.id), null);
  await assert.rejects(f.media.complete(s.id), S3Conflict);
  f.expireLease(); await f.media.complete(s.id);
  assert.equal((await f.media.asset(s.id))?.versionId, "version-1");
  assert.equal(f.calls.filter(c => c.name === "CompleteMultipartUploadCommand").length, 1);
});
test("registry outage after immutable version checkpoint recovers without a second upload", async () => {
  const f = fixture(), s = await f.media.start("sample.jpg", 20, "image/jpeg");
  f.failRegistry(); await assert.rejects(f.media.complete(s.id));
  assert.equal(await f.media.asset(s.id), null);
  f.recoverRegistry(); f.expireLease(); await f.media.complete(s.id);
  assert.equal((await f.media.list()).length, 1);
});
test("incomplete multipart remains resumable; invalid size, signature and unversioned objects never enter library", async () => {
  const f = fixture(), s = await f.media.start("sample.jpg", 20, "image/jpeg");
  f.setParts([]); await assert.rejects(f.media.complete(s.id));
  assert.equal((await f.media.status(s.id)).phase, "uploading");
  for (const change of ["mismatch", "noVersion", "badSignature"] as const) {
    const broken = fixture(), upload = await broken.media.start("sample.jpg", 20, "image/jpeg");
    broken[change](); await assert.rejects(broken.media.complete(upload.id));
    assert.equal((await broken.media.list()).length, 0);
  }
  await assert.rejects(f.media.start("../escape.jpg", 20, "image/jpeg"));
  await assert.rejects(f.media.start("sample.jpg", 51 * 1024 ** 2, "image/jpeg"));
  await assert.rejects(f.media.start("sample.mp4", 21 * 1024 ** 3, "video/mp4"));
  await assert.rejects(f.media.start("sample.jpg", 20, "video/mp4"));
});
test("missing/foreign registry entries and expired upload sessions fail closed", async () => {
  const f = fixture(), s = await f.media.start("sample.jpg", 20, "image/jpeg");
  for (const row of f.rows.values()) row.expires = 0;
  await assert.rejects(f.media.status(s.id));
  f.rows.set("STUDIO#S3POC#ASSETS/" + s.id, { PK: "STUDIO#S3POC#ASSETS", SK: s.id, id: s.id, bucket: "production", provider: "s3-poc" });
  await assert.rejects(f.media.asset(s.id));
  await assert.rejects(f.media.asset("../../secret"));
});
