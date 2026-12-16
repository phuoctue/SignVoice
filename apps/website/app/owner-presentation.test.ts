import assert from "node:assert/strict";
import { test } from "node:test";
import { needsPresentationReview } from "../lib/presentation-data.ts";
import { readOwnerPresentation } from "../lib/owner-presentation-data.ts";
import type { createAppSession } from "../lib/app-session.ts";

const id = "1".repeat(24);
test("owner presentation reads authenticated pages, excludes personal words and strips private fields", async () => {
  const paths: string[] = [];
  const request: ReturnType<typeof createAppSession>["request"] = async (path, decode, options) => {
    paths.push(path);
    assert.ok(options?.signal);
    const data = decode({ collection: { _id: id, name: "Gia đình", wordCount: 3, personalWordCount: 1 },
      items: paths.length === 1 ? [{ _id: id, word: "Riêng tư", isPersonal: true, notes: "private-note" }]
        : [{ _id: "2".repeat(24), word: "Mẹ", isPersonal: false, personalNote: "private-note", notes: "private-source" }],
      pagination: { page: paths.length, pages: 2, total: 3 } });
    assert.ok(data);
    return data;
  };
  const result = await readOwnerPresentation(id, request, new AbortController().signal);
  assert.deepEqual(paths, [`/api/v1/sign-collections/${id}?page=1`, `/api/v1/sign-collections/${id}?page=2`]);
  assert.deepEqual(result.data?.items.map(item => item.word), ["Mẹ"]);
  assert.equal(result.data?.total, 1);
  assert.equal(JSON.stringify(result).includes("private-"), false);
  assert.equal(JSON.stringify(result).includes("Riêng tư"), false);
});

test("owner read fails closed on missing permissions, malformed or incomplete pages", async () => {
  for (const status of [401, 403, 404, 429, 500]) {
    const result = await readOwnerPresentation(id, async () => { throw { status }; }, new AbortController().signal);
    assert.equal(result.problem, status === 429 ? "busy" : status >= 500 ? "failed" : "gone");
  }
  let called = false;
  const request = async () => { called = true; throw new Error("unexpected"); };
  assert.equal((await readOwnerPresentation("../bad", request, new AbortController().signal)).problem, "gone");
  assert.equal(called, false);
  for (const pagination of [{ page: 1, pages: 21, total: 201 }, { page: 2, pages: 2, total: 11 }]) {
    const malformed: ReturnType<typeof createAppSession>["request"] = async (_path, decode) => {
      const data = decode({ collection: { _id: id, name: "Family" }, items: [], pagination });
      assert.ok(data);
      return data;
    };
    assert.equal((await readOwnerPresentation(id, malformed, new AbortController().signal)).problem, "failed");
  }
  const cancelled = new AbortController();
  cancelled.abort();
  assert.equal((await readOwnerPresentation(id, request, cancelled.signal)).problem, "failed");
  assert.equal(called, false);
});

test("owner presentation preserves editorial status for the shared review warning", async () => {
  for (const [reviewStatus, warning] of [["UNREVIEWED", true], ["CHANGES_REQUESTED", true], ["NEEDS_EXPERT_REVIEW", true], ["APPROVED", false], [null, false], ["unknown", false]] as const) {
    const request: ReturnType<typeof createAppSession>["request"] = async (_path, decode) => {
      const data = decode({ collection: { _id: id, name: "Family" },
        items: [{ _id: id, word: "Mother", isPersonal: false, reviewStatus,
          editorialReview: { reviewerId: "private-reviewer", note: "private-note" } }],
        pagination: { page: 1, pages: 1, total: 1 } });
      assert.ok(data);
      return data;
    };
    const result = await readOwnerPresentation(id, request, new AbortController().signal);
    assert.equal(result.data?.items.length, 1);
    const status = result.data?.items[0].reviewStatus;
    assert.equal(status, reviewStatus === null || reviewStatus === "unknown" ? undefined : reviewStatus);
    assert.equal(needsPresentationReview(status), warning);
    assert.equal(JSON.stringify(result).includes("private-"), false);
  }
});

const shareCode = "a".repeat(32);
const wordId = (n: number) => n.toString(16).padStart(24, "0");

function lessonPayload(collectionId: string, page: number, pages: number, items: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    collection: { _id: collectionId, name: "Bài dạy 20 trang", wordCount: pages, libraryWordCount: pages, personalWordCount: 0, shareCode },
    items,
    pagination: { page, pages, total: pages },
    attribution: "Cô Mai",
    readOnly: false,
    shareCode,
    ...overrides,
  };
}

