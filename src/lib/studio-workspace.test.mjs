import test from "node:test";
import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url), ts = require("typescript");
const src = fileURLToPath(new URL("..", import.meta.url));
test("production draft and gallery adapters pin storage and keep manifests outside public discovery", async () => {
  const load = Module._load, extension = require.extensions[".ts"], objects = new Map(), calls = [];
  const manifest = { slug: "sample", title: "Sample", subtitle: "Test", sector: "Travel", projectType: "Film", status: "independent", summary: "Test", campaignObjective: "Test", targetAudience: "Test", creativeStrategy: "Test", deliverables: ["Film"], displayOrder: 1, featured: false, publicationStatus: "draft" };
  Module._load = function (name, parent, main) {
    if (name === "server-only") return {};
    if (name === "@vercel/blob") return {
      BlobNotFoundError: class extends Error {},
      get: async (path, options) => {
        calls.push(["get", path, options]); const item = objects.get(path);
        return item ? { statusCode: 200, blob: { size: item.body.length, etag: item.etag }, stream: new Response(item.body).body } : null;
      },
      put: async (path, body, options) => {
        calls.push(["put", path, options]); const item = objects.get(path);
        if (item && (!options.ifMatch || options.ifMatch !== item.etag)) throw Error("revision conflict");
        const etag = item ? '"two"' : '"one"'; objects.set(path, { body, etag }); return { etag };
      },
    };
    if (name.startsWith("@/")) name = resolve(src, name.slice(2));
    return load.call(this, name, parent, main);
  };
  require.extensions[".ts"] = (mod, filename) => mod._compile(ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
  let projects, galleries;
  try { projects = require("./studio-blob.ts"); galleries = require("./studio-gallery-store.ts"); }
  finally { Module._load = load; require.extensions[".ts"] = extension; }
  const storage = { kind: "production", storeId: "store_prod" };
  await projects.saveStudioDraft(storage, { slug: "sample", manifest });
  assert.equal((await projects.getStudioManifest(storage, "sample")).manifest.title, "Sample");
  await projects.saveStudioDraft(storage, { slug: "sample", manifest: { ...manifest, summary: "Changed" }, edit: { etag: '"one"' } });
  await assert.rejects(projects.saveStudioDraft(storage, { slug: "sample", manifest, edit: { etag: '"one"' } }));
  await assert.rejects(projects.saveStudioDraft(storage, { slug: "sample", manifest: { ...manifest, publicationStatus: "published" } }));
  const gallery = { slug: "photos", title: "Photos", description: "", cover: "", status: "draft", photos: [] };
  await galleries.saveGallery(storage, gallery, "");
  assert.equal((await galleries.readGallery(storage, "photos")).gallery.title, "Photos");
  await galleries.saveGallery(storage, { ...gallery, title: "Updated" }, '"one"');
  await assert.rejects(galleries.saveGallery(storage, gallery, '"one"'));
  assert.ok(objects.has("studio-projects/sample/project.json"));
  assert.ok(objects.has("studio-galleries/photos.json"));
  for (const [, path, options] of calls) {
    assert.ok(!path.startsWith("projects/")); assert.equal(options.storeId, "store_prod");
    assert.equal(options.oidcToken, undefined); assert.equal(options.token, undefined);
    assert.equal(options.access, "private");
  }
});
