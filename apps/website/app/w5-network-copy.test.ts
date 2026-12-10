import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { webNetworkEmptyHint } from "../lib/network-copy.ts";
import viAppDictionary from "../messages/vi/appDictionary.ts";

test("web network empty-state hint explains network requirement and retry without promising offline grading", () => {
  const offlineHint = webNetworkEmptyHint(true);
  const onlineHint = webNetworkEmptyHint(false);

  assert.match(offlineHint, /cần kết nối mạng/i);
  assert.match(offlineHint, /chưa hỗ trợ học ngoại tuyến/i);
  assert.match(offlineHint, /Thử lại/);
  assert.doesNotMatch(offlineHint, /chấm điểm ngoại tuyến|ôn tập ngoại tuyến trên web/i);

  assert.match(onlineHint, /cần kết nối mạng/i);
  assert.match(onlineHint, /Thử lại/);
});

test("web learning hub and dictionary error views use shared network hint and keep alert/retry semantics", () => {
  const learnControls = readFileSync(
    new URL("./(app)/app/tu-dien/learn-controls.tsx", import.meta.url),
    "utf8",
  );
  const learningHub = readFileSync(
    new URL("./(app)/app/tu-dien/page.tsx", import.meta.url),
    "utf8",
  );
  const dictionaryBrowse = readFileSync(
    new URL("./(app)/app/tu-dien/kham-pha/page.tsx", import.meta.url),
    "utf8",
  );

  assert.match(learnControls, /webNetworkEmptyHint/);
  assert.match(learnControls, /role="alert"/);
  assert.match(learnControls, /t\("tryAgain"\)/);
  assert.match(webNetworkEmptyHint(true, "en"), /Offline browser learning is not supported/);

  assert.match(learningHub, /<LearningError/);
  assert.match(dictionaryBrowse, /webNetworkEmptyHint/);
  assert.match(dictionaryBrowse, /role="alert"/);
  assert.match(dictionaryBrowse, /t\("retry"\)/);
  assert.equal(viAppDictionary.retry, "Thử lại");
});
