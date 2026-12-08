import assert from "node:assert/strict";
import { test } from "node:test";
import {
	canManageStudent,
	canConfirmReset,
	decodeStudentWords,
	studentPath,
	wordPatch,
} from "./(app)/app/quan-tri/hoc-tap/student-progress-data.ts";
import { createLiveLearningAdminClient } from "./(app)/app/quan-tri/hoc-tap/learning-admin-api.ts";

test("student edits require ADMIN and learning write; reset confirmation is exact and excludes empty emails", () => {
	assert.equal(
		canManageStudent({ role: "STAFF", permissions: ["learning:write"] }),
		false,
	);
	assert.equal(canManageStudent({ role: "ADMIN", permissions: [] }), true);
	assert.equal(
		canConfirmReset("a@example.test", "A@example.test", false),
		false,
	);
	assert.equal(canConfirmReset(null, "", false), false);
	assert.equal(
		canConfirmReset("a@example.test", "a@example.test", true),
		false,
	);
	assert.equal(
		canConfirmReset("a@example.test", "a@example.test", false),
		true,
	);
});
test("word decoding preserves unlearned words and validates pagination and states", () => {
	const page = decodeStudentWords({
		success: true,
		data: {
			items: [
				{ entryId: "w1", word: "bố", stage: null },
				{
					entryId: "w2",
					word: "mẹ",
					stage: "REVIEW",
					reviewStep: 2,
					nextReviewAt: "2030-01-01T00:00:00Z",
				},
			],
			page: 2,
			limit: 20,
			total: 22,
		},
	});
	assert.equal(page?.items[0].stage, null);
	assert.equal(page?.items[1].reviewStep, 2);
	assert.equal(page?.total, 22);
	assert.equal(
		decodeStudentWords({
			data: {
				items: [{ entryId: "w", word: "x", stage: "OTHER" }],
				total: 1,
				page: 1,
				limit: 20,
			},
		}),
		undefined,
	);
});
test("schedule editing uses ISO instants and rejects invalid dates or review steps", () => {
	assert.deepEqual(wordPatch("REVIEW", "2", "2030-01-01T12:30"), {
		stage: "REVIEW",
		reviewStep: 2,
		nextReviewAt: new Date("2030-01-01T12:30").toISOString(),
	});
	assert.throws(() => wordPatch("REVIEW", "5", ""));
	assert.throws(() => wordPatch("REVIEW", "0", "invalid"));
	assert.deepEqual(wordPatch("REMEMBERED", "0", ""), {
		stage: "REMEMBERED",
		reviewStep: 0,
		nextReviewAt: null,
	});
});
test("live client sends reset, enrollment, word and restore commands to the selected owner", async () => {
	const calls: { url: string; options: unknown }[] = [];
	const client = createLiveLearningAdminClient(async (url, decode, options) => {
		calls.push({ url, options });
		return decode({
			success: true,
			data: {
				backupId: "b1",
				counts: {},
				items: [],
				page: 1,
				limit: 20,
				total: 0,
			},
		}) as never;
	});
	await client.student.reset("u1", {
		scope: "ALL",
		confirmEmail: "a@example.test",
		includeRewards: false,
	});
	await client.student.setWord("u1", "w1", {
		stage: "REMEMBERED",
		reviewStep: 0,
		nextReviewAt: null,
	});
	await client.student.deleteWord("u1", "w1");
	await client.student.enroll("u1", "t1", true);
	await client.student.enroll("u1", "t1", false);
	await client.student.restore("u1", "b1");
	await client.student.words("u1", "t1", 2);
	assert.deepEqual(
		calls.map((call) => call.url),
		[
			"/api/v1/admin/learning/students/u1/reset",
			"/api/v1/admin/learning/students/u1/words/w1",
			"/api/v1/admin/learning/students/u1/words/w1",
			"/api/v1/admin/learning/students/u1/topics/t1/enroll",
			"/api/v1/admin/learning/students/u1/topics/t1/enroll",
			"/api/v1/admin/learning/students/u1/restore/b1",
			"/api/v1/admin/learning/students/u1/topics/t1/words?page=2&limit=20",
		],
	);
	assert.deepEqual(calls[0].options, {
		method: "POST",
		body: {
			scope: "ALL",
			confirmEmail: "a@example.test",
			includeRewards: false,
		},
	});
	assert.equal(
		studentPath(" u1 ", "reset"),
		"/api/v1/admin/learning/students/u1/reset",
	);
});
