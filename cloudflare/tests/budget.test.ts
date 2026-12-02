import { test } from "node:test";
import assert from "node:assert/strict";
import { upload } from "../worker/upload.ts";
import type { Env } from "../worker/env.ts";
import { HttpError } from "../worker/env.ts";
import { storageInventory } from "../worker/storage.ts";
test("unseeded/exhausted budget never initiates R2 uploads", async () => {
  const original = globalThis.fetch;
  let initiated = 0;
  const env = {
    ENVIRONMENT: "production",
    STUDIO_REDIS_REST_URL: "https://private.example",
    STUDIO_REDIS_REST_TOKEN: "mock",
    MAX_UPLOAD_BYTES: "524288000",
    MAX_LIBRARY_BYTES: "8000000000",
    PRIVATE_MEDIA: {
      get: async () => null,
      head: async () => null,
      createMultipartUpload: async () => {
        initiated++;
        throw Error();
      },
    },
  } as unknown as Env;
  try {
    for (const quota of [-2, -1]) {
      globalThis.fetch = (async (_url, init) => {
        const a = JSON.parse(String(init?.body));
        return Response.json({
          result:
            a[0] === "SET"
              ? "OK"
              : a[1].includes("library")
                ? quota
                : a[1].includes("local n=redis.call('GET'")
                  ? quota
                  : 1,
        });
      }) as typeof fetch;
      const request = new Request("https://example.test", {
        method: "POST",
        body: JSON.stringify({
          action: "start",
          id: "00000000-0000-4000-8000-000000000000/film.mp4",
          projectSlug: "oslo-2026",
          filename: "film.mp4",
          mime: "video/mp4",
          size: 100,
        }),
      });
      await assert.rejects(
        () => upload(request, env),
        (e: unknown) => e instanceof HttpError && e.status === 503,
      );
    }
    assert.equal(initiated, 0);
  } finally {
    globalThis.fetch = original;
  }
});
test("storage counts both buckets and rejects truncated inventories", async () => {
  const e = {
    PUBLIC_MEDIA: {
      list: async () => ({ truncated: false, objects: [{ size: 100 }] }),
    },
    PRIVATE_MEDIA: {
      list: async () => ({ truncated: false, objects: [{ size: 50 }] }),
    },
  } as unknown as Env;
  assert.deepEqual(await storageInventory(e), { objects: 2, bytes: 150 });
  e.PUBLIC_MEDIA.list = async () => ({ truncated: true, objects: [] }) as never;
  await assert.rejects(() => storageInventory(e));
});
