import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";
import {
	classifySentenceError,
	clearSentenceSessionSnapshot,
	decodeSentenceReviewDue,
	fetchSentenceReviewDue,
	sentencePublicationLabels,
	decodeSentenceAnswerVerdict,
	decodeSentenceExercise,
	decodeSentenceSummary,
	decodeTopicSentences,
	fetchTopicSentences,
	fetchTopicSentenceSummary,
	findNextUnlockedUnitId,
	isCompleteArrangement,
	isExerciseExpired,
	isFirstTryCorrectVerdict,
	mergeReplayedVerdict,
	moveArrangedItem,
	pickInitialSentenceUnitId,
	pickPracticeSentenceUnits,
	readSentenceSessionSnapshot,
	remainingWordsToUnlock,
	sentenceSessionStorageKey,
	type SessionRequest,
	startSentenceExercise,
	submitSentenceAnswer,
	topicSentencesHref,
	writeSentenceSessionSnapshot,
} from "../lib/sentence-api.ts";

const TOPIC_ID = "1123456789abcdef01234567";
const UNIT_1 = "0123456789abcdef01234561";
const UNIT_2 = "0123456789abcdef01234562";
const UNIT_3 = "0123456789abcdef01234563";
const EX_ID = "2123456789abcdef01234567";
const ENTRY_A = "3123456789abcdef01234561";
const ENTRY_B = "3123456789abcdef01234562";
const HASH_1 = "a".repeat(64);
const HASH_2 = "b".repeat(64);
const OPT_1 = "00000000-0000-4000-8000-000000000001";
const OPT_2 = "00000000-0000-4000-8000-000000000002";
const OPT_3 = "00000000-0000-4000-8000-000000000003";
const OPT_4 = "00000000-0000-4000-8000-000000000004";

test("C2-b publication labels disclose provisional meaning and original channel without claiming expert approval", () => {
	const labels = sentencePublicationLabels;
	assert.deepEqual(labels({reviewStatus: "NEEDS_EXPERT_REVIEW", attribution: "Kênh mẫu", source: "https://example.org/original"}), [
		"Nghĩa tham khảo, đang chờ biên tập", "Nguồn: Kênh mẫu · https://example.org/original",
	]);
	assert.deepEqual(labels({reviewStatus: "OWNER_APPROVED", attribution: "Tác giả"}), ["Nguồn: Tác giả"]);
	assert.deepEqual(labels({}), []);
});

test("C2-b keeps review and source metadata even when locked, without leaking media or answer keys", () => {
	const dto = sampleTopicSentencesDto();
	for (const unit of dto.units) Object.assign(unit, {
		reviewStatus: "NEEDS_EXPERT_REVIEW", source: "https://example.org/original", attribution: "Kênh mẫu",
	});
	const decoded = decodeTopicSentences(dto);
	assert.ok(decoded);
	for (const unit of decoded.units) {
		assert.equal(Reflect.get(unit, "reviewStatus"), "NEEDS_EXPERT_REVIEW");
		assert.equal(Reflect.get(unit, "source"), "https://example.org/original");
		assert.equal(unit.attribution, "Kênh mẫu");
		assert.equal(Reflect.get(unit, "signGloss"), undefined);
		if (unit.locked) assert.equal(unit.videoUrl, undefined);
	}
	assert.ok(decodeTopicSentences(sampleTopicSentencesDto()), "legacy payload without metadata stays valid");
});

test("F6 answer decoder accepts blank/null optional gloss but rejects non-string gloss", () => {
	for (const signGloss of ["", "   ", null]) {
		const decoded = decodeSentenceAnswerVerdict({ correct: true, firstTry: true, replayed: false, signGloss });
		assert.ok(decoded);
		assert.equal(decoded.correct, true);
		assert.equal(decoded.signGloss, undefined);
	}
	for (const signGloss of [42, {}, []]) {
		assert.equal(decodeSentenceAnswerVerdict({ correct: true, firstTry: true, replayed: false, signGloss }), undefined);
	}
});

