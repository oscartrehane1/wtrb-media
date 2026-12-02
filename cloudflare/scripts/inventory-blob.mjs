// Read-only inventory. Never print credentials or media URLs.
import { list } from "@vercel/blob";
import { writeFile } from "node:fs/promises";
if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) {
  process.stderr.write(
    "No authorised Blob credentials in this process. Inventory not performed.\n",
  );
  process.exit(2);
}
try {
  const objects = [];
  let cursor;
  for (let page = 0; page < 20; page++) {
    const r = await list({
      cursor,
      limit: 1000,
      abortSignal: AbortSignal.timeout(15000),
    });
    objects.push(
      ...r.blobs.map(({ pathname, size, etag, uploadedAt }) => ({
        pathname,
        size,
        etag,
        uploadedAt,
      })),
    );
    if (!r.hasMore) {
      await writeFile(
        "cloudflare/migration/blob-inventory.private.json",
        JSON.stringify(
          { observedAt: new Date().toISOString(), objects },
          null,
          2,
        ) + "\n",
        { mode: 0o600 },
      );
      process.stdout.write(
        `Inventoried ${objects.length} objects privately. No media bytes downloaded.\n`,
      );
      process.exit(0);
    }
    cursor = r.cursor;
  }
  throw Error("budget");
} catch {
  process.stderr.write(
    "Blob inventory could not be verified. No partial inventory exported.\n",
  );
  process.exit(1);
}
