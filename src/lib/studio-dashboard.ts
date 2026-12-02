import { isProjectSlug, osloSlug, parseProjectFilename } from "./project-manifest.ts";
import type { readManifest } from "./project-discovery.ts";

type Entry = { pathname: string; uploadedAt: Date; size: number; etag: string };
type Source = {
  list(cursor?: string): Promise<{ blobs: Entry[]; hasMore: boolean; cursor?: string }>;
  manifest(slug: string): ReturnType<typeof readManifest>;
  legacyTitle: string;
  publicCovers?: boolean;
};

export type StudioProject = {
  slug: string; title: string; status: "draft" | "ready" | "published" | "legacy";
  updated: number | null; cover: string | null; featured: boolean; editable: boolean;
};

export async function studioDashboard(source: Source | null) {
  if (!source) return { kind: "unconfigured" } as const;
  try {
    const objects = new Map<string, Entry>();
    const cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 8; page++) {
      const result = await source.list(cursor);
      for (const entry of result.blobs) {
        const prior = objects.get(entry.pathname);
        if (!prior || entry.uploadedAt > prior.uploadedAt ||
          (+entry.uploadedAt === +prior.uploadedAt && entry.etag > prior.etag)) objects.set(entry.pathname, entry);
      }
      if (!result.hasMore) break;
      if (page === 7 || !result.cursor || cursors.has(result.cursor)) throw new Error("Inventory budget exceeded");
      cursors.add(result.cursor);
      cursor = result.cursor;
    }
    const slugs = new Set([osloSlug]);
    let media = 0, bytes = 0;
    for (const { pathname, size } of objects.values()) {
      const match = /^projects\/([^/]+)\/([^/]+)$/.exec(pathname);
      if (match && isProjectSlug(match[1])) {
        if (match[2] === "project.json") slugs.add(match[1]);
        else if (parseProjectFilename(match[2])) media++;
      }
      bytes += Number.isSafeInteger(size) && size >= 0 ? size : NaN;
    }
    if (slugs.size > 100) throw new Error("Manifest budget exceeded");
    const projects: StudioProject[] = [];
    let unreadable = 0;
    const candidates = [...slugs];
    for (let offset = 0; offset < candidates.length; offset += 8) {
      await Promise.all(candidates.slice(offset, offset + 8).map(async (slug) => {
        const result = await source.manifest(slug);
        const prefix = `projects/${slug}/`;
        const object = objects.get(prefix + "project.json");
        if (result.kind === "missing" && slug === osloSlug && !object) {
          projects.push({ slug, title: source.legacyTitle, status: "legacy", updated: null, cover: null, featured: false, editable: false });
          return;
        }
        if (result.kind !== "valid") { unreadable++; return; }
        const { manifest, etag } = result;
        const status = manifest.publicationStatus;
        const cover = source.publicCovers && status === "published" ? objects.get(prefix + "cover.webp") ?? objects.get(prefix + "cover.jpg") : undefined;
        const updated = object && object.etag === etag ? +object.uploadedAt : NaN;
        projects.push({
          slug, title: manifest.title, status, featured: manifest.featured,
          editable: status !== "published" && slug !== osloSlug && Boolean(etag),
          updated: Number.isFinite(updated) ? updated : null,
          cover: cover ? `/api/project-media/${slug}/${cover.pathname.slice(prefix.length)}?v=${encodeURIComponent(cover.etag)}-${+cover.uploadedAt}` : null,
        });
      }));
    }
    projects.sort((a, b) => (b.updated ?? -1) - (a.updated ?? -1) || Number(b.featured) - Number(a.featured) || a.slug.localeCompare(b.slug));
    return {
      kind: "ready", projects, unreadable, media, bytes: Number.isSafeInteger(bytes) ? bytes : null,
      published: unreadable ? null : projects.filter(project => ["published", "legacy"].includes(project.status)).length,
      drafts: unreadable ? null : projects.filter(project => ["draft", "ready"].includes(project.status)).length,
    } as const;
  } catch {
    return { kind: "unavailable" } as const;
  }
}
