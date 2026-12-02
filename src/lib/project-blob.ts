import "server-only";
import { BlobNotFoundError, get, head, list } from "@vercel/blob";
import { unstable_cache } from "next/cache";
import { discoverProjects, readManifest, type ProjectStore } from "./project-discovery";
import { osloSlug, projectPrefix } from "./project-manifest";

const configured = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
async function readPrivateBlob(pathname: string, signal: AbortSignal, range?: string) {
  try {
    return await get(pathname, { access: "private", useCache: false, abortSignal: signal, ...(range ? { headers: { Range: range } } : {}) });
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}
export async function privateBlobMetadata(pathname: string) {
  try {
    return await head(pathname, { abortSignal: AbortSignal.timeout(10_000) });
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}
const store: ProjectStore = {
  list: (options) => list({ ...options, abortSignal: AbortSignal.timeout(10_000) }),
  manifest: async (pathname) => {
    const result = await readPrivateBlob(pathname, AbortSignal.timeout(10_000));
    return result?.statusCode === 200 ? { size: result.blob.size, stream: result.stream, etag: result.blob.etag } : null;
  },
};
const catalogue = unstable_cache(() => discoverProjects(store), ["project-catalogue-v1"], { revalidate: 60 });

export async function getProjectCatalogue() {
  if (!configured()) return { projects: [], legacyOslo: true };
  try {
    return await catalogue();
  } catch {
    console.warn("Project catalogue unavailable.");
    return { projects: [], legacyOslo: false };
  }
}

// Publication is checked live, never against the cached homepage catalogue.
export function getLiveManifest(slug: string) {
  return configured() ? readManifest(store, slug) : Promise.resolve({ kind: "missing" } as const);
}

export async function allowLegacyOslo() {
  const result = await getLiveManifest(osloSlug);
  return result.kind === "missing" || (result.kind === "valid" && result.manifest.publicationStatus === "published");
}

export function projectAssetStore(slug: string, filename: string, signal: AbortSignal) {
  const pathname = `${projectPrefix}${slug}/${filename}`;
  return {
    metadata: () => privateBlobMetadata(pathname),
    read: (_filename: string, range?: string) => readPrivateBlob(pathname, signal, range),
  };
}

/** Locally approved editorial metadata; discover uploaded assets using the shared resolver. */
export async function getEditorialProject(manifest: import("./project-manifest").ProjectManifest) {
  if (!configured()) return null;
  const result = await discoverProjects({
    list: async options => {
      const result = await store.list({ ...options, prefix: `${projectPrefix}${manifest.slug}/` });
      return { ...result, blobs: [...result.blobs, ...(options.cursor ? [] : [{ pathname: `${projectPrefix}${manifest.slug}/project.json`, etag: "editorial", uploadedAt: new Date(0) }])] };
    },
    manifest: async pathname => pathname === `${projectPrefix}${manifest.slug}/project.json`
      ? { size: Buffer.byteLength(JSON.stringify(manifest)), stream: new Response(JSON.stringify(manifest)).body! } : null,
  });
  return result.projects.find(project => project.manifest.slug === manifest.slug) ?? null;
}
