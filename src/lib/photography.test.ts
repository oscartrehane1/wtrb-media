import test from "node:test";
import assert from "node:assert/strict";
import { photographyFilenames } from "../content/photography.ts";
import { streamApprovedThumbnail } from "./private-thumbnail.ts";

test("photography publishes exactly the three owner-approved filenames", () => {
  assert.deepEqual(photographyFilenames, ["craghoppers-1.jpg", "clothing-brand-1.jpg", "arboriculture-comp-1.jpg"]);
  for (const name of ["../project.json", "private.jpg", "work-01.jpg", "craghoppers-1.svg"]) assert.equal(photographyFilenames.includes(name), false);
});
test("photography permits bounded originals without changing other thumbnail limits", async () => {
  const store = { metadata: async () => ({ size: 14 * 1024 * 1024, contentType: "image/jpeg", etag: "approved" }), read: async () => ({ stream: new Response("jpeg").body }) };
  const request = new Request("https://example.test/image", { method: "HEAD" });
  assert.equal((await streamApprovedThumbnail(request, "image.jpg", store)).status, 413);
  const accepted = await streamApprovedThumbnail(request, "image.jpg", store, 16 * 1024 * 1024);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers.get("content-type"), "image/jpeg");
  assert.equal(accepted.headers.get("cache-control"), "no-store");
  assert.equal((await streamApprovedThumbnail(request, "image.jpg", { ...store, metadata: async () => ({ size: 17 * 1024 * 1024, contentType: "image/jpeg", etag: "large" }) }, 16 * 1024 * 1024)).status, 413);
  assert.equal((await streamApprovedThumbnail(request, "image.jpg", { ...store, metadata: async () => ({ size: 10, contentType: "image/svg+xml", etag: "unsafe" }) }, 16 * 1024 * 1024)).status, 415);
});

test("curated photography preserves native dimensions and independent-work attribution", async () => {
  const { photographyItems } = await import("../content/photography.ts");
  assert.deepEqual(photographyItems.map(item => [item.width, item.height]), [[3448,4592],[4592,3448],[2584,4592]]);
  assert.deepEqual(photographyItems.map(item => Boolean(item.independent)), [true,true,false]);
  for (const item of photographyItems) {
    assert.ok(item.alt.length > 30);
    assert.ok(photographyFilenames.includes(item.src!.split("/").pop()!));
  }
  assert.match(photographyItems[1].description!, /not commissioned or endorsed/);
});
