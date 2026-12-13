#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Relative to public/, matching asl-assets.mjs, lib/asl/assets.ts and the proxy's aslAsset.
const assets = [
  'asl/models/model.original.onnx',
  'asl/vendor/mediapipe/models/holistic_landmarker.task',
  'asl/models/model-meta.original.json',
  'asl/models/labels.json',
  'asl/vendor/mediapipe/wasm/vision_wasm_internal.js',
  'asl/vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  'asl/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.js',
  'asl/vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
  'asl/vendor/ort/ort-wasm-simd-threaded.mjs',
  'asl/vendor/ort/ort-wasm-simd-threaded.wasm',
];

function check(root) {
  let failures = 0;
  for (const asset of assets) {
    try {
      const stat = fs.statSync(path.join(root, asset));
      console.log(`${asset}: ${stat.size} bytes`);
      if (!stat.isFile() || stat.size === 0) {
        console.error(`FAIL ${asset}: ${stat.isFile() ? 'empty file' : 'not a regular file'}`);
        failures++;
      }
    } catch (error) {
      console.error(`FAIL ${asset}: ${error.code || error.message}`);
      failures++;
    }
  }
  console.log(`${failures ? 'FAIL' : 'PASS'}: ${assets.length - failures}/${assets.length} ASL files non-empty in ${root}`);
  return failures ? 1 : 0;
}

function selfTest() {
  const assert = require('node:assert/strict');
  const { spawnSync } = require('node:child_process');
  const tempRoot = path.join(require('node:os').tmpdir(), 'signvoice-p6');
  fs.mkdirSync(tempRoot, { recursive: true });
  const fixture = fs.mkdtempSync(path.join(tempRoot, 'asl-'));
  const run = () => {
    const result = spawnSync(process.execPath, [__filename, fixture], { encoding: 'utf8' });
    if (result.error) throw result.error;
    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
    return result;
  };
  try {
    for (const asset of assets) {
      const target = path.join(fixture, asset);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, 'fixture');
    }
    const full = run();
    assert.equal(full.status, 0);
    for (const asset of assets) assert.ok(full.stdout.includes(`${asset}: 7 bytes`));
    const wasm = 'asl/vendor/ort/ort-wasm-simd-threaded.wasm';
    fs.unlinkSync(path.join(fixture, wasm));
    const missing = run();
    assert.equal(missing.status, 1);
    assert.ok(missing.stderr.includes(`FAIL ${wasm}: ENOENT`));
    fs.writeFileSync(path.join(fixture, wasm), '');
    const empty = run();
    assert.equal(empty.status, 1);
    assert.ok(empty.stderr.includes(`FAIL ${wasm}: empty file`));
    console.log('Self-test PASS: full fixture, missing WASM, empty WASM (not an image verification).');
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}

if (process.argv.length === 3 && process.argv[2] === '--self-test') {
  selfTest();
} else if (process.argv.length === 3) {
  process.exitCode = check(path.resolve(process.argv[2]));
} else {
  console.error('Usage: node check-asl-test-image.cjs <public-directory> | --self-test');
  console.error('TEST image public directory: /app/apps/website/public');
  process.exitCode = 1;
}
