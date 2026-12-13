import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { SignCandidate } from "../lib/sign-candidates.ts";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const compiled = transformSync(readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/use-sign-camera.ts", import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript" } }, module: { type: "commonjs" },
}).code;

function cameraHook() {
  const slots: unknown[] = [], updates: (() => void)[] = [];
  let cursor = 0;
  let result: (label: string | null, unsure: boolean, candidates: SignCandidate[]) => void;
  type Camera = { allow: () => Promise<void>; next: () => void; stop: () => void; retry: () => void; label: string | null; candidates: SignCandidate[]; notSure: boolean };
  const exports = {} as { useSignCamera: (language: string) => Camera };
  const track = { readyState: "live", addEventListener() {}, getSettings: () => ({}) };
  runInNewContext(compiled, { exports, AbortController, performance, document: { hidden: false },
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
      if (name.endsWith("/camera-access")) return { acquireCamera: async () => ({ getVideoTracks: () => [track] }), releaseCamera() {} };
      if (name.endsWith("/auth-session")) return {};
      if (name === "./camera-stream") return {};
      if (name.endsWith("/asl/live")) return { startAsl: (_video: unknown, _signal: unknown, callbacks: { result: typeof result }) => { result = callbacks.result; } };
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return {
    render() {
      for (const update of updates.splice(0)) update();
      cursor = 0;
      const renderCamera = exports.useSignCamera;
      return renderCamera("asl");
    },
    emit(label: string | null, unsure: boolean, candidates: SignCandidate[]) { result(label, unsure, candidates); },
  };
}

for (const queued of [false, true]) for (const unsure of [false, true]) test(`ASL pending result keeps its own uncertainty (${unsure}, queued=${queued}) until selection`, async () => {
  const hook = cameraHook();
  await hook.render().allow();
  await new Promise(resolve => setImmediate(resolve));
  const first = [{ label: "hello", score: .6 }, { label: "thanks", score: .3 }, { label: "yes", score: .1 }];
  const later = [{ label: "no", score: .8 }];
  hook.emit(unsure ? null : "hello", unsure, first);
  if (!queued) assert.equal(hook.render().notSure, unsure);
  hook.emit(unsure ? "no" : null, !unsure, later);
  let view = hook.render();
  assert.equal(view.notSure, unsure, "a later signing cannot change a pending card's warning");
  assert.equal(view.label, unsure ? null : "hello");
  assert.deepEqual(view.candidates, first);
  view.next(); view = hook.render();
  assert.equal(view.notSure, false); assert.equal(view.candidates.length, 0);
  hook.emit(unsure ? "no" : null, !unsure, later);
  view = hook.render();
  assert.equal(view.notSure, !unsure); assert.deepEqual(view.candidates, later);
  view.retry(); view = hook.render();
  assert.equal(view.notSure, false); assert.equal(view.candidates.length, 0);
  await new Promise(resolve => setImmediate(resolve));
  hook.emit(unsure ? null : "hello", unsure, first);
  view = hook.render();
  assert.equal(view.notSure, unsure); assert.deepEqual(view.candidates, first);
  view.stop(); view = hook.render();
  assert.equal(view.notSure, false); assert.equal(view.candidates.length, 0);
});