test("20-page teaching load runs in at most 8 waves of <=3 concurrent GETs and preserves order on reverse responses", async () => {
  const paths: string[] = [];
  let active = 0;
  let maxActive = 0;
  let waves = 0;
  const request: ReturnType<typeof createAppSession>["request"] = async (path, decode, options) => {
    assert.ok(options?.signal);
    const page = Number(new URL(path, "https://signvoice.invalid").searchParams.get("page"));
    if (active === 0) waves++;
    active++;
    maxActive = Math.max(maxActive, active);
    paths.push(path);
    // Resolve higher page numbers first within each batch to verify order preservation.
    const delay = page === 1 ? 5 : (4 - ((page - 2) % 3)) * 12;
    await new Promise(resolve => setTimeout(resolve, delay));
    active--;
    const data = decode(lessonPayload(id, page, 20, [{ _id: wordId(page), word: `Từ ${page}`, isPersonal: false }]));
    assert.ok(data);
    return data;
  };
  const result = await readOwnerPresentation(id, request, new AbortController().signal, true);
  assert.equal(paths.length, 20);
  assert.deepEqual([...paths].sort(), Array.from({ length: 20 }, (_, i) => `/api/v1/collection-teaching/${id}/lesson?page=${i + 1}`).sort());
  assert.equal(maxActive, 3);
  assert.ok(waves <= 8, `expected <=8 waves, got ${waves}`);
  assert.equal(waves, 8);
  assert.deepEqual(result.data?.items.map(item => item.word), Array.from({ length: 20 }, (_, i) => `Từ ${i + 1}`));
  assert.equal(result.data?.total, 20);
  assert.equal(result.data?.attribution, "Cô Mai");
  assert.equal(result.teaching?.shareCode, shareCode);
  assert.equal(result.teaching?.readOnly, false);
  assert.equal(result.teaching?.collection.id, id);
});

test("all-private 20-page lesson completes with empty items and leaks no private words", async () => {
  let calls = 0;
  const request: ReturnType<typeof createAppSession>["request"] = async (path, decode) => {
    calls++;
    const page = Number(new URL(path, "https://signvoice.invalid").searchParams.get("page"));
    const data = decode(lessonPayload(
      id,
      page,
      20,
      [{ _id: wordId(page), word: `Riêng tư ${page}`, isPersonal: true, notes: `private-note-${page}` }],
      { readOnly: true, attribution: "Chủ bộ" },
    ));
    assert.ok(data);
    return data;
  };
  const result = await readOwnerPresentation(id, request, new AbortController().signal, true);
  assert.equal(calls, 20);
  assert.deepEqual(result.data?.items, []);
  assert.equal(result.data?.total, 0);
  assert.equal(result.data?.title, "Bài dạy 20 trang");
  assert.equal(result.teaching?.readOnly, true);
  assert.equal(result.teaching?.attribution, "Chủ bộ");
  assert.equal(JSON.stringify(result).includes("private-note-"), false);
  assert.equal(JSON.stringify(result).includes("Riêng tư"), false);
});

test("mid-load 403 and 429 abort in-flight siblings and stop later waves", async () => {
  for (const [status, expected] of [[403, "gone"], [429, "busy"]] as const) {
    const requested: number[] = [];
    const signals = new Map<number, AbortSignal>();
    const request: ReturnType<typeof createAppSession>["request"] = async (path, decode, options) => {
      const page = Number(new URL(path, "https://signvoice.invalid").searchParams.get("page"));
      requested.push(page);
      assert.ok(options?.signal);
      signals.set(page, options.signal);
      if (page === 5) {
        await new Promise(resolve => setTimeout(resolve, 10));
        throw { status };
      }
      if (page === 6 || page === 7) {
        return await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            const data = decode(lessonPayload(id, page, 20, [{ _id: wordId(page), word: `Từ ${page}`, isPersonal: false }]));
            assert.ok(data);
            resolve(data);
          }, 80);
          options.signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
          }, { once: true });
        });
      }
      const data = decode(lessonPayload(id, page, 20, [{ _id: wordId(page), word: `Từ ${page}`, isPersonal: false }]));
      assert.ok(data);
      return data;
    };
    const result = await readOwnerPresentation(id, request, new AbortController().signal, true);
    assert.equal(result.problem, expected);
    assert.equal(signals.get(6)?.aborted, true);
    assert.equal(signals.get(7)?.aborted, true);
    assert.ok(requested.every(page => page <= 7), `unexpected later waves: ${requested.join(",")}`);
  }
});