function sampleTopicSentencesDto() {
	return {
		units: [
			{
				id: UNIT_1,
				topicId: TOPIC_ID,
				order: 1,
				title: "Bài học câu 1",
				type: "PHRASE",
				contentVersion: 1,
				locked: false,
				lockReason: null,
				unlock: { required: 11, remembered: 9, threshold: 9 },
				availableExerciseTypes: ["WATCH_AND_PICK_MEANING"],
				progress: {
					seen: true,
					meaningCorrect: true,
					orderCorrect: false,
					attempts: 2,
					firstTryCorrect: 1,
					nextReviewAt: "2026-12-04T01:00:00.000Z",
				},
				videoUrl: `/sign-media/${HASH_1}.mp4`,
				attribution: "SignConnect",
				license: "MIT",
				// Extra fields that a buggy server could leak must never be preserved:
				vietnameseMeaning: "SHOULD_NOT_LEAK",
				signGloss: "SHOULD_NOT_LEAK",
				allowedOrderings: [[ENTRY_A, ENTRY_B]],
			},
			{
				id: UNIT_2,
				topicId: TOPIC_ID,
				order: 2,
				title: "Bài học câu 2",
				type: "SENTENCE",
				contentVersion: 1,
				locked: true,
				lockReason: "WORDS_REQUIRED",
				unlock: { required: 12, remembered: 9, threshold: 10 },
				availableExerciseTypes: [],
				progress: null,
				videoUrl: `/sign-media/${HASH_2}.mp4`,
			},
			{
				id: UNIT_3,
				topicId: TOPIC_ID,
				order: 3,
				title: "Bài học câu 3",
				type: "DIALOGUE",
				contentVersion: 2,
				locked: true,
				lockReason: "CONTENT_UNAVAILABLE",
				unlock: { required: 13, remembered: 11, threshold: 11 },
				availableExerciseTypes: [],
				progress: null,
			},
		],
		summary: { total: 3, unlocked: 1, seen: 1, meaningCorrect: 1 },
	};
}

test("decodeSentenceSummary validates counts and rejects impossible totals", () => {
	assert.deepEqual(decodeSentenceSummary({ total: 0, unlocked: 0, seen: 0, meaningCorrect: 0 }), {
		total: 0,
		unlocked: 0,
		seen: 0,
		meaningCorrect: 0,
	});
	assert.deepEqual(decodeSentenceSummary({ total: 5, unlocked: 3, seen: 2, meaningCorrect: 1 }), {
		total: 5,
		unlocked: 3,
		seen: 2,
		meaningCorrect: 1,
	});
	assert.equal(decodeSentenceSummary({ total: 2, unlocked: 3, seen: 0, meaningCorrect: 0 }), undefined);
	assert.equal(decodeSentenceSummary({ total: -1, unlocked: 0, seen: 0, meaningCorrect: 0 }), undefined);
	assert.equal(decodeSentenceSummary({}), undefined);
});

test("decodeTopicSentences validates contract strictly and strips hidden/locked fields", () => {
	const decoded = decodeTopicSentences(sampleTopicSentencesDto());
	assert.ok(decoded);
	assert.equal(decoded.units.length, 3);
	assert.equal(decoded.summary.total, 3);
	assert.equal(decoded.units[0].videoUrl, `/sign-media/${HASH_1}.mp4`);
	assert.equal(decoded.units[0].attribution, "SignConnect");
	assert.equal(decoded.units[0].license, "MIT");
	// Anti-leak: hidden server fields are never carried onto decoded objects.
	assert.equal("vietnameseMeaning" in decoded.units[0], false);
	assert.equal("signGloss" in decoded.units[0], false);
	assert.equal("allowedOrderings" in decoded.units[0], false);
	// Locked unit never surfaces videoUrl.
	assert.equal(decoded.units[1].locked, true);
	assert.equal(decoded.units[1].lockReason, "WORDS_REQUIRED");
	assert.equal(decoded.units[1].videoUrl, undefined);

	// Reject locked unit with availableExerciseTypes
	const badLocked = sampleTopicSentencesDto();
	badLocked.units[1].availableExerciseTypes = ["WATCH_AND_PICK_MEANING"];
	assert.equal(decodeTopicSentences(badLocked), undefined);

	// Reject untrusted external videoUrl on unlocked unit
	const badVideo = sampleTopicSentencesDto();
	badVideo.units[0].videoUrl = "https://evil.example/video.mp4";
	assert.equal(decodeTopicSentences(badVideo), undefined);

	// Reject mismatched summary total
	const badSummary = sampleTopicSentencesDto();
	badSummary.summary.total = 2;
	assert.equal(decodeTopicSentences(badSummary), undefined);

	// Reject unlocked unit with non-null lockReason
	const badReason = sampleTopicSentencesDto();
	(badReason.units[0] as Record<string, unknown>).lockReason = "WORDS_REQUIRED";
	assert.equal(decodeTopicSentences(badReason), undefined);
});

