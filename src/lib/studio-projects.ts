import { isProjectSlug, manifestLimit, osloSlug, parseProjectManifest } from "./project-manifest.ts";

export function studioProjectSlug(title: string): string {
  return title.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 64).replace(/-+$/, "");
}

type WriteManifest = (
  pathname: string,
  body: string,
  conditions: { allowOverwrite: false } | { ifMatch: string },
) => Promise<{ etag: string }>;

/** Internal only. A future route must authenticate and authorise its caller first. */
export async function saveStudioProject(
  input: { slug: string; manifest: unknown; edit?: { etag: string } },
  write: WriteManifest,
) {
  const { slug, edit } = input;
  const manifest = parseProjectManifest(input.manifest, slug);
  if (!isProjectSlug(slug) || slug === osloSlug || !manifest) throw new Error("Invalid or reserved project slug.");
  if (edit && !/^"[^"\r\n]{1,128}"$/.test(edit.etag)) throw new Error("A valid revision is required.");
  // Publication belongs to a separate action which also validates media.
  if (manifest.publicationStatus === "published") throw new Error("Publishing is disabled.");
  const body = JSON.stringify(manifest);
  if (new TextEncoder().encode(body).byteLength > manifestLimit) throw new Error("Project manifest exceeds the size limit.");
  return write(`projects/${slug}/project.json`, body, edit ? { ifMatch: edit.etag } : { allowOverwrite: false });
}
