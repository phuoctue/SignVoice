import assert from "node:assert/strict";
import test from "node:test";
import * as demoRecording from "../lib/demo-recording.ts";
import { createAppSession } from "../lib/app-session.ts";
import { nextHandsFreeWord } from "../lib/demo-recording.ts";
import { LruCache, optimisticCounts, samplePrefetchWords, autoSaveEnabled, blobToBase64, countStatus, nextMissingWord, nextRecordingWord, recordingMimeType, recordingShortcut } from "../lib/demo-recording.ts";

test("upload retries reuse the take UUID and keep waiting while its save is in progress", { timeout: 10_000 }, async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const sent: unknown[] = [];
  const session = createAppSession(() => assert.fail("unexpected expiry"), async (path, init) => {
    if (String(path).endsWith("/refresh")) return Response.json({ success: true, data: { accessToken: "fixture" } });
    if (String(path).endsWith("/me")) return Response.json({ success: true, data: { id: "a".repeat(24), displayName: "Fixture", isGuest: false } });
    sent.push(JSON.parse(String(init?.body)));
    if (sent.length <= 4) return Response.json({ success: false, error: { code: "DEMO_RECORDING_SAVING" } }, { status: 409, headers: { "Retry-After": "2" } });
    if (sent.length === 5) throw new TypeError("response lost");
    return Response.json({ success: true, data: { id: "saved", counts: { a: 1 } } });
  });
  t.after(() => session.close());
  await session.restore(true);
  const body = { takeId: "38e0d01b-b7d4-4f13-96b2-f0652d468fb2", word: "a", mimeType: "video/webm", durationMs: 3000, video: "GkXfow==" };
  try {
    assert.equal(typeof demoRecording.uploadDemoRecording, "function");
    const upload = demoRecording.uploadDemoRecording(session.request, body);
    for (let n = 0; n < 5; n++) {
      await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(n < 4 ? 2000 : 1000);
    }
    assert.deepEqual(await upload, { id: "saved", counts: { a: 1 } });
    assert.equal(sent.length, 6);
    for (const attempt of sent) assert.deepEqual(attempt, body);
  } finally { session.close(); }
});

test("hands-free advances after each take or ten takes, respects manual advance, and stops when full", () => {
  const words = ["a", "b"];
  assert.equal(nextHandsFreeWord(words, { a: 1 }, "a", true, true), "b");
  assert.equal(nextHandsFreeWord(words, { a: 9 }, "a", false, true), "a");
  assert.equal(nextHandsFreeWord(words, { a: 10 }, "a", false, true), "b");
  assert.equal(nextHandsFreeWord(words, { a: 10 }, "a", false, false), "a");
  assert.equal(nextHandsFreeWord(words, { a: 10, b: 10 }, "a", true, true), null);
  assert.equal(nextHandsFreeWord([], {}, "", true, true), null);
});

test("counts show empty, incomplete and complete at the target boundary", () => {
  assert.deepEqual([0, 1, 9, 10, 11].map(countStatus), ["red", "amber", "amber", "green", "green"]);
});

test("Delete removes the latest take without changing Backspace review behavior", () => {
  assert.equal(recordingShortcut("Delete", false), "delete");
  assert.equal(recordingShortcut("Delete", true), "delete");
  assert.equal(recordingShortcut("Backspace", true), "retake");
});

test("takes marked for deletion stop counting immediately", () => {
  assert.deepEqual(optimisticCounts({}, [{word: "a", deleteAfter: true}]), {});
});

test("optimistic counts retain queued and failed takes when server counts reconcile", () => {
  const server = { a: 9, b: 2 };
  const pending = [{ word: "a" }, { word: "a" }, { word: "b" }];
  assert.deepEqual(optimisticCounts(server, pending), { a: 11, b: 3 });
  assert.deepEqual(server, { a: 9, b: 2 });
  assert.deepEqual(optimisticCounts({ a: 10, b: 2 }, pending.slice(1)), { a: 11, b: 3 });
});

