import { test } from "node:test";
import assert from "node:assert/strict";
import { session, auth } from "../worker/auth.ts";
import worker from "../worker/index.ts";
import type { Env } from "../worker/env.ts";
const env = {
  SITE_ORIGIN: "https://wtrbmedia.co.uk",
  ENVIRONMENT: "production",
  ASSETS: { fetch: async () => new Response("static") },
} as unknown as Env;
test("unconfigured and fabricated sessions fail closed", async () => {
  assert.equal(
    await session(
      new Request(env.SITE_ORIGIN + "/studio/data", {
        headers: { Cookie: "__Host-wtrb-studio=" + "a".repeat(43) },
      }),
      env,
    ),
    false,
  );
});
test("private paths and APIs never fall through to public assets", async () => {
  for (const path of [
    "/studio/media/preview/secret/file.mp4",
    "/studio/drafts",
    "/studio/media/r2",
  ]) {
    const r = await worker.fetch(new Request(env.SITE_ORIGIN + path), env);
    assert.equal(r.status, 401);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
  }
  assert.equal(
    (await worker.fetch(new Request("https://old-version.example/studio"), env))
      .status,
    404,
  );
});
test("callback without configured identity fails closed", async () => {
  await assert.rejects(() =>
    auth(
      new Request(env.SITE_ORIGIN + "/api/auth/callback/github?code=mock"),
      env,
    ),
  );
});
test("case study and media publication fail closed without live registry", async () => {
  const e = {
    ...env,
    PRIVATE_MEDIA: { get: async () => null },
  } as unknown as Env;
  for (const path of [
    "/work/dear-evan-hansen-2026",
    "/work/dear-evan-hansen-2026/index.txt",
    "/api/project-media/dear-evan-hansen-2026/vertical-01.mp4",
  ])
    assert.equal(
      (await worker.fetch(new Request(env.SITE_ORIGIN + path), e)).status,
      503,
    );
});
test("GitHub state/PKCE, numeric administrator allowlist, replay, session and logout", async () => {
  const saved = new Map<string, string>();
  const original = globalThis.fetch;
  const e = {
    ...env,
    AUTH_GITHUB_ID: "mock-client",
    AUTH_GITHUB_SECRET: "mock-secret",
    AUTH_SECRET: "a".repeat(40),
    STUDIO_GITHUB_ADMIN_ID: "42",
    STUDIO_REDIS_REST_URL: "https://private.example",
    STUDIO_REDIS_REST_TOKEN: "mock-private",
  };
  let githubId = 42;
  globalThis.fetch = (async (input, init) => {
    const u = String(input);
    if (u.startsWith("https://private.example")) {
      const [op, key, value, ...rest] = JSON.parse(String(init?.body));
      let result: unknown;
      if (op === "EVAL") result = 1;
      else if (op === "SET") {
        result = rest.includes("NX") && saved.has(key) ? null : "OK";
        if (result === "OK") saved.set(key, String(value));
      } else if (op === "GET") result = saved.get(key) ?? null;
      else if (op === "GETDEL") {
        result = saved.get(key) ?? null;
        saved.delete(key);
      } else if (op === "DEL") {
        result = Number(saved.delete(key));
      }
      return Response.json({ result });
    }
    if (u === "https://github.com/login/oauth/access_token") {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.code_verifier.length, 43);
      return Response.json({ access_token: "mock-only" });
    }
    if (u === "https://api.github.com/user")
      return Response.json({ id: githubId });
    throw Error("Unexpected network");
  }) as typeof fetch;
  try {
    const start = await auth(
      new Request(e.SITE_ORIGIN + "/api/auth/signin/github", {
        method: "POST",
        headers: { Origin: e.SITE_ORIGIN },
      }),
      e,
    );
    const location = new URL(start.headers.get("location")!);
    assert.equal(location.searchParams.get("code_challenge_method"), "S256");
    const cookie = start.headers.getSetCookie()[0].split(";")[0];
    const callback = () =>
      new Request(
        e.SITE_ORIGIN +
          "/api/auth/callback/github?code=mock&state=" +
          location.searchParams.get("state"),
        { headers: { Cookie: cookie } },
      );
    const success = await auth(callback(), e);
    assert.equal(success.headers.get("location"), "/studio");
    const identity = success.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-wtrb-studio="))!
      .split(";")[0];
    assert.equal(
      await session(
        new Request(e.SITE_ORIGIN + "/studio", {
          headers: { Cookie: identity },
        }),
        e,
      ),
      true,
    );
    assert.equal(
      (await auth(callback(), e)).headers.get("location"),
      "/studio?auth=unavailable",
    );
    await auth(
      new Request(e.SITE_ORIGIN + "/studio/auth/logout", {
        method: "POST",
        headers: { Origin: e.SITE_ORIGIN, Cookie: identity },
      }),
      e,
    );
    assert.equal(
      await session(
        new Request(e.SITE_ORIGIN + "/studio", {
          headers: { Cookie: identity },
        }),
        e,
      ),
      false,
    );
    githubId = 99;
    const again = await auth(
      new Request(e.SITE_ORIGIN + "/api/auth/signin/github", {
        method: "POST",
        headers: { Origin: e.SITE_ORIGIN },
      }),
      e,
    );
    const next = new URL(again.headers.get("location")!);
    const rejected = await auth(
      new Request(
        e.SITE_ORIGIN +
          "/api/auth/callback/github?code=mock&state=" +
          next.searchParams.get("state"),
        { headers: { Cookie: again.headers.getSetCookie()[0].split(";")[0] } },
      ),
      e,
    );
    assert.equal(rejected.headers.get("location"), "/studio?auth=unavailable");
  } finally {
    globalThis.fetch = original;
  }
});
