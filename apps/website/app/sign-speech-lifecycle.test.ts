import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { BUILTIN_PALETTES, contrastRatio } from "../lib/themes.ts";
import * as languages from "../lib/sign-languages.ts";
import * as flow from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-flow.ts";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const compiled = transformSync(readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/page.tsx", import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } }, module: { type: "commonjs" },
}).code;
type Node = { type: unknown; props: { children?: unknown; onClick?: () => unknown; className?: string } };

function page(cameraOverrides: Record<string, unknown> = {}, storage = new Map<string, string>(), id = "account") {
  const slots: unknown[] = [], effects: (() => void)[] = [];
  let cursor = 0, cancellations = 0;
  let status = "ready";
  let resolveTranslation: (text: string) => void = () => {};
  let translationSignal: AbortSignal | undefined;
  let rejectTranslation = () => {};
  const voices = ["en-US", "vi-VN"].map(lang => ({lang, localService: true}));
  const readings: SpeechSynthesisUtterance[] = [];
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
    window: { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) }, sessionStorage: { getItem: () => null, removeItem() {} },
      confirm(message: string) { events.push(message); return acceptPrivacy; },
      addEventListener() {}, removeEventListener() {},
      speechSynthesis: { getVoices: () => voices, speak(reading: SpeechSynthesisUtterance) { readings.push(reading); spoken.push(reading.text); }, cancel: () => { cancellations++; } } },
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
      if (name === "./sign-flow") return flow;
      if (name === "./use-sign-camera") return { useSignCamera: () => ({ ...camera, status }) };
      if (name.endsWith("/app-session-guard")) return { useAppAccount: () => ({ id, request: (_url: string, _decode: unknown, options: {signal: AbortSignal}) => {
        events.push(_url);
        translationSignal = options.signal;
        return new Promise<string>((resolve, reject) => { resolveTranslation = resolve; rejectTranslation = reject; });
      } }) };
      if (name.endsWith("/sign-languages")) return languages;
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
  return { render, find, click, spoken, events, readings, voices, reject: () => rejectTranslation(), acceptPrivacy(value: boolean) { acceptPrivacy = value; }, resolve: (text: string) => resolveTranslation(text),
    expire() { status = "expired"; render(); },
    get cancellations() { return cancellations; }, get signal() { return translationSignal; } };
}

test("the duration selector saves only for the signed-in account and restores a half second", () => {
  const storage = new Map<string, string>();
  function open(id: string) {
    const view = page({}, storage, id);
    const trigger = view.find(view.render(), n => (n.props as Record<string, unknown>)["data-testid"] === "camera-mode-trigger");
    trigger?.props.onClick?.();
    const select = view.find(view.render(), n => n.type === "select");
    assert.ok(select);
    const props = select.props as { value: number; children: unknown[]; onChange(event: { target: { value: string } }): void };
    assert.equal(props.children.length, 9);
    return { view, props };
  }
  const first = open("one");
  assert.equal(first.props.value, 3);
  first.props.onChange({ target: { value: "4.5" } });
  first.view.render();
  assert.equal(open("two").props.value, 3);
  assert.equal(open("one").props.value, 4.5);
});

test("translation failure and replay read the Vietnamese fallback with a Vietnamese voice", async () => {
  const view = page({label: "bạn khỏe không"}, new Map([["signvoice.camera-settings:account", JSON.stringify({voiceLanguage: "en"})]]));
  view.click("playSpeech");
  const pending = view.click("translateSentence");
  view.reject();
  await pending;
  assert.ok(view.find(view.render(), n => n.props.children === "usingVietnameseVoice"));
  view.click("playSpeech");
  assert.deepEqual(view.readings.map(r => [r.text, r.lang, r.voice?.lang]), [
    ["how are you", "en-US", "en-US"],
    ["bạn khỏe không", "vi-VN", "vi-VN"],
    ["bạn khỏe không", "vi-VN", "vi-VN"],
  ]);
});

test("missing English dictionary entry reads the original Vietnamese and explains the fallback", () => {
  const view = page({label: "cụm từ chưa có"}, new Map([["signvoice.camera-settings:account", JSON.stringify({voiceLanguage: "en"})]]));
  view.click("playSpeech");
  assert.deepEqual(view.spoken, ["cụm từ chưa có"]);
  assert.equal(view.readings[0].voice?.lang, "vi-VN");
  assert.ok(view.find(view.render(), n => n.props.children === "usingVietnameseVoice"));
});

