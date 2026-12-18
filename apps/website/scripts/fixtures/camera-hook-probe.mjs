import { i18nResolve } from './i18n-stubs.mjs';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Only React scheduling and capture I/O are replaced; the hook and API modules execute unchanged.
// shortcut: no DOM or concurrent scheduling; use a renderer when testing those React semantics.
const cells = [];
let cursor = 0, dirty = false, effects = [], render, view;
const changed = (a, b) => !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));
const hooks = {
  useState(initial) {
    const i = cursor++;
    cells[i] ??= { value: typeof initial === 'function' ? initial() : initial };
    return [cells[i].value, value => {
      const next = typeof value === 'function' ? value(cells[i].value) : value;
      if (!Object.is(next, cells[i].value)) { cells[i].value = next; dirty = true; }
    }];
  },
  useRef(initial) { const i = cursor++; cells[i] ??= { current: initial }; return cells[i]; },
  useCallback(fn, deps) {
    const i = cursor++;
    if (!cells[i] || changed(cells[i].deps, deps)) cells[i] = { fn, deps };
    return cells[i].fn;
  },
  useEffect(fn, deps) {
    const i = cursor++;
    if (!cells[i] || changed(cells[i].deps, deps)) {
      const previous = cells[i]; cells[i] = { deps };
      effects.push(() => { previous?.cleanup?.(); cells[i].cleanup = fn(); });
    }
  },
};
function flush() {
  for (let i = 0; i < 30; i++) {
    dirty = false; cursor = 0; view = render();
    const pending = effects; effects = []; for (const effect of pending) effect();
    if (!dirty) return;
  }
  throw new Error('Hook did not settle');
}
async function settle() {
  for (let i = 0; i < 8; i++) { await new Promise(resolve => setImmediate(resolve)); flush(); }
}
globalThis.__cameraHookTest = hooks;
const reactShim = `data:text/javascript,${encodeURIComponent('export const {useState,useRef,useCallback,useEffect}=globalThis.__cameraHookTest;')}`;
let captureCalls = 0, lateRecordingStart;
globalThis.__cameraCaptureTest = {
  CameraSession: class { async open() {
    const name = {NO_CAMERA: 'NotFoundError', PERMISSION_DENIED: 'NotAllowedError', CAMERA_BUSY: 'NotReadableError'}[process.argv[2]];
    if (name) throw Object.assign(new Error(name), {name});
  } dispose() {} },
  createPracticeCapture: captureOptions => {
    captureCalls++;
    return { dispose() {}, async warmPreview() {}, async prepare() { captureOptions.onDetectorReady({delegate:'CPU'}); return {frames:2,timestampsMs:[0,2200]}; }, async startAttempt(_template, options) {
      assert.equal(options.review.reviewed, false, 'policy authorization must not claim manual review');
      assert.equal(options.review.policyAllowed, true);
      captureOptions.onState('recording'); flush();
      if (process.argv[2].startsWith('LATE_')) {
        lateRecordingStart = captureOptions.onRecordingStart;
        await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('cancelled', 'AbortError')), { once: true }));
      }
      tick(2000);
      assert.equal(view.recordingMs, 0, 'HUD must wait for hands before spending recording budget');
      captureOptions.onRecordingStart();
      tick(300);
      assert.equal(view.recordingMs, 300, 'HUD clock must start with hand evidence');
      if (process.argv[2] === 'UNSCORABLE') return {score:.1,durationMs:3200,reasons:['HAND_COVERAGE','HAND_GAP','LOW_FPS'],quality:{usable:false,coverage:.9,poseCoverage:1,fps:3.2,durationMs:3200,motion:.05,referenceMotion:.06}};
      if (process.argv[2].startsWith('LOW_FPS_')) return {
        score: process.argv[2] === 'LOW_FPS_PASS' ? .94 : .4, durationMs: 3200,
        reasons: process.argv[2] === 'LOW_FPS_PASS' ? [] : ['HAND_COVERAGE'],
        components: {missingHand: process.argv[2] === 'LOW_FPS_PASS' ? undefined : 'left'},
        quality: {usable:true,coverage:.95,poseCoverage:.96,fps:6.1,durationMs:3200,motion:.05,referenceMotion:.06},
      };
      return { score: .94, durationMs: 3200, reasons: [], quality: {
        usable: true, coverage: .95, poseCoverage: .96, fps: 12, durationMs: 3200, motion: .05, referenceMotion: .06,
      } };
    } };
  },
};
const captureShim = `data:text/javascript,${encodeURIComponent('export const {CameraSession,createPracticeCapture}=globalThis.__cameraCaptureTest;')}`;
const hookUrl = new URL('../../app/(app)/app/tu-dien/camera-practice/use-camera-practice.ts', import.meta.url);
const loader = registerHooks({ resolve(specifier, context, next) {
  const intl = i18nResolve(specifier); if (intl) return intl;
  if (context.parentURL === hookUrl.href && specifier === 'react') return { url: reactShim, shortCircuit: true };
  if (context.parentURL === hookUrl.href && specifier.endsWith('/sign-practice/capture')) return { url: captureShim, shortCircuit: true };
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
    const base = new URL(specifier, context.parentURL);
    for (const suffix of ['.ts', '/index.ts']) {
      const candidate = new URL(base.href + suffix);
      if (existsSync(fileURLToPath(candidate))) return next(candidate.href, context);
    }
  }
  return next(specifier, context);
} });
const { useCameraPractice, classifyCaptureFailure } = await import(hookUrl.href);
assert.equal(classifyCaptureFailure(Object.assign(new Error("denied"), { name: "NotAllowedError" })).phase, "denied");
assert.equal(classifyCaptureFailure(Object.assign(new Error("missing"), { name: "NotFoundError" })).phase, "no_camera");
assert.equal(classifyCaptureFailure(Object.assign(new Error("busy"), { name: "NotReadableError" })).phase, "camera_busy");
assert.equal(classifyCaptureFailure(new Error("MODEL_OFFLINE")).phase, "error");
const unusable = classifyCaptureFailure(new Error('TEMPLATE_UNUSABLE')).message;
const parse = classifyCaptureFailure(new Error('TEMPLATE_PARSE_FAILED')).message;
const fetchFailed = classifyCaptureFailure(new Error('TEMPLATE_FETCH_FAILED')).message;
assert.match(unusable, /chưa đủ điều kiện/);
assert.match(parse, /không đúng định dạng/);
assert.match(fetchFailed, /Kết nối/);
assert.equal(new Set([unusable, parse, fetchFailed]).size, 3);
const { ApiError } = await import('../../lib/app-session.ts');
const { getCameraPolicy } = await import('../../lib/camera-practice-api.ts');
const { decodeTopic } = await import('../../app/(app)/app/tu-dien/learn-data.ts');

