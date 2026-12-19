import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import * as flow from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-flow.ts";
import { readServiceHands, type Hand } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/hand-landmarks.ts";
import type { CameraResult } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera-stream.ts";
import type { SignCandidate } from "../lib/sign-candidates.ts";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const compile = (file: string) => transformSync(readFileSync(new URL(file, import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript" } }, module: { type: "commonjs" },
}).code;
const compiled = compile("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/use-sign-camera.ts");
const overlayCode = compile("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/use-hand-overlay.ts");

function cameraHook(delayedPermission = false, connections: string[] = [], aslControls = { reset() {}, flush: () => false }) {
  const slots: unknown[] = [], updates: (() => void)[] = [];
  let cursor = 0;
  let result: (label: string | null, unsure: boolean, candidates: SignCandidate[]) => void;
  const timers = new Map<number, { at: number; fn(): void }>();
  let id = 0;
  const draws: number[] = [];
  let now = 0;
  let receive: (value: CameraResult) => void;
  let complete: (value: flow.Recognition) => void;
  const controls: string[] = [];
  let capture: (sequence: number, timestamp: number) => Promise<Blob | null>;
  type Camera = { canvas: {current: unknown}; attachVideo(video: unknown): void; status: string; hold: flow.Hold | null; step: flow.Step; togglePause(): void; allow: () => Promise<void>; changeMode: (mode: string) => void; mode: string; next: () => void; stop: () => void; retry: () => void; label: string | null; candidates: SignCandidate[]; notSure: boolean };
  const exports = {} as { useSignCamera: (language: string, choose: (word: string) => void, duration?: number) => Camera };
  const track = { readyState: "live", addEventListener() {}, getSettings: () => ({}) };
  let grant: () => void = () => {};
  const permission = new Promise<void>(resolve => { grant = resolve; });
  const chosen: string[] = [];
  const recognizedModes: string[] = [];
  const document = Object.assign(new EventTarget(), { hidden: false });
  const overlay = {} as typeof import("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/use-hand-overlay.ts");
  const context = { AbortController, performance: { now: () => now }, document,
    requestAnimationFrame(fn: () => void) { timers.set(++id, { at: now + 16, fn }); return id; },
    cancelAnimationFrame(key: number) { timers.delete(key); },
    setTimeout(fn: () => void, delay: number) { timers.set(++id, { at: now + delay, fn }); return id; },
    clearTimeout(key: number) { timers.delete(key); },
    window: Object.assign(new EventTarget(), { isSecureContext: true }), navigator: { mediaDevices: { getUserMedia() {}, enumerateDevices: async () => [] } },
    require(name: string) {
      if (name === "react") return {
        useState(initial: unknown) {
          const at = cursor++;
          if (!(at in slots)) slots[at] = initial;
          return [slots[at], (next: unknown) => updates.push(() => { slots[at] = typeof next === "function" ? next(slots[at]) : next; })];
        },
        useRef(initial: unknown) { const at = cursor++; slots[at] ??= { current: initial }; return slots[at]; },
        useCallback: (callback: unknown) => callback,
        useEffect(effect: () => unknown) { const at = cursor++; if (!(at in slots)) slots[at] = effect(); },
      };
      if (name === "next-intl") return { useLocale: () => "en" };
      if (name.endsWith("/i18n/client")) return { useT: () => (key: string) => key };
      if (name.endsWith("/i18n/leftover-copy")) return { leftoverCopy: () => (key: string) => key };
      if (name.endsWith("/app-session-guard")) return { useAppAccount: () => ({ isGuest: true }) };
      if (name.endsWith("/camera-access")) return { acquireCamera: async () => {
        if (delayedPermission) await permission;
        return { getVideoTracks: () => [track] };
      }, releaseCamera() {} };
      if (name.endsWith("/auth-session")) return {};
      if (name === "./sign-flow") return flow;
      if (name === "./hand-landmarks") return { readServiceHands, drawHands: (_canvas: unknown, hands: Hand[]) => draws.push(hands.length) };
      if (name === "./use-hand-overlay") return overlay;
      if (name === "./camera-stream") return { captureCameraFrame: async () => new Blob(), openCameraStream: ({mode, onResult, onState, onComplete, capture: take}: {mode: string; onResult: typeof receive; onComplete: typeof complete; onState(state: string): void; capture: typeof capture}) => {
        recognizedModes.push(mode);
        receive = onResult;
        complete = onComplete;
        capture = take;
        onState("connecting");
        onState(connections.shift() ?? "ready");
        return { start: () => controls.push("start"), end: () => controls.push("end") };
      } };
      if (name.endsWith("/asl/live")) return { startAsl: (_video: unknown, _signal: unknown, callbacks: { result: typeof result; ready(controls: unknown): void }) => {
        result = callbacks.result;
        callbacks.ready(aslControls);
      } };
      throw new Error(`Unexpected import ${name}`);
    },
  };
  runInNewContext(overlayCode, { ...context, exports: overlay });
  runInNewContext(compiled, { ...context, exports });
  let sequence = 0;
  return {
    grant, recognizedModes, chosen, draws, controls,
    finish(value = flow.empty) { complete(value); },
    leave() { context.window.dispatchEvent(new Event("signvoice:leave-camera")); },
    hide() { document.hidden = true; document.dispatchEvent(new Event("visibilitychange")); },
    capture() { return capture(sequence, now); },
    advance(seconds: number) {
      const end = now + seconds * 1000;
      for (;;) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = end;
    },
    suggest(label: string, hand?: Hand, sampledAt = now, seq = sequence++, confirmed = false, processed = true) {
      receive({ sequence: seq, sampledAt, processed, hands: 1, label: confirmed ? label : null, candidates: label ? [{ label, score: .5 }, { label: "other", score: .3 }] : [], landmarks: hand ? [hand.points] : [], opencv: {} });
    },
    render(language = "asl", duration?: number) {
      for (const update of updates.splice(0)) update();
      cursor = 0;
      const renderCamera = exports.useSignCamera;
      const camera = renderCamera(language, word => { chosen.push(word); camera.next(); }, duration);
      camera.attachVideo({ videoWidth: 640, videoHeight: 480 });
      camera.canvas.current = {};
      return camera;
    },
    emit(label: string | null, unsure: boolean, candidates: SignCandidate[]) { result(label, unsure, candidates); },
  };
}

test("permission grant starts recognition with the latest persisted selection", async () => {
  const hook = cameraHook(true);
  const pending = hook.render("vsl").allow();
  hook.render("vsl").changeMode("digits");
  const storedMode = hook.render("vsl").mode;
  assert.equal(storedMode, "digits");
  assert.deepEqual(hook.recognizedModes, []);
  hook.grant();
  await pending;
  assert.deepEqual(hook.recognizedModes, [storedMode]);
});

const recognizerCode = compile("../lib/asl/recognizer.ts");
for (const state of ["idle", "discarded", "in-flight", "timeout"]) test(`ASL capture ends promptly for ${state}`, async () => {
  const exports = {} as typeof import("../lib/asl/recognizer.ts");
  let event = state === "idle" ? null : state === "discarded" ? { type: "discard" } : { type: "end", segment: {} };
  runInNewContext(recognizerCode, { exports, require: () => ({
    Segmenter: class { reset() {} flush() { return event; } },
    modelInput: () => ({ frames: 10 }),
  }) });
  const recognizer = new exports.Recognizer({ minFrames: 5 } as import("../lib/asl/meta.ts").ModelMeta, [], () => new Promise(() => {}), () => {});
  const hook = cameraHook(false, [], recognizer);
  await hook.render().allow();
  await new Promise(resolve => setImmediate(resolve));
  hook.advance(5);
  if (state === "in-flight") {
    assert.equal(recognizer.flush(), true);
    event = null; // Already classifying when the capture timer expires.
  }
  hook.advance(1);
  if (state === "in-flight" || state === "timeout") {
    hook.advance(1.499);
    assert.equal(hook.render().step.phase, "recognising");
    if (state === "timeout") hook.advance(.001);
    else {
      hook.emit("hello", false, [{ label: "hello", score: .9 }]);
      assert.equal(hook.render().label, "hello");
    }
  }
  assert.equal(hook.render().step.phase, "results");
});

for (const queued of [false, true]) for (const unsure of [false, true]) test(`ASL pending result keeps its own uncertainty (${unsure}, queued=${queued}) until selection`, async () => {
  const hook = cameraHook();
  await hook.render().allow();
  await new Promise(resolve => setImmediate(resolve));
  const first = [{ label: "hello", score: .6 }, { label: "thanks", score: .3 }, { label: "yes", score: .1 }];
  const later = [{ label: "no", score: .8 }];
  hook.advance(3);
  hook.emit(unsure ? null : "hello", unsure, first);
  hook.advance(5);
  if (!queued) assert.equal(hook.render().notSure, unsure);
  hook.emit(unsure ? "no" : null, !unsure, later);
  let view = hook.render();
  assert.equal(view.notSure, unsure, "a later signing cannot change a pending card's warning");
  assert.equal(view.label, unsure ? null : "hello");
  assert.deepEqual(view.candidates, first);
  view.next(); view = hook.render();
  assert.equal(view.notSure, false); assert.equal(view.candidates.length, 0);
  hook.advance(3);
  hook.emit(unsure ? "no" : null, !unsure, later);
  hook.advance(5);
  view = hook.render();
  assert.equal(view.notSure, !unsure); assert.deepEqual(view.candidates, later);
  view.retry(); view = hook.render();
  assert.equal(view.notSure, false); assert.equal(view.candidates.length, 0);
  await new Promise(resolve => setImmediate(resolve));
  hook.advance(3);
  hook.emit(unsure ? null : "hello", unsure, first);
  hook.advance(5);
  view = hook.render();
  assert.equal(view.notSure, unsure); assert.deepEqual(view.candidates, first);
  view.stop(); view = hook.render();
  assert.equal(view.notSure, false); assert.equal(view.candidates.length, 0);
});

test("VSL ignores out-of-window predictions, offers tentative words, and ends an empty retry", async () => {
  const hook = cameraHook();
  const view = () => hook.render("vsl");
  await view().allow();
  hook.advance(1);
  view().togglePause();
  hook.advance(10);
  assert.equal(view().step.phase, "paused");
  view().togglePause();
  assert.equal(view().step.seconds, 3);
  hook.suggest("early");
  hook.advance(3);
  hook.suggest("sign");
  assert.equal(view().candidates.length, 0);
  hook.advance(5);
  hook.finish({ label: null, candidates: [{ label: "sign", score: .5 }], notSure: true });
  assert.equal(view().candidates[0].label, "sign");
  assert.equal(view().notSure, true);
  assert.equal(view().label, null);
  view().next();
  assert.equal(view().step.phase, "countdown");
  hook.advance(8);
  hook.finish();
  assert.equal(view().step.phase, "results");
  assert.equal(view().candidates.length, 0);
  view().retry();
  view().stop();
  hook.advance(10);
  assert.equal(view().step.phase, "idle");
});

function fingers(rank = 1) {
  const hand: Hand = { side: "Left", points: Array.from({ length: 21 }, () => [.5, .9]) };
  hand.points[5] = [.4, .6];
  hand.points[6] = [.4, .45];
  hand.points[8] = [.4, .2];
  if (rank === 2) {
    hand.points[9] = [.5, .6];
    hand.points[10] = [.5, .45];
    hand.points[12] = [.5, .2];
  }
  return hand;
}

async function results(...nextConnections: string[]) {
  const hook = cameraHook(false, ["ready", ...nextConnections]);
  const view = () => hook.render("vsl", 4);
  await view().allow();
  hook.advance(3);
  await hook.capture();
  hook.suggest("tentative", fingers(), 3000, 0, false, false);
  hook.advance(4);
  assert.equal(view().step.phase, "recognising");
  hook.advance(.9);
  hook.suggest("sign", fingers(), 3000, 0, true);
  hook.finish({ label: "sign", candidates: [{ label: "sign", score: .5 }, { label: "other", score: .3 }], notSure: false });
  assert.equal(view().step.phase, "results");
  hook.advance(.1);
  assert.equal(view().label, "sign", "a later prediction on the same frame still counts");
  return { ...hook, view };
}

test("late capture frames and repeated predictions cannot select a word", async () => {
  const h = await results();
  h.suggest("", fingers(), 6800, 38);
  h.advance(.35);
  h.suggest("", fingers(), 6900, 39);
  h.advance(.35);
  h.suggest("", fingers(), 6900, 39);
  assert.deepEqual(h.chosen, []);
  assert.equal(h.view().hold, null);
  h.suggest("", fingers(), 8100, 40);
  h.advance(.35);
  h.suggest("", fingers(), 8200, 41);
  h.advance(.35);
  h.suggest("", fingers(), 8200, 41);
  assert.deepEqual(h.chosen, []);
  assert.equal(h.view().hold?.last, 8200);
  h.suggest("", fingers(), 8500, 42);
  h.suggest("", fingers(), 8800, 43);
  assert.deepEqual(h.chosen, ["sign"]);
  assert.equal(h.view().step.phase, "countdown");
  assert.equal(h.view().candidates.length, 0);
});

test("a busy reconnect resumes the countdown without choosing twice", async () => {
  const h = await results("busy", "ready");
  for (let i = 0; i < 3; i++) { h.advance(.35); h.suggest("", fingers(), 8350 + i * 350, 10 + i); }
  h.advance(1);
  assert.equal(h.view().step.phase, "countdown");
  assert.equal(h.recognizedModes.length, 3);
  assert.deepEqual(h.chosen, ["sign"]);
});

test("persistent busy is bounded and stopping, navigation or hiding cancels backoff", async () => {
  for (const action of ["stop", "hide", "leave", "wait"]) {
    const h = await results(...Array(10).fill("busy"));
    h.view().next();
    if (action === "stop") h.view().stop();
    if (action === "hide") h.hide();
    if (action === "leave") h.leave();
    h.advance(30);
    assert.equal(h.recognizedModes.length, action === "wait" ? 5 : 2);
    assert.equal(h.view().status, action === "wait" ? "busy" : undefined);
  }
});

test("service skeletons clear on reset, pause, inactivity and empty results", async () => {
  const h = await results();
  h.suggest("", fingers(), 8000, 1);
  h.advance(.02);
  assert.equal(h.draws.at(-1), 1);
  h.view().next();
  assert.equal(h.draws.at(-1), 0);
  assert.equal(await h.capture(), null);
  h.view().togglePause();
  h.advance(20);
  assert.equal(await h.capture(), null);
  assert.equal(h.draws.at(-1), 0);
  h.view().togglePause();
  h.advance(3);
  h.suggest("ignored", fingers());
  h.advance(.02);
  assert.equal(h.draws.at(-1), 1);
  h.advance(1);
  assert.equal(h.draws.at(-1), 0);
  h.view().retry();
  h.advance(6.9);
  h.suggest("", fingers());
  h.advance(.02);
  assert.equal(h.draws.at(-1), 1);
  h.advance(.1);
  h.finish();
  assert.equal(h.view().step.phase, "results");
  assert.equal(h.view().candidates.length, 0);
  assert.equal(h.draws.at(-1), 0);
});

test("start and end bracket exactly the selected duration and only the completed shortlist is selectable", async () => {
  for (const duration of [2, 2.5, 3, 5.5, 6]) {
    const h = cameraHook();
    const view = () => h.render("vsl", duration);
    await view().allow();
    assert.equal(await h.capture(), null);
    h.advance(3);
    assert.equal(view().step.seconds, duration);
    h.advance(duration - .01);
    assert.ok(await h.capture());
    h.suggest("ready");
    assert.deepEqual(h.controls, ["start"]);
    h.advance(.01);
    assert.deepEqual(h.controls, ["start", "end"]);
    assert.equal(view().step.phase, "recognising");
    const candidates = [{ label: "A", score: .3 }, { label: "B", score: .5 }, { label: "C", score: .2 }];
    h.finish({ label: null, notSure: true, candidates });
    assert.equal(view().step.phase, "results");
    assert.deepEqual(view().candidates, candidates);
    for (let i = 0; i < 3; i++) { h.advance(.35); h.suggest("", fingers()); }
    assert.deepEqual(h.chosen, ["A"]);
  }
});

test("alternating ranks throttle React progress while every sample resets the hold", async () => {
  const h = await results();
  const updates = new Set();
  for (let i = 0; i < 51; i++) {
    h.advance(.02);
    h.suggest("", fingers(i % 2 + 1), 8020 + i * 20, i + 1);
    updates.add(h.view().hold);
  }
  assert.ok(updates.size > 1 && updates.size <= 11);
  assert.deepEqual(h.chosen, []);
  h.advance(.04);
  h.suggest("", undefined, 9060, 52);
  h.advance(.1);
  assert.equal(h.view().hold, null, "the final loss of pose also reaches the UI");
});