test("decodeSentenceExercise validates WATCH_AND_PICK_MEANING and ARRANGE_SIGNS without leaking keys", () => {
	const watch = decodeSentenceExercise({
		exerciseId: EX_ID,
		unitId: UNIT_1,
		contentVersion: 1,
		type: "WATCH_AND_PICK_MEANING",
		videoUrl: `/sign-media/${HASH_1}.mp4`,
		options: [
			{ id: OPT_1, text: "Nghĩa A" },
			{ id: OPT_2, text: "Nghĩa B" },
			{ id: OPT_3, text: "Nghĩa C" },
			{ id: OPT_4, text: "Nghĩa D" },
		],
		expiresAt: "2026-12-01T02:00:00.000Z",
		correctOptionId: OPT_2,
	});
	assert.ok(watch);
	assert.equal(watch.options.length, 4);
	assert.equal("correctOptionId" in watch, false);

	// Reject WATCH with 3 options
	assert.equal(
		decodeSentenceExercise({
			exerciseId: EX_ID,
			unitId: UNIT_1,
			contentVersion: 1,
			type: "WATCH_AND_PICK_MEANING",
			videoUrl: `/sign-media/${HASH_1}.mp4`,
			options: [
				{ id: OPT_1, text: "Nghĩa A" },
				{ id: OPT_2, text: "Nghĩa B" },
				{ id: OPT_3, text: "Nghĩa C" },
			],
			expiresAt: "2026-12-01T02:00:00.000Z",
		}),
		undefined,
	);

	// Reject WATCH with non-UUID option id (e.g. sentence ObjectId)
	assert.equal(
		decodeSentenceExercise({
			exerciseId: EX_ID,
			unitId: UNIT_1,
			contentVersion: 1,
			type: "WATCH_AND_PICK_MEANING",
			videoUrl: `/sign-media/${HASH_1}.mp4`,
			options: [
				{ id: UNIT_1, text: "Nghĩa A" },
				{ id: OPT_2, text: "Nghĩa B" },
				{ id: OPT_3, text: "Nghĩa C" },
				{ id: OPT_4, text: "Nghĩa D" },
			],
			expiresAt: "2026-12-01T02:00:00.000Z",
		}),
		undefined,
	);

	// Valid ARRANGE_SIGNS with 24-hex ObjectIds
	const arrange = decodeSentenceExercise({
		exerciseId: EX_ID,
		unitId: UNIT_1,
		contentVersion: 1,
		type: "ARRANGE_SIGNS",
		videoUrl: `/sign-media/${HASH_1}.mp4`,
		options: [
			{ id: ENTRY_A.toUpperCase(), text: "xin chào" },
			{ id: ENTRY_B, text: "bạn khỏe không" },
		],
		expiresAt: "2026-12-01T02:00:00.000Z",
	});
	assert.ok(arrange);
	assert.deepEqual(arrange.options, [
		{ id: ENTRY_A, text: "xin chào" },
		{ id: ENTRY_B, text: "bạn khỏe không" },
	]);
});

test("decodeSentenceAnswerVerdict handles initial, wrong-first-try, and replayed receipts", () => {
	const initial = decodeSentenceAnswerVerdict({
		correct: true,
		firstTry: true,
		replayed: false,
		vietnameseMeaning: "Xin chào, bạn khỏe không?",
		signGloss: "XIN-CHÀO · BẠN-KHỎE-KHÔNG",
	});
	assert.deepEqual(initial, {
		correct: true,
		firstTry: true,
		replayed: false,
		vietnameseMeaning: "Xin chào, bạn khỏe không?",
		signGloss: "XIN-CHÀO · BẠN-KHỎE-KHÔNG",
	});
	assert.equal(isFirstTryCorrectVerdict(initial), true);

	// Wrong on firstTry must NOT be treated as first-try correct!
	const wrong = decodeSentenceAnswerVerdict({
		correct: false,
		firstTry: true,
		replayed: false,
		vietnameseMeaning: "Xin chào, bạn khỏe không?",
		signGloss: "XIN-CHÀO · BẠN-KHỎE-KHÔNG",
	});
	assert.ok(wrong);
	assert.equal(isFirstTryCorrectVerdict(wrong), false);

	// Idempotent replay omits vietnameseMeaning/signGloss
	const replayed = decodeSentenceAnswerVerdict({
		correct: true,
		firstTry: true,
		replayed: true,
	});
	assert.deepEqual(replayed, { correct: true, firstTry: true, replayed: true });
	assert.equal("vietnameseMeaning" in replayed, false);

	// Reject malformed verdict
	assert.equal(decodeSentenceAnswerVerdict({ correct: true }), undefined);
});

