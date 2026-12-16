import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { presentationCursor, presentationShareCodeGroups, presentationStudentHref, presentationWord, needsPresentationReview, createPresentationCache, readPresentation, refreshPresentation, slideTarget, watchPresentation } from "../lib/presentation-data.ts";
import { sharedCode } from "./(app)/app/tu-dien/bo-suu-tap/collection-data.ts";
import { decodeLibraryEntry } from "./(app)/app/tu-dien/library.ts";

test("presentation masks the source caption only and distinguishes VieSign T from uncaptioned A clips", () => {
  for (const [notes, expected] of [["QIPEDC", "top"], ["Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz)", "top"], ["Nguồn: VieSign-10K (CC BY 4.0), clip T0010.", "bottom"], ["Nguồn: VieSign-10K (CC BY 4.0), clip A0556.", "none"], ["Nguồn: namwu/ViSignLanguage", "none"], ["Unrecognized source", "unknown"]]) {
    const decoded = decodeLibraryEntry({_id: "1".repeat(24), word: "Sign", notes});
    assert.ok(decoded);
    const result = presentationWord(decoded);
    assert.equal((result as unknown as {captionRegion: string}).captionRegion, expected, notes);
    assert.equal(JSON.stringify(result).includes(notes), false, "raw attribution notes remain private to the loader");
  }
});

test("shared caption metadata survives the presentation loader with no raw notes or owner data", async () => {
  globalThis.fetch = (async () => Response.json({success: true, data: {
    collection: {_id: id, name: "Family"}, items: [{_id: id, word: "Sign", captionRegion: "bottom"}],
    pagination: {total: 1, pages: 1, page: 1},
  }})) as typeof fetch;
  const result = await readPresentation({kind: "shared", id: code}, 1, signal());
  assert.equal((result.data?.items[0] as unknown as {captionRegion: string})?.captionRegion, "bottom");
});

test("presentation share code groups preserve the full lowercase code accepted by sharedCode", () => {
  const sample = "abcd".repeat(8);
  const groups = presentationShareCodeGroups(sample);
  assert.equal(groups.length, 8);
  assert.ok(groups.every(group => group.text.length === 4));
  const joined = groups.map(group => group.text).join("");
  assert.equal(joined, sample);
  assert.equal(sharedCode(joined), sample);
});

test("follow-along positions are one-based, bounded and preserve the public route", () => {
  assert.deepEqual(presentationCursor("12", 10), { page: 2, index: 1 });
  for (const value of [undefined, "0", "-2", "1.5", "oops", "Infinity"]) {
    assert.deepEqual(presentationCursor(value, 20), { page: 1, index: 0 });
  }
  assert.deepEqual(presentationCursor("99999999999999", 10, 25), { page: 3, index: 4 });
  assert.equal(presentationStudentHref("/tu-dien/trinh-chieu?categoryId=abc", 12), "/tu-dien/trinh-chieu?categoryId=abc&follow=1&sign=12");
  assert.equal(presentationStudentHref("/bo-suu-tap/chia-se/code", 2), "/bo-suu-tap/chia-se/code?follow=1&sign=2");
});

test("topic follow-along never polls in ten minutes", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let reads = 0;
  const watcher = watchPresentation({ kind: "topic", id: "1".repeat(24) }, 1, () => {}, async () => {
    reads++;
    return { data: { title: "Family", items: [], total: 0, pages: 1, page: 1 } };
  }, undefined, true);
  await Promise.resolve();
  t.mock.timers.tick(600_000);
  await Promise.resolve();
  assert.equal(reads, 1);
  watcher.stop();
});

const original = globalThis.fetch;
const code = "a".repeat(32);
const id = "1".repeat(24);
const video = `/sign-media/${"b".repeat(64)}.mp4`;
afterEach(() => { globalThis.fetch = original; });
const signal = () => new AbortController().signal;

test("presentation warning follows editorial status without implying approval for missing status", () => {
  for (const status of ["UNREVIEWED", "CHANGES_REQUESTED", "NEEDS_EXPERT_REVIEW"] as const) {
    assert.equal(needsPresentationReview(status), true);
  }
  assert.equal(needsPresentationReview("APPROVED"), false);
  assert.equal(needsPresentationReview(undefined), false);
});

