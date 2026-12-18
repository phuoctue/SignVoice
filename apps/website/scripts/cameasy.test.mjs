import assert from 'node:assert/strict';
import {test} from 'node:test';
import {corpus, replay, cases} from './V139-evaluate.mjs';
import {matchSign, decodeTemplate} from '../lib/sign-practice/matcher.ts';
import {buildScoredAttemptPayload, DEFAULT_CAMERA_POLICY} from '../lib/camera-practice-api.ts';

test('CAMEASY scores low FPS and partial hands with explainable graded penalties', () => {
  const template = corpus.find(x => x.word === 'bạn khỏe không').template;
  const query = decodeTemplate(template);
  for (const fps of [4, 5, 6.1]) {
    const low = {...query, fps, capture:{...query.capture, fps}};
    const r = matchSign(low, template);
    assert.equal(r.quality.usable, true, `fps ${fps}`);
    assert.equal(buildScoredAttemptPayload({attemptId:'cameasy_001', entryId:'0123456789abcdef01234567', score:r.score, quality:r.quality, reasons:r.reasons, durationMs:low.capture.durationMs, templateVersion:'1', policy:DEFAULT_CAMERA_POLICY}).outcome, 'PASS');
  }
  for (const sourceFrames of [3, 4, 5]) {
    const r = matchSign({...query, capture:{...query.capture, sourceFrames}}, template);
    assert.equal(r.quality.usable, true);
    assert.ok(r.quality.penalties.includes('SOURCE_FRAMES'));
    assert.ok(r.score > .5 && r.score <= 1);
  }
  const scores = [];
  for (const missing of [8, 12, 16]) {
    const mask = query.mask.slice();
    const seen = Array.from({length:query.frames},(_,t)=>t).filter(t=>query.mask[t*134+27]);
    for (const t of seen.slice(0,missing)) mask.fill(0, t*134, t*134+63);
    const r = matchSign({...query, mask}, template);
    assert.equal(r.quality.usable, true);
    assert.notEqual(r.score, .49);
    assert.ok(r.quality.penalties.length > 0);
    scores.push(r.score);
  }
  assert.ok(new Set(scores).size > 1, scores.join(','));
});

test('CAMEASY recall and invalid controls meet the owner targets', () => {
  let genuine = 0, normal = 0;
  for (const {template} of corpus) {
    for (const variant of cases.filter(x => x !== 'second-missing')) {
      const r = matchSign(replay(template, variant).query, template);
      genuine += +r.passed(.5);
      if (variant === 'normal') normal += +r.passed(.5);
    }
    const q = decodeTemplate(template);
    const reverse = {...q, features:q.features.slice(), mask:q.mask.slice()};
    for (let t=0;t<q.frames;t++) {
      const start=(q.frames-1-t)*134;
      reverse.features.set(q.features.subarray(start,start+134), t*134);
      reverse.mask.set(q.mask.subarray(start,start+134), t*134);
    }
    assert.equal(matchSign(reverse,template).score, 0, 'exact reverse');
    const nan = q.features.slice();
    nan[q.mask.findIndex(x=>x===1)] = NaN;
    for (const invalid of [
      {...q, features:nan},
      {...q, mask:new Uint8Array(q.mask.length)},
      {...q, capture:{...q.capture,durationMs:249}},
      {...q, features:Float64Array.from(q.features,(_v,i)=>q.features[i%134]),mask:Uint8Array.from(q.mask,(_v,i)=>q.mask[i%134])},
    ]) assert.equal(matchSign(invalid,template).score,0);
  }
  console.log(JSON.stringify({genuine,normal}));
  assert.ok(genuine>=90, `genuine ${genuine}/99`);
  assert.ok(normal>=10, `normal ${normal}/11`);
});