test("classifySentenceError maps every backend error code and auth/network failure", () => {
	assert.equal(classifySentenceError(new ApiError(409, "WORDS_REQUIRED")).kind, "locked_words");
	assert.equal(classifySentenceError(new ApiError(409, "WORDS_REQUIRED")).reloadUnits, true);
	assert.equal(classifySentenceError(new ApiError(409, "CONTENT_UNAVAILABLE")).kind, "content_unavailable");
	assert.equal(classifySentenceError(new ApiError(409, "INSUFFICIENT_DISTRACTORS")).kind, "insufficient_distractors");
	assert.equal(classifySentenceError(new ApiError(409, "ORDER_NOT_APPROVED")).kind, "order_not_approved");
	assert.equal(classifySentenceError(new ApiError(409, "CONTENT_CHANGED")).restartExercise, true);
	assert.equal(classifySentenceError(new ApiError(409, "EXERCISE_EXPIRED")).kind, "expired");
	assert.equal(classifySentenceError(new ApiError(409, "ANSWER_ALREADY_SUBMITTED")).kind, "already_submitted");
	assert.equal(classifySentenceError(new ApiError(400, "INVALID_SENTENCE_ANSWER")).kind, "invalid_input");
	assert.equal(classifySentenceError(new ApiError(404, "EXERCISE_NOT_FOUND")).restartExercise, true);
	assert.equal(classifySentenceError(new ApiError(429, "TOO_MANY_REQUESTS")).retryable, true);
	assert.equal(classifySentenceError(new ApiError(403, "GUEST_TRIAL_EXPIRED")).kind, "guest_expired");
	assert.equal(classifySentenceError(new Error(sessionExpired)).kind, "auth_expired");
	assert.equal(classifySentenceError(new TypeError("Failed to fetch")).retryable, true);
});

test("sentence API callers hit exact endpoints with strict request payloads", async () => {
	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const fakeRequest: SessionRequest = async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		const raw = path.endsWith("/sentences/summary")
			? { total: 2, unlocked: 1, seen: 1, meaningCorrect: 0 }
			: path.endsWith("/sentences")
				? sampleTopicSentencesDto()
				: path.endsWith("/exercises")
					? {
							exerciseId: EX_ID,
							unitId: UNIT_1,
							contentVersion: 1,
							type: "WATCH_AND_PICK_MEANING",
							videoUrl: `/sign-media/${HASH_1}.mp4`,
							options: [
								{ id: OPT_1, text: "A" },
								{ id: OPT_2, text: "B" },
								{ id: OPT_3, text: "C" },
								{ id: OPT_4, text: "D" },
							],
							expiresAt: "2026-12-01T02:00:00.000Z",
						}
					: { correct: true, firstTry: true, replayed: false, vietnameseMeaning: "A", signGloss: "A" };
		const decoded = decode(raw);
		assert.notEqual(decoded, undefined);
		return decoded as NonNullable<typeof decoded>;
	};

	await fetchTopicSentenceSummary(fakeRequest, TOPIC_ID);
	await fetchTopicSentences(fakeRequest, TOPIC_ID);
	await startSentenceExercise(fakeRequest, UNIT_1, "WATCH_AND_PICK_MEANING");
	await submitSentenceAnswer(fakeRequest, UNIT_1, { exerciseId: EX_ID, choiceId: OPT_1 });
	await submitSentenceAnswer(fakeRequest, UNIT_1, { exerciseId: EX_ID, entryIds: [ENTRY_A, ENTRY_B] });

	assert.deepEqual(calls, [
		{ path: `/api/v1/learning/topics/${TOPIC_ID}/sentences/summary`, method: undefined, body: undefined },
		{ path: `/api/v1/learning/topics/${TOPIC_ID}/sentences`, method: undefined, body: undefined },
		{
			path: `/api/v1/learning/sentences/${UNIT_1}/exercises`,
			method: "POST",
			body: { type: "WATCH_AND_PICK_MEANING" },
		},
		{
			path: `/api/v1/learning/sentences/${UNIT_1}/answer`,
			method: "POST",
			body: { exerciseId: EX_ID, choiceId: OPT_1 },
		},
		{
			path: `/api/v1/learning/sentences/${UNIT_1}/answer`,
			method: "POST",
			body: { exerciseId: EX_ID, entryIds: [ENTRY_A, ENTRY_B] },
		},
	]);
});

