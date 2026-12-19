import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import * as flow from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-flow.ts";
import type { Hand } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/hand-landmarks.ts";
import type { CameraResult } from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera-stream.ts";
import type { SignCandidate } from "../lib/sign-candidates.ts";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const compiled = transformSync(readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/use-sign-camera.ts", import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript" } }, module: { type: "commonjs" },
}).code;

function cameraHook(delayedPermission = false) {
  const slots: unknown[] = [], updates: (() => void)[] = [];
  let cursor = 0;
  let result: (label: string | null, unsure: boolean, candidates: SignCandidate[]) => void;
  let tick: (() => void) | undefined;
  let detect: (hands: Hand[]) => void;
  let now = 0;
  let receive: (value: CameraResult) => void;
  type Camera = { step: flow.Step; togglePause(): void; allow: () => Promise<void>; changeMode: (mode: string) => void; mode: string; next: () => void; stop: () => void; retry: () => void; label: string | null; candidates: SignCandidate[]; notSure: boolean };
  const exports = {} as { useSignCamera: (language: string, choose: (word: string) => void) => Camera };
  const track = { readyState: "live", addEventListener() {}, getSettings: () => ({}) };
  let grant: () => void = () => {};
  const permission = new Promise<void>(resolve => { grant = resolve; });
  const chosen: string[] = [];
  const recognizedModes: string[] = [];
  runInNewContext(compiled, { exports, AbortController, performance: { now: () => now }, document: { hidden: false },
    setTimeout(fn: () => void) { tick = fn; return 1; }, clearTimeout() { tick = undefined; },
    window: { isSecureContext: true }, navigator: { mediaDevices: { getUserMedia() {}, enumerateDevices: async () => [] } },
    require(name: string) {
      if (name === "react") return {
        useState(initial: unknown) {
          const at = cursor++;
          if (!(at in slots)) slots[at] = initial;
          return [slots[at], (next: unknown) => updates.push(() => { slots[at] = typeof next === "function" ? next(slots[at]) : next; })];
        },
        useRef(initial: unknown) { const at = cursor++; slots[at] ??= { current: initial }; return slots[at]; },
        useCallback: (callback: unknown) => callback, useEffect() {},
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
      if (name === "./hand-landmarks") return {};
      if (name === "./use-hand-overlay") return { useHandOverlay: (_video: unknown, _active: boolean, report: typeof detect) => {
        detect = report;
        return { browser: { current: true }, drawService() {} };
      } };
      if (name === "./camera-stream") return { openCameraStream: ({mode, onResult, onState}: {mode: string; onResult: typeof receive; onState(state: string): void}) => {
        recognizedModes.push(mode);
        receive = onResult;
        onState("ready");
      } };
      if (name.endsWith("/asl/live")) return { startAsl: (_video: unknown, _signal: unknown, callbacks: { result: typeof result; ready(controls: unknown): void }) => {
        result = callbacks.result;
        callbacks.ready({ reset() {}, flush() {} });
      } };
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return {
    grant, recognizedModes, chosen,
    show(hand: Hand, time: number) { now = time; detect([hand]); },
    advance(seconds: number) { for (let i = 0; i < seconds; ++i) tick?.(); },
    suggest(label: string) { receive({ hands: 1, label: null, candidates: [{ label, score: .5 }], landmarks: [], opencv: {} }); },
    render(language = "asl") {
      for (const update of updates.splice(0)) update();
      cursor = 0;
      const renderCamera = exports.useSignCamera;
      const camera = renderCamera(language, word => { chosen.push(word); camera.next(); });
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
  assert.equal(view().candidates[0].label, "sign");
  assert.equal(view().notSure, true);
  assert.equal(view().label, null);
  view().next();
  assert.equal(view().step.phase, "countdown");
  hook.advance(8);
  assert.equal(view().step.phase, "results");
  assert.equal(view().candidates.length, 0);
  view().retry();
  view().stop();
  hook.advance(10);
  assert.equal(view().step.phase, "idle");
});

test("holding up one finger adds one word and starts the next countdown", async () => {
  const hook = cameraHook();
  const view = () => hook.render("vsl");
  const hand: Hand = { side: "Left", points: Array.from({ length: 21 }, () => [.5, .9]) };
  hand.points[5] = [.4, .6];
  hand.points[6] = [.4, .45];
  hand.points[8] = [.4, .2];
  await view().allow();
  hook.advance(3);
  hook.suggest("sign");
  for (const time of [0,350,700]) hook.show(hand, time);
  assert.deepEqual(hook.chosen, []);
  hook.advance(5);
  assert.equal(view().step.phase, "results");
  for (const time of [800,1150,1500,1600]) hook.show(hand, time);
  assert.deepEqual(hook.chosen, ["sign"]);
  assert.equal(view().step.phase, "countdown");
  assert.equal(view().candidates.length, 0);
});
