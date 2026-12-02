import "server-only";
import { localReviewStore } from "./local-review-store";
import { get, head } from "@vercel/blob";
import { dearEvanHansenCard, dearEvanHansenStudy, dearEvanHansenFilms } from "@/content/dear-evan-hansen";
export const reviewProjects = {
  "dear-evan-hansen-2026": { card: dearEvanHansenCard, study: dearEvanHansenStudy, films: dearEvanHansenFilms,
    files: ["vertical-01.mp4", "vertical-01.jpg", "vertical-02.mp4", "vertical-02.jpg"] },
};
export function localReviewEnabled() {
  return process.env.NODE_ENV === "development" && process.env.STUDIO_LOCAL_DEV === "1" && !process.env.VERCEL &&
    process.env.STUDIO_ORIGIN === "http://localhost:3000" && (!!process.env.STUDIO_REVIEW_MEDIA_DIR || (!!process.env.STUDIO_REVIEW_BLOB_STORE_ID &&
    !!(process.env.STUDIO_REVIEW_BLOB_TOKEN || process.env.STUDIO_REVIEW_BLOB_OIDC)));
}
export function reviewProject(slug: string) { return Object.hasOwn(reviewProjects, slug) ? reviewProjects[slug as keyof typeof reviewProjects] : null; }
export function reviewStore(slug: string, filename: string) {
  if (!localReviewEnabled() || !reviewProject(slug)?.files.includes(filename)) throw Error("Review unavailable");
  if (process.env.STUDIO_REVIEW_MEDIA_DIR) return localReviewStore(process.env.STUDIO_REVIEW_MEDIA_DIR, slug, filename, process.env.STUDIO_REVIEW_FILE_MAP ? JSON.parse(process.env.STUDIO_REVIEW_FILE_MAP) : undefined);
  const pathname = `projects/${slug}/${filename}`;
  const options = { storeId: process.env.STUDIO_REVIEW_BLOB_STORE_ID,
    ...(process.env.STUDIO_REVIEW_BLOB_TOKEN ? { token: process.env.STUDIO_REVIEW_BLOB_TOKEN } : { oidcToken: process.env.STUDIO_REVIEW_BLOB_OIDC }),
    abortSignal: AbortSignal.timeout(10000) };
  return { metadata: () => head(pathname, options), read: async (_: string, range?: string) => {
    const r = await get(pathname, { ...options, access: "private", useCache: false, ...(range ? { headers: { Range: range } } : {}) });
    return r ? { stream: r.stream, headers: r.headers } : null;
  } };
}
