import assert from "node:assert/strict";
import test from "node:test";
import Module, { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { Auth } from "@auth/core";
import GitHub from "next-auth/providers/github";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const src = fileURLToPath(new URL("..", import.meta.url));
const origin = "http://localhost:3000";

test("Studio GitHub OAuth, administrator sessions and logout", async (t) => {
  const redis = new Map(), jar = new Map();
  const blobs = new Map();
  let blobOutage = false;
  let grantOutage = false;
  const mediaPath = "studio-assets/12345678-1234-4123-8123-123456789abc/test.jpg";
  class Conflict extends Error {}
  let outage, profileId = 12345, exchanges = 0, challenge;
  const env = {
    AUTH_GITHUB_ID: "fixture-client", AUTH_GITHUB_SECRET: "fixture-secret",
    AUTH_SECRET: "test-only-session-secret-at-least-32-characters", AUTH_URL: origin,
    STUDIO_GITHUB_ADMIN_ID: "12345", STUDIO_ORIGIN: origin,
    UPSTASH_REDIS_REST_URL: "https://redis.example.test", UPSTASH_REDIS_REST_TOKEN: "fixture-redis",
    NODE_ENV: "development", STUDIO_LOCAL_DEV: "1", BLOB_STORE_ID: "", BLOB_READ_WRITE_TOKEN: "", VERCEL_OIDC_TOKEN: "",
    STUDIO_DEV_BLOB_STORE_ID: "store_dev123", STUDIO_PRODUCTION_BLOB_STORE_ID: "store_prod456",
    STUDIO_DEV_VERCEL_PROJECT_ID: "prj_dev123",
    STUDIO_DEV_OIDC_TOKEN: "header." + Buffer.from(JSON.stringify({
      project: "wtrb-media-studio-dev", project_id: "prj_dev123", environment: "development",
      owner: "fixture", iss: "https://oidc.vercel.com/fixture", aud: "https://vercel.com/fixture",
      sub: "owner:fixture:project:wtrb-media-studio-dev:environment:development", exp: Math.floor(Date.now() / 1000) + 600,
    })).toString("base64url") + ".fixture",
  };
  const original = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  const load = Module._load, tsLoader = require.extensions[".ts"];
  Module._load = function (name, parent, main) {
    if (name === "server-only") return {};
    if (name === "./project-blob") return { getLiveManifest: () => assert.fail("ambient production reads are forbidden") };
    if (name === "@vercel/blob") return {
      BlobNotFoundError: class extends Error {},
      BlobPreconditionFailedError: Conflict,
      head: async (path, options) => {
        assert.equal(options.storeId, env.STUDIO_DEV_BLOB_STORE_ID);
        assert.equal(options.oidcToken, env.STUDIO_DEV_OIDC_TOKEN);
        return path === mediaPath ? { size: 20, contentType: "image/jpeg", etag: '"media"' } : null;
      },
      list: async options => {
        assert.equal(options.storeId, env.STUDIO_DEV_BLOB_STORE_ID);
        assert.equal(options.prefix, "studio-assets/");
        return { blobs: [{ pathname: mediaPath, size: 20, uploadedAt: new Date(0) }, { pathname: "projects/sample/project.json", size: 20, uploadedAt: new Date(0) }], hasMore: false };
      },
      issueSignedToken: async options => {
        assert.equal(options.storeId, env.STUDIO_DEV_BLOB_STORE_ID);
        assert.equal(options.oidcToken, env.STUDIO_DEV_OIDC_TOKEN);
        assert.equal(options.pathname, mediaPath);
        assert.deepEqual(options.operations, ["put"]);
        assert.deepEqual(options.allowedContentTypes, ["image/jpeg"]);
        assert.equal(options.maximumSizeInBytes, 20);
        if (grantOutage) throw new Error("provider outage");
        return { delegationToken: "fixture-delegation", clientSigningToken: "server-only-fixture" };
      },
      presignUrl: async (_, options) => {
        assert.equal(options.access, "private");
        assert.equal(options.allowOverwrite, false);
        assert.equal(options.addRandomSuffix, false);
        return { presignedUrl: "https://example.test/?pathname=" + encodeURIComponent(mediaPath) + "&vercel-blob-delegation=fixture-delegation&vercel-blob-signature=fixture-signature" };
      },
      get: async (path, options) => {
        assert.equal(options.oidcToken, env.STUDIO_DEV_OIDC_TOKEN);
        assert.equal(options.storeId, env.STUDIO_DEV_BLOB_STORE_ID);
        assert.equal(options.token, undefined);
        assert.equal(options.access, "private");
        const record = blobs.get(path);
        if (!record) return null;
        const response = new Response(record.body);
        return { statusCode: 200, blob: { size: record.body.length, etag: record.etag }, stream: response.body };
      },
      put: async (path, body, options) => {
        assert.equal(options.oidcToken, env.STUDIO_DEV_OIDC_TOKEN);
        assert.equal(options.storeId, env.STUDIO_DEV_BLOB_STORE_ID);
        assert.equal(options.token, undefined);
        assert.equal(options.access, "private");
        if (blobOutage) throw new Error("provider outage");
        const prior = blobs.get(path);
        if (prior && (options.allowOverwrite !== true || prior.etag !== options.ifMatch)) throw new Conflict();
        if (!prior) assert.equal(options.allowOverwrite, false);
        const etag = prior ? '"revision-2"' : '"revision-1"';
        blobs.set(path, { body, etag });
        return { etag };
      },
    };
    if (name === "next/headers") return { cookies: async () => ({ get: key => jar.has(key) ? { value: jar.get(key) } : undefined }) };
    // Use Auth.js's real framework-neutral handler; only adapt the Next.js entrypoint.
    if (name === "next-auth") return { __esModule: true, default: config => {
      const handle = request => Auth(request, config);
      return { handlers: { GET: handle, POST: handle } };
    } };
    if (name === "next-auth/providers/github") return { __esModule: true, default: GitHub };
    if (name.startsWith("@/")) name = resolve(src, name.slice(2));
    return load.call(this, name, parent, main);
  };
  require.extensions[".ts"] = (mod, filename) => mod._compile(ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
  let routes, logout, studio, drafts, upload, preview, media, storageModule;
  try {
    routes = require("../app/api/auth/[...nextauth]/route.ts");
    logout = require("../app/studio/auth/logout/route.ts");
    studio = require("./studio-auth.ts");
    drafts = require("../app/studio/drafts/route.ts");
    upload = require("../app/studio/media/upload/route.ts");
    preview = require("../app/studio/media/preview/[id]/[filename]/route.ts");
    media = require("./studio-media.ts");
    storageModule = require("./studio-storage.ts");
  } finally {
    Module._load = load;
    require.extensions[".ts"] = tsLoader;
  }

  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.hostname === "redis.example.test") {
      const [command, key, value] = JSON.parse(options.body);
      if (outage === command) return new Response(null, { status: 503 });
      if (command === "SET") redis.set(key, value);
      if (command === "DEL") redis.delete(key);
      return Response.json({ result: command === "GET" ? redis.get(key) ?? null : command === "SET" ? "OK" : 1 });
    }
    if (url.href === "https://github.com/login/oauth/access_token") {
      exchanges++;
      const form = new URLSearchParams(options.body);
      assert.equal(form.get("redirect_uri"), origin + "/api/auth/callback/github");
      assert.equal(form.get("code"), "fixture-code");
      assert.equal(createHash("sha256").update(form.get("code_verifier")).digest("base64url"), challenge);
      return Response.json({ access_token: "fixture-access", token_type: "Bearer" });
    }
    assert.equal(url.href, "https://api.github.com/user");
    assert.equal(options.headers.Authorization, "Bearer fixture-access");
    return Response.json({ id: profileId, login: "fixture-user", email: null });
  });
  const request = (path, body, from = origin) => new Request(origin + path, {
    method: body ? "POST" : "GET",
    headers: { Origin: from, Cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "), "Content-Type": "application/x-www-form-urlencoded" },
    body: body && new URLSearchParams(body),
  });
  function saveCookies(response) {
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0];
      const at = pair.indexOf("=");
      if (/Max-Age=0/i.test(cookie)) jar.delete(pair.slice(0, at));
      else jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
  }
  async function start() {
    const page = await routes.GET(request("/api/auth/signin"));
    assert.equal(page.status, 200);
    saveCookies(page);
    const csrfToken = (await page.text()).match(/name="csrfToken" value="([^"]+)"/)?.[1];
    assert.ok(csrfToken);
    const redirect = await routes.POST(request("/api/auth/signin/github", { csrfToken }));
    saveCookies(redirect);
    const target = new URL(redirect.headers.get("location"));
    assert.equal(target.origin, "https://github.com");
    assert.equal(target.searchParams.get("scope"), "");
    assert.equal(target.searchParams.get("code_challenge_method"), "S256");
    challenge = target.searchParams.get("code_challenge");
    assert.ok(challenge);
    return target.searchParams.get("state");
  }
  const callback = state => routes.GET(request("/api/auth/callback/github?code=fixture-code&state=" + encodeURIComponent(state)));
  assert.equal((await routes.POST(request("/api/auth/signin/github", { csrfToken: "fake" }, "https://other.test"))).status, 403);
  assert.equal((await routes.POST(request("/api/auth/signin/github?scope=repo", { csrfToken: "fake" }))).status, 403);
  const badCsrf = await routes.POST(request("/api/auth/signin/github", { csrfToken: "fake" }));
  assert.ok(!badCsrf.headers.get("location")?.startsWith("https://github.com/"));
  assert.equal((await callback((await start()) + "tampered")).headers.get("location"), origin + "/studio?auth=unavailable");
  assert.equal(exchanges, 0);
  const sample = { title: "Sample", subtitle: "Test", sector: "Travel", projectType: "Film", status: "independent",
    summary: "Test", campaignObjective: "Test", targetAudience: "Test", creativeStrategy: "Test", deliverables: "Film", displayOrder: "1" };
  const save = (fields, from) => drafts.POST(request("/studio/drafts", fields, from));
  assert.equal((await save(sample)).status, 401);
  const [id, filename] = mediaPath.split("/").slice(1);
  const previewContext = { params: Promise.resolve({ id, filename }) };
  const previewRequest = () => new Request(origin + "/studio/media/preview", { method: "HEAD" });
  const grant = (pathname = mediaPath, from = origin, size = 20) => {
    const body = JSON.stringify({ type: "blob.generate-presigned-url", payload: { pathname, multipart: false, clientPayload: JSON.stringify({ size, mime: "image/jpeg" }) } });
    return upload.POST(new Request(origin + "/studio/media/upload", { method: "POST",
      headers: { Origin: from, "Content-Type": "application/json", "Content-Length": String(body.length) }, body }));
  };
  assert.equal((await grant()).status, 401);
  assert.equal((await preview.HEAD(previewRequest(), previewContext)).status, 401);
  assert.equal(blobs.size, 0);

  profileId = 23456;
  assert.equal((await callback(await start())).headers.get("location"), origin + "/studio?auth=unavailable");
  assert.equal(await studio.studioSession(), null);
  profileId = 12345;
  let state = await start();
  const signedIn = await callback(state);
  assert.equal(signedIn.headers.get("location"), origin + "/studio");
  const cookie = signedIn.headers.getSetCookie().find(value => value.startsWith(studio.sessionCookie + "="));
  assert.match(cookie, /Max-Age=3600.*HttpOnly|HttpOnly.*Max-Age=3600/i);
  assert.match(cookie, /; Secure(?:;|$)/i);
  assert.equal(signedIn.headers.getSetCookie().some(value => value.includes("authjs.session-token")), false);
  saveCookies(signedIn);
  assert.ok(await studio.studioSession());
  assert.equal((await grant(mediaPath, "https://other.test")).status, 403);
  assert.equal((await grant("projects/sample/project.json")).status, 400);
  assert.equal((await grant(mediaPath, origin, 0)).status, 400);
  grantOutage = true;
  assert.equal((await grant()).status, 503);
  grantOutage = false;
  const authorised = await grant();
  assert.equal(authorised.status, 200);
  assert.doesNotMatch(await authorised.text(), /server-only-fixture/);
  assert.equal((await preview.HEAD(previewRequest(), previewContext)).status, 200);
  assert.deepEqual((await media.mediaInventory(storageModule.studioStorage())).map(asset => asset.filename), ["test.jpg"]);
  assert.equal((await save(sample, "https://other.test")).status, 403);
  process.env.STUDIO_DEV_BLOB_STORE_ID = env.STUDIO_PRODUCTION_BLOB_STORE_ID;
  assert.equal((await save(sample)).status, 503);
  assert.equal((await grant()).status, 503);
  assert.equal((await preview.HEAD(previewRequest(), previewContext)).status, 404);
  assert.equal(blobs.size, 0);
  process.env.STUDIO_DEV_BLOB_STORE_ID = env.STUDIO_DEV_BLOB_STORE_ID;
  blobOutage = true;
  assert.equal((await save(sample)).status, 503);
  assert.equal(blobs.size, 0);
  blobOutage = false;
  assert.equal((await save(sample)).status, 303);
  const editing = { ...sample, slug: "sample", etag: '"revision-1"', summary: "Updated",
    manageAssets: "1", "asset-cover": id + "/" + filename };
  assert.equal((await save({ ...editing, "asset-cover": id + "/missing.jpg" })).status, 400);
  assert.equal((await save(editing)).status, 303);
  assert.equal((await save(editing)).status, 409);
  const stored = blobs.get("projects/sample/project.json");
  assert.equal(JSON.parse(stored.body).summary, "Updated");
  assert.deepEqual(JSON.parse(stored.body).assetReferences.cover, [id + "/" + filename]);
  const published = { ...JSON.parse(stored.body), publicationStatus: "published" };
  delete published.assetReferences;
  stored.body = JSON.stringify(published);
  assert.equal((await save({ ...editing, etag: stored.etag })).status, 409);
  const exchangeCount = exchanges;
  assert.equal((await callback(state)).headers.get("location"), origin + "/studio?auth=unavailable");
  assert.equal(exchanges, exchangeCount);

  const sessionKey = [...redis.keys()][0];
  const session = redis.get(sessionKey);
  redis.set(sessionKey, JSON.stringify({ ...JSON.parse(session), expires: 1 }));
  assert.equal(await studio.studioSession(), null);
  redis.set(sessionKey, session);
  outage = "GET";
  assert.equal(await studio.studioSession(), null);
  outage = undefined;
  assert.equal((await logout.POST(request("/studio/auth/logout", {}, "https://other.test"))).status, 403);
  const loggedOut = await logout.POST(request("/studio/auth/logout", {}));
  assert.equal(loggedOut.status, 303);
  assert.equal(await studio.studioSession(), null, "a copied cookie is revoked before the browser clears it");
  saveCookies(loggedOut);
  state = await start();
  outage = "SET";
  assert.equal((await callback(state)).headers.get("location"), origin + "/studio?auth=unavailable");
  assert.equal(await studio.studioSession(), null);
  outage = "EVAL";
  assert.equal((await callback(state)).status, 503);
  // Enquiry credentials exist, but cannot enable production Studio.
  const savedEnvironment = Object.fromEntries(["NODE_ENV", "VERCEL", "VERCEL_ENV"].map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" });
    assert.equal(studio.studioConfig(), null);
    assert.equal(await studio.studioSession(), null);
    await assert.rejects(studio.studioRedis("GET", "fixture"), /Studio storage unavailable/);
    assert.equal((await routes.GET(request("/api/auth/signin"))).status, 503);
  } finally {
    for (const [key, value] of Object.entries(savedEnvironment)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
