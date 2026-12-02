import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

test("S3 upload API independently authenticates, enforces origin, limits requests and fails closed", async () => {
  let authenticated = false, redisAvailable = true, calls = 0;
  const source = readFileSync(new URL("../app/studio/media/s3/route.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exported = {};
  const requireMock = name => {
    if (name === "@/lib/studio-auth") return { studioConfig: () => ({ origin: "http://localhost:3000" }),
      studioSession: async () => authenticated ? { administrator: true } : null,
      studioRedis: async () => { if (!redisAvailable) throw Error("Redis unavailable"); return 1; } };
    if (name === "@/lib/studio-s3-runtime") return { studioS3: async () => ({ start: async (filename, size, mime) => { calls++; return { filename, size, mime }; } }) };
    if (name === "@/lib/studio-s3") return { S3Conflict: class extends Error {} };
    if (name === "@/lib/studio-s3-config") return { studioS3Config: () => ({ development: true }) };
    throw Error("Unexpected module " + name);
  };
  new Function("require", "exports", code)(requireMock, exported);
  const request = (body, origin = "http://localhost:3000") => new Request("http://localhost:3000/studio/media/s3", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body) });
  const body = { action: "start", filename: "sample.jpg", size: 20, mime: "image/jpeg", Bucket: "production", Key: "oslo.mp4" };
  assert.equal((await exported.POST(request(body))).status, 401);
  authenticated = true;
  assert.equal((await exported.POST(request(body, "https://evil.example"))).status, 403);
  assert.equal((await exported.POST(request({ action: "delete" }))).status, 400);
  assert.equal((await exported.POST(request({ ...body, extra: "x".repeat(3000) }))).status, 413);
  redisAvailable = false;
  assert.equal((await exported.POST(request(body))).status, 503);
  assert.equal(calls, 0);
  redisAvailable = true;
  const result = await exported.POST(request(body));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { filename: "sample.jpg", size: 20, mime: "image/jpeg" });
  assert.equal(calls, 1);
});
