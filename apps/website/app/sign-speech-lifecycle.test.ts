import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { BUILTIN_PALETTES, contrastRatio } from "../lib/themes.ts";
import * as languages from "../lib/sign-languages.ts";
import { record } from "../lib/auth-session.ts";
import * as flow from "./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/sign-flow.ts";

const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
const compiled = transformSync(readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/page.tsx", import.meta.url), "utf8"), {
  jsc: { target: "es2022", parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } }, module: { type: "commonjs" },
}).code;
type Node = { type: unknown; props: { children?: unknown; onClick?: () => unknown; className?: string; value?: unknown; disabled?: boolean; onChange?: (event: {currentTarget: {value: string}}) => void; open?: boolean; onClose?: () => void } };

function page(cameraOverrides: Record<string, unknown> = {}, storage = new Map<string, string>(), id = "account") {
  const slots: unknown[] = [], effects: (() => void)[] = [];
  let cursor = 0, cancellations = 0;
  let status = "ready";
  let resolveTranslation: (text: unknown) => void = () => {};
  let translationSignal: AbortSignal | undefined;
  let rejectTranslation = () => {};
  const voices = ["en-US", "vi-VN"].map(lang => ({lang, localService: true}));
  const readings: SpeechSynthesisUtterance[] = [];
  const spoken: string[] = [];
  const events: string[] = [];
  const calls: {url: string; body: unknown}[] = [];
  const saved: string[] = [];
  const documentEvents = new Map<string, () => void>();
  const documentStub = { hidden: false, addEventListener: documentEvents.set.bind(documentEvents), removeEventListener: documentEvents.delete.bind(documentEvents) };
  let acceptPrivacy = true;
  const exports = {} as { default: () => Node };
  const jsx = (type: unknown, props: Node["props"]) => ({ type, props });
  const c = (key: string) => key;
  const camera = { step: { phase: "results", seconds: 0 }, phase: "preview", mode: "words", label: "hello", candidates: [], hold: null, changeMode() {}, next() {}, retry() {}, togglePause() {}, ...cameraOverrides };
  const conversation = { forget() {}, save(text: string) { saved.push(text); } };
  runInNewContext(compiled, { exports, AbortController, Set, Date,
    SpeechSynthesisUtterance: class { text: string; constructor(text: string) { this.text = text; } },
    window: { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) }, sessionStorage: { getItem: () => null, removeItem() {} },
      confirm(message: string) { events.push(message); return acceptPrivacy; },
      addEventListener() {}, removeEventListener() {},
      speechSynthesis: { getVoices: () => voices, speak(reading: SpeechSynthesisUtterance) { readings.push(reading); spoken.push(reading.text); }, cancel: () => { cancellations++; } } },
    document: documentStub,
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
      if (name.endsWith("/library-controls")) return { ModalDialog: "modal" };
      if (name === "./sign-flow") return flow;
      if (name === "./use-sign-camera") return { useSignCamera: () => ({ ...camera, status }) };
      if (name.endsWith("/app-session-guard")) return { useAppAccount: () => ({ id, request: (_url: string, decode: (raw: unknown) => unknown, options: {signal: AbortSignal; body: unknown}) => {
        events.push(_url);
        calls.push({url: _url, body: options.body});
        translationSignal = options.signal;
        return new Promise<unknown>((resolve, reject) => { resolveTranslation = resolve; rejectTranslation = reject; }).then(decode);
      } }) };
      if (name.endsWith("/sign-languages")) return languages;
      if (name.endsWith("/auth-session")) return { record };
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
  return { render, find, click, spoken, events, calls, saved, readings, voices, reject: () => rejectTranslation(), acceptPrivacy(value: boolean) { acceptPrivacy = value; }, resolve: (text: unknown) => resolveTranslation(typeof text === "string" ? {text} : text),
    expire() { status = "expired"; render(); },
    hide() { documentStub.hidden = true; documentEvents.get("visibilitychange")?.(); },
    get cancellations() { return cancellations; }, get signal() { return translationSignal; } };
}

test("edited drafts survive tab hiding and language settings while stale requests are aborted", async () => {
  const view = page({label: "tôi"});
  const compose = view.click("translateSentence");
  view.resolve({text: "Tôi.", used_lm: true, status: "punctuated"});
  await compose;
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "Tôi muốn học."}});
  view.hide();
  assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "Tôi muốn học.");
  view.click("recognitionSettings");
  const groups: Node[] = [];
  view.find(view.render(), n => { if (n.type === "fieldset") groups.push(n); return false; });
  for (const group of groups.slice(-2)) {
    const english = view.find(group, n => n.type === "button" && (n.props as Record<string, unknown>).lang === "en");
    assert.ok(english);
    english.props.onClick?.();
    assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "Tôi muốn học.");
  }
  const pending = view.click("translateComposedSentence");
  view.hide();
  assert.equal(view.signal?.aborted, true);
  view.resolve("Stale English");
  await pending;
  assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "Tôi muốn học.");
  assert.deepEqual(view.spoken, []);
  assert.equal(view.find(view.render(), n => n.props.children === "Stale English"), undefined);
});

