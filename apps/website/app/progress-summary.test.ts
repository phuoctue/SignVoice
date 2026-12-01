import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeTopicProgressMeta, deriveWordDisplayStage } from "./(app)/app/tu-dien/library.ts";
import { buildCategoryTree, decodeTopicProgress, loadTopicProgress } from "./(app)/app/tu-dien/learning-hub.ts";
import { ApiError, type createAppSession } from "../lib/app-session.ts";

const id = "650000000000000000000001";
test("authoritative display stage wins over stale browser seen state", () => {
  assert.equal(deriveWordDisplayStage({ id, stage: "LEARNING", displayStage: "UNSEEN" }, new Set([id]), true), "UNSEEN");
  assert.equal(deriveWordDisplayStage({ id, stage: "LEARNING", displayStage: "LEARNING" }, new Set()), "LEARNING");
  assert.equal(deriveWordDisplayStage({ id, stage: "LEARNING" }, new Set([id])), "LEARNING");
  const meta = decodeTopicProgressMeta({ summary: { unseen: 11 }, items: [{ _id: id, displayStage: "UNSEEN" }] });
  assert.equal(meta.unseen, 11);
  assert.equal(meta.displayStages.get(id), "UNSEEN");
  assert.equal(decodeTopicProgressMeta({ summary: {} }).unseen, undefined);
});

test("summary loader scopes the parent and reads all pages without an 80-topic ceiling", async () => {
  const paths: string[] = [];
  const request = (async (path: string, decode: (value: unknown) => unknown) => {
    paths.push(path);
    const page = Number(new URL(path, "https://example.test").searchParams.get("page"));
    return decode({ items: [{ topic: { _id: id }, enrolled: false, summary: { total: 12, unseen: 12 } }], pagination: { page, pages: 9 } });
  }) as ReturnType<typeof createAppSession>["request"];
  const result = await loadTopicProgress(request, { parentId: id });
  assert.equal(paths.length, 9);
  assert.ok(paths.every((path) => path.startsWith(`/api/v1/learning/progress/summary?parentId=${id}&page=`)));
  assert.equal(result.get(id)?.enrolled, false);
});

test("summary loader falls back on missing endpoint, but propagates forbidden access", async () => {
  const paths: string[] = [];
  const request = (async (path: string, decode: (value: unknown) => unknown) => {
    paths.push(path);
    if (path.includes("/summary?")) throw new ApiError(404, "NOT_FOUND");
    return decode({ items: [{ topic: { _id: id }, summary: { total: 12, remembered: 2 } }], pagination: { page: 1, pages: 1 } });
  }) as ReturnType<typeof createAppSession>["request"];
  assert.equal((await loadTopicProgress(request)).get(id)?.remembered, 2);
  assert.equal(paths.length, 2);
  const denied = (async () => { throw new ApiError(403, "GUEST_TRIAL_EXPIRED"); }) as ReturnType<typeof createAppSession>["request"];
  await assert.rejects(loadTopicProgress(denied), (error: unknown) => error instanceof ApiError && error.status === 403);
});

test("summary loader merges all 200 children when the server defaults to 25 rows per page", async () => {
  let calls = 0;
  const request = (async (path: string, decode: (value: unknown) => unknown) => {
    calls++;
    const page = Number(new URL(path, "https://example.test").searchParams.get("page"));
    return decode({ items: Array.from({ length: 25 }, (_, i) => ({
      topic: { _id: ((page - 1) * 25 + i + 1).toString(16).padStart(24, "0") }, enrolled: false,
      summary: { total: 100, unseen: 100, learning: 0, remembered: 0, review: 0 },
    })), pagination: { page, pageSize: 25, maxPageSize: 50, total: 200, pages: 8 } });
  }) as ReturnType<typeof createAppSession>["request"];
  assert.equal((await loadTopicProgress(request, { parentId: id })).size, 200);
  assert.equal(calls, 8);
});

test("summary rows retain enrollment instead of treating every row as enrolled", () => {
  const progress = decodeTopicProgress({ items: [{ topic: { _id: id }, enrolled: false, completed: false,
    summary: { total: 12, unseen: 12, learning: 0, remembered: 0, review: 0 } }] });
  assert.equal(progress?.get(id)?.unseen, 12);
  assert.equal(progress?.get(id)?.enrolled, false);
  const groups = buildCategoryTree([{ id, name: "Chủ đề", slug: "chu-de", sortOrder: 1, wordCount: 12 }], progress);
  assert.equal(groups[0].enrolledCount, 0);
  assert.equal(groups[0].items[0].topic.enrolled, false);
});
