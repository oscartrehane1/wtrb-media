type Recovery = { id: string; name: string; size: number; modified: number };
const recoveryKey = "wtrb:s3-poc-upload";
export function forgetStudioS3Upload() { localStorage.removeItem(recoveryKey); }
async function operation(body: object) {
  const response = await fetch("/studio/media/s3", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error("S3 upload operation failed");
  return response.json();
}
/** Only the opaque asset ID and local file identity persist; no credentials or signed URLs. */
export async function uploadStudioS3(file: File, filename: string, mime: string, progress: (value: number) => void) {
  let previous: Recovery | null = null;
  try { previous = JSON.parse(localStorage.getItem(recoveryKey) ?? "null"); } catch { /* New upload. */ }
  const matched = previous?.name === file.name && previous?.size === file.size && previous?.modified === file.lastModified;
  const session = matched ? await operation({ action: "status", id: previous!.id }) : await operation({ action: "start", filename, size: file.size, mime });
  localStorage.setItem(recoveryKey, JSON.stringify({ id: session.id, name: file.name, size: file.size, modified: file.lastModified }));
  if (!session.complete) {
    // Filename/size/mtime are NOT proof of identical contents. Skip a recovered part only
    // after matching its S3 checksum to the freshly hashed local bytes.
    for (let offset = 0, number = 1; session.phase !== "verifying" && offset < file.size; offset += session.partBytes, number++) {
      const part = file.slice(offset, offset + session.partBytes);
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await part.arrayBuffer()));
      const checksum = btoa(String.fromCharCode(...digest));
      if (session.parts?.some((p: { number: number; checksum: string; size: number }) => p.number === number && p.checksum === checksum && p.size === part.size)) {
        progress(Math.min(99, Math.round((offset + part.size) / file.size * 100)));
        continue;
      }
      const signed = await operation({ action: "part", id: session.id, partNumber: number, checksum });
      const response = await fetch(signed.url, { method: "PUT", headers: { "x-amz-checksum-sha256": checksum }, body: part, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error("S3 part upload failed");
      progress(Math.min(99, Math.round((offset + part.size) / file.size * 100)));
    }
    await operation({ action: "complete", id: session.id });
  }
  localStorage.removeItem(recoveryKey);
  progress(100);
}