test("ASL glosses are mapped to Vietnamese before compose and Gemini receives Vietnamese source", async () => {
  const view = page({label: "hello"}, new Map([["signvoice.camera-settings:account", JSON.stringify({signLanguage: "asl", translationLanguage: "en"})]]));
  const pending = view.click("translateSentence");
  assert.deepEqual(JSON.parse(JSON.stringify(view.calls[0])), {url: "/sign-ai/v1/compose", body: {words: ["xin chào"]}});
  view.resolve({text: "Xin chào.", used_lm: true, status: "punctuated"});
  await pending;
  view.click("playSpeech");
  assert.equal(view.readings[0].lang, "vi-VN");
  assert.equal(view.spoken[0], "Xin chào.");
  const translation = view.click("translateComposedSentence");
  assert.deepEqual(JSON.parse(JSON.stringify(view.calls[1])), {url: "/api/v1/sign-translate", body: {words: ["Xin", "chào."], from: "vi", to: "en"}});
  view.resolve("Hello.");
  await translation;
});

test("English replay uses the current translation; editing invalidates it and explains Vietnamese fallback", async () => {
  const view = page({label: "xin chào"}, new Map([["signvoice.camera-settings:account", JSON.stringify({voiceLanguage: "en", translationLanguage: "en"})]]));
  const compose = view.click("translateSentence");
  view.resolve({text: "Xin chào.", used_lm: true});
  await compose;
  const translation = view.click("translateComposedSentence");
  view.resolve("Hello");
  await translation;
  view.click("playSpeech");
  assert.deepEqual(view.readings.map(r => [r.text, r.lang]), [["Hello", "en-US"], ["Hello", "en-US"]]);
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "Tôi học."}});
  view.click("playSpeech");
  assert.deepEqual(view.readings.at(-1) && [view.readings.at(-1)?.text, view.readings.at(-1)?.lang], ["Tôi học.", "vi-VN"]);
  assert.ok(view.find(view.render(), n => n.props.children === "usingVietnameseVoice"));
  const pending = view.click("translateComposedSentence");
  view.resolve("I study.");
  await pending;
  view.click("recognitionSettings");
  const groups: Node[] = [];
  view.find(view.render(), n => { if (n.type === "fieldset") groups.push(n); return false; });
  view.find(groups.at(-1), n => n.type === "button" && (n.props as Record<string, unknown>).lang === "vi")?.props.onClick?.();
  view.click("playSpeech");
  assert.equal(view.readings.at(-1)?.lang, "vi-VN");
});

test("switching sign source requires confirmation; Cancel and Escape keep the edited draft and chips", async () => {
  let stopped = 0;
  const view = page({label: "xin chào", stop() { stopped++; }});
  const compose = view.click("translateSentence");
  view.resolve({text: "Xin chào.", used_lm: true});
  await compose;
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "Tôi học."}});
  for (const cancel of ["button", "escape"]) {
    view.click("recognitionSettings");
    view.click("ASL");
    const dialog = view.find(view.render(), n => n.type === "modal");
    assert.equal(dialog?.props.open, true);
    if (cancel === "button") view.click("cancelClearSentence");
    else dialog?.props.onClose?.();
    assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "Tôi học.");
    assert.ok(view.find(view.find(view.render(), n => n.props.className === "camera-chips"), n => n.type === "button"));
    assert.equal(stopped, 0);
  }
  view.click("recognitionSettings");
  view.click("ASL");
  view.click("confirmClearSentence");
  assert.equal(stopped, 1);
  assert.equal(view.find(view.render(), n => n.type === "textarea"), undefined);
  assert.ok(view.find(view.render(), n => n.props.children === "noWordsYetPressAddToSentenceToBuild"));
  view.click("recognitionSettings");
  const selectedAsl = view.find(view.render(), n => n.type === "button" && JSON.stringify(n.props.children).includes('"ASL"'));
  assert.ok(selectedAsl);
  assert.equal((selectedAsl.props as Record<string, unknown>)["aria-pressed"], true);
});

