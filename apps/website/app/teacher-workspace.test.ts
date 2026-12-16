import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { canTeach, collectionInitials, selectLessonWords, teacherCardDestinations, teacherLessonView } from "../lib/teacher-workspace.ts";
import { presentationStudentHref, refreshPresentation, watchPresentation, type PresentationLoader } from "../lib/presentation-data.ts";

test("teacher access requires the exact session permission", () => {
  for (const permissions of [[], ["ADMIN"], ["teacher:use:all"], ["teacher:use"]]) {
    assert.equal(canTeach(permissions), permissions.includes("teacher:use"));
  }
});

test("lesson selection preserves collection order and cannot introduce unknown words", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(selectLessonWords(items, ["c", "a", "private"]), [items[0], items[2]]);
  assert.deepEqual(selectLessonWords(items, []), []);
  assert.deepEqual(selectLessonWords(items, undefined), items);
});

test("quiz links carry answer masking to students without altering normal follow links", () => {
  assert.equal(presentationStudentHref("/bo-suu-tap/chia-se/code?present=1", 2, true), "/bo-suu-tap/chia-se/code?follow=1&sign=2&mode=quiz");
  assert.equal(presentationStudentHref("/tu-dien/trinh-chieu?categoryId=abc&mode=quiz", 1, false), "/tu-dien/trinh-chieu?categoryId=abc&follow=1&sign=1");
});

test("missing or invalid collection IDs route prepare/present tabs to their dedicated pickers instead of overview", () => {
  for (const bad of [null, undefined, "", "invalid", "123", "z".repeat(24), "a".repeat(23), "a".repeat(25)]) {
    assert.equal(teacherLessonView(bad, false), "prepare-picker");
    assert.equal(teacherLessonView(bad, true), "present-picker");
  }
  for (const valid of ["a".repeat(24), "0123456789abcdefABCDEF01"]) {
    assert.equal(teacherLessonView(valid, false), "lesson");
    assert.equal(teacherLessonView(valid, true), "lesson");
  }
});

