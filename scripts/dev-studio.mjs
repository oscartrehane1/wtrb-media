import { spawn } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { parseEnv } from "node:util";
import { list } from "@vercel/blob";
import { studioStorage, studioDevProjectName } from "../src/lib/studio-storage.ts";

const root = realpathSync(import.meta.dirname + "/..");
const readEnv = path => parseEnv(readFileSync(path, "utf8"));
const env = { ...process.env, NODE_ENV: "development", STUDIO_LOCAL_DEV: "1", VERCEL: "",
  BLOB_STORE_ID: "", BLOB_READ_WRITE_TOKEN: "", VERCEL_OIDC_TOKEN: "",
  STUDIO_DEV_OIDC_TOKEN: "", STUDIO_DEV_VERCEL_PROJECT_ID: "" };
const check = process.argv.includes("--check");
const linkedDir = process.argv.slice(2).find(value => value !== "--check");

try {
  if (linkedDir) {
    if (!isAbsolute(linkedDir)) throw new Error();
    const dir = realpathSync(linkedDir);
    const relation = relative(root, dir);
    if (!relation.startsWith("../")) throw new Error();
    const config = readEnv(resolve(root, ".env.local"));
    const pulled = readEnv(resolve(dir, ".env.studio-oidc"));
    const link = JSON.parse(readFileSync(resolve(dir, ".vercel/project.json"), "utf8"));
    const normalise = id => id?.trim().replace(/^store_/i, "").toLowerCase();
    if (link.projectName !== studioDevProjectName || !normalise(pulled.BLOB_STORE_ID) ||
      normalise(config.STUDIO_DEV_BLOB_STORE_ID) !== normalise(pulled.BLOB_STORE_ID) || pulled.BLOB_READ_WRITE_TOKEN) throw new Error();
    Object.assign(env, {
      STUDIO_ORIGIN: config.STUDIO_ORIGIN,
      STUDIO_DEV_BLOB_STORE_ID: pulled.BLOB_STORE_ID,
      STUDIO_PRODUCTION_BLOB_STORE_ID: config.STUDIO_PRODUCTION_BLOB_STORE_ID,
      STUDIO_DEV_VERCEL_PROJECT_ID: link.projectId,
      STUDIO_DEV_OIDC_TOKEN: pulled.VERCEL_OIDC_TOKEN,
    });
    const storage = studioStorage(env);
    if (storage?.kind !== "development") throw new Error();
    // Read-only grant check; never list another store or mutate a Blob.
    await list({ oidcToken: storage.oidcToken, storeId: storage.storeId, prefix: "projects/", limit: 1,
      abortSignal: AbortSignal.timeout(10_000) });
    console.log(`Development Blob listing verified: ${storage.storeId} · ${studioDevProjectName} (${link.projectId})`);
  } else if (check) {
    throw new Error();
  }
  if (!check) {
    const child = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "--hostname", "localhost", "--port", "3000"], {
      env, cwd: root, stdio: "inherit",
    });
    child.on("exit", code => { process.exitCode = code ?? 1; });
  }
} catch {
  console.error("Studio development OIDC could not be verified. Check the separate link, store IDs, and Development env pull; no storage fallback was attempted.");
  process.exitCode = 1;
}
