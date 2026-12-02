import test from "node:test";
import assert from "node:assert/strict";
import { parseGallery, writeGallery, type Gallery } from "./studio-galleries.ts";
const id = "12345678-1234-4123-8123-123456789abc/coast.jpg";
const gallery: Gallery = { title: "Test coast", slug: "test-coast", description: "Fictional", status: "draft", cover: id, photos: [{ id, caption: "Coast", alt: "Waves beside a rocky shore" }] };
test("photography gallery supports Draft and Ready without video and validates captions, alt and references", () => {
  assert.ok(parseGallery(gallery));
  assert.ok(parseGallery({ ...gallery, status: "ready" }));
  for (const change of [{ status: "published" }, { slug: "../escape" }, { cover: id.replace("coast", "missing") }, { photos: [gallery.photos[0], gallery.photos[0]] }, { photos: [{ ...gallery.photos[0], id: id.replace(".jpg", ".mp4") }] }]) assert.equal(parseGallery({ ...gallery, ...change }), null);
  assert.equal(parseGallery({ ...gallery, status: "ready", photos: [{ ...gallery.photos[0], alt: "" }] }), null);
  assert.equal(parseGallery({ ...gallery, photos: [{ ...gallery.photos[0], caption: "x".repeat(401) }] }), null);
});
test("gallery save never overwrites new manifests and forwards revision conflicts", async () => {
  await writeGallery(gallery, "", async (path, body, conditions) => {
    assert.equal(path, "studio-galleries/test-coast.json"); assert.deepEqual(JSON.parse(body), gallery);
    assert.deepEqual(conditions, { allowOverwrite: false });
  });
  await assert.rejects(writeGallery(gallery, '"stale"', async (_, __, conditions) => {
    assert.deepEqual(conditions, { allowOverwrite: true, ifMatch: '"stale"' }); throw Error("revision conflict");
  }), /revision conflict/);
  await assert.rejects(writeGallery(gallery, "bad revision", async () => assert.fail("must not write")));
});
