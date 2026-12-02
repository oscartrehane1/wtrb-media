import assert from "node:assert/strict";
import test from "node:test";
import { studioDashboard } from "./studio-dashboard.ts";
import { osloSlug, type ProjectManifest } from "./project-manifest.ts";

function fixture() {
  const manifest = (slug: string, publicationStatus: "draft" | "published"): ProjectManifest => ({
    slug, title: slug, subtitle: "Subtitle", sector: "Tourism", projectType: "Film",
    status: "independent", summary: "Summary", campaignObjective: "Objective", targetAudience: "Audience",
    creativeStrategy: "Strategy", deliverables: ["Film"], displayOrder: 1, featured: false, publicationStatus,
  });
  const maps = new Map([["live", manifest("live", "published")], ["draft", manifest("draft", "draft")]]);
  const entries = [
    "live/project.json", "live/cover.jpg", "live/cover.webp", "draft/project.json", "draft/cover.jpg", "draft/upload.tmp",
  ].map((path, i) => ({ pathname: "projects/" + path, size: 100, etag: String(i), uploadedAt: new Date(i + 1) }));
  const source = {
    legacyTitle: "Oslo",
    publicCovers: true,
    list: async (cursor?: string) => ({
      blobs: cursor ? [...entries.slice(3), entries[0]] : entries.slice(0, 3), hasMore: !cursor, cursor: "page2",
    }),
    manifest: async (slug: string) => {
      const record = maps.get(slug);
      return record ? { kind: "valid", manifest: record, etag: entries.find(entry => entry.pathname === `projects/${slug}/project.json`)?.etag } as const
        : { kind: "missing" } as const;
    },
  };
  return { source, maps, entries, manifest };
}

test("dashboard inventory verifies counts, metadata dates and publication-safe covers", async () => {
  const { source } = fixture();
  const data = await studioDashboard(source);
  assert.equal(data.kind, "ready");
  if (data.kind !== "ready") return;
  assert.equal(data.published, 2);
  assert.equal(data.drafts, 1);
  assert.equal(data.media, 3);
  assert.equal(data.bytes, 600);
  assert.deepEqual(data.projects.map(p => [p.slug, p.status, p.updated, p.editable]), [
    ["draft", "draft", 4, true], ["live", "published", 1, false], [osloSlug, "legacy", null, false],
  ]);
  assert.equal(data.projects[0].cover, null, "draft files are not referenced by the UI");
  assert.match(data.projects[1].cover ?? "", /^\/api\/project-media\/live\/cover\.webp\?v=/);
});

test("Oslo manifests suppress the fallback; Oslo drafts are reserved and invalid manifests suppress totals", async () => {
  const { source, maps, manifest, entries } = fixture();
  entries.push({ pathname: `projects/${osloSlug}/project.json`, size: 100, etag: "oslo", uploadedAt: new Date(10) });
  for (const status of ["draft", "published"] as const) {
    maps.set(osloSlug, manifest(osloSlug, status));
    const data = await studioDashboard(source);
    assert.equal(data.kind, "ready");
    if (data.kind !== "ready") continue;
    const oslo = data.projects.filter(project => project.slug === osloSlug);
    assert.equal(oslo.length, 1);
    assert.equal(oslo[0].status, status);
    assert.equal(oslo[0].editable, false);
  }
  const data = await studioDashboard({ ...source, manifest: slug => slug === osloSlug ? Promise.resolve({ kind: "invalid" }) : source.manifest(slug) });
  assert.equal(data.kind, "ready");
  if (data.kind !== "ready") return;
  assert.equal(data.published, null);
  assert.equal(data.drafts, null);
  assert.equal(data.projects.some(project => project.slug === osloSlug), false);
});

test("unconfigured, failing and incomplete inventories do not return partial totals", async () => {
  const { source } = fixture();
  assert.deepEqual(await studioDashboard(null), { kind: "unconfigured" });
  assert.deepEqual(await studioDashboard({ ...source, list: async () => { throw new Error("storage unavailable"); } }), { kind: "unavailable" });
  assert.deepEqual(await studioDashboard({ ...source, list: async () => ({ blobs: [], hasMore: true, cursor: "repeat" }) }), { kind: "unavailable" });
});

test("development inventory does not reference public media endpoints", async () => {
  const { source } = fixture();
  const data = await studioDashboard({ ...source, publicCovers: false });
  assert.equal(data.kind, "ready");
  if (data.kind === "ready") assert.ok(data.projects.every(project => project.cover === null));
});