test("owned and granted card destinations expose distinct permitted actions without owner-only links on granted sets", () => {
  const id = "a".repeat(24);
  const ownedOverview = teacherCardDestinations(id, "overview", "owned");
  assert.equal(ownedOverview.primary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
  assert.equal(ownedOverview.primary.labelKey, "teacherTeachThis");
  assert.equal(ownedOverview.secondary.href, `/app/tu-dien/bo-suu-tap/${id}`);
  assert.equal(ownedOverview.secondary.labelKey, "teacherPrepare");

  const grantedOverview = teacherCardDestinations(id, "overview", "granted");
  assert.equal(grantedOverview.primary.href, `/app/giao-vien/trinh-chieu?collection=${id}`);
  assert.equal(grantedOverview.primary.labelKey, "teacherTeachThis");
  assert.equal(grantedOverview.secondary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
  assert.equal(grantedOverview.secondary.labelKey, "teacherPrepare");
  assert.notEqual(grantedOverview.primary.href, grantedOverview.secondary.href);
  assert.doesNotMatch(grantedOverview.primary.href, /\/bo-suu-tap\//);
  assert.doesNotMatch(grantedOverview.secondary.href, /\/bo-suu-tap\//);

  for (const ownership of ["owned", "granted"] as const) {
    const prepare = teacherCardDestinations(id, "prepare", ownership);
    assert.equal(prepare.primary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
    assert.equal(prepare.primary.labelKey, "teacherPrepare");
    assert.equal(prepare.secondary.href, `/app/giao-vien/trinh-chieu?collection=${id}`);
    assert.equal(prepare.secondary.labelKey, "presentAction");

    const present = teacherCardDestinations(id, "present", ownership);
    assert.equal(present.primary.href, `/app/giao-vien/trinh-chieu?collection=${id}`);
    assert.equal(present.primary.labelKey, "teacherStartPresentation");
    assert.equal(present.secondary.href, `/app/giao-vien/chuan-bi?collection=${id}`);
    assert.equal(present.secondary.labelKey, "teacherPrepare");
  }
});

test("collectionInitials produces clean uppercase Vietnamese initials for fallback covers", () => {
  assert.equal(collectionInitials("Gia đình thân yêu"), "GĐ");
  assert.equal(collectionInitials("Bộ dạy 1"), "BD");
  assert.equal(collectionInitials("  Toán  "), "TO");
  assert.equal(collectionInitials("A"), "A");
  assert.equal(collectionInitials("   "), "");
});

test("owned teacher collection cards read cover art from the list payload without per-card detail GETs", () => {
  const source = readFileSync(new URL("../components/teacher-workspace.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\/api\/v1\/sign-collections\/\$\{item\.id\}/);
  assert.match(source, /<TeacherCollectionCover name=\{item\.name\} thumbnail=\{item\.thumbnail\} avatar=\{item\.avatar\} \/>/);
});

test("teacher workspace splits presentation and lesson code out of the overview entry", () => {
  const workspace = readFileSync(new URL("../components/teacher-workspace.tsx", import.meta.url), "utf8");
  const lesson = readFileSync(new URL("../components/teacher-lesson.tsx", import.meta.url), "utf8");
  const prepare = readFileSync(new URL("../app/(app)/app/giao-vien/chuan-bi/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(workspace, /\.\/presentation\b|collection-share|presentation-caption|owner-presentation-data|presentation-data|library-captions-client/);
  assert.doesNotMatch(prepare, /\.\/presentation\b|collection-share/);
  assert.match(workspace, /<h1>\{t\(presenting \? 'presentTitle' : 'teacherPrepare'\)\}<\/h1>/);
  assert.match(workspace, /function GrantedCollectionCard\b/);
  assert.match(workspace, /teacherCardDestinations\(item\.collectionId, mode, 'granted'\)/);
  assert.match(lesson, /if \(teacherLessonView\(id, presenting\) !== "lesson" \|\| !id\) return <TeacherCollectionPicker presenting=\{presenting\} \/>;/);
  assert.match(prepare, /if \(teacherLessonView\(id, false\) !== "lesson" \|\| !id\) return <TeacherCollectionPicker presenting=\{false\} \/>;/);
});

test("Prepare and Present lessons reuse page-1 teaching metadata from readOwnerPresentation without a duplicate useLearningPage read", () => {
  for (const rel of ["../components/teacher-lesson.tsx", "../app/(app)/app/giao-vien/chuan-bi/page.tsx"]) {
    const source = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.doesNotMatch(source, /useLearningPage\(/);
    assert.match(source, /setCollection\(result\.teaching\)/);
  }
});

function PresentationStub() { return null; }

function teacherLessonHarness(presenting: boolean) {
  const sourcePath = presenting ? "../components/teacher-lesson.tsx" : "../app/(app)/app/giao-vien/chuan-bi/page.tsx";
  const source = readFileSync(new URL(sourcePath, import.meta.url), "utf8");
  const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
  const compiled = transformSync(source, {
    jsc: { target: "es2022", parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "commonjs" },
  }).code;
  const collectionId = "a".repeat(24);
  const slots: unknown[] = [], effects: (() => void)[] = [];
  const docListeners = new Map<string, Set<() => void>>();
  let cursor = 0, time = 0, accountId = "teacher-1";
  let active = 0, maxActive = 0;
  let realtimeHandler: ((event: string) => void) | undefined;
  let latestPresentationProps: { loadPage?: PresentationLoader; ownerSharing?: { shareCode?: string; open: () => void } } | undefined;
  const waves: Array<{ signal: AbortSignal; resolve: (result: unknown) => void; settled: boolean }> = [];
  const document = {
    hidden: false,
    addEventListener(name: string, fn: () => void) {
      let set = docListeners.get(name); if (!set) { set = new Set(); docListeners.set(name, set); } set.add(fn);
    },
    removeEventListener(name: string, fn: () => void) { docListeners.get(name)?.delete(fn); },
  };
  const exports: { TeacherLesson?: (props: { presenting?: boolean }) => unknown; TeacherPrepare?: () => unknown } = {};
  const request = async () => ({});
  const readOwnerPresentation = (_id: string, _req: unknown, signal: AbortSignal) => new Promise(resolve => {
    active++;
    maxActive = Math.max(maxActive, active);
    const entry = {
      signal,
      settled: false,
      resolve(result: unknown) {
        if (entry.settled) return;
        entry.settled = true; active--; resolve(result);
      },
    };
    signal.addEventListener("abort", () => {
      if (!entry.settled) { entry.settled = true; active--; resolve({ problem: "failed" }); }
    });
    waves.push(entry);
  });
  const jsx = (type: unknown, props: Record<string, unknown>) => {
    if (typeof type === "function") {
      if (type === PresentationStub) {
        latestPresentationProps = props as typeof latestPresentationProps;
        return null;
      }
      return (type as (p: Record<string, unknown>) => unknown)(props);
    }
    return { type, props };
  };
  const noop = () => null;
  runInNewContext(compiled, {
    exports, AbortController, Date: { now: () => time }, document, URLSearchParams,
    require(name: string) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" };
      if (name === "react") return {
        useState(initial: unknown) {
          const index = cursor++;
          if (!(index in slots)) slots[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
          return [slots[index], (value: unknown) => { slots[index] = typeof value === "function" ? (value as (p: unknown) => unknown)(slots[index]) : value; }];
        },
        useRef(initial: unknown) { const index = cursor++; slots[index] ??= { current: initial }; return slots[index]; },
        useCallback(fn: unknown, deps: unknown[]) {
          const index = cursor++;
          const prev = slots[index] as { fn: unknown; deps: unknown[] } | undefined;
          if (!prev || deps.some((dep, i) => dep !== prev.deps[i])) slots[index] = { fn, deps };
          return (slots[index] as { fn: unknown }).fn;
        },
        useEffect(effect: () => (() => void) | undefined, deps: unknown[]) {
          const index = cursor++;
          const prev = slots[index] as { deps: unknown[]; cleanup?: () => void } | undefined;
          if (!prev || deps.some((dep, i) => dep !== prev.deps[i])) {
            const state = { deps, cleanup: undefined as (() => void) | undefined };
            slots[index] = state;
            effects.push(() => { prev?.cleanup?.(); state.cleanup = effect(); });
          }
        },
      };
      if (name === "next/dynamic") return () => noop;
      if (name === "lucide-react") return new Proxy({}, { get: () => noop });
      if (name === "next-intl") return { useLocale: () => "vi" };
      if (name.endsWith("/lib/i18n/client")) return { useT: () => (key: string) => key };
      if (name.endsWith("/lib/i18n/types")) return { localePath: (p: string) => p };
      if (name.endsWith("/lib/i18n/app-navigation")) return { usePathname: () => "/app/giao-vien/chuan-bi", useRouter: () => ({ push() {} }) };
      if (name === "next/navigation") return { useSearchParams: () => new URLSearchParams(`collection=${collectionId}`) };
      if (name.endsWith("/app-session-guard")) return { useAppAccount: () => ({ request, id: accountId, permissions: ["teacher:use"] }) };
      if (name === "./presentation") return { Presentation: PresentationStub };
      if (name.endsWith("/lib/realtime")) return { useRealtime: (cb: (event: string) => void) => { realtimeHandler = cb; } };
      if (name.endsWith("/lib/owner-presentation-data")) return { readOwnerPresentation };
      if (name.endsWith("/lib/presentation-data")) return { refreshPresentation };
      if (name.endsWith("/lib/teacher-workspace")) return { canTeach, collectionInitials, selectLessonWords, teacherCardDestinations, teacherLessonView, decodeTeacherSession: () => undefined, teacherProgress: () => [false, false, false] };
      if (name.endsWith("/lib/presentation-captions")) return { automaticBox: () => false, measurement: () => "unknown", captionOverlapsSigningForPath: () => false, needsUnverifiedCaptionWarning: () => false, decodeCaptionChoices: () => ({}), encodeCaptionChoices: () => "" };
      if (name.endsWith("/lib/library-captions-client")) return { useLibraryCaptions: () => ({ index: null, loading: false }) };
      if (name.endsWith(".css")) return {};
      return new Proxy({}, { get: () => noop });
    },
  });
  function render() {
    cursor = 0;
    if (presenting) exports.TeacherLesson?.({ presenting: true });
    else exports.TeacherPrepare?.();
    for (const effect of effects.splice(0)) effect();
  }
  const okResult = () => ({
    data: { title: "Lesson", items: [{ id: "w1", word: "Xin chào", imagePaths: [] }], total: 1, pages: 1, page: 1 },
    teaching: { collection: { id: collectionId, name: "Lesson", total: 1, personal: 0, sharing: false }, attribution: "", readOnly: false, shareCode: "b".repeat(32) },
  });
  return {
    collectionId, waves, render,
    get maxActive() { return maxActive; },
    get loadPage() { return latestPresentationProps?.loadPage; },
    get shareCode() { return latestPresentationProps?.ownerSharing?.shareCode; },
    emit(event: string) { realtimeHandler?.(event); },
    advance(ms: number) { time += ms; },
    account(next: string) { accountId = next; render(); },
    setHidden(hidden: boolean) {
      document.hidden = hidden;
      for (const fn of [...(docListeners.get("visibilitychange") ?? [])]) fn();
    },
    async resolve(index: number, result: unknown = okResult()) {
      waves[index].resolve(result);
      await new Promise(resolve => setImmediate(resolve));
    },
    unmount() {
      for (const slot of slots) {
        if (slot && typeof slot === "object" && "cleanup" in slot && typeof (slot as { cleanup?: () => void }).cleanup === "function") {
          (slot as { cleanup: () => void }).cleanup();
        }
      }
    },
  };
}

test("Prepare Lesson makes <=4 waves over 120s idle, never overlaps slow waves, handles revoke and account switch", async () => {
  const h = teacherLessonHarness(false);
  try {
    h.render();
    assert.equal(h.waves.length, 1);
    // SSE connect refetch during in-flight first load and shortly after must coalesce.
    h.emit("refetch");
    await h.resolve(0);
    h.advance(2_000);
    h.emit("refetch");
    assert.equal(h.waves.length, 1, "SSE connect refetch must not start a duplicate wave");
    // 120s of 30s realtime refetches -> 4 waves after first load.
    for (const step of [28_000, 30_000, 30_000, 30_000]) {
      h.advance(step);
      h.emit("refetch");
      await h.resolve(h.waves.length - 1);
    }
    assert.equal(h.waves.length - 1, 4);
    assert.equal(h.maxActive, 1);
    // Slow in-flight wave + concurrent refetch + two collection-teaching events -> 0 overlap, 1 coalesced follow-up.
    h.advance(30_000);
    h.emit("refetch");
    const slowIndex = h.waves.length - 1;
    h.advance(30_000);
    h.emit("refetch");
    assert.equal(h.waves.length, slowIndex + 1, "slow wave must not be overlapped by 30s refetch");
    h.emit("collection-teaching");
    h.emit("collection-teaching");
    assert.equal(h.waves.length, slowIndex + 1, "invalidations wait for in-flight wave");
    await h.resolve(slowIndex);
    assert.equal(h.waves.length, slowIndex + 2, "one coalesced follow-up starts immediately after in-flight finishes");
    assert.equal(h.maxActive, 1);
    // Account switch aborts in-flight wave and starts fresh wave.
    h.account("teacher-2");
    assert.equal(h.waves[slowIndex + 1].signal.aborted, true);
    assert.equal(h.waves.length, slowIndex + 3);
    await h.resolve(slowIndex + 2, { problem: "gone" });
  } finally { h.unmount(); }
});

test("Present Lesson keeps loadPage stable across realtime events and coalesces through watchPresentation", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const h = teacherLessonHarness(true);
  h.render();
  const initialLoadPage = h.loadPage;
  assert.ok(initialLoadPage);
  const states: Array<{ problem?: string }> = [];
  const watcher = watchPresentation(
    { kind: "owner", id: h.collectionId },
    1,
    result => states.push({ problem: result.problem }),
    initialLoadPage,
  );
  try {
    assert.equal(h.waves.length, 1);
    // SSE connect refetch while initial wave is in flight must not change loadPage or start a wave.
    h.emit("refetch");
    h.render();
    assert.equal(h.loadPage, initialLoadPage, "realtime refetch must not recreate Presentation loadPage");
    assert.equal(h.waves.length, 1);
    await h.resolve(0);
    // 120s idle with 30s realtime polling -> 4 waves after first load, 0 overlap.
    for (let i = 0; i < 4; i++) {
      t.mock.timers.tick(30_000);
      h.emit("refetch");
      await h.resolve(h.waves.length - 1);
    }
    assert.equal(h.waves.length - 1, 4);
    assert.equal(h.maxActive, 1);
    // Immediate grant revocation via collection-teaching event bypasses passive cooldown.
    h.emit("collection-teaching");
    assert.equal(h.waves.length, 6);
    await h.resolve(5, { problem: "gone" });
    assert.equal(states.at(-1)?.problem, "gone");
    // Account switch clears stale collection shareCode immediately in Present mode.
    await h.resolve(0);
    h.render();
    h.account("teacher-2");
    h.render();
    assert.equal(h.shareCode, undefined, "Present mode must clear stale collection shareCode on account switch");
  } finally {
    watcher.stop();
    h.unmount();
  }
});

test("useCoalescedRealtimeReload flushes hidden invalidations on sub-1s visibilitychange without redundant reloads", () => {
  const source = readFileSync(new URL("../components/teacher-chrome.tsx", import.meta.url), "utf8");
  const { transformSync } = createRequire(import.meta.url)("next/dist/build/swc");
  const compiled = transformSync(source, {
    jsc: { target: "es2022", parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "commonjs" },
  }).code;
  const slots: unknown[] = [], effects: (() => void)[] = [];
  const docListeners = new Map<string, Set<() => void>>();
  let cursor = 0, time = 10_000, realtimeHandler: ((event: string) => void) | undefined;
  let reloads = 0;
  const document = {
    hidden: false,
    addEventListener(name: string, fn: () => void) {
      let set = docListeners.get(name); if (!set) { set = new Set(); docListeners.set(name, set); } set.add(fn);
    },
    removeEventListener(name: string, fn: () => void) { docListeners.get(name)?.delete(fn); },
  };
  const exports: {
    useCoalescedRealtimeReload?: (event: "collection-teaching" | "teacher-application", busy: boolean, loadedAt: Date | undefined, reload: () => void) => void;
  } = {};
  const noop = () => null;
  runInNewContext(compiled, {
    exports, Date: { now: () => time }, document,
    require(name: string) {
      if (name === "react/jsx-runtime") return { jsx: noop, jsxs: noop, Fragment: "Fragment" };
      if (name === "react") return {
        useState: (initial: unknown) => [typeof initial === "function" ? (initial as () => unknown)() : initial, noop],
        useRef(initial: unknown) { const index = cursor++; slots[index] ??= { current: initial }; return slots[index]; },
        useEffect(effect: () => (() => void) | undefined, deps?: unknown[]) {
          const index = cursor++;
          const prev = slots[index] as { deps?: unknown[]; cleanup?: () => void } | undefined;
          if (!prev || !deps || !prev.deps || deps.some((dep, i) => dep !== prev.deps?.[i])) {
            const state = { deps, cleanup: undefined as (() => void) | undefined };
            slots[index] = state;
            effects.push(() => { prev?.cleanup?.(); state.cleanup = effect(); });
          }
        },
      };
      if (name === "../lib/realtime") return { useRealtime: (cb: (event: string) => void) => { realtimeHandler = cb; } };
      if (name.endsWith(".css")) return {};
      return new Proxy({}, { get: () => noop });
    },
  });
  let busy = false, loadedAt: Date | undefined = new Date(time);
  const render = () => {
    cursor = 0;
    // Pass a fresh unmemoized closure each render, matching useLearningPage.
    // biome-ignore lint/correctness/useHookAtTopLevel: This harness supplies the hook dispatcher and flushes its effects.
    exports.useCoalescedRealtimeReload?.("collection-teaching", busy, loadedAt, () => { reloads++; });
    for (const effect of effects.splice(0)) effect();
  };
  const setHidden = (hidden: boolean) => {
    document.hidden = hidden;
    for (const fn of [...(docListeners.get("visibilitychange") ?? [])]) fn();
  };
  try {
    render();
    // Sub-1s hide -> invalidation while hidden -> unhide flushes immediately without waiting for realtime refetch.
    setHidden(true);
    time += 200;
    realtimeHandler?.("collection-teaching");
    assert.equal(reloads, 0, "hidden tab defers invalidation reload");
    time += 200;
    setHidden(false);
    assert.equal(reloads, 1, "direct visibilitychange flushes pending invalidation even under 1s");

    // Passive refetch within 5s cooldown is suppressed; after 5s it reloads.
    time += 1_000;
    realtimeHandler?.("refetch");
    assert.equal(reloads, 1, "passive refetch within 5s cooldown is coalesced");
    time += 4_500;
    realtimeHandler?.("refetch");
    assert.equal(reloads, 2, "passive refetch after 5s cooldown reloads");

    // Invalidation while busy defers until busy clears, and unmemoized reload identity changes do not double-fire.
    busy = true;
    render();
    realtimeHandler?.("collection-teaching");
    assert.equal(reloads, 2, "invalidation while busy waits for in-flight read");
    render();
    assert.equal(reloads, 2);
    busy = false;
    loadedAt = new Date(time);
    render();
    assert.equal(reloads, 3, "pending invalidation flushes once when busy clears");
    render();
    assert.equal(reloads, 3, "subsequent re-renders with new reload closure do not re-trigger");
  } finally {
    for (const slot of slots) {
      if (slot && typeof slot === "object" && "cleanup" in slot && typeof (slot as { cleanup?: () => void }).cleanup === "function") {
        (slot as { cleanup: () => void }).cleanup();
      }
    }
  }
});