test("pure UI helpers compute unlock deficit, unit selection, expiry, and arrange ordering", () => {
	assert.equal(topicSentencesHref(TOPIC_ID.toUpperCase()), `/app/tu-dien/chu-de/${TOPIC_ID}/cau`);
	assert.equal(remainingWordsToUnlock({ required: 12, remembered: 9, threshold: 10 }), 1);
	assert.equal(remainingWordsToUnlock({ required: 11, remembered: 11, threshold: 9 }), 0);

	const decoded = decodeTopicSentences(sampleTopicSentencesDto());
	assert.ok(decoded);
	// UNIT_1 is unlocked & meaningCorrect=true; UNIT_2 & UNIT_3 are locked -> picks UNIT_1
	assert.equal(pickInitialSentenceUnitId(decoded.units), UNIT_1);
	assert.equal(findNextUnlockedUnitId(decoded.units, UNIT_1), undefined);
	// When all units are locked, picks first unit so locked state UI shows immediately
	const allLocked = decoded.units.slice(1);
	assert.equal(pickInitialSentenceUnitId(allLocked), UNIT_2);

	assert.equal(isExerciseExpired({ expiresAt: "2026-12-01T00:00:00.000Z" }, Date.parse("2026-12-01T00:00:01.000Z")), true);
	assert.equal(isExerciseExpired({ expiresAt: "2026-12-01T01:00:00.000Z" }, Date.parse("2026-12-01T00:30:00.000Z")), false);

	assert.deepEqual(moveArrangedItem([ENTRY_A, ENTRY_B], 1, -1), [ENTRY_B, ENTRY_A]);
	assert.deepEqual(moveArrangedItem([ENTRY_A, ENTRY_B], 0, -1), [ENTRY_A, ENTRY_B]);
	assert.deepEqual(moveArrangedItem([ENTRY_A, ENTRY_B], 0, 1), [ENTRY_B, ENTRY_A]);

	const opts = [
		{ id: ENTRY_A, text: "A" },
		{ id: ENTRY_B, text: "B" },
	];
	assert.equal(isCompleteArrangement([ENTRY_B, ENTRY_A], opts), true);
	assert.equal(isCompleteArrangement([ENTRY_A], opts), false);
	assert.equal(isCompleteArrangement([ENTRY_A, ENTRY_A], opts), false);
});

test("sentence summary retains due count and rejects invalid counts", () => {
	const value = { total: 4, unlocked: 4, seen: 2, meaningCorrect: 1, due: 2 };
	const summary = decodeSentenceSummary(value);
	assert.ok(summary);
	assert.equal(summary.due, 2);
	assert.equal(decodeSentenceSummary({ ...value, due: 5 }), undefined);
});

test("due batch is bounded, decoded without answer fields and requests the review endpoint", async () => {
	const unit = sampleTopicSentencesDto().units[0];
	const data = decodeSentenceReviewDue({
		units: [unit],
		summary: { due: 200 },
		limit: 30,
	});
	assert.equal(data?.units.length, 1);
	assert.equal(data?.totalDue, 200);
	assert.equal(data?.batchLimit, 30);
	assert.ok(data);
	assert.equal(Reflect.get(data.units[0], "correctOptionId"), undefined);
	assert.equal(
		decodeSentenceReviewDue({ units: [unit], summary: { due: 0 }, limit: 30 }),
		undefined,
	);
	let called = "";
	const request = (async (url: string) => {
		called = url;
		return data;
	}) as SessionRequest;
	await fetchSentenceReviewDue(request, TOPIC_ID);
	assert.equal(
		called,
		`/api/v1/learning/sentences/review-due?topicId=${TOPIC_ID}`,
	);
});