test("English translation uses English even with Vietnamese selected and no English voice installed", async () => {
  const view = page({label: "xin chào"}, new Map([["signvoice.camera-settings:account", JSON.stringify({translationLanguage: "en"})]]));
  view.voices.shift();
  const pending = view.click("translateSentence");
  view.resolve("Hello");
  await pending;
  assert.equal(view.readings[0].lang, "en-US");
  assert.equal(view.readings[0].voice, undefined);
});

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
  const captureBox = captureView.find(captureTree, n => (n.props as Record<string, unknown>)["data-testid"] === "camera-capturing");
  const captureBar = captureView.find(captureTree, n => (n.props as Record<string, unknown>).role === "progressbar");
  assert.ok(captureBox);
  assert.ok(captureBar);
  assert.equal(((captureBox.props as Record<string, unknown>).style as Record<string, string>)["--capture-step"], "0");
  assert.equal((captureBar.props as Record<string, unknown>)["aria-valuemin"], 0);
  assert.equal((captureBar.props as Record<string, unknown>)["aria-valuemax"], 3);
  assert.equal((captureBar.props as Record<string, unknown>)["aria-valuenow"], 0);

  const lastTickView = page({ step: { phase: "capturing", seconds: .5, duration: 2.5 }, label: null });
  const lastTickTree = lastTickView.render();
  const lastTickBox = lastTickView.find(lastTickTree, n => (n.props as Record<string, unknown>)["data-testid"] === "camera-capturing");
  const lastTickBar = lastTickView.find(lastTickTree, n => (n.props as Record<string, unknown>).role === "progressbar");
  assert.ok(lastTickBox);
  assert.ok(lastTickBar);
  assert.equal(((lastTickBox.props as Record<string, unknown>).style as Record<string, string>)["--capture-step"], "0.8");
  assert.equal(((lastTickBox.props as Record<string, unknown>).style as Record<string, string>)["--capture-duration"], "2.5s");
  assert.equal((lastTickBar.props as Record<string, unknown>)["aria-valuenow"], 2);

  assert.equal(countdownView.find(countdownTree, n => (n.props as Record<string, unknown>).role === "progressbar"), undefined, "capture progressbar must not render during countdown");
  assert.equal(pausedView.find(pausedView.render(), n => (n.props as Record<string, unknown>).role === "progressbar"), undefined, "capture progressbar must not render while paused");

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

test("camera switch control stacks above countdown/paused overlay and handles taps independently", () => {
  const css = readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera.css", import.meta.url), "utf8");
  const overlayZ = Number(css.match(/\.camera-countdown\s*\{[^}]*z-index:\s*(\d+)/s)?.[1]);
  const toolsZ = Number(css.match(/\.camera-tools\s*\{[^}]*z-index:\s*(\d+)/s)?.[1]);
  assert.ok(Number.isFinite(overlayZ) && Number.isFinite(toolsZ), "both .camera-countdown and .camera-tools must declare numeric z-index");
  assert.ok(toolsZ > overlayZ, `.camera-tools z-index (${toolsZ}) must exceed .camera-countdown z-index (${overlayZ})`);

  for (const [step, overlayTestId] of [
    [{ phase: "countdown", seconds: 2 }, "camera-countdown"],
    [{ phase: "paused", seconds: 0 }, "camera-paused"],
  ] as const) {
    let switched = 0;
    let toggled = 0;
    const view = page({
      step,
      label: null,
      canSwitch: true,
      switchCamera() { switched++; },
      togglePause() { toggled++; },
    });
    const tree = view.render();
    const preview = view.find(tree, n => (n.props as Record<string, unknown>)["data-testid"] === "camera-preview");
    assert.ok(preview);
    const switchBtn = view.find(preview, n => n.type === "button" && (n.props as Record<string, unknown>)["aria-label"] === "switchCamera");
    const overlayBtn = view.find(preview, n => n.type === "button" && (n.props as Record<string, unknown>)["data-testid"] === overlayTestId);
    assert.ok(switchBtn?.props.onClick, `switch button must render in ${step.phase}`);
    assert.ok(overlayBtn?.props.onClick, `overlay button must render in ${step.phase}`);

    switchBtn.props.onClick();
    assert.equal(switched, 1);
    assert.equal(toggled, 0);

    overlayBtn.props.onClick();
    assert.equal(switched, 1);
    assert.equal(toggled, 1);
  }
});

test("capture progress bar uses high-contrast theme tokens and reduced-motion stepped fill", () => {
  const css = readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera.css", import.meta.url), "utf8");
  assert.match(css, /\.camera-capture-bar\s*\{[^}]*background:\s*var\(--ui-primary-foreground\);/s, "capture track must use opaque --ui-primary-foreground");
  assert.match(css, /\.camera-capture-fill\s*\{[^}]*background:\s*var\(--ui-primary\);[^}]*transform:\s*scaleX\(var\(--capture-step,\s*0\)\);/s, "capture fill must use --ui-primary and stepped scaleX fallback");
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[\s\S]*\.camera-capture-fill\s*\{[^}]*animation:\s*camera-capture-fill\s+var\(--capture-duration\)\s+linear\s+forwards;/, "smooth fill animation must be gated on prefers-reduced-motion: no-preference");

  for (const [key, theme] of Object.entries(BUILTIN_PALETTES)) {
    for (const mode of ["light", "dark"] as const) {
      const palette = theme[mode];
      const ratio = contrastRatio(palette.primary, palette.primaryContrast);
      assert.ok(ratio >= 4.5, `${key} (${mode}) capture fill/track contrast ${ratio} must be >= 4.5`);
    }
  }
});
