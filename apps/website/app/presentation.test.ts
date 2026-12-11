import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { needsPresentationReview, readPresentation, slideTarget, watchPresentation } from "../lib/presentation-data.ts";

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
  const watcher = watchPresentation({ kind: "shared", id: code }, 1, (result, stale) => states.push({ result, stale }));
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
