import { randomUUID, createHash } from "node:crypto";
import { CreateMultipartUploadCommand, UploadPartCommand, ListPartsCommand, CompleteMultipartUploadCommand,
  HeadObjectCommand, GetObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { GetCommand, PutCommand, QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { parseStudioAsset, validDisplayMetadata, type AssetDisplayMetadata } from "./studio-assets.ts";
import { pocBucket, pocTable } from "./studio-s3-config.ts";
import type { AssetIdentity } from "./studio-asset-registry.ts";

export const s3PartBytes = 32 * 1024 ** 2;
const library = "STUDIO#S3POC#ASSETS", uploads = "STUDIO#S3POC#UPLOADS";
type Binary = { provider: "s3-poc"; bucket: typeof pocBucket; key: string; versionId: string; size: number;
  contentType: string; etag: string; checksum: string; checksumType: "COMPOSITE"; verifiedAt: string };
export type RegisteredAsset = Binary & AssetIdentity & {
  width?: number; height?: number; dimensionsSource?: "browser-unverified" };
type Session = { id: string; key: string; size: number; mime: string; filename: string; uploadId?: string;
  phase: "initiating" | "uploading" | "verifying" | "complete"; expires: number; lease?: number; expectedChecksum?: string };
type Dependencies = { upload: S3Client; verify: S3Client; registry: DynamoDBDocumentClient;
  sign?: (command: UploadPartCommand) => Promise<string> };
export class S3Conflict extends Error {}

/** SDK clients are injected: tests never contact AWS. No public approval or publication operation exists. */
export function s3Media(deps: Dependencies) {
  const get = async <T>(PK: string, SK: string): Promise<T | null> => {
    const result = await deps.registry.send(new GetCommand({ TableName: pocTable, Key: { PK, SK }, ConsistentRead: true }));
    return (result.Item as T | undefined) ?? null;
  };
  const conditionalPut = async (PK: string, SK: string, value: object) => {
    await deps.registry.send(new PutCommand({ TableName: pocTable, Item: { PK, SK, ...value }, ConditionExpression: "attribute_not_exists(PK)" }));
  };
  const asset = async (id: string) => {
    const parsed = parseStudioAsset(id);
    if (!parsed) throw new Error("Invalid asset ID");
    const record = await get<RegisteredAsset>(library, id);
    if (record && (record.provider !== "s3-poc" || record.bucket !== pocBucket ||
      record.id !== id || record.key !== "assets/" + id || !record.versionId || record.versionId === "null" ||
      !Number.isSafeInteger(record.size) || record.size < 1 || record.size > parsed.maxBytes || record.contentType !== parsed.mime ||
      !record.checksum || record.checksumType !== "COMPOSITE")) throw new Error("Invalid asset registry");
    return record;
  };
  const session = async (id: string) => {
    if (!parseStudioAsset(id)) throw new Error("Invalid upload ID");
    const value = await get<Session>(uploads, id);
    if (!value || value.id !== id || value.key !== "assets/" + id || value.expires <= Date.now()) throw new Error("Upload session unavailable or expired");
    return value;
  };
  const parts = async (s: Session) => {
    const result = await deps.upload.send(new ListPartsCommand({ Bucket: pocBucket, Key: s.key, UploadId: s.uploadId, MaxParts: 1000 }));
    if (result.IsTruncated) throw new Error("Upload part budget exceeded");
    return result.Parts ?? [];
  };
  return {
    asset,
    async list() {
      const records: RegisteredAsset[] = [];
      let cursor: Record<string, unknown> | undefined;
      for (let page = 0; page < 4; page++) {
        const result = await deps.registry.send(new QueryCommand({ TableName: pocTable, KeyConditionExpression: "PK = :pk",
          ExpressionAttributeValues: { ":pk": library }, ConsistentRead: true, Limit: 50, ExclusiveStartKey: cursor }));
        for (const value of result.Items ?? []) {
          const record = await asset(value.id);
          if (record) records.push(record);
        }
        cursor = result.LastEvaluatedKey;
        if (!cursor) return records;
      }
      throw new Error("S3 media listing exceeds the POC budget (200 assets)");
    },
    async start(filename: string, size: number, mime: string) {
      const id = randomUUID() + "/" + filename;
      const parsed = parseStudioAsset(id);
      if (!parsed || parsed.mime !== mime || !Number.isSafeInteger(size) || size < 1 || size > parsed.maxBytes) throw new Error("Unsupported file");
      const s: Session = { id, key: "assets/" + id, filename, size, mime, phase: "initiating", expires: Date.now() + 24 * 60 * 60_000 };
      await conditionalPut(uploads, id, s);
      const result = await deps.upload.send(new CreateMultipartUploadCommand({ Bucket: pocBucket, Key: s.key,
        ContentType: mime, ChecksumAlgorithm: "SHA256", ChecksumType: "COMPOSITE", ServerSideEncryption: "AES256", Metadata: { "studio-asset-id": id } }));
      if (!result.UploadId) throw new Error("Multipart initiation failed");
      await deps.registry.send(new UpdateCommand({ TableName: pocTable, Key: { PK: uploads, SK: id },
        UpdateExpression: "SET uploadId = :u, phase = :p", ConditionExpression: "phase = :old",
        ExpressionAttributeValues: { ":u": result.UploadId, ":p": "uploading", ":old": "initiating" } }));
      return { id, partBytes: s3PartBytes, size, parts: [] as number[], complete: false };
    },
    async status(id: string) {
      const saved = await asset(id);
      if (saved) return { id, size: saved.size, mime: saved.contentType, partBytes: s3PartBytes, complete: true, parts: [] };
      const s = await session(id);
      return { id, size: s.size, mime: s.mime, partBytes: s3PartBytes, phase: s.phase, complete: !!saved,
        parts: saved || s.phase !== "uploading" ? [] : (await parts(s)).map(p => ({ number: p.PartNumber, checksum: p.ChecksumSHA256, size: p.Size })) };
    },
    async signPart(id: string, partNumber: number, checksum: string) {
      const s = await session(id);
      const count = Math.ceil(s.size / s3PartBytes);
      if (s.phase !== "uploading" || !s.uploadId || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > count ||
        !/^[A-Za-z0-9+/]{43}=$/.test(checksum)) throw new Error("Invalid upload part");
      const command = new UploadPartCommand({ Bucket: pocBucket, Key: s.key, UploadId: s.uploadId, PartNumber: partNumber,
        ContentLength: Math.min(s3PartBytes, s.size - (partNumber - 1) * s3PartBytes), ChecksumSHA256: checksum });
      return { url: await (deps.sign ? deps.sign(command) : getSignedUrl(deps.upload, command, { expiresIn: 300 })), checksum };
    },
    async complete(id: string) {
      const existing = await asset(id);
      if (existing) return { id, complete: true };
      const s = await session(id);
      if (!s.uploadId) throw new Error("Upload initiation did not finish; start a new upload");
      if (s.phase === "uploading") {
        const uploaded = await parts(s);
        if (uploaded.length !== Math.ceil(s.size / s3PartBytes) || uploaded.some((p, i) => p.PartNumber !== i + 1 || !p.ETag ||
          !p.ChecksumSHA256 || p.Size !== Math.min(s3PartBytes, s.size - i * s3PartBytes))) throw new Error("Upload is incomplete or invalid");
        s.expectedChecksum = createHash("sha256").update(Buffer.concat(uploaded.map(p => Buffer.from(p.ChecksumSHA256!, "base64")))).digest("base64") + "-" + uploaded.length;
      }
      if (!s.expectedChecksum) throw new Error("Verification checkpoint missing");
      // Lease allows recovery after process death. An expired worker cannot commit a different version.
      try {
        await deps.registry.send(new UpdateCommand({ TableName: pocTable, Key: { PK: uploads, SK: id },
          UpdateExpression: "SET phase = :p, lease = :lease, expectedChecksum = :checksum",
          ConditionExpression: "phase = :uploading OR (phase = :p AND lease < :now)",
          ExpressionAttributeValues: { ":p": "verifying", ":uploading": "uploading", ":lease": Date.now() + 60_000, ":now": Date.now(), ":checksum": s.expectedChecksum } }));
      } catch { throw new S3Conflict("Completion in progress. Retry in a minute."); }
      // Recover a lost completion response by inspecting only this server-generated key.
      let versionId: string | undefined;
      try { versionId = (await deps.verify.send(new HeadObjectCommand({ Bucket: pocBucket, Key: s.key }))).VersionId; }
      catch (error) { if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 404) throw error; }
      if (!versionId) {
        const uploaded = await parts(s);
        if (uploaded.length !== Math.ceil(s.size / s3PartBytes) || uploaded.some((p, i) => p.PartNumber !== i + 1 || !p.ETag ||
          !p.ChecksumSHA256 || p.Size !== Math.min(s3PartBytes, s.size - i * s3PartBytes))) throw new Error("Upload is incomplete or invalid");
        const result = await deps.upload.send(new CompleteMultipartUploadCommand({ Bucket: pocBucket, Key: s.key,
          UploadId: s.uploadId, IfNoneMatch: "*", ChecksumType: "COMPOSITE",
          MultipartUpload: { Parts: uploaded.map(p => ({ PartNumber: p.PartNumber, ETag: p.ETag, ChecksumSHA256: p.ChecksumSHA256 })) } }));
        versionId = result.VersionId;
      }
      if (!versionId || versionId === "null") throw new Error("Versioning is required");
      const head = await deps.verify.send(new HeadObjectCommand({ Bucket: pocBucket, Key: s.key, VersionId: versionId, ChecksumMode: "ENABLED" }));
      if (head.VersionId !== versionId || head.ContentLength !== s.size || head.ContentType !== s.mime ||
        head.Metadata?.["studio-asset-id"] !== id || !head.ETag || head.ChecksumSHA256 !== s.expectedChecksum || head.ChecksumType !== "COMPOSITE" ||
        head.ServerSideEncryption !== "AES256" || head.ObjectLockMode !== "GOVERNANCE" ||
        !head.ObjectLockRetainUntilDate || head.ObjectLockRetainUntilDate.getTime() <= Date.now()) throw new Error("Authoritative verification failed");
      const prefix = await deps.verify.send(new GetObjectCommand({ Bucket: pocBucket, Key: s.key, VersionId: versionId, Range: "bytes=0-63" }));
      if (!prefix.ContentRange || (prefix.ContentLength ?? 65) > 64 || !prefix.Body) throw new Error("Bounded media inspection unavailable");
      const bytes = Buffer.from(await prefix.Body.transformToByteArray());
      const hex = bytes.toString("hex");
      const matches = s.mime === "image/jpeg" ? hex.startsWith("ffd8ff") : s.mime === "image/png" ? hex.startsWith("89504e470d0a1a0a") :
        s.mime === "image/webp" ? bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP" :
        s.mime === "video/mp4" ? bytes.subarray(4, 8).toString() === "ftyp" : hex.startsWith("1a45dfa3");
      if (!matches) throw new Error("File signature does not match the media type");
      const now = new Date().toISOString();
      const binary: Binary = { provider: "s3-poc", bucket: pocBucket, key: s.key, versionId, size: s.size, contentType: s.mime,
        etag: head.ETag, checksum: head.ChecksumSHA256, checksumType: "COMPOSITE", verifiedAt: now };
      const versionKey = "VERSION#" + versionId;
      const previous = await get<Binary>("ASSET#" + id, versionKey);
      if (previous && (previous.checksum !== binary.checksum || previous.key !== binary.key || previous.size !== binary.size)) throw new Error("Version conflict");
      if (!previous) await conditionalPut("ASSET#" + id, versionKey, binary);
      const record: RegisteredAsset = { ...binary, id, filename: s.filename, displayName: s.filename, revision: '"' + randomUUID() + '"', uploadedAt: now };
      try { await conditionalPut(library, id, record); }
      catch (error) { const saved = await asset(id); if (!saved || saved.versionId !== versionId) throw error; }
      // The registry is the commit point; session bookkeeping is recoverable and never exposes partial assets.
      await deps.registry.send(new UpdateCommand({ TableName: pocTable, Key: { PK: uploads, SK: id },
        UpdateExpression: "SET phase = :p", ExpressionAttributeValues: { ":p": "complete" } }));
      return { id, complete: true };
    },
    async rename(id: string, metadata: AssetDisplayMetadata, revision: string) {
      if (!validDisplayMetadata(metadata) || !await asset(id)) throw new Error("Invalid asset");
      await deps.registry.send(new UpdateCommand({ TableName: pocTable, Key: { PK: library, SK: id },
        UpdateExpression: "SET displayName = :name, revision = :next" + (metadata.width ? ", width = :w, height = :h, dimensionsSource = :source" : ""),
        ConditionExpression: "revision = :revision", ExpressionAttributeValues: { ":name": metadata.displayName,
          ":next": '"' + randomUUID() + '"', ":revision": revision,
          ...(metadata.width ? { ":w": metadata.width, ":h": metadata.height, ":source": "browser-unverified" } : {}) } }));
    },
    async read(record: RegisteredAsset, range?: string) {
      // Always request the registered version, never the current object at a mutable key.
      return deps.verify.send(new GetObjectCommand({ Bucket: pocBucket, Key: record.key, VersionId: record.versionId, Range: range }));
    },
  };
}