test("switching collection mid-load cancels in-flight batch and prevents stale data", async () => {
  const idA = "1".repeat(24);
  const idB = "2".repeat(24);
  const controllerA = new AbortController();
  const controllerB = new AbortController();
  const requestedA: number[] = [];
  const signalsA: AbortSignal[] = [];
  let wave2Started!: () => void;
  const wave2Ready = new Promise<void>(resolve => { wave2Started = resolve; });

  const request: ReturnType<typeof createAppSession>["request"] = async (path, decode, options) => {
    const url = new URL(path, "https://signvoice.invalid");
    const page = Number(url.searchParams.get("page"));
    const isA = url.pathname.includes(idA);
    assert.ok(options?.signal);
    if (isA) {
      requestedA.push(page);
      signalsA.push(options.signal);
      if (page === 1) {
        const data = decode(lessonPayload(idA, 1, 20, [{ _id: wordId(1), word: "Cũ 1", isPersonal: false }]));
        assert.ok(data);
        return data;
      }
      if (requestedA.length >= 4) wave2Started();
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const data = decode(lessonPayload(idA, page, 20, [{ _id: wordId(page), word: `Cũ ${page}`, isPersonal: false }]));
          assert.ok(data);
          resolve(data);
        }, 120);
        options.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      });
    }
    const data = decode(lessonPayload(idB, page, 2, [{ _id: wordId(100 + page), word: `Mới ${page}`, isPersonal: false }]));
    assert.ok(data);
    return data;
  };

  const loadA = readOwnerPresentation(idA, request, controllerA.signal, true);
  await wave2Ready;
  controllerA.abort();
  const loadB = readOwnerPresentation(idB, request, controllerB.signal, true);
  const [resultA, resultB] = await Promise.all([loadA, loadB]);

  assert.equal(resultA.data, undefined);
  assert.equal(resultA.problem, "failed");
  assert.ok(signalsA.slice(1).every(sig => sig.aborted));
  assert.ok(requestedA.every(page => page <= 4), `cancelled load continued to later waves: ${requestedA.join(",")}`);
  assert.deepEqual(resultB.data?.items.map(item => item.word), ["Mới 1", "Mới 2"]);
  assert.equal(resultB.teaching?.collection.id, idB);
});

test("batched 20-page load cuts time-to-ready by at least 30% with 150ms delay per page", async () => {
  const perPageMs = 150;
  const sequentialMs = 20 * perPageMs;
  const request: ReturnType<typeof createAppSession>["request"] = async (path, decode) => {
    const page = Number(new URL(path, "https://signvoice.invalid").searchParams.get("page"));
    await new Promise(resolve => setTimeout(resolve, perPageMs));
    const data = decode(lessonPayload(id, page, 20, [{ _id: wordId(page), word: `Từ ${page}`, isPersonal: false }]));
    assert.ok(data);
    return data;
  };
  const started = performance.now();
  const result = await readOwnerPresentation(id, request, new AbortController().signal, true);
  const elapsedMs = performance.now() - started;
  assert.equal(result.data?.items.length, 20);
  const reduction = (sequentialMs - elapsedMs) / sequentialMs;
  assert.ok(reduction >= 0.3, `expected >=30% time-to-ready drop, got ${(reduction * 100).toFixed(1)}% (${elapsedMs.toFixed(0)}ms vs ${sequentialMs}ms)`);
});

test("inconsistent total page count mid-load fails closed and stops remaining waves", async () => {
  const requested: number[] = [];
  const request: ReturnType<typeof createAppSession>["request"] = async (path, decode) => {
    const page = Number(new URL(path, "https://signvoice.invalid").searchParams.get("page"));
    requested.push(page);
    const pages = page === 3 ? 4 : 5;
    const data = decode(lessonPayload(id, page, pages, [{ _id: wordId(page), word: `Từ ${page}`, isPersonal: false }]));
    assert.ok(data);
    return data;
  };
  const result = await readOwnerPresentation(id, request, new AbortController().signal, true);
  assert.equal(result.problem, "failed");
  assert.ok(requested.every(page => page <= 4), `expected waves to stop after mismatch, got ${requested.join(",")}`);
});
