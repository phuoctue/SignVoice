import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

for (const code of ['NO_CAMERA', 'PERMISSION_DENIED', 'CAMERA_BUSY']) {
  test(`camera hook offers NOT_APPLICABLE only after real ${code} failure`, () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/camera-hook-probe.mjs', import.meta.url)), code], {encoding: 'utf8', timeout: 15000});
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
    assert.equal(JSON.parse(result.stdout.trim()).phase, code === 'CAMERA_BUSY' ? 'camera_busy' : 'result');
  });
}

for (const code of ['CAMERA_TEMPLATE_UNAVAILABLE', 'CAMERA_TEMPLATE_MISMATCH', 'NETWORK', '429', 'UNSCORABLE', 'LOW_FPS_PASS', 'LOW_FPS_HAND_RETRY']) {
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

test('camera hook guards synchronous navigator.permissions.query throws and keeps unknown permission lane', () => {
  const preloadUrl = new URL('./fixtures/permissions-throw-preload.mjs', import.meta.url).href;
  const result = spawnSync(
    process.execPath,
    ['--import', preloadUrl, fileURLToPath(new URL('./fixtures/camera-hook-probe.mjs', import.meta.url)), 'NETWORK'],
    { encoding: 'utf8', timeout: 15000 },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
  const receipt = JSON.parse(result.stdout.trim());
  assert.equal(receipt.initialPermissionState, 'unknown');
  assert.equal(receipt.phase, 'result');
});

test('camera hook attaches and cleans up Permissions API change listener on unmount', () => {
  const preload = `data:text/javascript,${encodeURIComponent(
    "import assert from 'node:assert/strict';" +
      'let added=0,removed=0;' +
      "const status={state:'prompt',addEventListener(e,fn){if(e==='change'&&typeof fn==='function')added++;},removeEventListener(e,fn){if(e==='change'&&typeof fn==='function')removed++;}};" +
      "Object.defineProperty(globalThis,'navigator',{configurable:true,value:{permissions:{query:()=>Promise.resolve(status)}}});" +
      "globalThis.__onCameraHookCleanup=()=>{assert.equal(added,1,'must attach change listener');assert.equal(removed,1,'must remove change listener on unmount');};",
  )}`;
  const result = spawnSync(
    process.execPath,
    ['--import', preload, fileURLToPath(new URL('./fixtures/camera-hook-probe.mjs', import.meta.url)), 'NETWORK'],
    { encoding: 'utf8', timeout: 15000 },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
  const receipt = JSON.parse(result.stdout.trim());
  assert.equal(receipt.initialPermissionState, 'prompt');
  assert.equal(receipt.phase, 'result');
});

for (const code of ['LATE_CANCEL', 'LATE_UNMOUNT']) {
  test(`V53 camera hook ignores recording start after ${code}`, () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL('./fixtures/camera-hook-probe.mjs', import.meta.url)), code], {
      encoding: 'utf8', timeout: 15000,
    });
    assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
    assert.equal(JSON.parse(result.stdout.trim()).intervals, 0);
  });
}
