import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { corpus, cases, replay } from './V139-evaluate.mjs';
import { matchSign } from '../lib/sign-practice/matcher.ts';

test('CAMREV keeps reversed noisy V139 replays within the documented ceiling', () => {
  let count = 0, accepted = 0;
  for (const {word, template} of corpus) for (const variant of cases.filter(x => x !== 'second-missing')) {
    const query = replay(template, variant).query;
    const features = query.features.slice(), mask = query.mask.slice();
    for (let t = 0; t < query.frames; t++) {
      const start = (query.frames - 1 - t) * 134;
      query.features.set(features.subarray(start, start + 134), t * 134);
      query.mask.set(mask.subarray(start, start + 134), t * 134);
    }
    const result = matchSign(query, template);
    if (result.passed(.5)) {
      accepted++;
      console.log(`Reversed replay accepted: ${word}/${variant}: ${result.score}`);
    }
    count++;
  }
  assert.equal(count, 99);
  // Exact decoded reversals below must all fail; altered replays retain known symmetric/crop limits.
  assert.ok(accepted / count <= .12, `reversed replay accepts: ${accepted}/99`);
});

test('CAMREV rejects reverse and grades partial/normal movement in shared parity vectors', () => {
  const vectors = JSON.parse(execFileSync(process.execPath, [
    fileURLToPath(new URL('../../../test/camera_practice/export_camscore_vectors.mjs', import.meta.url)),
    fileURLToPath(new URL('../', import.meta.url)),
  ], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}));
  for (const [name, passed] of [['camrevNormal', true], ['camrevReverse', false], ['camrevPhase30', true], ['camrevPhase70', true]]) {
    const {result} = vectors.cases.find(row => row.name === name);
    assert.equal(result.passed, passed, name);
    if (!passed) assert.ok(result.score < .5, name);
  }
  assert.ok(vectors.cases.find(x=>x.name==='camrevPhase30').result.score < vectors.cases.find(x=>x.name==='camrevPhase70').result.score);
  const controls = vectors.cases.filter(row => row.query.startsWith('v6'));
  assert.equal(controls.length, 19);
  const partial = controls.find(row => row.query.startsWith('v6partial'));
  const missing = controls.find(row => row.query.startsWith('v6missing'));
  assert.ok(partial.result.score > missing.result.score && partial.result.score < 1);
  for (const {name, result} of controls) {
    assert.ok(result.passed && result.score >= .5, name + ' scored ' + result.score);
    assert.ok(result.quality.coverage >= .7, name);
    assert.equal(result.components.missingHand, undefined, name);
    if (/^v6 (fast|slow) /.test(name)) assert.equal(result.components.tempo, 1, name);
  }
  const negatives = vectors.cases.filter(row => row.query.startsWith('reject'));
  assert.equal(negatives.length, 26);
  assert.equal(vectors.rawGaps.length, 88 + 2 * 242);
  for (const row of vectors.rawGaps) {
    const label = JSON.stringify(row);
    if (row.seed === undefined) assert.ok(row.usable && row.score >= .5, label);
    else {
      assert.equal(row.score, 0, label);
      assert.equal(row.usable, false, label);
      assert.deepEqual(row.reasons, ['FROZEN_INPUT'], label);
    }
  }
  for (const {name, result} of negatives) {
    assert.equal(result.passed, false, name);
    assert.ok(result.score < .5, name + ' scored ' + result.score);
    assert.ok(!result.quality.penalties?.includes('SUPPORT_HAND'), name);
    if (name.startsWith('rejectLandmarkNoise')) {
      assert.equal(result.score, 0, name);
      assert.equal(result.quality.usable, false, name);
      assert.deepEqual(result.reasons, ['FROZEN_INPUT'], name);
    }
  }
  const reversed = vectors.cases.filter(row => row.query.startsWith('realReverse'));
  assert.equal(reversed.length, 11);
  for (const row of reversed) {
    assert.equal(row.result.passed, false, `${row.name}: ${row.result.score}`);
    assert.ok(row.result.score < .5, row.name);
  }
  for (const row of vectors.cases.filter(row => row.query.startsWith('realForward')))
    assert.equal(row.result.passed, true, row.name);
});
