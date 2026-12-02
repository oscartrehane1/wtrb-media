import { test } from "node:test";
import assert from "node:assert/strict";
import { streamObject, parsePublication } from "../worker/media.ts";
import { readBody, HttpError } from "../worker/env.ts";
import type { R2Bucket } from "@cloudflare/workers-types";
const bytes = new TextEncoder().encode("0123456789");
function bucket() {
  return {
    head: async () => ({
      size: 10,
      etag: "v1",
      httpEtag: '"v1"',
      httpMetadata: { contentType: "video/mp4" },
    }),
    get: async (
      _key: string,
      options: { range?: { offset: number; length: number } },
    ) => ({
      body: new Blob([
        options.range
          ? bytes.slice(
              options.range.offset,
              options.range.offset + options.range.length,
            )
          : bytes,
      ]).stream(),
    }),
  } as unknown as R2Bucket;
}
const request = (headers: HeadersInit = {}, method = "GET") =>
  new Request("https://example.test/film", { headers, method });
test("GET streams exact bytes with MIME, size and ETag", async () => {
  const r = await streamObject(request(), bucket(), "film", "video/mp4");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-length"), "10");
  assert.equal(r.headers.get("etag"), '"v1"');
  assert.equal(await r.text(), "0123456789");
});
test("ranges, suffixes, invalid and If-Range semantics", async () => {
  for (const [range, text, code] of [
    ["bytes=2-5", "2345", 206],
    ["bytes=-3", "789", 206],
    ["bytes=8-", "89", 206],
    ["bytes=99-", "", 416],
    ["bytes=0-1,4-5", "", 416],
    ["bytes=-0", "", 416],
  ] as const) {
    const r = await streamObject(
      request({ Range: range }),
      bucket(),
      "film",
      "video/mp4",
    );
    assert.equal(r.status, code);
    assert.equal(await r.text(), text);
  }
  const r = await streamObject(
    request({ Range: "bytes=2-5", "If-Range": '"old"' }),
    bucket(),
    "film",
    "video/mp4",
  );
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "0123456789");
});
test("HEAD, 304 and content-type mismatch", async () => {
  const head = await streamObject(
    request({}, "HEAD"),
    bucket(),
    "film",
    "video/mp4",
  );
  assert.equal(await head.text(), "");
  assert.equal(head.headers.get("content-length"), "10");
  assert.equal(
    (
      await streamObject(
        request({ "If-None-Match": '"v1"' }),
        bucket(),
        "film",
        "video/mp4",
      )
    ).status,
    304,
  );
  await assert.rejects(
    () => streamObject(request(), bucket(), "film", "image/jpeg"),
    (e: unknown) => e instanceof HttpError && e.status === 415,
  );
});
test("publication schema cannot expose arbitrary Studio/client keys", () => {
  const p = {
    version: 1,
    projects: {},
    assets: {
      "/api/media/film.mp4": {
        enabled: true,
        bucket: "private",
        key: "studio-assets/secret/film.mp4",
        mime: "video/mp4",
      },
    },
  };
  assert.throws(() => parsePublication(p));
  p.assets["/api/media/film.mp4"].key = "projects/../restricted/full.mp4";
  assert.throws(() => parsePublication(p));
});
test("oversized chunked body is cancelled at 16 KB", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(c) {
      c.enqueue(new Uint8Array(16385));
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(() =>
    readBody(
      new Request("https://example.test", {
        method: "POST",
        body,
        duplex: "half",
      } as RequestInit),
      16384,
    ),
  );
  assert.ok(cancelled);
});
