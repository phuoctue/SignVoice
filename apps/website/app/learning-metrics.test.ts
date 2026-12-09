import assert from "node:assert/strict";
import test from "node:test";
import { LearningMetrics } from "../lib/learning-metrics.ts";
import { createAppSession } from "../lib/app-session.ts";

test("records anonymous completion, dedupes replay and counts retries without swallowing failures", async () => {
	const metrics = new LearningMetrics();
	const secret = "private@example.invalid";
	const path = `/api/v1/learning/words/${secret}/progress?video=secret`;
	const error = Object.assign(new Error(secret), { status: 503, code: secret });
	await assert.rejects(
		metrics.request(
			path,
			"PATCH",
			{ stage: "REMEMBERED", answer: secret },
			async () => {
				throw error;
			},
		),
		(e) => e === error,
	);
	await metrics.request(path, "PATCH", { stage: "REMEMBERED" }, async () => ({
		stage: "REMEMBERED",
	}));
	await metrics.request(path, "PATCH", { stage: "REMEMBERED" }, async () => ({
		stage: "REMEMBERED",
	}));
	const rows = metrics.snapshot();
	assert.equal(rows.length, 3);
	assert.equal(rows[1].retry, true);
	assert.deepEqual(
		rows.flatMap((row) => row.events),
		["learning_started", "request_failed", "lesson_completed"],
	);
	assert.equal(JSON.stringify(rows).includes(secret), false);
	assert.equal(JSON.stringify(rows).includes("video"), false);
});

test("records cursor conflicts and excludes canceled and unrelated requests", async () => {
	const metrics = new LearningMetrics();
	const conflict = { status: 409, code: "CURSOR_CONFLICT" };
	await assert.rejects(
		metrics.request(
			"/api/v1/learning/topics/a/cursor",
			"PATCH",
			{},
			async () => {
				throw conflict;
			},
		),
	);
	await assert.rejects(
		metrics.request("/api/v1/learning/today", "GET", {}, async () => {
			throw { name: "AbortError" };
		}),
	);
	await metrics.request("/api/v1/users/settings", "GET", {}, async () => ({}));
	assert.deepEqual(
		metrics.snapshot().flatMap((row) => row.events),
		["request_failed", "resume_conflict"],
	);
});

test("bounds rate, memory and dedupe lifetime, and tolerates a broken log sink", async () => {
	let now = 0;
	const metrics = new LearningMetrics(
		() => now,
		() => {
			throw Error("disk");
		},
	);
	for (let i = 0; i < 65; i++)
		await metrics.request(
			`/api/v1/learning/words/${i}/progress`,
			"PATCH",
			{ stage: "REMEMBERED" },
			async () => ({}),
		);
	assert.equal(metrics.snapshot().length, 60);
	for (let minute = 1; minute < 12; minute++) {
		now = minute * 60000;
		for (let i = 0; i < 60; i++)
			await metrics.request(
				"/api/v1/learning/today",
				"GET",
				{},
				async () => ({}),
			);
	}
	assert.equal(metrics.snapshot().length, 500);
	now = 5000000;
	assert.equal(metrics.snapshot().length, 0);
});

test("measures review start and submit once, and sentence receipts without recording answers", async () => {
	const metrics = new LearningMetrics();
	await metrics.request(
		"/api/v1/learning/review/start",
		"POST",
		{},
		async () => ({ _id: "quiz" }),
	);
	for (let i = 0; i < 2; i++)
		await metrics.request(
			"/api/v1/learning/quizzes/quiz/submit",
			"POST",
			{},
			async () => ({}),
		);
	await metrics.request(
		"/api/v1/learning/sentences/unit/exercises",
		"POST",
		{},
		async () => ({}),
	);
	await metrics.request(
		"/api/v1/learning/sentences/unit/answer",
		"POST",
		{ exerciseId: "one", answer: "secret" },
		async () => ({ replayed: true }),
	);
	await metrics.request(
		"/api/v1/learning/sentences/unit/answer",
		"POST",
		{ exerciseId: "two" },
		async () => ({ replayed: false }),
	);
	assert.deepEqual(
		metrics.snapshot().flatMap((row) => row.events),
		[
			"learning_started",
			"review_completed",
			"learning_started",
			"lesson_completed",
		],
	);
});

test("sentence review has a review denominator and replay is excluded", async () => {
	const metrics = new LearningMetrics();
	await metrics.request(
		"/api/v1/learning/sentences/unit/exercises",
		"POST",
		{ mode: "REVIEW" },
		async () => ({ exerciseId: "one" }),
	);
	await metrics.request(
		"/api/v1/learning/sentences/unit/answer",
		"POST",
		{ exerciseId: "one" },
		async () => ({ replayed: false }),
	);
	await metrics.request(
		"/api/v1/learning/sentences/unit/answer",
		"POST",
		{ exerciseId: "one" },
		async () => ({ replayed: true }),
	);
	assert.deepEqual(
		metrics.snapshot().map((row) => [row.flow, row.events]),
		[
			["sentence_review", ["learning_started"]],
			["sentence_review", ["review_completed"]],
			["sentence_review", []],
		],
	);
});

test("account reset discards an old in-flight sample and dedupe state", async () => {
	const metrics = new LearningMetrics();
	let finish: (value: object) => void = () => {};
	const pending = metrics.request(
		"/api/v1/learning/today",
		"GET",
		{},
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	metrics.clear();
	finish({});
	await pending;
	assert.deepEqual(metrics.snapshot(), []);
});

test("real web request boundary logs safe decoded outcomes and failures", async (t) => {
	const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
	Object.defineProperty(globalThis, "window", {
		value: {},
		configurable: true,
	});
	t.after(() => {
		if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
		else Reflect.deleteProperty(globalThis, "window");
	});
	const lines: string[] = [];
	t.mock.method(console, "debug", (line: string) => lines.push(line));
	let fail = false;
	const session = createAppSession(
		() => {},
		(async (input) => {
			const path = String(input);
			if (path.endsWith("/refresh"))
				return Response.json({
					success: true,
					data: { accessToken: "fixture" },
				});
			if (path.endsWith("/me"))
				return Response.json({
					success: true,
					data: { id: "member", isGuest: false, displayName: "Member" },
				});
			if (fail)
				return Response.json(
					{
						success: false,
						error: { code: "CURSOR_CONFLICT", message: "secret" },
					},
					{ status: 409 },
				);
			return Response.json({ success: true, data: { exerciseId: "one" } });
		}) as typeof fetch,
		{},
	);
	t.after(() => session.close());
	await session.restore(true);
	const decode = (value: unknown) => value;
	await session.request("/api/v1/learning/sentences/unit/exercises", decode, {
		method: "POST",
		body: { mode: "REVIEW", transcript: "secret" },
	});
	fail = true;
	await assert.rejects(
		session.request("/api/v1/learning/topics/topic/cursor", decode, {
			method: "PATCH",
		}),
	);
	const rows = lines.map((line) => JSON.parse(line.slice(19)));
	assert.deepEqual(
		rows.flatMap((row) => row.events),
		["learning_started", "request_failed", "resume_conflict"],
	);
	assert.equal(lines.join("").includes("secret"), false);
});