test("prefetch follows one-take order, skips full words, wraps without duplicates", () => {
  assert.deepEqual(samplePrefetchWords(["a", "b", "c", "d", "e"], { b: 10 }, "a"), ["c", "d", "e"]);
  assert.deepEqual(samplePrefetchWords(["a", "b", "c"], {}, "c"), ["a", "b"]);
  assert.deepEqual(samplePrefetchWords(["a", "b", "c"], { a: 10, b: 10, c: 10 }, "a"), ["b", "c"]);
  assert.deepEqual(samplePrefetchWords(["a", "b"], { b: 10 }, "a"), []);
  assert.deepEqual(samplePrefetchWords([], {}, ""), []);
});

test("LRU touches hits, caches missing samples, and disposes evicted and cleared URLs", () => {
  const disposed: (string | null)[] = [];
  const cache = new LruCache<string | null>(2, value => disposed.push(value));
  cache.set("a", "blob:a"); cache.set("missing", null);
  assert.equal(cache.get("a"), "blob:a");
  cache.set("b", "blob:b");
  assert.equal(cache.get("missing"), undefined);
  assert.deepEqual(disposed, [null]);
  cache.set("a", "blob:new");
  assert.deepEqual(disposed, [null, "blob:a"]);
  cache.clear();
  assert.deepEqual(disposed, [null, "blob:a", "blob:b", "blob:new"]);
});
test("next missing wraps, skips completed words and returns null when all are done", () => {
  const words = ["a", "b", "c"];
  assert.equal(nextMissingWord(words, { a: 10, b: 10 }, "c"), "c");
  assert.equal(nextMissingWord(words, { a: 2, b: 10 }, "c"), "a");
  assert.equal(nextMissingWord(words, { a: 10, b: 10, c: 10 }, "a"), null);
  assert.equal(nextMissingWord([], {}, ""), null);
});

test("one take mode moves in list order, wraps, skips full words and falls back when all are full", () => {
  const words = ["a", "b", "c"];
  assert.equal(nextRecordingWord(words, { a: 1 }, "a"), "b");
  assert.equal(nextRecordingWord(words, { b: 10 }, "a"), "c");
  assert.equal(nextRecordingWord(words, {}, "c"), "a");
  assert.equal(nextRecordingWord(words, { a: 10, b: 10, c: 10 }, "a"), "b");
  assert.equal(nextRecordingWord(words, { b: 10, c: 10 }, "a"), "a");
  assert.equal(nextRecordingWord(["a"], {}, "a"), "a");
  assert.equal(nextRecordingWord([], {}, ""), null);
});
test("recorder prefers VP8 then WebM then MP4, or reports unsupported", () => {
  assert.equal(recordingMimeType(() => true), "video/webm;codecs=vp8");
  assert.equal(recordingMimeType(type => type === "video/webm"), "video/webm");
  assert.equal(recordingMimeType(type => type === "video/mp4"), "video/mp4");
  assert.equal(recordingMimeType(() => false), null);
});
test("base64 preserves binary bytes without a data URL prefix", async () => {
  assert.equal(await blobToBase64(new Blob([new Uint8Array([0, 255, 128, 42])])), "AP+AKg==");
  assert.equal(await blobToBase64(new Blob([])), "");
});
test("saving is opt-in and pending takes block Space until saved or discarded", () => {
  assert.equal(autoSaveEnabled(null), false);
  assert.equal(autoSaveEnabled("false"), false);
  assert.equal(autoSaveEnabled("true"), true);
  assert.equal(recordingShortcut("Space", false), "record");
  assert.equal(recordingShortcut("Space", true), undefined);
  assert.equal(recordingShortcut("Enter", true), "save");
  assert.equal(recordingShortcut("KeyR", true), "retake");
  assert.equal(recordingShortcut("Backspace", true), "retake");
  assert.equal(recordingShortcut("Enter", false), undefined);
});
