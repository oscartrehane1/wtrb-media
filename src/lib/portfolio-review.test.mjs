import test from 'node:test';import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import ts from'typescript';
test('local review denies production, Vercel deployments and missing identities; files are explicitly scoped',()=>{
 const code=ts.transpileModule(readFileSync(new URL('./portfolio-review.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const result={};new Function('require','exports',code)(name=>name==='server-only'?{}:name==='@vercel/blob'?{get:()=>{throw Error('Unexpected network');},head:()=>{throw Error('Unexpected network');}}:{dearEvanHansenCard:{},dearEvanHansenStudy:{},dearEvanHansenFilms:{}},result);
 const keys=['NODE_ENV','STUDIO_LOCAL_DEV','VERCEL','STUDIO_ORIGIN','STUDIO_REVIEW_BLOB_STORE_ID','STUDIO_REVIEW_BLOB_TOKEN','STUDIO_REVIEW_BLOB_OIDC'];const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{Object.assign(process.env,{NODE_ENV:'development',STUDIO_LOCAL_DEV:'1',VERCEL:'',STUDIO_ORIGIN:'http://localhost:3000',STUDIO_REVIEW_BLOB_STORE_ID:'store_test',STUDIO_REVIEW_BLOB_TOKEN:'',STUDIO_REVIEW_BLOB_OIDC:'mock-only'});
 assert.equal(result.localReviewEnabled(),true);assert.equal(result.reviewProject('other'),null);assert.throws(()=>result.reviewStore('dear-evan-hansen-2026','../private.mp4'));
 process.env.NODE_ENV='production';assert.equal(result.localReviewEnabled(),false);process.env.NODE_ENV='development';process.env.VERCEL='1';assert.equal(result.localReviewEnabled(),false);
 }finally{for(const k of keys)if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}
});
