/** Storage keys are independent of case-study URLs and presentation components. */
export const publicBucket = "wtrb-media-public-production";
export const knownProjects = {
  "oslo-before-the-winter": "oslo-2026",
  "dear-evan-hansen-2026": "dear-evan-hansen-2026",
} as const;
export const validSlug = (slug: string) =>
  slug.length <= 64 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
export function portfolioKey(slug: string, filename: string) {
  if (
    !validSlug(slug) ||
    !/^(horizontal|vertical)-(0[1-9]|[1-9][0-9]{1,2})\.(mp4|webm|jpg|webp)$/.test(
      filename,
    )
  )
    throw Error("Invalid portfolio asset");
  return `portfolio/${slug}/${filename}`;
}
export function photoKey(filename: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|webp)$/.test(filename))
    throw Error("Invalid photograph");
  return "projects/photography/" + filename;
}
export function privateAssetKey(slug: string, id: string) {
  if (
    !validSlug(slug) ||
    !/^[a-f0-9-]{36}\/[A-Za-z0-9][A-Za-z0-9_-]{0,119}\.(jpg|jpeg|png|webp|mp4|webm)$/.test(
      id,
    )
  )
    throw Error("Invalid private asset");
  return `portfolio/${slug}/assets/${id}`;
}
export function validPublicKey(key: string) {
  if (
    /^hero\/hero-(desktop|mobile)\.(mp4|webm)$/.test(key) ||
    key === "hero/hero-poster.jpg"
  )
    return true;
  if (key.startsWith("projects/photography/")) {
    try {
      return photoKey(key.slice(21)) === key;
    } catch {
      return false;
    }
  }
  const match = /^portfolio\/([^/]+)\/([^/]+)$/.exec(key);
  if (!match) return false;
  try {
    return portfolioKey(match[1], match[2]) === key;
  } catch {
    return false;
  }
}
