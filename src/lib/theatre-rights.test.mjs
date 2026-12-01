import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
test('closed theatre gate blocks every active film/poster and legacy alias before storage access', async () => {
  const source = readFileSync(new URL('../app/api/project-media/[slug]/[filename]/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const exports = {}; let calls = 0;
  const requireMock = name => {
    if (name.includes('content/dear-evan-hansen')) return {dearEvanHansenMediaApproved:false,dearEvanHansenMediaSlug:'dear-evan-hansen-2026'};
    if (name.includes('project-blob')) return {getLiveManifest:()=>{throw Error('Unexpected storage access');},projectAssetStore:()=>{throw Error('Unexpected storage access');}};
    if (name.includes('project-media')) return {serveProjectMedia:()=>{calls++;return new Response(null,{status:404});}};
    throw Error(name);
  };
  new Function('require','exports',code)(requireMock,exports);
  for (const slug of ['dear-evan-hansen-2026','dear-evan-hansen']) for (const filename of ['vertical-01.mp4','vertical-02.mp4','vertical-01.jpg','vertical-02.jpg']) {
    const response=await exports.GET(new Request('https://example.test/media'),{params:Promise.resolve({slug,filename})});
    assert.equal(response.status,404);assert.equal(response.headers.get('cache-control'),'no-store');
  }
  assert.equal(calls,0);
  await exports.GET(new Request('https://example.test/media'),{params:Promise.resolve({slug:'oslo-before-the-winter',filename:'landscape-01.mp4'})});
  assert.equal(calls,1);
});
