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
