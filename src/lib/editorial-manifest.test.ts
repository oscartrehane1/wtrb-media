import test from 'node:test';
import assert from 'node:assert/strict';
import {parseProjectManifest} from './project-manifest.ts';
import {dearEvanHansenManifest,dearEvanHansenStudy} from '../content/dear-evan-hansen.ts';
test('editorial paragraphs remain readable while discovery receives a valid published manifest',()=>{
 assert.ok(dearEvanHansenStudy.creativeStrategy.includes('\n\n'));
 assert.ok(parseProjectManifest(dearEvanHansenManifest,'dear-evan-hansen-2026'));
 assert.equal(dearEvanHansenManifest.publicationStatus,'published');
});