test("pickPracticeSentenceUnits selects up to 5 unlocked WATCH_AND_PICK_MEANING units prioritizing unmastered ones", () => {
	const base = decodeTopicSentences(sampleTopicSentencesDto());
	assert.ok(base);
	const progress = base.units[0].progress;
	assert.ok(progress);
	const makeUnit = (idx: number, opts: { locked?: boolean; meaningCorrect?: boolean; watch?: boolean }) => ({
		...base.units[0],
		id: `0123456789abcdef0123450${idx}`,
		order: idx,
		title: `Câu ${idx}`,
		locked: opts.locked ?? false,
		lockReason: opts.locked ? ("WORDS_REQUIRED" as const) : null,
		availableExerciseTypes: opts.locked
			? []
			: opts.watch === false
				? (["ARRANGE_SIGNS"] as ("WATCH_AND_PICK_MEANING" | "ARRANGE_SIGNS")[])
				: (["WATCH_AND_PICK_MEANING"] as ("WATCH_AND_PICK_MEANING" | "ARRANGE_SIGNS")[]),
		progress: opts.meaningCorrect == null ? null : { ...progress, meaningCorrect: opts.meaningCorrect },
	});

	const mixed = [
		makeUnit(1, { locked: true }),
		makeUnit(2, { meaningCorrect: true }),
		makeUnit(3, { watch: false }),
		makeUnit(4, { meaningCorrect: false }),
		makeUnit(5, { meaningCorrect: false }),
		makeUnit(6, { meaningCorrect: true }),
		makeUnit(7, { meaningCorrect: false }),
		makeUnit(8, { meaningCorrect: false }),
	];
	const picked = pickPracticeSentenceUnits(mixed);
	assert.equal(picked.length, 5);
	// Unmastered (4, 5, 7, 8) come before mastered (2), capped at 5
	assert.deepEqual(
		picked.map((u) => u.order),
		[4, 5, 7, 8, 2],
	);
	assert.deepEqual(pickPracticeSentenceUnits([makeUnit(1, { locked: true })]), []);
});

test("N4 sentence session snapshot preserves verdicts across reload, blocks expiry, and merges replayed meaning/gloss", () => {
	const backing = new Map<string, string>();
	const storage = {
		getItem: (key: string) => backing.get(key) ?? null,
		setItem: (key: string, value: string) => {
			backing.set(key, value);
		},
		removeItem: (key: string) => {
			backing.delete(key);
		},
	};
	const key = sentenceSessionStorageKey({
		accountKey: "u1",
		reviewOnly: true,
		fromTodayReview: true,
	});
	const savedAt = 1_700_000_000_000;
	writeSentenceSessionSnapshot(
		key,
		{
			savedAt,
			activeUnitId: UNIT_1,
			showCompletion: false,
			tally: { answered: 1, correct: 1, firstTryCorrect: 1 },
			verdictsByUnit: {
				[UNIT_1]: {
					exerciseId: EX_ID,
					verdict: {
						correct: true,
						firstTry: true,
						replayed: false,
						vietnameseMeaning: "Xin chào, bạn khỏe không?",
						signGloss: "XIN-CHÀO · BẠN-KHỎE-KHÔNG",
					},
				},
			},
			submittedExerciseIds: [EX_ID],
		},
		storage,
	);
	const restored = readSentenceSessionSnapshot(key, savedAt + 5_000, storage);
	assert.ok(restored);
	assert.equal(restored.activeUnitId, UNIT_1);
	assert.deepEqual(restored.submittedExerciseIds, [EX_ID]);
	assert.equal(
		restored.verdictsByUnit[UNIT_1]?.verdict.vietnameseMeaning,
		"Xin chào, bạn khỏe không?",
	);

	// Replayed receipt preserves previously revealed meaning & gloss
	const merged = mergeReplayedVerdict(
		{ correct: true, firstTry: true, replayed: true },
		restored.verdictsByUnit[UNIT_1]?.verdict,
	);
	assert.equal(merged.replayed, true);
	assert.equal(merged.vietnameseMeaning, "Xin chào, bạn khỏe không?");
	assert.equal(merged.signGloss, "XIN-CHÀO · BẠN-KHỎE-KHÔNG");

	// Expired snapshot (>30 min) is purged automatically
	assert.equal(
		readSentenceSessionSnapshot(key, savedAt + 31 * 60 * 1000, storage),
		undefined,
	);
	assert.equal(backing.has(key), false);

	// Clear helper removes snapshot explicitly
	writeSentenceSessionSnapshot(
		key,
		{
			savedAt,
			tally: { answered: 0, correct: 0, firstTryCorrect: 0 },
			verdictsByUnit: {},
			submittedExerciseIds: [],
		},
		storage,
	);
	clearSentenceSessionSnapshot(key, storage);
	assert.equal(backing.has(key), false);
});
