import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionRequest } from "../lib/camera-practice-api.ts";
import {
	decodeSupport,
	tutorFallback,
	supportFallback,
	tutorQuestions,
	requestSupport,
} from "../lib/learning-support.ts";
test("support decodes bounded sources and falls back from real reasons", () => {
	assert.equal(
		decodeSupport({ text: "x".repeat(541), source: "ai" }),
		undefined,
	);
	assert.equal(
		decodeSupport({ text: "Lời khuyên.", source: "unknown" }),
		undefined,
	);
	assert.equal(
		decodeSupport({ text: "Hãy thử lại.", source: "rules" })?.source,
		"rules",
	);
	assert.match(supportFallback(["LOW_FPS"]).text, /khung hình/);
	assert.match(supportFallback(["HAND_GAP"]).text, /giữ tay/);
	assert.equal(tutorQuestions.length, 6);
});
test("support request sends only the explicit summary with abort signal", async () => {
	const body = { word: "Chào", reasons: ["LOW_FPS"] },
		signal = new AbortController().signal;
	const request: SessionRequest = async (path, decode, options) => {
		assert.equal(path, "/api/v1/learning/support/coach");
		assert.deepEqual(options?.body, body);
		assert.equal(options?.signal, signal);
		const result = decode({ text: "Hãy xem mẫu.", source: "rules" });
		if (result === undefined) throw new Error("invalid fixture");
		return result;
	};
	assert.equal(
		(await requestSupport(request, "coach", body, signal)).source,
		"rules",
	);
});

test("tutor fallback uses only supplied dictionary text", () => {
	assert.equal(
		tutorFallback("example", "Nghĩa đã lưu.", "Em chào cô.").text,
		"Em chào cô.",
	);
	assert.match(tutorFallback("usage", "Nghĩa đã lưu.").text, /Nghĩa đã lưu/);
	assert.match(tutorFallback("difference").text, /chưa có thông tin/i);
});

test("V142 offline questions differ",()=>{const answers=tutorQuestions.map(q=>tutorFallback(q.id,"Lời chào khi gặp nhau.","Em chào cô.",{word:"Xin chào",topic:"Giao tiếp",siblings:[{word:"Tạm biệt",definition:"Lời chào khi chia tay."}]}).text);assert.equal(new Set(answers).size,6);assert.match(answers[0],/chia tay/);});
