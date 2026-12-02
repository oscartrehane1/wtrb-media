import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

test("browser upload reselect recovery hashes bounded parts, survives interruption, and stores no capabilities", async () => {
  const source = readFileSync(new URL("./studio-s3-browser.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const saved = new Map(), calls = [], exported = {};
  let failed = false, complete = false;
  const local = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
  const fetchMock = async (url, options) => {
    if (options.method === "PUT") {
      calls.push({ action: "PUT", bytes: options.body.size, checksum: options.headers["x-amz-checksum-sha256"] });
      if (!failed) { failed = true; throw Error("Network disconnected"); }
      return new Response(null, { status: 200 });
    }
    const body = JSON.parse(options.body); calls.push(body);
    if (body.action === "start") return Response.json({ id: "opaque-asset", partBytes: 2, complete: false });
    if (body.action === "status") return Response.json({ id: body.id, partBytes: 2, phase: "uploading", complete });
    if (body.action === "part") return Response.json({ url: "https://example.invalid/signed-part" });
    if (body.action === "complete") { complete = true; return Response.json({ complete }); }
    throw Error("Unexpected operation");
  };
  new Function("exports", "localStorage", "fetch", code)(exported, local, fetchMock);
  const file = new File(["tiny"], "sample.jpg", { type: "image/jpeg", lastModified: 123 });
  await assert.rejects(exported.uploadStudioS3(file, "sample.jpg", "image/jpeg", () => {}));
  assert.equal(saved.size, 1);
  assert.ok(![...saved.values()][0].includes("signed-part"));
  await exported.uploadStudioS3(file, "sample.jpg", "image/jpeg", () => {});
  assert.equal(saved.size, 0); assert.equal(complete, true);
  assert.equal(calls.filter(c => c.action === "start").length, 1);
  assert.equal(calls.filter(c => c.action === "status").length, 1);
  assert.ok(calls.filter(c => c.action === "PUT").every(c => c.bytes <= 2 && /^[A-Za-z0-9+/]{43}=$/.test(c.checksum)));
  saved.set("wtrb:s3-poc-upload", "{}"); exported.forgetStudioS3Upload(); assert.equal(saved.size, 0);
});
