import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

test('CAMREV rejects reverse/30% movement and preserves normal/70% movement in shared parity vectors', () => {
  const vectors = JSON.parse(execFileSync(process.execPath, [
    fileURLToPath(new URL('../../../test/camera_practice/export_camscore_vectors.mjs', import.meta.url)),
    fileURLToPath(new URL('../', import.meta.url)),
  ], {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}));
  for (const [name, passed] of [['camrevNormal', true], ['camrevReverse', false], ['camrevPhase30', false], ['camrevPhase70', true]]) {
    const {result} = vectors.cases.find(row => row.name === name);
    assert.equal(result.passed, passed, name);
    if (!passed) assert.ok(result.score < .5, name);
  }
});
