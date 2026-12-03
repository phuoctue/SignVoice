import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';

test('V101 worker reports actual GPU initialization failure and still initializes CPU', () => {
  const run = spawnSync(process.execPath,[fileURLToPath(new URL('./fixtures/V101-worker-probe.mjs',import.meta.url))],{encoding:'utf8',timeout:15000});
  assert.equal(run.status,0,run.stderr || run.stdout);
});