test("prefetched pages are ready at the tenth sign, deduplicate requests and clear on revocation", async () => {
  let requests = 0;
  let gone = false;
  const cache = createPresentationCache(async page => {
    requests++;
    return gone ? { problem: "gone" } : { data: { title: "Family", items: [], total: 25, pages: 3, page } };
  });
  assert.equal(cache.peek(2), undefined);
  const [first, second] = await Promise.all([cache.read(2, signal()), cache.read(2, signal())]);
  assert.equal(first, second);
  assert.equal(cache.peek(2)?.data?.page, 2);
  await cache.read(2, signal());
  assert.equal(requests, 1);
  gone = true;
  await cache.refresh(1, signal());
  assert.equal(cache.peek(2), undefined, "revoked content cannot be replayed from the cache");
});

test("a prefetched slide survives a transient initial revalidation", async () => {
  const initial = { data: { title: "Family", items: [], total: 25, pages: 3, page: 2 } };
  const states: unknown[] = [];
  const watcher = watchPresentation({ kind: "shared", id: code }, 2, (result, stale) => states.push({ result, stale }),
    async () => ({ problem: "busy" }), initial);
  try {
    await watcher.refresh();
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(states.at(-1), { result: initial, stale: true });
  } finally { watcher.stop(); }
});

test("an aborted mount cannot poison the next presentation request", async () => {
  const cache = createPresentationCache(async page => ({ data: { title: "Family", items: [], total: 1, pages: 1, page } }));
  const controller = new AbortController();
  const aborted = cache.refresh(1, controller.signal);
  controller.abort();
  const next = cache.refresh(1, signal());
  await aborted;
  assert.equal((await next).data?.page, 1);
});

test("session navigation survives ten minutes and never stores transient failures", async t => {
  t.mock.timers.enable({ apis: ["Date"] });
  let requests = 0;
  const cache = createPresentationCache(async page => {
    requests++;
    return requests === 1 ? { problem: "busy" } : { data: { title: "Family", items: [], total: 1, pages: 1, page } };
  });
  await cache.read(1, signal());
  assert.equal(cache.peek(1), undefined);
  t.mock.timers.tick(75_000);
  assert.ok((await cache.read(1, signal())).data);
  t.mock.timers.tick(600_000);
  assert.ok(cache.peek(1)?.data);
  await cache.read(1, signal());
  assert.equal(requests, 2);
});

test("shared viewers make one request in ten minutes without polling", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let requests = 0;
  const watcher = watchPresentation({ kind: "shared", id: code }, 1, () => {}, async page => {
    requests++;
    return { data: { title: "Family", items: [], total: 1, pages: 1, page } };
  });
  try {
    await new Promise<void>(resolve => setImmediate(resolve));
    for (let minute = 0; minute < 10; minute++) {
      t.mock.timers.tick(60_000);
      await new Promise<void>(resolve => setImmediate(resolve));
    }
    assert.equal(requests, 1);
  } finally { watcher.stop(); }
});

test("a 429 cools down all uncached pages, retains cached slides and adds jitter", async t => {
  t.mock.timers.enable({ apis: ["Date"] });
  t.mock.method(Math, "random", () => 0.5);
  let requests = 0;
  const cache = createPresentationCache(async page => {
    requests++;
    return page === 1 ? { data: { title: "Family", items: [], total: 21, pages: 3, page } } : { problem: "busy" };
  });
  await cache.read(1, signal());
  await cache.read(2, signal());
  assert.equal((await cache.read(3, signal())).problem, "busy");
  assert.ok((await cache.read(1, signal())).data);
  t.mock.timers.tick(59_999);
  await cache.refresh(2, signal());
  assert.equal(requests, 2);
  t.mock.timers.tick(7_500);
  await cache.refresh(2, signal());
  assert.equal(requests, 2, "jitter delays the retry beyond the first minute");
  t.mock.timers.tick(1);
  await cache.refresh(2, signal());
  assert.equal(requests, 3);
});

test("revocation also discards another page that was already in flight", async () => {
  let release: ((value: Awaited<ReturnType<typeof readPresentation>>) => void) | undefined;
  const cache = createPresentationCache<Awaited<ReturnType<typeof readPresentation>>>(async page => page === 1 ? { problem: "gone" } : new Promise(resolve => { release = resolve; }));
  const pending = cache.read(2, signal());
  await cache.refresh(1, signal());
  release?.({ data: { title: "Revoked", items: [], total: 11, pages: 2, page: 2 } });
  assert.equal((await pending).data, undefined);
  assert.equal(cache.peek(2), undefined);
});