test("unmapped ASL glosses stay marked with a notice until replaced with Vietnamese", async () => {
  const view = page({label: "unmapped-gloss"}, new Map([["signvoice.camera-settings:account", JSON.stringify({signLanguage: "asl", translationLanguage: "en"})]]));
  await view.click("translateSentence");
  assert.equal(view.calls.length, 0);
  assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "[ASL: unmapped-gloss]");
  assert.ok(view.find(view.render(), n => n.props.children === "unmappedAslGloss"));
  assert.equal(view.find(view.render(), n => n.type === "button" && n.props.children === "translateComposedSentence")?.props.disabled, true);
  await view.click("translateComposedSentence");
  assert.equal(view.calls.length, 0);
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "Tôi học."}});
  assert.equal(view.find(view.render(), n => n.props.children === "unmappedAslGloss"), undefined);
  const pending = view.click("translateComposedSentence");
  assert.equal((view.calls[0].body as {from: string}).from, "vi");
  view.resolve("I study.");
  await pending;
});

test("the duration selector saves only for the signed-in account and restores a half second", () => {
  const storage = new Map<string, string>();
  function open(id: string) {
    const view = page({}, storage, id);
    const trigger = view.find(view.render(), n => (n.props as Record<string, unknown>)["data-testid"] === "camera-mode-trigger");
    trigger?.props.onClick?.();
    const select = view.find(view.render(), n => n.type === "select");
    assert.ok(select);
    const props = select.props as unknown as { value: number; children: unknown[]; onChange(event: { target: { value: string } }): void };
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

test("compose failure displays an editable fallback and replay reads it with a Vietnamese voice", async () => {
  const view = page({label: "bạn khỏe không"}, new Map([["signvoice.camera-settings:account", JSON.stringify({voiceLanguage: "en"})]]));
  view.click("playSpeech");
  const pending = view.click("translateSentence");
  view.reject();
  await pending;
  assert.ok(view.find(view.render(), n => n.props.children === "composeFallback"));
  assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "bạn khỏe không");
  view.click("playSpeech");
  assert.deepEqual(view.readings.map(r => [r.text, r.lang, r.voice?.lang]), [
    ["how are you", "en-US", "en-US"],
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
  view.resolve({text: "Xin chào.", used_lm: true, status: "punctuated"});
  await pending;
  const translation = view.click("translateComposedSentence");
  view.resolve("Hello");
  await translation;
  assert.equal(view.readings[0].lang, "en-US");
  assert.equal(view.readings[0].voice, undefined);
});

test("compose does not ask Gemini consent; English translation sends only the edited sentence after consent", async () => {
  const view = page({}, new Map([["signvoice.camera-settings:account", JSON.stringify({translationLanguage: "en"})]]));
  const compose = view.click("translateSentence");
  assert.deepEqual(view.events, ["/sign-ai/v1/compose"]);
  view.resolve({text: "Xin chào.", used_lm: true, status: "punctuated"});
  await compose;
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "Tôi muốn học."}});
  view.acceptPrivacy(false);
  await view.click("translateComposedSentence");
  assert.deepEqual(view.events, ["/sign-ai/v1/compose", "translatePrivacy"]);
  assert.equal(view.calls.length, 1, "cancelling must send no content to Gemini");

  view.acceptPrivacy(true);
  const first = view.click("translateComposedSentence");
  assert.deepEqual(JSON.parse(JSON.stringify(view.calls[1])), {url: "/api/v1/sign-translate", body: {words: ["Tôi", "muốn", "học."], from: "vi", to: "en"}});
  view.resolve("Hello");
  await first;

  const next = view.click("translateComposedSentence");
  assert.equal(view.events.filter(event => event === "translatePrivacy").length, 2);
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

test("clear sentence requires confirmation; cancel and Escape preserve it, confirm clears and chips stay instant", () => {
  const view = page();
  view.click("addToSentence");
  const chips = () => view.find(view.render(), n => n.props.className === "camera-chips");
  const dialog = () => view.find(view.render(), n => n.type === "modal");
  view.click("clearSentence");
  assert.equal(dialog()?.props.open, true);
  view.click("cancelClearSentence");
  assert.equal(dialog()?.props.open, false);
  assert.equal((chips()?.props.children as unknown[]).length, 2);
  view.click("clearSentence");
  dialog()?.props.onClose?.(); // Shared ModalDialog maps Escape to onClose.
  assert.equal((chips()?.props.children as unknown[]).length, 2);
  const chip = view.find(chips(), n => n.type === "button");
  chip?.props.onClick?.();
  assert.equal((chips()?.props.children as unknown[]).length, 1);
  assert.equal(dialog()?.props.open, false);
  view.click("clearSentence");
  view.click("confirmClearSentence");
  assert.equal(view.find(view.render(), n => n.props.children === "noWordsYetPressAddToSentenceToBuild")?.type, "p");
});

test("the shared clear dialog focuses Cancel, traps Tab, and maps Escape to cancellation with focus restored", () => {
  const source = readFileSync(new URL("./(app)/app/tu-dien/library-controls.tsx", import.meta.url), "utf8");
  const code = transformSync(source, {
    jsc: {target: "es2022", parser: {syntax: "typescript", tsx: true}, transform: {react: {runtime: "automatic"}}}, module: {type: "commonjs"},
  }).code;
  let active: ElementStub | null = null, closed = 0;
  class ElementStub {
    offsetWidth = 20;
    focus() { active = this; }
    hasAttribute() { return false; }
    getAttribute() { return null; }
    contains() { return true; }
    get isConnected() { return true; }
    querySelectorAll() { return [cancel, confirm]; }
  }
  const cancel = new ElementStub(), confirm = new ElementStub(), trigger = new ElementStub();
  active = trigger;
  const refs = [new ElementStub(), new ElementStub()];
  const handlers = new Map<string, (event: {key: string; preventDefault(): void}) => void>();
  const effects: (() => (() => void))[] = [];
  const exports = {} as {ModalDialog: (props: Record<string, unknown>) => unknown};
  runInNewContext(code, {exports, HTMLElement: ElementStub,
    document: {body: {children: []}, get activeElement() { return active; }, addEventListener: handlers.set.bind(handlers), removeEventListener: handlers.delete.bind(handlers)},
    require(name: string) {
      if (name === "react") return {useRef: (initial: unknown) => ({current: refs.length ? refs.shift() : initial}), useEffect: (fn: () => () => void) => effects.push(fn)};
      if (name === "react-dom") return {createPortal: (node: unknown) => node};
      if (name === "react/jsx-runtime") return {jsx: () => null, jsxs: () => null};
      if (name.endsWith("/i18n/client")) return {useT: () => (key: string) => key};
      return {};
    },
  });
  exports.ModalDialog({open: true, onClose: () => {closed++;}, ariaLabel: "Clear", initialFocusRef: {current: cancel}});
  const cleanup = effects[0]();
  assert.equal(active, cancel);
  active = confirm;
  handlers.get("keydown")?.({key: "Tab", preventDefault() {}});
  assert.equal(active, cancel);
  handlers.get("keydown")?.({key: "Escape", preventDefault() {}});
  assert.equal(closed, 1);
  cleanup();
  assert.equal(active, trigger);
});

for (const result of [
  {text: "", used_lm: false, status: "empty"},
  {text: "Fallback.", used_lm: false, status: "lm_unavailable"},
  {text: null},
]) test(`compose ${result.status ?? "invalid response"} always shows fallback`, async () => {
  const view = page({label: "tôi"});
  const pending = view.click("translateSentence");
  view.resolve(result);
  await pending;
  assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "tôi");
  assert.ok(view.find(view.render(), n => n.props.children === "composeFallback"));
});

test("compose sends the latest ordered tokens; edits drive speech/save and token changes invalidate the result", async () => {
  const view = page({label: "tôi"});
  view.click("addToSentence");
  const pending = view.click("translateSentence");
  assert.deepEqual(JSON.parse(JSON.stringify(view.calls)), [{url: "/sign-ai/v1/compose", body: {words: ["tôi", "tôi"]}}]);
  view.resolve({text: "Tôi tôi.", used_lm: true, status: "punctuated"});
  await pending;
  assert.equal(view.find(view.render(), n => n.type === "textarea")?.props.value, "Tôi tôi.");
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "Tôi muốn học."}});
  view.click("playSpeech");
  view.click("saveConversation");
  assert.deepEqual(view.spoken, ["Tôi muốn học."]);
  assert.deepEqual(view.saved, ["Tôi muốn học."]);
  view.find(view.render(), n => n.type === "textarea")?.props.onChange?.({currentTarget: {value: "  "}});
  assert.equal(view.find(view.render(), n => n.type === "button" && JSON.stringify(n.props.children).includes('"playSpeech"'))?.props.disabled, true);
  view.click("addToSentence");
  assert.equal(view.find(view.render(), n => n.type === "textarea"), undefined);
});

test("removing a token aborts compose and ignores its late response", async () => {
  const view = page();
  const pending = view.click("translateSentence");
  view.find(view.find(view.render(), n => n.props.className === "camera-chips"), n => n.type === "button")?.props.onClick?.();
  assert.equal(view.signal?.aborted, true);
  view.resolve({text: "Stale.", used_lm: true, status: "punctuated"});
  await pending;
  assert.equal(view.find(view.render(), n => n.type === "textarea"), undefined);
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
