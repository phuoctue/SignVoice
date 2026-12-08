import assert from "node:assert/strict";
import test from "node:test";
import {
	mergeManualSelection,
	bulkGrantFeedback,
	rewardToastOptions,
	decodeBulkGrantResult,
} from "./(app)/app/quan-tri/rewards-admin-data.ts";

test("selection deduplicates filtered additions and caps rewards and recipients", () => {
	assert.deepEqual(mergeManualSelection(["a"], ["a", "b"], 20), {
		ids: ["a", "b"],
		limited: false,
	});
	const ids = Array.from({ length: 50 }, (_, i) => String(i));
	assert.deepEqual(mergeManualSelection(ids, ["extra"], 50), {
		ids,
		limited: true,
	});
	assert.equal(mergeManualSelection([], ids, 20).ids.length, 20);
	assert.deepEqual(mergeManualSelection(["a", "b"], [], 20).ids, ["a", "b"]);
});
test("bulk feedback distinguishes success, skipped pairs, partial and failure with server reasons", () => {
	assert.deepEqual(
		bulkGrantFeedback({ granted: 4, skipped: [], failed: [] }, 2),
		{ tone: "success", message: "Đã cấp 4 lượt cho 2 học viên" },
	);
	assert.match(
		bulkGrantFeedback(
			{
				granted: 3,
				skipped: [{ userId: "u", rewardId: "r", reason: "Đã có" }],
				failed: [],
			},
			2,
		).message,
		/bỏ qua 1 vì đã có/,
	);
	const partial = bulkGrantFeedback(
		{
			granted: 1,
			skipped: [],
			failed: [{ userId: "u", rewardId: "r", error: "Kho mã đã hết." }],
		},
		2,
	);
	assert.equal(partial.tone, "error");
	assert.match(partial.message, /Kho mã đã hết/);
	assert.match(partial.message, /Một phần/);
	assert.equal(
		bulkGrantFeedback(
			{
				granted: 0,
				skipped: [],
				failed: [
					{
						userId: "u",
						rewardId: "r",
						error: "Tài khoản không đủ điều kiện.",
					},
				],
			},
			1,
		).tone,
		"error",
	);
	assert.equal(
		bulkGrantFeedback(
			{
				granted: 0,
				skipped: [{ userId: "u", rewardId: "r", reason: "Đã có" }],
				failed: [],
			},
			1,
		).tone,
		"info",
	);
});
test("toast options expose status or alert, close button and the requested lifetime", () => {
	assert.equal(rewardToastOptions("success").duration, 6000);
	assert.equal(rewardToastOptions("error").duration, 10000);
	assert.equal(rewardToastOptions("error").closeButton, true);
	assert.equal(rewardToastOptions("error").role, "alert");
	assert.equal(rewardToastOptions("success").role, "status");
});
test("bulk decoder rejects malformed or negative counts and keeps Vietnamese pair errors", () => {
	const result = {
		granted: 1,
		skipped: [],
		failed: [{ userId: "u", rewardId: "r", error: "Kho mã đã hết." }],
	};
	assert.deepEqual(decodeBulkGrantResult(result), result);
	assert.equal(decodeBulkGrantResult({ ...result, granted: -1 }), undefined);
	assert.equal(decodeBulkGrantResult({ ...result, failed: [{}] }), undefined);
});
