import { open, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
export async function validateReviewDirectory(directory: string, repository = process.cwd()) {
  if (!isAbsolute(directory)) throw Error("Absolute local media directory required");
  const root = await realpath(directory), repo = await realpath(repository);
  const distance = relative(repo, root);
  if (!distance || (!distance.startsWith('..' + sep) && distance !== '..' && !isAbsolute(distance))) throw Error("Review media must stay outside the repository");
  return root;
}
export function localReviewStore(directory: string, slug: string, filename: string, files?: Readonly<Record<string, string>>) {
  // Caller additionally applies its explicit project/file registry allowlist.
  if (!/^[a-z0-9-]+$/.test(slug) || !/^(vertical|landscape)-[0-9]{2}\.(mp4|jpg)$/.test(filename)) throw Error("Invalid local review path");
  const mapped = files?.[`${slug}/${filename}`];
  if (files && (!mapped || basename(mapped) !== mapped || mapped.includes("\\") || !mapped.toLowerCase().endsWith(filename.endsWith('.mp4') ? '.mp4' : '.jpg'))) throw Error("Invalid or missing local media mapping");
  const acquire = async () => {
    const root = await validateReviewDirectory(directory);
    const path = mapped ? resolve(root, mapped) : resolve(root, slug, filename), actual = await realpath(path);
    if (actual !== path || !actual.startsWith(root + sep)) throw Error("Symlinked review media is not permitted");
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 1) { await handle.close(); throw Error("Media file unavailable"); }
    return { handle, stat };
  };
  return {
    metadata: async () => { const { handle, stat } = await acquire(); try { return { size: stat.size, contentType: filename.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4', etag: `"${stat.ino}-${stat.size}-${stat.mtimeMs}"` }; } finally { await handle.close(); } },
    read: async (_: string, range?: string) => {
      const { handle, stat } = await acquire();
      const match = range ? /^bytes=(\d+)-(\d+)$/.exec(range) : null;
      if (range && (!match || Number(match[1]) > Number(match[2]) || Number(match[2]) >= stat.size)) { await handle.close(); throw Error("Invalid range"); }
      const start = match ? Number(match[1]) : 0, end = match ? Number(match[2]) : stat.size - 1;
      return { stream: Readable.toWeb(handle.createReadStream({ start, end, autoClose: true })) as ReadableStream<Uint8Array>,
        headers: new Headers({ 'content-length': String(end - start + 1), ...(match ? { 'content-range': `bytes ${start}-${end}/${stat.size}` } : {}) }) };
    },
  };
}
