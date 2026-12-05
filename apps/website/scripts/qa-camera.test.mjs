import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cameraArgs} from './qa-camera.cjs';

test('QA camera refuses production, missing build mode, and remote targets', () => {
  for (const NODE_ENV of [undefined, 'production']) assert.throws(() => cameraArgs({NODE_ENV}), /requires NODE_ENV/);
  for (const F4_QA_ORIGIN of ['https://signvoice-test.onrender.com', 'http://localhost:4241', 'http://127.0.0.1:4201']) assert.throws(() => cameraArgs({NODE_ENV: 'test', F4_QA_ORIGIN}), /isolated F4/);
  const args = cameraArgs({NODE_ENV: 'development'});
  assert.ok(args.includes('--use-fake-device-for-media-stream'));
  assert.equal(args.at(-1), 'http://127.0.0.1:4241/app/tu-dien');
});
