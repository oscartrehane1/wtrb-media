// Local preparation only. This script contains no network or Blob write operations.
import { readFileSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, relative } from "node:path";
import { parseProjectManifest, parseProjectFilename, osloSlug } from "../src/lib/project-manifest.ts";
try {
  const folder = realpathSync(process.argv[2]);
  const manifest = JSON.parse(readFileSync(resolve(folder, "project.json"), "utf8"));
  if (!parseProjectManifest(manifest, manifest.slug) || manifest.slug === osloSlug ||
    manifest.projectClass === "client" || manifest.publicationStatus !== "published" || manifest.assetReferences ||
    manifest.primaryVideo || manifest.photoDetails) throw Error("Manifest is not approved public-format metadata");
  const plan = JSON.parse(readFileSync(resolve(folder, "files.json"), "utf8"));
  if (!Array.isArray(plan) || !plan.length || plan.length > 100 || new Set(plan).size !== plan.length) throw Error("Invalid file plan");
  for (const name of plan) {
    if (typeof name !== "string" || !parseProjectFilename(name)) throw Error("Invalid destination filename");
    const path = realpathSync(resolve(folder, name));
    if (relative(folder, path).startsWith("..")) throw Error("File escapes approval directory");
    const bytes = readFileSync(path);
    if (!bytes.length) throw Error("Empty media");
    console.log(JSON.stringify({ destination: "projects/" + manifest.slug + "/" + name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }));
  }
  console.log("LOCAL PLAN ONLY: no upload or publication performed. Binary format/dimension verification, production identity check, approval and backup are still required.");
} catch { console.error("Publication plan invalid or missing. Supply a local folder containing project.json, files.json and exact-name approved media."); process.exitCode = 1; }
