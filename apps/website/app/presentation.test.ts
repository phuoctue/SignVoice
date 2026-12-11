import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readPresentation, slideTarget } from "../lib/presentation-data.ts";

const original = globalThis.fetch;
const code = "a".repeat(32);
const id = "1".repeat(24);
const video = `/sign-media/${"b".repeat(64)}.mp4`;
afterEach(() => { globalThis.fetch = original; });
const signal = () => new AbortController().signal;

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