globalThis.window = new EventTarget();
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
let now = 10000, sequence = 0;
const timers = new Map();
const originalNow = Date.now, originalInterval = globalThis.setInterval, originalClear = globalThis.clearInterval;
Date.now = () => now;
globalThis.setInterval = (fn, delay) => { const id = ++sequence; timers.set(id, { fn, delay, due: now + delay }); return id; };
globalThis.clearInterval = id => timers.delete(id);
function tick(ms) {
  const end = now + ms;
  while (true) {
    const next = [...timers].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
    if (!next) break;
    now = next[1].due; next[1].due += next[1].delay; next[1].fn(); flush();
  }
  now = end;
}

const code = process.argv[2];
const unavailable = ['NO_CAMERA', 'PERMISSION_DENIED', 'CAMERA_BUSY'].includes(code);
const terminal = code.startsWith('CAMERA_TEMPLATE_');
const topicId = '1123456789abcdef01234567', entryId = '0123456789abcdef01234567';
const policy = { enabled: true, requiredForProgress: true, thresholds: { score: .82, quality: .8 },
  scorerVersion: 'landmark-dtw-v1', allowedTemplateStatuses: ['READY'], bypassReasons: ['NO_TEMPLATE', 'NO_CAMERA', 'PERMISSION_DENIED'] };
