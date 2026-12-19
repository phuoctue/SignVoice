import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const compiled = transformSync(readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/page.tsx", import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } }, module: { type: "commonjs" },
}).code;
type Node = { type: unknown; props: { children?: unknown; onClick?: () => unknown; className?: string } };

function page(cameraOverrides: Record<string, unknown> = {}) {
  const slots: unknown[] = [], effects: (() => void)[] = [];
  let cursor = 0, cancellations = 0;
  let status = "ready";
  let resolveTranslation: (text: string) => void = () => {};
  let translationSignal: AbortSignal | undefined;
  const spoken: string[] = [];
  const events: string[] = [];
  let acceptPrivacy = true;
  const exports = {} as { default: () => Node };
  const jsx = (type: unknown, props: Node["props"]) => ({ type, props });
  const c = (key: string) => key;
  const camera = { step: { phase: "results", seconds: 0 }, phase: "preview", mode: "words", label: "hello", candidates: [], hold: null, changeMode() {}, next() {}, retry() {}, togglePause() {}, ...cameraOverrides };
  const conversation = { forget() {} };
  runInNewContext(compiled, { exports, AbortController, Set, Date,
    SpeechSynthesisUtterance: class { text: string; constructor(text: string) { this.text = text; } },
    window: { localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, removeItem() {} },
      confirm(message: string) { events.push(message); return acceptPrivacy; },
      addEventListener() {}, removeEventListener() {},
      speechSynthesis: { getVoices: () => [], speak: (reading: { text: string }) => spoken.push(reading.text), cancel: () => { cancellations++; } } },
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    require(name: string) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react") return {
        useState(initial: unknown) { const at = cursor++; if (!(at in slots)) slots[at] = initial;
          return [slots[at], (value: unknown) => { slots[at] = value; }]; },
        useRef(initial: unknown) { const at = cursor++; slots[at] ??= { current: initial }; return slots[at]; },
        useCallback: (fn: unknown) => fn, useId: () => "id",
        useEffect(fn: () => void, deps?: unknown[]) { const at = cursor++, old = slots[at] as unknown[] | undefined;
          if (!old || !deps || deps.some((v, i) => v !== old[i])) effects.push(fn); slots[at] = deps; },
      };
      if (name === "next-intl") return { useLocale: () => "en" };
      if (name.endsWith("/i18n/client")) return { useT: () => c };
      if (name.endsWith("/use-dismiss")) return { useDismiss() {} };
      if (name.endsWith("/use-save-conversation")) return { useSaveConversation: () => conversation };
      if (name === "./use-sign-camera") return { useSignCamera: () => ({ ...camera, status }) };
      if (name.endsWith("/app-session-guard")) return { useAppAccount: () => ({ id: "account", request: (_url: string, _decode: unknown, options: {signal: AbortSignal}) => {
        events.push(_url);
        translationSignal = options.signal;
        return new Promise<string>(resolve => { resolveTranslation = resolve; });
      } }) };
      if (name.endsWith("/sign-languages")) return { dictionarySentence: (words: string[]) => words.join(" "), selectVoice() {}, voiceLocale: () => "en-US" };
      if (name.endsWith("/sign-suggestions")) return { nextSignSuggestions: () => [] };
      if (name.endsWith("/i18n/types")) return { unprefixedPath: (path: string) => path };
      return {};
    },
  });
  function render() { cursor = 0; const tree = exports.default(); for (const effect of effects.splice(0)) effect(); return tree; }
  function find(value: unknown, match: (node: Node) => boolean): Node | undefined {
    if (Array.isArray(value)) return value.map(v => find(v, match)).find(Boolean);
    const node = value as Node | null;
    if (!node?.props) return;
    return match(node) ? node : find(node.props.children, match);
  }
  function click(label: string) {
    const button = find(render(), node => node.type === "button" && JSON.stringify(node.props.children).includes(`"${label}"`));
    assert.ok(button?.props.onClick, label);
    return button.props.onClick();
  }
  render();
  click("addToSentence");
  return { render, find, click, spoken, events, acceptPrivacy(value: boolean) { acceptPrivacy = value; }, resolve: (text: string) => resolveTranslation(text),
    expire() { status = "expired"; render(); },
    get cancellations() { return cancellations; }, get signal() { return translationSignal; } };
}

