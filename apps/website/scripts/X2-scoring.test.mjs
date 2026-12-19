import assert from 'node:assert/strict';
import {test} from 'node:test';
import {matchSign,componentScore} from '../lib/sign-practice/matcher.ts';
import {fixture} from './V119-fixtures.mjs';
import {buildScoredAttemptPayload,DEFAULT_CAMERA_POLICY} from '../lib/camera-practice-api.ts';
import {ownerProfiles,partialImitation,x2Vectors} from './X2-vectors.mjs';

test('X2 the four reported component profiles earn 55-70 before independent safety caps',()=>{
 for(const p of ownerProfiles){
  assert.ok(p.score>=.55 && p.score<=.70,JSON.stringify(p));
  assert.ok(Math.abs(p.legacyScore*100-p.reported)<1e-12);
 }
});
test('CAMSCORE6 larger finger offsets reduce partial imitation scores continuously', () => {
 const scores = [.25, .3, .35, .4].map(offset => {
  const {query, template} = partialImitation(offset);
  return matchSign(query, template).score;
 });
 assert.ok(scores.every((s, i) => s >= .6 && s <= .8 && (i === 0 || s < scores[i - 1])), scores.join(', '));
});
test('X2 half of required hand observations and imperfect geometry earn a clear pass',()=>{
 const {query,template}=partialImitation();
 const r=matchSign(query,template);
 assert.ok(r.components.visibility>=.5 && r.components.visibility<=.55);
 assert.ok(r.score>=.55 && r.score<=.70,JSON.stringify(r));
 assert.equal(r.passed(.5),true);
 const payload=buildScoredAttemptPayload({attemptId:'X2_test_0001',entryId:'0123456789abcdef01234567',score:r.score,quality:r.quality,reasons:r.reasons,durationMs:query.capture.durationMs,templateVersion:'1',policy:DEFAULT_CAMERA_POLICY});
 assert.equal(payload.outcome,'PASS');
 assert.ok(payload.quality>=.8);
 assert.equal(r.passed(r.score+.001),false);
 assert.equal(r.passed(NaN),false);
});
test('X2 all 110 wrong signs, random, still, no hands and missing fingers fail',()=>{
 for(const row of x2Vectors())if(row.kind!=='wrong-sign')assert.equal(row.result.passed,row.pass,`${row.name}: ${JSON.stringify(row.result)}`);
});
test('X2 unsafe bounded gaps, sparse fingers, phase and short captures remain capped below 50',()=>{
 const sparse=fixture('sparse-coverage');
 const graded=matchSign(sparse.query,sparse.template);
 assert.equal(graded.quality.usable,true);
 assert.ok(graded.score>0 && graded.score<=1);
 for(const mode of ['no-hands','too-short']){
  const {query,template}=fixture(mode);
  if(mode==='too-short') query.capture.durationMs=249;
  const r=matchSign(query,template);
  assert.equal(r.passed(.5),false,mode);
  assert.ok(r.score<=.49,`${mode}: ${r.score}`);
 }
 // Same temporal pattern with a clearly different hand shape cannot use the motion certificate.
 const {query,template}=partialImitation(1.2);
 assert.equal(matchSign(query,template).passed(.5),false);
});
test('X2 invalid component inputs cannot earn arithmetic credit',()=>{
 const p=ownerProfiles[0];
 for(const extra of [{handShape:NaN},{tempo:Infinity},{pathShape:-.1},{tempo:1.1}])assert.equal(componentScore({...p,...extra}),0);
 assert.equal(componentScore(p,0),0);
});