const requests = [], receipts = [];
let release, refreshPromise, refreshes = 0;
const refreshGate = new Promise(resolve => { release = resolve; });
const request = async (path, decode, options) => {
  requests.push({ path, method: options?.method ?? 'GET', body: options?.body });
  let data;
  if (options?.method === 'POST') {
    const posts = requests.filter(row => row.method === 'POST');
    if (posts.length === 1 && !unavailable && !code.startsWith('LOW_FPS_')) throw code === 'NETWORK' ? new TypeError('offline') : new ApiError(code === '429' ? 429 : 409, code);
    data = { passed: options.body.outcome !== 'BYPASS' && code !== 'LOW_FPS_HAND_RETRY', bypass: options.body.outcome === 'BYPASS', unlocked: true, bestScore: null, ...(options.body.bypassReason ? {bypassReason: options.body.bypassReason} : {}) };
  } else {
    await refreshGate;
    data = path.endsWith('/camera-policy') ? { ...policy, allowedTemplateStatuses: ['READY'] } : {
      topic: { _id: topicId, name: 'Topic' }, enrolled: true,
      summary: { total: 1, learning: 1, remembered: 0, review: 0 },
      items: [{ _id: entryId, word: 'Word', stage: 'LEARNING', signTemplate: null }], pagination: { page: 1, pages: 1, total: 1 },
    };
  }
  const value = decode(data); assert.notEqual(value, undefined); return value;
};
let props = { topicId, entryId, policy, request,
  signTemplate: { status: 'READY', url: `/sign-media/tpl/${'a'.repeat(64)}.json`, version: '1' },
  onAttemptConfirmed: (_entry, receipt) => receipts.push(receipt),
  onPolicyStale: () => {
    refreshes++;
    refreshPromise = Promise.all([getCameraPolicy(request), request(`/api/v1/learning/topics/${topicId}`, decodeTopic)])
      .then(([nextPolicy, topic]) => { props = { ...props, policy: nextPolicy, signTemplate: topic.items[0].signTemplate }; flush(); });
  },
};
render = () => useCameraPractice(props);
try {
  flush(); await settle();
  const initialPermissionState = view.permissionState;
  view.videoRef.current = {};
  if (unavailable) {
    await view.submitBypass('NO_CAMERA'); await view.submitBypass('PERMISSION_DENIED'); await settle();
    assert.equal(requests.length, 0, 'no failure must mean no bypass');
    await view.openCamera(); await settle();
    assert.equal(view.phase, {NO_CAMERA: 'no_camera', PERMISSION_DENIED: 'denied', CAMERA_BUSY: 'camera_busy'}[code]);
    if (code === 'CAMERA_BUSY') {
      await view.submitBypass('NO_CAMERA'); await settle(); assert.equal(requests.length, 0);
    } else {
      await view.submitBypass(code); await settle();
      assert.equal(requests.length, 1); assert.equal(requests[0].body.bypassReason, code);
      assert.equal(receipts[0].passed, false); assert.equal(receipts[0].bypassReason, code);
      assert.equal(receipts[0].bestScore, null); assert.equal(receipts[0].unlocked, true);
    }
    console.log(JSON.stringify({code, phase: view.phase}));
  } else {
  await view.openCamera(); await settle(); assert.equal(view.phase, 'preview');
  view.startCountdownAndRecord(); flush(); tick(3000); await settle();
  if (code.startsWith('LATE_')) {
    assert.equal(view.phase, 'recording');
    if (code === 'LATE_UNMOUNT') for (const cell of cells) cell?.cleanup?.();
    else view.cancelActive();
    await settle();
    assert.equal(timers.size, 0);
    lateRecordingStart(); tick(300); await settle();
    assert.equal(timers.size, 0, 'late callback must not restart the HUD interval');
    assert.equal(view.recordingMs, 0, 'cancelled capture must keep HUD at zero');
    assert.equal(requests.filter(row => row.method === 'POST').length, 0);
    console.log(JSON.stringify({ code, phase: view.phase, intervals: timers.size }));
  } else if (code === 'UNSCORABLE') {
    assert.equal(view.phase, 'result');
    assert.equal(view.completed.unscorable, true);
    assert.equal(view.completed.verdict.bestScore, null);
    assert.equal(requests.filter(row => row.method === 'POST').length, 0, 'unscorable must not contaminate persisted best score');
    assert.equal(receipts.length, 0, 'unscorable must not unlock or update parent score');
    assert.match(view.completed.slowDeviceMessage, /3[.,]2 khung\/giây.*CPU/, 'diagnostics must remain separate from hand guidance');
    console.log(JSON.stringify({code,phase:view.phase}));
  } else if (code.startsWith('LOW_FPS_')) {
    assert.equal(view.phase, 'result');
    assert.equal(view.completed.unscorable, false);
    assert.equal(view.completed.verdict.passed, code === 'LOW_FPS_PASS');
    assert.equal(view.completed.payload.score, code === 'LOW_FPS_PASS' ? .94 : .4);
    assert.match(view.completed.slowDeviceMessage, /6[.,]1 khung\/giây.*CPU/);
    assert.ok(view.completed.tips.every(tip => !/khung\/giây|đồ họa|ứng dụng/i.test(tip)), 'FPS notes must not replace hand guidance');
    if (code === 'LOW_FPS_HAND_RETRY') {
      assert.equal(view.completed.rawAttempt.components.missingHand, 'left');
      assert.ok(view.completed.tips.length > 0, 'retain hand guidance');
    }
    assert.equal(requests.filter(row => row.method === 'POST').length, 1);
    console.log(JSON.stringify({code,phase:view.phase}));
  } else {
  let posts = requests.filter(row => row.method === 'POST');
  assert.equal(posts.length, 1); const scored = posts[0].body;
  assert.equal(scored.outcome, 'PASS'); assert.equal(scored.templateVersion, '1');
  assert.equal(view.phase, 'submit_error'); assert.equal(captureCalls, 1);
  if (terminal) {
    assert.equal(view.pendingSubmission, null, 'hook must drop the rejected scored payload');
    assert.equal(view.submitError.retryable, false);
    assert.match(view.submitError.message, /tải lại bài/i);
    assert.doesNotMatch(view.submitError.message, /mạng|giữ nguyên|gửi lại/i);
    assert.equal(refreshes, 1, 'hook must initiate the lesson refresh');
    assert.deepEqual(requests.filter(row => row.method === 'GET').map(row => row.path).sort(),
      [`/api/v1/learning/camera-policy`, `/api/v1/learning/topics/${topicId}`].sort());
    view.retrySubmit(); view.retryPractice(); await view.submitBypass('NO_TEMPLATE'); await settle();
    assert.equal(requests.filter(row => row.method === 'POST').length, 1, 'stale input must not create or replay a request');
    release(); await refreshPromise; await settle();
    assert.equal(view.phase, 'no_template', 'fresh null DTO must expose the bypass lane');
    assert.equal(view.hasTemplate, false); assert.equal(view.submitError, null);
    await view.submitBypass('NO_TEMPLATE'); await settle();
    posts = requests.filter(row => row.method === 'POST');
    assert.equal(posts.length, 2); assert.equal(posts[1].body.outcome, 'BYPASS');
    assert.equal(posts[1].body.bypassReason, 'NO_TEMPLATE'); assert.equal(posts[1].body.templateVersion, 'none');
    assert.notEqual(posts[1].body.attemptId, scored.attemptId);
    assert.equal(posts.filter(row => row.body.attemptId === scored.attemptId).length, 1);
    assert.equal(view.phase, 'result'); assert.equal(receipts[0].bypass, true);
  } else {
    assert.deepEqual(view.pendingSubmission.payload, scored); assert.equal(refreshes, 0);
    if (code === '429') {
      assert.equal(view.cooldownSeconds, 2); view.retrySubmit(); await settle();
      assert.equal(requests.filter(row => row.method === 'POST').length, 1); tick(2000); await settle();
    }
    view.retrySubmit(); await settle();
    posts = requests.filter(row => row.method === 'POST');
    assert.equal(posts.length, 2); assert.deepEqual(posts[1].body, scored); assert.equal(view.phase, 'result');
  }
  console.log(JSON.stringify({ code, posts: posts.map(row => row.body.outcome), phase: view.phase, refreshes, initialPermissionState }));
  }
  }
} finally {
  for (const cell of cells) cell?.cleanup?.();
  globalThis.__onCameraHookCleanup?.();
  globalThis.setInterval = originalInterval; globalThis.clearInterval = originalClear; Date.now = originalNow;
  loader.deregister();
}
