import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';
import{localReviewStore,validateReviewDirectory}from'./local-review-store.ts';import{streamApprovedVideo}from'./private-video.ts';
test('external local review streams exact ranges and JPEGs without Blob and rejects traversal/symlinks',async()=>{
 const root=await mkdtemp(join(tmpdir(),'wtrb-local-review-'));const slug='dear-evan-hansen-2026';await mkdir(join(root,slug));
 try{await writeFile(join(root,slug,'vertical-01.mp4'),Buffer.from('0123456789'));await writeFile(join(root,slug,'vertical-01.jpg'),Buffer.from([255,216,255,217]));
 await writeFile(join(root,'Export Poster.jpg'),Buffer.from([255,216,255,217]));
 const mapped=localReviewStore(root,slug,'vertical-01.jpg',{[slug+'/vertical-01.jpg']:'Export Poster.jpg'});
 assert.equal((await mapped.metadata()).size,4);
 assert.throws(()=>localReviewStore(root,slug,'vertical-01.jpg',{[slug+'/vertical-01.jpg']:'../Export Poster.jpg'}));
 assert.ok(await validateReviewDirectory(root));await assert.rejects(validateReviewDirectory(process.cwd()));
 const store=localReviewStore(root,slug,'vertical-01.mp4');assert.equal((await store.metadata()).contentType,'video/mp4');
 const response=await streamApprovedVideo(new Request('http://localhost/video',{headers:{range:'bytes=2-5'}}),'vertical-01.mp4',store);assert.equal(response.status,206);assert.equal(await response.text(),'2345');assert.equal(response.headers.get('content-range'),'bytes 2-5/10');
 const bad=await streamApprovedVideo(new Request('http://localhost/video',{headers:{range:'bytes=99-100'}}),'vertical-01.mp4',store);assert.equal(bad.status,416);
 assert.equal((await localReviewStore(root,slug,'vertical-01.jpg').metadata()).contentType,'image/jpeg');assert.throws(()=>localReviewStore(root,slug,'../other.mp4'));
 await symlink(join(root,slug,'vertical-01.mp4'),join(root,slug,'vertical-02.mp4'));await assert.rejects(localReviewStore(root,slug,'vertical-02.mp4').metadata());
 }finally{await rm(root,{recursive:true,force:true});}
});
