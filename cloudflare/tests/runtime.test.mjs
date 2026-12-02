import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const cf = fileURLToPath(new URL("..", import.meta.url));
test("workerd: real R2 range reads, conditional writes, publication withdrawal and auth denial", async () => {
  await mkdir(resolve(cf, ".wrangler/test"), { recursive: true });
  const bundle = resolve(cf, ".wrangler/test/worker.mjs");
  await build({
    entryPoints: [resolve(cf, "worker/index.ts")],
    bundle: true,
    format: "esm",
    platform: "browser",
    external: ["node:crypto"],
    outfile: bundle,
  });
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: "test",
          modules: true,
          scriptPath: bundle,
          compatibilityDate: "2026-12-02",
          compatibilityFlags: ["nodejs_compat"],
          r2Buckets: ["PUBLIC_MEDIA", "PRIVATE_MEDIA"],
          bindings: {
            SITE_ORIGIN: "https://wtrbmedia.co.uk",
            ENVIRONMENT: "production",
          },
          serviceBindings: { ASSETS: async () => new Response("static asset") },
        },
      ],
    }),
  );
  try {
    const pub = await mf.getR2Bucket("PUBLIC_MEDIA"),
      priv = await mf.getR2Bucket("PRIVATE_MEDIA");
    const control = JSON.parse(
      await readFile(resolve(cf, "migration/publication.initial.json"), "utf8"),
    );
    const path = "/api/portfolio/dear-evan-hansen-2026/vertical-01.mp4";
    control.assets[path].enabled = true;
    await pub.put(control.assets[path].key, "0123456789", {
      httpMetadata: { contentType: "video/mp4" },
    });
    await priv.put("control/publication.json", JSON.stringify(control));
    const response = await mf.dispatchFetch("https://wtrbmedia.co.uk" + path, {
      headers: { Range: "bytes=2-5" },
    });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(await response.text(), "2345");
    assert.equal(
      (
        await mf.dispatchFetch("https://wtrbmedia.co.uk" + path, {
          method: "HEAD",
        })
      ).headers.get("content-length"),
      "10",
    );
    assert.equal(
      (
        await mf.dispatchFetch("https://wtrbmedia.co.uk" + path, {
          headers: { Range: "bytes=20-" },
        })
      ).status,
      416,
    );
    control.projects["dear-evan-hansen-2026"].published = false;
    await priv.put("control/publication.json", JSON.stringify(control));
    assert.equal(
      (await mf.dispatchFetch("https://wtrbmedia.co.uk" + path)).status,
      404,
    );
    assert.equal(
      (
        await mf.dispatchFetch(
          "https://wtrbmedia.co.uk/work/dear-evan-hansen-2026/index.txt",
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await mf.dispatchFetch(
          "https://wtrbmedia.co.uk/studio/media/preview/secret/file.mp4",
        )
      ).status,
      401,
    );
    assert.equal(
      (
        await mf.dispatchFetch(
          "https://wtrbmedia.co.uk/api/portfolio/dear-evan-hansen-2026/full-show.mp4",
        )
      ).status,
      404,
    );
    const original = await priv.put("test/conflict.json", "one", {
      onlyIf: { etagDoesNotMatch: "*" },
    });
    assert.ok(original);
    assert.equal(
      await priv.put("test/conflict.json", "two", {
        onlyIf: { etagDoesNotMatch: "*" },
      }),
      null,
    );
    assert.ok(
      await priv.put("test/conflict.json", "two", {
        onlyIf: { etagMatches: original.etag },
      }),
    );
  } finally {
    await mf.dispose();
  }
});
