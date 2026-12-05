import assert from "node:assert/strict";
import { test } from "node:test";
import { apiErrorMessage, fetchApiJson, retainSearchResult } from "../lib/api-errors.ts";

test("network, abort and server errors never expose technical details", async () => {
  for (const error of [new TypeError("Failed to fetch"), new Error("NetworkError at 127.0.0.1:4251"), new DOMException("Aborted", "AbortError")]) {
    assert.equal(apiErrorMessage(error), "Không có kết nối mạng. Kiểm tra mạng rồi bấm Thử lại.");
  }
  for (const status of [502, 503, 504]) {
    await assert.rejects(fetchApiJson("/api/v1/dictionary", {}, async () => new Response("proxy 127.0.0.1:8001", { status })), { message: "Máy chủ đang bận, thử lại sau ít phút." });
  }
  assert.equal(apiErrorMessage(new DOMException("internal 127.0.0.1:8001", "TimeoutError")), "Máy chủ đang bận, thử lại sau ít phút.");
  await assert.rejects(fetchApiJson("/api/v1/dictionary", {}, async () => new Response("<html>upstream</html>")), { message: "Máy chủ đang bận, thử lại sau ít phút." });
});

test("failed new search retains the data and its original query label", () => {
  const previous = retainSearchResult(undefined, "xin chào", { items: ["xin chào"] });
  assert.deepEqual(retainSearchResult(previous, "cảm ơn"), { query: "xin chào", data: { items: ["xin chào"] } });
  assert.deepEqual(retainSearchResult(previous, "cảm ơn", { items: ["cảm ơn"] }), { query: "cảm ơn", data: { items: ["cảm ơn"] } });
});
