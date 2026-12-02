import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const origin = "https://wtrb-media-staging.oscartrehane.workers.dev",
  manifest = JSON.parse(
    await readFile(
      new URL("../migration/media-manifest.json", import.meta.url),
      "utf8",
    ),
  ),
  report = {
    origin,
    observedAt: new Date().toISOString(),
    pages: [],
    media: [],
    restrictions: [],
  };
for (const path of [
  "/",
  "/services",
  "/work",
  "/work/oslo-before-the-winter",
  "/work/dear-evan-hansen-2026",
  "/privacy",
  "/robots.txt",
  "/sitemap.xml",
  "/opengraph-image",
  "/studio",
]) {
  const r = await fetch(origin + path);
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get("x-robots-tag") ?? "", /noindex/, path);
  await r.body?.cancel();
  report.pages.push({ path, status: r.status, noindex: true });
}
for (const asset of manifest.assets.filter((a) => a.available)) {
  const head = await fetch(origin + asset.route, { method: "HEAD" });
  assert.equal(head.status, 200, asset.route);
  assert.equal(head.headers.get("content-type"), asset.mime);
  const size = Number(head.headers.get("content-length"));
  assert.ok(size > 0);
  assert.ok(head.headers.get("etag"));
  const first = await fetch(origin + asset.route, {
    headers: { Range: "bytes=0-63" },
  });
  assert.equal(first.status, 206);
  assert.equal((await first.arrayBuffer()).byteLength, 64);
  const suffix = await fetch(origin + asset.route, {
    headers: { Range: "bytes=-32" },
  });
  assert.equal(suffix.status, 206);
  assert.equal((await suffix.arrayBuffer()).byteLength, 32);
  const invalid = await fetch(origin + asset.route, {
    headers: { Range: `bytes=${size + 1}-` },
  });
  assert.equal(invalid.status, 416);
  await invalid.body?.cancel();
  report.media.push({
    path: asset.route,
    key: asset.destination,
    mime: asset.mime,
    sizeBytes: size,
    etag: head.headers.get("etag"),
    head: 200,
    range: 206,
    suffix: 206,
    invalidRange: 416,
  });
}
for (const path of [
  "/api/portfolio/dear-evan-hansen-2026/full-show.mp4",
  "/api/portfolio/dear-evan-hansen-2026/horizontal-01.mp4",
  "/api/portfolio/oslo-2026/vertical-001.mp4",
  "/api/project-media/dear-evan-hansen-2026/vertical-01.mp4",
  "/studio/media/preview/00000000-0000-4000-8000-000000000000/private.mp4",
]) {
  const r = await fetch(origin + path);
  assert.ok([401, 404].includes(r.status), path + " " + r.status);
  report.restrictions.push({ path, status: r.status });
  await r.body?.cancel();
}
await mkdir(new URL("../test-results/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../test-results/deployed.json", import.meta.url),
  JSON.stringify(report, null, 2) + "\n",
);
console.log(JSON.stringify(report, null, 2));