test("first translation discloses privacy before submission with settings closed", async () => {
  const view = page();
  assert.deepEqual(view.events, []);
  view.acceptPrivacy(false);
  await view.click("translateSentence");
  assert.deepEqual(view.events, ["translatePrivacy"]);
  assert.equal(view.signal, undefined, "cancelling must send no conversation content");

  view.acceptPrivacy(true);
  const first = view.click("translateSentence");
  assert.deepEqual(view.events, ["translatePrivacy", "translatePrivacy", "/api/v1/sign-translate"]);
  view.resolve("Hello");
  await first;

  const next = view.click("translateSentence");
  assert.deepEqual(view.events, ["translatePrivacy", "translatePrivacy", "/api/v1/sign-translate", "/api/v1/sign-translate"]);
  view.resolve("Hello again");
  await next;
});

test("session expiry cancels an active sentence utterance", () => {
  const view = page();
  view.click("playSpeech");
  assert.deepEqual(view.spoken, ["hello"]);
  view.expire();
  assert.equal(view.cancellations, 1);
});

test("session expiry aborts a delayed translation and prevents later speech", async () => {
  const view = page();
  const pending = view.click("translateSentence");
  assert.equal(view.signal?.aborted, false);
  view.expire();
  assert.equal(view.signal?.aborted, true);
  view.resolve("A stale translation");
  await pending;
  assert.deepEqual(view.spoken, []);
});

test("mobile camera CSS accounts for fixed 72px bottom nav, safe-area, single-row chips, and 200% zoom settings", () => {
  const css = readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera.css", import.meta.url), "utf8");
  assert.match(css, /100dvh\s*-\s*72px\s*-\s*env\(safe-area-inset-bottom,\s*0px\)/, "must budget above 72px bottom nav + safe-area");
  assert.match(css, /\.camera-chips\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*overflow-x:\s*auto;/s, "sentence chips must stay single-row horizontally scrollable on mobile");
  assert.match(css, /@media\s*\(max-width:\s*340px\)\s*\{[\s\S]*\.camera-mode-panel\s*\{[^}]*left:\s*8px;[^}]*padding:\s*10px;/, "200% zoom settings panel must tighten horizontal padding");
});

test("sign flow states render accessible overlays, top-3 finger cards with hold progress, and empty retry hint", () => {
  const countdownView = page({ step: { phase: "countdown", seconds: 2 }, label: null });
  const countdownTree = countdownView.render();
  assert.ok(countdownView.find(countdownTree, n => (n.props as Record<string, unknown>)["aria-live"] === "polite"));
  assert.ok(countdownView.find(countdownTree, n => (n.props as Record<string, unknown>)["data-testid"] === "camera-countdown"));

  const pausedView = page({ step: { phase: "paused", seconds: 0 }, label: null });
  assert.ok(pausedView.find(pausedView.render(), n => (n.props as Record<string, unknown>)["data-testid"] === "camera-paused"));

  const captureView = page({ step: { phase: "capturing", seconds: 3 }, label: null });
  const captureTree = captureView.render();
  assert.ok(captureView.find(captureTree, n => (n.props as Record<string, unknown>)["data-testid"] === "camera-capturing"));
  assert.ok(captureView.find(captureTree, n => (n.props as Record<string, unknown>).role === "progressbar"));

  const emptyView = page({ step: { phase: "results", seconds: 0 }, label: null, candidates: [] });
  assert.ok(emptyView.find(emptyView.render(), n => (n.props as Record<string, unknown>)["data-testid"] === "camera-retry-hint"));

  const resultsView = page({
    step: { phase: "results", seconds: 0 },
    label: "xin chào",
    candidates: [{ label: "xin chào", score: .82 }, { label: "cảm ơn", score: .12 }, { label: "bạn", score: .04 }],
    hold: { rank: 2, since: 0, last: 350, progress: .5 },
  });
  const resultsTree = resultsView.render();
  const secondCard = resultsView.find(resultsTree, n => (n.props as Record<string, unknown>)["data-testid"] === "camera-candidate-2");
  assert.ok(secondCard);
  assert.equal(secondCard.type, "button");
  assert.equal((secondCard.props as Record<string, unknown>)["data-choosing"], "true");
  assert.ok(resultsView.find(secondCard, n => n.props.className === "camera-hold"));
});
