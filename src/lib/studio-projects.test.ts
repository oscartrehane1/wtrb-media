import assert from "node:assert/strict";
import test from "node:test";
import { saveStudioProject, studioProjectSlug } from "./studio-projects.ts";

const draft = {
  slug: "oslo-test", title: "Oslo test", subtitle: "Fixture", sector: "Tourism", projectType: "Film",
  status: "independent", summary: "Fixture", campaignObjective: "Fixture", targetAudience: "Fixture",
  creativeStrategy: "Fixture", deliverables: ["Film"], displayOrder: 10, featured: false, publicationStatus: "draft",
};

test("Studio normalises titles without creating unsafe or overlong slugs", () => {
  assert.equal(studioProjectSlug("  Été / à Oslo! "), "ete-a-oslo");
  assert.equal(studioProjectSlug("🚀"), "");
  assert.equal(studioProjectSlug("a".repeat(100)).length, 64);
});

test("Studio draft saves use exact private manifest paths and conditional writes", async () => {
  const write: Parameters<typeof saveStudioProject>[1] = async (pathname, body, options) => {
    assert.equal(pathname, "projects/oslo-test/project.json");
    assert.deepEqual(JSON.parse(body), draft);
    return { etag: "ifMatch" in options ? options.ifMatch : "new" };
  };
  assert.deepEqual(await saveStudioProject({ slug: draft.slug, manifest: draft }, write), { etag: "new" });
  assert.deepEqual(await saveStudioProject({ slug: draft.slug, manifest: draft, edit: { etag: '"current"' } }, write), { etag: '"current"' });
});

test("invalid paths, mismatched slugs, unconditional edits and publish attempts never reach Blob", async () => {
  const write = async () => assert.fail("must not write");
  for (const input of [
    { slug: "../oslo-test", manifest: draft },
    { slug: "different", manifest: draft },
    { slug: draft.slug, manifest: draft, edit: { etag: "*" } },
    { slug: draft.slug, manifest: { ...draft, publicationStatus: "published" } },
  ]) await assert.rejects(saveStudioProject(input, write));
});
