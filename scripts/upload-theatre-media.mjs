// Explicitly invoked only after separate upload approval. Never called by build/deploy.
import { put } from '@vercel/blob';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
const allowed = new Set(['landscape-01.mp4','vertical-01.mp4','vertical-02.mp4','landscape-01.jpg','vertical-01.jpg','vertical-02.jpg']);
const [flag, file] = process.argv.slice(2);
if (flag !== '--approved-upload' || !file || !allowed.has(basename(file)) || !process.env.BLOB_STORE_ID || (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.VERCEL_OIDC_TOKEN)) {
  throw new Error('Explicit upload approval, exact approved filename and verified production Blob environment required.');
}
const info = await stat(file);
if (!info.isFile() || info.size < 1) throw new Error('File is unavailable or empty.');
await put('projects/dear-evan-hansen-2026/' + basename(file), createReadStream(file), {
  storeId: process.env.BLOB_STORE_ID, access: 'private', addRandomSuffix: false, allowOverwrite: false,
  contentType: file.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
});
console.log('Approved media uploaded create-only. No manifest was published.');
