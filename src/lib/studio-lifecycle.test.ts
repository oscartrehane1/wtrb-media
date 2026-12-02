import assert from "node:assert/strict";
import test from "node:test";
import { attachedVideos, validDisplayMetadata } from "./studio-assets.ts";
import { parseProjectManifest, type ProjectManifest } from "./project-manifest.ts";
import { saveStudioProject } from "./studio-projects.ts";
const video = "12345678-1234-4123-8123-123456789abc/film.mp4";
const other = "12345678-1234-4123-8123-123456789abc/other.mp4";
const project: ProjectManifest = {
  slug: "sample", title: "Sample", subtitle: "Fictional", sector: "Travel", projectType: "Film", status: "independent",
  summary: "Summary", campaignObjective: "Objective", targetAudience: "Audience", creativeStrategy: "Strategy",
  deliverables: ["Film"], displayOrder: 1, featured: false, publicationStatus: "draft",
};
test("video assignments are independent and primary is explicit and attached", () => {
  assert.deepEqual(attachedVideos({ landscape: [], vertical: [video] }), [video]);
  assert.ok(parseProjectManifest({ ...project, assetReferences: { landscape: [], vertical: [video] } }, "sample"));
  assert.ok(parseProjectManifest({ ...project, assetReferences: { landscape: [other], vertical: [video] }, primaryVideo: other }, "sample"));
  assert.equal(parseProjectManifest({ ...project, assetReferences: { landscape: [], vertical: [] }, primaryVideo: video }, "sample"), null);
  assert.ok(parseProjectManifest({ ...project, assetReferences: { landscape: [], vertical: [] } }, "sample"));
  assert.equal(parseProjectManifest({ ...project, primaryVideo: video }, "sample"), null);
});
test("private lifecycle and selected media survive revision-safe serialisation; publishing remains blocked", async () => {
  let value = "";
  const ready = { ...project, publicationStatus: "ready", assetReferences: { vertical: [video, other] }, primaryVideo: video };
  await saveStudioProject({ slug: "sample", manifest: ready, edit: { etag: '"revision"' } }, async (_, body, conditions) => {
    assert.deepEqual(conditions, { ifMatch: '"revision"' }); value = body; return { etag: '"next"' };
  });
  assert.deepEqual(parseProjectManifest(JSON.parse(value), "sample"), ready);
  await assert.rejects(saveStudioProject({ slug: "sample", manifest: { ...project, publicationStatus: "published" } }, async () => { throw Error("must not write"); }));
  assert.equal(parseProjectManifest({ ...ready, publicationStatus: "published" }, "sample"), null);
});
test("display names and optional dimensions are validated without changing asset identity", () => {
  assert.ok(validDisplayMetadata({ displayName: "Coastal film", width: 1080, height: 1920 }));
  for (const data of [{ displayName: "" }, { displayName: "x", path: "other" }, { displayName: "x", width: 0, height: 2 }]) assert.equal(validDisplayMetadata(data), false);
});
test("client projects remain private while legacy manifests remain compatible", () => {
  assert.ok(parseProjectManifest(project, "sample"));
  assert.ok(parseProjectManifest({ ...project, projectClass: "client", publicationStatus: "ready" }, "sample"));
  assert.equal(parseProjectManifest({ ...project, projectClass: "client", publicationStatus: "published" }, "sample"), null);
  assert.equal(parseProjectManifest({ ...project, projectClass: "other" }, "sample"), null);
});
