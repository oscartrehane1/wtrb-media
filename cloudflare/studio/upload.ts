import { parseStudioAsset } from "../../src/lib/studio-assets";
type Recovery = {
  id: string;
  name: string;
  size: number;
  modified: number;
  parts: { partNumber: number; etag: string; checksum: string }[];
};
async function operation(body: object) {
  const r = await fetch("/studio/media/r2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error("Upload unavailable");
  return r.json();
}
export async function uploadPresigned(
  path: string,
  file: File,
  options: {
    projectSlug: string;
    onUploadProgress?: (p: { percentage: number }) => void;
  },
) {
  let previous: Recovery | null = null;
  try {
    previous = JSON.parse(localStorage.getItem("wtrb:r2-upload") ?? "null");
  } catch {
    /* Fresh upload. */
  }
  let record: Recovery =
    previous &&
    previous.name === file.name &&
    previous.size === file.size &&
    previous.modified === file.lastModified
      ? previous
      : {
          id: path.slice("studio-assets/".length),
          name: file.name,
          size: file.size,
          modified: file.lastModified,
          parts: [],
        };
  const a = parseStudioAsset(record.id);
  if (!a) throw Error("Invalid asset");
  let state;
  try {
    state = await operation({ action: "status", id: record.id });
  } catch {
    record = { ...record, parts: [] };
    state = await operation({
      action: "start",
      id: record.id,
      filename: a.filename,
      projectSlug: options.projectSlug,
      size: file.size,
      mime: a.mime,
    });
  }
  localStorage.setItem("wtrb:r2-upload", JSON.stringify(record));
  if (!state.complete) {
    for (
      let offset = 0, number = 1;
      offset < file.size;
      offset += state.partBytes, number++
    ) {
      const chunk = file.slice(offset, offset + state.partBytes),
        hash = new Uint8Array(
          await crypto.subtle.digest("SHA-256", await chunk.arrayBuffer()),
        );
      const checksum = btoa(String.fromCharCode(...hash));
      if (
        !record.parts.some(
          (p) => p.partNumber === number && p.checksum === checksum,
        )
      ) {
        const signed = await operation({
          action: "part",
          id: record.id,
          partNumber: number,
          checksum,
        });
        const r = await fetch(signed.url, {
          method: "PUT",
          headers: { "x-amz-checksum-sha256": checksum },
          body: chunk,
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        const etag = r.headers.get("etag");
        if (!r.ok || !etag) throw Error("Upload failed");
        record.parts = record.parts.filter((p) => p.partNumber !== number);
        record.parts.push({
          partNumber: number,
          etag: etag.replaceAll('"', ""),
          checksum,
        });
        localStorage.setItem("wtrb:r2-upload", JSON.stringify(record));
      }
      options.onUploadProgress?.({
        percentage: Math.min(
          99,
          Math.round(((offset + chunk.size) / file.size) * 100),
        ),
      });
    }
    await operation({
      action: "complete",
      id: record.id,
      parts: record.parts
        .sort((a, b) => a.partNumber - b.partNumber)
        .map(({ partNumber, etag }) => ({ partNumber, etag })),
    });
  }
  localStorage.removeItem("wtrb:r2-upload");
  options.onUploadProgress?.({ percentage: 100 });
}
