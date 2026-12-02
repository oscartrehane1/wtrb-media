import "server-only";
import { BlobNotFoundError, get, list, put } from "@vercel/blob";
import { saveStudioProject } from "./studio-projects";
import { osloSlug } from "./project-manifest";
import { caseStudies } from "@/content/case-studies";
import { studioDashboard } from "./studio-dashboard";
import { readManifest } from "./project-discovery";
import { studioStorage } from "./studio-storage";

type Storage = NonNullable<ReturnType<typeof studioStorage>>;
const credentials = (storage: Storage) => storage.kind === "development"
  ? { oidcToken: storage.oidcToken, storeId: storage.storeId }
  : { storeId: storage.storeId };

export function getStudioManifest(storage: Storage, slug: string) {
  return readManifest({
    manifest: async pathname => {
      try {
        const result = await get(storage.kind === "production" ? pathname.replace(/^projects\//, "studio-projects/") : pathname, {
          ...credentials(storage), access: "private", useCache: false, abortSignal: AbortSignal.timeout(10_000),
        });
        return result?.statusCode === 200
          ? { size: result.blob.size, stream: result.stream, etag: result.blob.etag } : null;
      } catch (error) {
        if (error instanceof BlobNotFoundError) return null;
        throw error;
      }
    },
  }, slug);
}

/** Not a Server Action. Do not expose this through a route without an admin guard. */
export async function saveStudioDraft(storage: Storage, input: Parameters<typeof saveStudioProject>[0]) {
  if (input.edit) {
    const current = await getStudioManifest(storage, input.slug);
    if (current.kind !== "valid" || current.manifest.publicationStatus === "published" || current.etag !== input.edit.etag) {
      throw new Error("The draft changed or is no longer editable.");
    }
  }
  return saveStudioProject(input, (pathname, body, conditions) => put(storage.kind === "production" ? pathname.replace(/^projects\//, "studio-projects/") : pathname, body, {
    ...conditions,
    ...("ifMatch" in conditions ? { allowOverwrite: true } : {}),
    ...credentials(storage),
    access: "private",
    addRandomSuffix: false,
    contentType: "application/json; charset=utf-8",
    abortSignal: AbortSignal.timeout(10_000),
  }));
}

export function getStudioDashboard(storage: Storage | null) {
  if (!storage) return studioDashboard(null);
  const signal = AbortSignal.timeout(10_000);
  return studioDashboard({
    list: async cursor => {
      const result = await list({ ...credentials(storage), prefix: storage.kind === "production" ? "studio-projects/" : "projects/", limit: 500, cursor, abortSignal: signal });
      return { ...result, blobs: result.blobs.map(blob => ({ ...blob, pathname: storage.kind === "production" ? blob.pathname.replace(/^studio-projects\//, "projects/") : blob.pathname })) };
    },
    manifest: slug => getStudioManifest(storage, slug),
    legacyTitle: caseStudies.find(project => project.slug === osloSlug)!.title,
    publicCovers: false,
  });
}
