import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
const local = process.argv[2] === '--media-dir';
const dir = process.argv[local ? 3 : 2];
if (!dir || (!local && !dir.startsWith('/private/tmp/'))) throw Error('Review directory required');
const source = local ? {} : parseEnv(readFileSync(resolve(dir, '.env.blob-review'), 'utf8'));
let mediaDirectory = '';
let fileMap = '';
const mapIndex = process.argv.indexOf('--file-map');
if (mapIndex >= 0) {
 if (!local || !process.argv[mapIndex + 1]) throw Error('Local mapping file required');
 const parsed = JSON.parse(readFileSync(process.argv[mapIndex + 1], 'utf8'));
 if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.values(parsed).some(value => typeof value !== 'string')) throw Error('Invalid file mapping');
 fileMap = JSON.stringify(parsed);
}
if (local) {
 const { validateReviewDirectory } = await import('../src/lib/local-review-store.ts');
 mediaDirectory = await validateReviewDirectory(dir);
}
if (!local && (!source.BLOB_STORE_ID || !(source.VERCEL_OIDC_TOKEN || source.BLOB_READ_WRITE_TOKEN))) throw Error('Blob identity missing');
const env = { ...process.env, NODE_ENV: 'development', STUDIO_LOCAL_DEV: '1', VERCEL: '', STUDIO_S3_POC: '0',
  BLOB_STORE_ID: '', BLOB_READ_WRITE_TOKEN: '', VERCEL_OIDC_TOKEN: '',
  STUDIO_REVIEW_FILE_MAP: fileMap, STUDIO_REVIEW_MEDIA_DIR: mediaDirectory, STUDIO_REVIEW_BLOB_STORE_ID: source.BLOB_STORE_ID ?? '', STUDIO_REVIEW_BLOB_TOKEN: source.BLOB_READ_WRITE_TOKEN ?? '', STUDIO_REVIEW_BLOB_OIDC: source.VERCEL_OIDC_TOKEN ?? '' };
const child = spawn(process.execPath, [resolve('node_modules/next/dist/bin/next'), 'dev', '--hostname', 'localhost', '--port', '3000'], { env, stdio: 'inherit' });
child.on('exit', code => { process.exitCode = code ?? 1; });
