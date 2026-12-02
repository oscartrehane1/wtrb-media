import { cloudflareRead } from "./cloudflare-api.mjs";
import { writeFile } from "node:fs/promises";
const buckets = [
    "wtrb-media-public-production",
    "wtrb-media-private-production",
  ],
  report = { observedAt: new Date().toISOString(), buckets: [] };
for (const bucket of buckets) {
  const objects = [];
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({
      per_page: "1000",
      ...(cursor ? { cursor } : {}),
    });
    const body = await cloudflareRead(
      `/accounts/06fa0fda0a238d03eb3547cf48e3f45a/r2/buckets/${bucket}/objects?${q}`,
    );
    const entries = Array.isArray(body.result)
      ? body.result
      : body.result?.objects;
    if (!Array.isArray(entries)) throw Error("Unknown inventory response");
    objects.push(...entries);
    cursor = body.result_info?.cursor ?? body.result?.cursor ?? "";
    if (!cursor) break;
    if (page === 9) throw Error("Inventory exceeds budget");
  }
  report.buckets.push({
    bucket,
    objects,
    totalBytes: objects.reduce((n, o) => n + o.size, 0),
  });
}
await writeFile(
  "cloudflare/migration/r2-inventory.private.json",
  JSON.stringify(report, null, 2) + "\n",
  { mode: 0o600 },
);
console.log(
  JSON.stringify(
    report.buckets.map((b) => ({
      bucket: b.bucket,
      objects: b.objects.length,
      bytes: b.totalBytes,
    })),
    null,
    2,
  ),
);