test("presentation reads shared library words anonymously and drops owner data", async () => {
  globalThis.fetch = (async (url, init) => {
    assert.equal(String(url), `/api/v1/shared-collections/${code}?page=2`);
    assert.equal(init?.credentials, "omit");
    return Response.json({ success: true, data: {
      collection: { _id: id, name: "Family", userId: "private-owner", description: "private-description" },
      items: [{ _id: id, word: "Mẹ", videoUrl: video, ownerEmail: "private-email", notes: "private-notes",
        meaningEn: { text: "Mother", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00Z", updatedBy: "private-reviewer" } }],
      pagination: { total: 11, pages: 2, page: 2 },
    } });
  }) as typeof fetch;
  const result = await readPresentation({ kind: "shared", id: code }, 2, signal());
  assert.ok(result?.data);
  assert.equal(result.data.items[0].videoPath, video);
  assert.equal(result.data.pages, 2);
  assert.equal(result.data.items[0].meaningEn?.text, "Mother");
  assert.equal(JSON.stringify(result).includes("private-"), false);
});

test("topic presentation uses only the public dictionary with bounded pagination", async () => {
  globalThis.fetch = (async (url, init) => {
    assert.equal(String(url), `/api/v1/dictionary?categoryId=${id}&limit=20&skip=20&sort=word_asc`);
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    return Response.json({ success: true, data: [{ _id: id, word: "Mẹ", categoryId: { _id: id, name: "Family" },
      videoUrl: "https://external.invalid/x.mp4", imageUrls: ["javascript:x"], stage: "REMEMBERED", notes: "private" }],
      pagination: { total: 21, limit: 20, skip: 20 } });
  }) as typeof fetch;
  const result = await readPresentation({ kind: "topic", id }, 2, signal());
  assert.ok(result?.data);
  assert.equal(result.data.title, "Family");
  assert.equal(result.data.total, 21);
  assert.equal(result.data.items[0].videoPath, undefined);
  assert.deepEqual(result.data.items[0].imagePaths, []);
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("classroom warnings retain only public review flags and English provenance", async () => {
  globalThis.fetch = (async () => Response.json({ success: true, data: {
    collection: { _id: id, name: "Family" },
    items: [{ _id: id, word: "Mẹ", reviewStatus: "NEEDS_EXPERT_REVIEW", contentSource: "AI_DRAFT",
      meaningEn: { text: "Mother", source: "AI_DRAFT", status: "DRAFT", updatedAt: "2026-12-10T00:00:00Z", updatedBy: "private-reviewer" },
      contentReview: { reviewedBy: "private-reviewer" } }],
    pagination: { total: 1, pages: 1, page: 1 },
  } })) as typeof fetch;
  const result = await readPresentation({ kind: "shared", id: code }, 1, signal());
  assert.equal(result.data?.items[0].reviewStatus, "NEEDS_EXPERT_REVIEW");
  assert.equal(result.data?.items[0].contentSource, "AI_DRAFT");
  assert.equal(result.data?.items[0].meaningEn?.source, "AI_DRAFT");
  assert.equal(JSON.stringify(result).includes("private-"), false);
});

test("review status is allowlisted; absent status does not imply expert approval", async () => {
  for (const reviewStatus of [undefined, null, "<script>", { status: "NEEDS_EXPERT_REVIEW" }]) {
    globalThis.fetch = (async () => Response.json({ success: true, data: [{ _id: id, word: "Mẹ", reviewStatus }],
      pagination: { total: 1, limit: 20, skip: 0 } })) as typeof fetch;
    const result = await readPresentation({ kind: "topic", id }, 1, signal());
    assert.equal(result.data?.items[0].reviewStatus, undefined);
  }
});

test("presentation retains the dictionary editorial status for shared and topic sources", async () => {
  for (const kind of ["shared", "topic"] as const) {
    for (const reviewStatus of ["UNREVIEWED", "CHANGES_REQUESTED", "APPROVED"]) {
      const item = { _id: id, word: "Mẹ", reviewStatus, editorialReview: { reviewerId: "private-reviewer", note: "private-note" } };
      globalThis.fetch = (async () => Response.json(kind === "shared"
        ? { success: true, data: { collection: { _id: id, name: "Family" }, items: [item], pagination: { total: 1, pages: 1, page: 1 } } }
        : { success: true, data: [item], pagination: { total: 1, limit: 20, skip: 0 } })) as typeof fetch;
      const result = await readPresentation({ kind, id: kind === "shared" ? code : id }, 1, signal());
      assert.equal(result.data?.items[0].reviewStatus, reviewStatus);
      assert.equal(JSON.stringify(result).includes("private-"), false);
    }
  }
});

test("invalid sources never fetch; revoked, rate-limited and offline sources fail closed", async () => {
  globalThis.fetch = (async () => { assert.fail("invalid source fetched"); }) as typeof fetch;
  for (const source of [{ kind: "shared", id: "bad" }, { kind: "topic", id: "../me" }] as const) {
    assert.deepEqual(await readPresentation(source, 1, signal()), { problem: "gone" });
  }
  for (const [status, problem] of [[404, "gone"], [429, "busy"], [500, "failed"]] as const) {
    globalThis.fetch = (async () => new Response(null, { status })) as typeof fetch;
    assert.deepEqual(await readPresentation({ kind: "shared", id: code }, 1, signal()), { problem });
  }
  globalThis.fetch = (async () => { throw new TypeError("offline"); }) as typeof fetch;
  assert.deepEqual(await readPresentation({ kind: "topic", id }, 1, signal()), { problem: "failed" });
});

test("clicker navigation crosses pages and stops at both ends", () => {
  assert.deepEqual(slideTarget(1, 0, 10, 3, -1), { page: 1, index: 0 });
  assert.deepEqual(slideTarget(1, 9, 10, 3, 1), { page: 2, index: 0 });
  assert.deepEqual(slideTarget(2, 0, 10, 3, -1), { page: 1, index: -1 });
  assert.deepEqual(slideTarget(3, 1, 2, 3, 1), { page: 3, index: 1 });
  assert.deepEqual(slideTarget(2, 2, 10, 3, -1), { page: 2, index: 1 });
});

test("background refresh keeps the slide on offline/429, backs off focus retries, recovers and clears revoked data", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.mock.method(Math, "random", () => 0);
  const states: Array<{ result: unknown; stale: boolean }> = [];
  let status = 200;
  let requests = 0;
  let release: ((response: Response) => void) | undefined;
  let defer = false;
  globalThis.fetch = (async () => {
    requests++;
    if (defer) return new Promise<Response>(resolve => { release = resolve; });
    if (status === 0) throw new TypeError("offline");
    return status === 200 ? Response.json({ success: true, data: {
      collection: { _id: id, name: "Family" }, items: [{ _id: id, word: "Mẹ", videoUrl: video }],
      pagination: { total: 1, pages: 1, page: 1 },
    } }) : new Response(null, { status });
  }) as typeof fetch;
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  const watcher = watchPresentation({ kind: "topic", id }, 1, (result, stale) => states.push({ result, stale }),
    (page, signal) => readPresentation({ kind: "shared", id: code }, page, signal));
  try {
    await flush();
    const good = states[0].result;
    status = 0;
    t.mock.timers.tick(60_000);
    await flush();
    assert.deepEqual(states.at(-1), { result: good, stale: true });
    status = 429;
    watcher.refresh(); watcher.refresh();
    await flush();
    assert.equal(requests, 2);
    t.mock.timers.tick(60_000);
    await flush();
    assert.equal(requests, 3);
    assert.deepEqual(states.at(-1), { result: good, stale: true });
    t.mock.timers.tick(60_000);
    watcher.refresh();
    await flush();
    assert.equal(requests, 3);
    status = 200;
    t.mock.timers.tick(60_000);
    await flush();
    assert.equal(requests, 4);
    assert.equal(states.at(-1)?.stale, false);
    status = 404;
    defer = true;
    const beforeRefresh = states.at(-1);
    t.mock.timers.tick(60_000);
    await flush();
    assert.equal(states.at(-1), beforeRefresh, "pending revalidation must leave the slide mounted");
    watcher.refresh(); watcher.refresh();
    assert.equal(requests, 5, "focus and visibility must not duplicate an in-flight request");
    release?.(new Response(null, { status: 404 }));
    await flush();
    assert.deepEqual(states.at(-1), { result: { problem: "gone" }, stale: false });
    t.mock.timers.tick(600_000);
    watcher.refresh();
    await flush();
    assert.equal(requests, 5);
  } finally { watcher.stop(); }
});

test("leaving a presentation aborts revalidation and ignores its late response", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  let requestSignal: AbortSignal | undefined;
  let release: ((response: Response) => void) | undefined;
  globalThis.fetch = (async (_url, init) => {
    requestSignal = init?.signal ?? undefined;
    return new Promise<Response>(resolve => { release = resolve; });
  }) as typeof fetch;
  let updates = 0;
  const watcher = watchPresentation({ kind: "shared", id: code }, 1, () => { updates++; });
  watcher.stop();
  assert.equal(requestSignal?.aborted, true);
  release?.(new Response(null, { status: 404 }));
  await new Promise<void>(resolve => setImmediate(resolve));
  t.mock.timers.tick(600_000);
  watcher.refresh();
  assert.equal(updates, 0);
});

test("owner presentation coalesces duplicate refreshes to <=4 waves in 120s with no overlapping waves", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const source = { kind: "owner" as const, id };
  let waves = 0, active = 0, maxActive = 0;
  let release: (() => void) | undefined;
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  const watcher = watchPresentation(source, 1, () => {}, async page => {
    waves++; active++; maxActive = Math.max(maxActive, active);
    await new Promise<void>(resolve => { release = resolve; });
    active--;
    return { data: { title: "Lesson", items: [], total: 20, pages: 1, page } };
  });
  try {
    assert.equal(waves, 1);
    // SSE connect refetch and duplicate focus while initial wave is in flight coalesce.
    const dup1 = refreshPresentation(source, { passive: true });
    const dup2 = watcher.refresh();
    assert.equal(waves, 1);
    release?.();
    await Promise.all([dup1, dup2, flush()]);
    // Another refetch right after completion (2s) stays coalesced.
    t.mock.timers.tick(2_000);
    await refreshPresentation(source, { passive: true });
    assert.equal(waves, 1);
    // Simulate 30s realtime refetches over 120s; 60s fallback timer resets and must not double-fire.
    for (const delay of [28_000, 30_000, 30_000, 30_000]) {
      t.mock.timers.tick(delay);
      const run = refreshPresentation(source, { passive: true });
      // Duplicate focus/refetch during in-flight wave shares the same wave.
      void watcher.refresh();
      release?.();
      await run;
      await flush();
    }
    assert.equal(waves - 1, 4, "expected at most 4 lesson-read waves after first load in 120s");
    assert.equal(maxActive, 1, "lesson-read waves must never overlap");
  } finally { watcher.stop(); }
});

test("owner presentation force invalidation detects revocation immediately and coalesces while in flight", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const source = { kind: "owner" as const, id };
  const states: Array<{ problem?: string; title?: string }> = [];
  let waves = 0, active = 0, maxActive = 0, revoked = false;
  let release: (() => void) | undefined;
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  const watcher = watchPresentation(source, 1, result => states.push({ problem: result.problem, title: result.data?.title }), async page => {
    const wave = ++waves; active++; maxActive = Math.max(maxActive, active);
    await new Promise<void>(resolve => { release = resolve; });
    active--;
    return wave > 1 && revoked ? { problem: "gone" } : { data: { title: "Lesson", items: [], total: 20, pages: 1, page } };
  });
  try {
    // Two collection-teaching events arrive while first wave is in flight.
    revoked = true;
    void refreshPresentation(source, { force: true });
    void refreshPresentation(source, { force: true });
    assert.equal(waves, 1, "no overlapping wave while initial wave is in flight");
    release?.();
    await flush();
    // Exactly one coalesced follow-up wave starts immediately and detects revocation.
    assert.equal(waves, 2);
    release?.();
    await flush();
    assert.deepEqual(states.at(-1), { problem: "gone", title: undefined });
    assert.equal(maxActive, 1);
    t.mock.timers.tick(120_000);
    await refreshPresentation(source, { force: true });
    assert.equal(waves, 2, "stopped after gone");
  } finally { watcher.stop(); }
});

test("hidden tab skips background owner presentation polls and resumes on visibility", async (t) => {
  const previousDocument = globalThis.document;
  const doc = { hidden: false };
  Object.assign(globalThis, { document: doc });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const source = { kind: "owner" as const, id };
  let waves = 0;
  const flush = () => new Promise<void>(resolve => setImmediate(resolve));
  const watcher = watchPresentation(source, 1, () => {}, async page => {
    waves++;
    return { data: { title: "Lesson", items: [], total: 20, pages: 1, page } };
  });
  try {
    await flush();
    assert.equal(waves, 1);
    doc.hidden = true;
    t.mock.timers.tick(60_000);
    await refreshPresentation(source, { passive: true });
    t.mock.timers.tick(60_000);
    await refreshPresentation(source, { force: true });
    await flush();
    assert.equal(waves, 1, "0 background waves while tab is hidden");
    doc.hidden = false;
    await watcher.refresh();
    await flush();
    assert.equal(waves, 2, "deferred invalidation refreshes immediately on visibility");
  } finally {
    watcher.stop();
    Object.assign(globalThis, { document: previousDocument });
  }
});
