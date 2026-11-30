import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

for (const code of ['CAMERA_TEMPLATE_UNAVAILABLE', 'CAMERA_TEMPLATE_MISMATCH', 'NETWORK', '429']) {
  test(`camera hook executes POST recovery and retry policy for ${code}`, () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/camera-hook-probe.mjs', import.meta.url)), code], {
      encoding: 'utf8', timeout: 15000,
    });
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
    const receipt = JSON.parse(result.stdout.trim());
    assert.equal(receipt.code, code);
    assert.equal(receipt.phase, 'result');
  });
}
