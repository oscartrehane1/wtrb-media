import assert from "node:assert/strict";
import test from "node:test";
import { parseStudioAsset, uploadAsset, validAssetReferences } from "./studio-assets.ts";

const id = "12345678-1234-4123-8123-123456789abc/";
test("asset paths, file types and size constraints are strict", () => {
  assert.equal(parseStudioAsset(id + "coast.mp4")?.kind, "video");
  for (const name of ["../photo.jpg", id + "../photo.jpg", id + "photo.svg", id + "photo.jpg/extra"]) {
    assert.equal(parseStudioAsset(name), null);
  }
  const path = "studio-assets/" + id + "photo.jpg";
  assert.ok(uploadAsset(path, JSON.stringify({ size: 100, mime: "image/jpeg" }), false));
  assert.equal(uploadAsset(path, JSON.stringify({ size: 100, mime: "image/png" }), false), null);
  assert.equal(uploadAsset(path, JSON.stringify({ size: 51 * 1024 ** 2, mime: "image/jpeg" }), false), null);
  assert.equal(uploadAsset("projects/test/project.json", "{}", false), null);
  assert.equal(uploadAsset(path, "invalid", false), null);
});
test("draft references accept only bounded media appropriate for each role", () => {
  assert.ok(validAssetReferences({ cover: [id + "photo.jpg"], vertical: [id + "film.mp4"] }));
  assert.equal(validAssetReferences({ cover: [id + "film.mp4"] }), false);
  assert.equal(validAssetReferences({ unexpected: [] }), false);
  assert.equal(validAssetReferences({ cover: [id + "photo.jpg", id + "other.jpg"] }), false);
  assert.equal(validAssetReferences({ photography: [id + "photo.jpg", id + "photo.jpg"] }), false);
});
