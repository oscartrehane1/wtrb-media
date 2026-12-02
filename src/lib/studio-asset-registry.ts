/** Permanent logical identity, independent of the section/project using an asset. */
export type AssetIdentity = { id: string; filename: string; displayName: string; revision: string; uploadedAt: string };
/** Binary locators are server-only. Descriptive edits never update a binary version. */
export type AssetBinaryVersion =
  | { provider: "s3-poc"; bucket: string; key: string; versionId: string; checksum: string; checksumType: "COMPOSITE" }
  | { provider: "vercel-blob"; storeId: string; pathname: string; etag: string };
export type AssetRegistryRecord = AssetIdentity & { binary: AssetBinaryVersion; size: number; contentType: string };
