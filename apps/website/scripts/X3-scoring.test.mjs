import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import viStudy from '../messages/vi/learningStudy.ts';
import {matchSign,componentScore,decodeTemplate} from '../lib/sign-practice/matcher.ts';
import {componentAdvice} from '../lib/sign-practice/coach.ts';
import {framingAttempt,x3Vectors} from './X3-vectors.mjs';
import {buildScoredAttemptPayload,DEFAULT_CAMERA_POLICY} from '../lib/camera-practice-api.ts';

test('X3 left hand outside frame earns nonzero capped feedback with 95% quality',()=>{
 const {query,template}=framingAttempt(),r=matchSign(query,template);
 assert.equal(r.quality.coverage,.95);
 assert.ok(r.score>=.4 && r.score<=.49,JSON.stringify(r));
 assert.equal(r.passed(.5),false);
 for(const adviceVariant of [0,1])assert.match(componentAdvice({components:r.components,adviceVariant})[0],/Tay trái.*khung camera.*ngồi lùi/);
 const payload=buildScoredAttemptPayload({attemptId:'X3_test_0001',entryId:'0123456789abcdef01234567',score:r.score,quality:r.quality,reasons:r.reasons,durationMs:query.capture.durationMs,templateVersion:'1',policy:DEFAULT_CAMERA_POLICY});
 assert.equal(payload.outcome,'FAIL');
 assert.equal(payload.score,r.score);
});
test('X3 half of left hand observations and good right hand can pass without inventing masks',()=>{
 for(const v of x3Vectors())assert.equal(v.result.passed,v.pass,JSON.stringify(v.result));
 const {query,template}=framingAttempt(.5),r=matchSign(query,template);
 const reference=decodeTemplate(template);
 let present=0,required=0;
 for(let t=0;t<query.frames;t++)for(let h=0;h<2;h++)if(reference.mask[t*134+h*63+27]){required++;present+=query.mask[t*134+h*63+27];}
 assert.equal(r.components.scoringVisibility,present/required);
 assert.ok(r.score>.5);
});
test('X3 reported bars have arithmetic credit even below 50% hand visibility',()=>{
 assert.ok(componentScore({handShape:.26,pathShape:.39,tempo:.7,visibility:0,scoringVisibility:19/37})>.5);
});
test('X3 wide preview preserves containment, framing and controls',()=>{
 const base=new URL('../app/(app)/app/tu-dien/camera-practice/',import.meta.url);
 const css=readFileSync(new URL('camera-practice.css',base),'utf8');
 const panel=readFileSync(new URL('camera-practice-panel.tsx',base),'utf8');
 assert.match(css,/100dvh - 360px/);
 assert.match(css,/70dvh/);
 assert.match(css,/object-fit: contain/);
 assert.doesNotMatch(css,/\.cam-viewport\s*\{[^}]*aspect-ratio:\s*4\s*\/\s*3/);
 const catalog=Object.values(viStudy);
 assert.ok(catalog.includes("ngồi lùi ra để thấy cả hai tay"));
 assert.ok(catalog.includes("Đặt đầu, hai vai và hai tay trong khung"));
});
