import assert from "node:assert/strict";
import { test } from "node:test";
import {
	appTitle,
	mistakesNotebookRoute,
	todayReviewRoute,
} from "../lib/app-routes.ts";
import { ApiError, createAppSession } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";
import {
	analyticsToastOptions,
	buildAdminHardWordsUrl,
	buildAdminLearningExportUrl,
	buildAdminTopicFunnelUrl,
	buildFunnelStageBars,
	decodeAdminHardWordsPage,
	decodeAdminTopicFunnel,
	formatCameraReasonLabel,
	formatRatePercent,
	parseCsvDownloadFilename,
	sortHardWords,
} from "../lib/learning-admin-analytics.ts";
import {
	buildMistakesListUrl,
	buildMistakesPracticePayload,
	decodeMistakesList,
	fetchLearningMistakes,
	filterMistakeItems,
	formatMistakeDate,
	mapMistakesError,
	startMistakesPractice,
	toggleMistakeSelection,
} from "../lib/learning-mistakes.ts";
import {
	buildTodayReviewPlan,
	countStubbornWords,
	decodeReviewQueue,
	estimateSessionQuestions,
	fetchReviewQueue,
	mapReviewQueueError,
	readPreferredReviewFormat,
	SENTENCE_REVIEW_TODAY_HREF,
	startTodayReview,
	summarizeReviewQueue,
	WEB_DEFAULT_REVIEW_FORMAT,
	writePreferredReviewFormat,
} from "../lib/learning-review-queue.ts";
import { createFixtureLearningAdminClient } from "./(app)/app/quan-tri/hoc-tap/learning-admin-api.ts";
import { quizErrorMessage } from "./(app)/app/tu-dien/on-tap/review-quiz-model.ts";

const entryA = "111111111111111111111111";
const entryB = "111111111111111111111112";
const topicA = "222222222222222222222222";
const unitA = "333333333333333333333333";
const quizId = "444444444444444444444444";
const sessionId = "555555555555555555555555";
const shaA = "a".repeat(64);
const uuidA = "11111111-1111-4111-8111-111111111111";
const uuidB = "22222222-2222-4222-8222-222222222222";
const uuidC = "33333333-3333-4333-8333-333333333333";
const uuidD = "44444444-4444-4444-8444-444444444444";
const uuidQ = "55555555-5555-4555-8555-555555555555";

/* ==================== F1: Ôn hôm nay ==================== */

test("decodeReviewQueue decodes WORD + SENTENCE items, empty and degraded payloads, and rejects malformed payloads", () => {
	const valid = decodeReviewQueue({
		items: [
			{
				type: "WORD",
				entryId: entryA,
				topicId: topicA,
				topicTitle: "Gia đình",
				word: "Mẹ",
				stage: "REVIEW",
				dueAt: "2026-12-07T00:00:00.000Z",
				stubborn: true,
			},
			{
				type: "SENTENCE",
				entryId: null,
				unitId: unitA,
				topicId: topicA,
				topicTitle: "Gia đình",
				word: "Bài học câu 1",
				stage: "REVIEW",
				dueAt: null,
				stubborn: false,
			},
		],
		counts: { words: 1, sentences: 1, total: 2, reviewedToday: 0, remaining: 10 },
		dailyLimit: 10,
		timeZone: "Asia/Ho_Chi_Minh",
		date: "2026-12-08",
		estimatedMinutes: 1,
		degraded: false,
		message: "Chọn thời lượng để ôn các từ và câu đến hạn.",
	});
	assert.ok(valid);
	assert.equal(valid.items.length, 2);
	assert.equal(countStubbornWords(valid.items), 1);
	const summary = summarizeReviewQueue(valid);
	assert.equal(summary.mode, "due");
	assert.equal(summary.canStartWordSession, true);
	assert.equal(summary.hasSentenceItems, true);

	// Degraded response must preserve null counts (never coerce null to 0)
	const degraded = decodeReviewQueue({
		items: [],
		counts: { words: null, sentences: 1, total: null, reviewedToday: null, remaining: null },
		dailyLimit: null,
		timeZone: null,
		date: null,
		estimatedMinutes: 0,
		degraded: true,
		message: "Tạm thời không tải được danh sách từ đến hạn.",
	});
	assert.ok(degraded);
	assert.equal(degraded.counts.words, null);
	assert.equal(degraded.counts.total, null);
	assert.equal(degraded.counts.remaining, null);
	assert.equal(degraded.dailyLimit, null);
	assert.equal(summarizeReviewQueue(degraded).mode, "degraded");

	// Daily limit reached
	const limited = decodeReviewQueue({
		items: [],
		counts: { words: 5, sentences: 0, total: 5, reviewedToday: 10, remaining: 0 },
		dailyLimit: 10,
		timeZone: "Asia/Ho_Chi_Minh",
		date: "2026-12-08",
		estimatedMinutes: 0,
		degraded: false,
		message: "Hẹn bạn ngày mai.",
	});
	assert.ok(limited);
	assert.equal(summarizeReviewQueue(limited).mode, "limit_reached");
	assert.equal(summarizeReviewQueue(limited).canStartWordSession, false);

	// Reject malformed payloads
	assert.equal(decodeReviewQueue(null), undefined);
	assert.equal(decodeReviewQueue({ items: "bad" }), undefined);
	assert.equal(
		decodeReviewQueue({
			items: [{ type: "WORD", entryId: null, topicId: topicA, topicTitle: "A", word: "Mẹ", stage: "REVIEW", dueAt: null, stubborn: false }],
			counts: { words: 1, sentences: 0, total: 1, reviewedToday: 0, remaining: 10 },
			dailyLimit: 10,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "2026-12-08",
			estimatedMinutes: 1,
			degraded: false,
			message: "",
		}),
		undefined,
	);
	assert.equal(
		decodeReviewQueue({
			items: [{ type: "SENTENCE", entryId: entryA, unitId: unitA, topicId: topicA, topicTitle: "A", word: "Câu", stage: "REVIEW", dueAt: null, stubborn: false }],
			counts: { words: 0, sentences: 1, total: 1, reviewedToday: 0, remaining: 10 },
			dailyLimit: 10,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "2026-12-08",
			estimatedMinutes: 1,
			degraded: false,
			message: "",
		}),
		undefined,
	);
	assert.equal(
		decodeReviewQueue({
			items: [],
			counts: { words: -1, sentences: 0, total: 0, reviewedToday: 0, remaining: 10 },
			dailyLimit: 10,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "2026-12-08",
			estimatedMinutes: 0,
			degraded: false,
			message: "",
		}),
		undefined,
	);
	assert.equal(
		decodeReviewQueue({
			items: [],
			counts: { words: 0, sentences: 0, total: 0, reviewedToday: 0, remaining: 10 },
			dailyLimit: 0,
			timeZone: "Asia/Ho_Chi_Minh",
			date: "bad-date",
			estimatedMinutes: 0,
			degraded: false,
			message: "",
		}),
		undefined,
	);
});

test("estimateSessionQuestions and F1 API helpers enforce exact contract and error mapping", async () => {
	assert.equal(estimateSessionQuestions(5, 10, 12), 10);
	assert.equal(estimateSessionQuestions(10, 25, 30), 20);
	assert.equal(estimateSessionQuestions(15, 6, 30), 6);
	assert.equal(estimateSessionQuestions(15, 25, 4), 4);
	assert.equal(estimateSessionQuestions(5, 0, 10), 0);

	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest = (async (path: string, decode: (v: unknown) => unknown, options?: { method?: string; body?: unknown }) => {
		calls.push({ path, method: options?.method, body: options?.body });
		if (path === "/api/v1/learning/review/queue") {
			return decode({
				items: [],
				counts: { words: 0, sentences: 0, total: 0, reviewedToday: 0, remaining: 10 },
				dailyLimit: 10,
				timeZone: "Asia/Ho_Chi_Minh",
				date: "2026-12-08",
				estimatedMinutes: 0,
				degraded: false,
				message: "Không có từ đến hạn.",
			});
		}
		return decode({
			_id: quizId,
			status: "DRAFT",
			kind: "VIDEO_RECALL",
			answers: [""],
			questions: [
				{
					entryId: entryA,
					topicId: topicA,
					prompt: "Ký hiệu này có nghĩa là gì?",
					videoUrl: `/sign-media/${shaA}.mp4`,
					thumbnailUrl: "",
					imageUrls: [],
					answerMaskKind: null,
					answerMasked: true,
					hint: null,
					response: null,
				},
			],
			result: null,
			libraryChanged: false,
			grading: false,
			createdAt: "2026-12-08T06:00:00.000Z",
		});
	}) as Parameters<typeof fetchReviewQueue>[0];

	const queue = await fetchReviewQueue(mockRequest);
	assert.equal(summarizeReviewQueue(queue).mode, "caught_up");
	const quiz = await startTodayReview(mockRequest, { format: "RECALL", minutes: 10 });
	assert.equal(quiz.id, quizId);
	assert.equal(quiz.topicId, undefined);
	assert.equal(quiz.questions[0].topicId, topicA);

	assert.deepEqual(calls, [
		{ path: "/api/v1/learning/review/queue", method: undefined, body: undefined },
		{
			path: "/api/v1/learning/review/start",
			method: "POST",
			body: { format: "RECALL", minutes: 10 },
		},
	]);

	assert.ok(mapReviewQueueError(new ApiError(409, "REVIEW_DAILY_LIMIT"), "fallback").includes("mục tiêu"));
	assert.ok(mapReviewQueueError(new ApiError(409, "QUIZ_MEDIA_UNAVAILABLE"), "fallback").includes("Nhớ lại"));
	assert.ok(mapReviewQueueError(new ApiError(503, "REVIEW_QUEUE_UNAVAILABLE"), "fallback").includes("hàng đợi"));
	assert.equal(mapReviewQueueError(new ApiError(401, "UNAUTHORIZED"), "fallback"), sessionExpired);
	assert.ok(quizErrorMessage(new ApiError(409, "REVIEW_DAILY_LIMIT"), "fallback").includes("Ôn hôm nay"));
});

test("N4 buildTodayReviewPlan distinguishes words-only, sentences-only, mixed, >30 sentences, and daily cap + remembers format", () => {
	const wordItem = {
		type: "WORD" as const,
		entryId: entryA,
		topicId: topicA,
		topicTitle: "Gia đình",
		word: "Mẹ",
		stage: "REVIEW",
		dueAt: null,
		stubborn: true,
	};
	const sentenceItem = (idx: number) => ({
		type: "SENTENCE" as const,
		entryId: null,
		unitId: `33333333333333333333${String(idx).padStart(4, "0")}`,
		topicId: topicA,
		topicTitle: "Gia đình",
		word: `Bài học câu ${idx}`,
		stage: "REVIEW",
		dueAt: null,
		stubborn: false as const,
	});
	const base = {
		dailyLimit: 50,
		timeZone: "Asia/Ho_Chi_Minh",
		date: "2026-12-10",
		estimatedMinutes: 5,
		degraded: false,
		message: "Chọn thời lượng để ôn.",
	};

	const wordsOnly = buildTodayReviewPlan({
		...base,
		items: [wordItem],
		counts: { words: 1, sentences: 0, total: 1, reviewedToday: 2, remaining: 8 },
		dailyLimit: 10,
	});
	assert.equal(wordsOnly.flowKind, "words_only");
	assert.equal(wordsOnly.canStartWordSession, true);
	assert.equal(wordsOnly.canStartSentenceSession, false);

	const sentencesOnly = buildTodayReviewPlan({
		...base,
		items: [sentenceItem(1), sentenceItem(2), sentenceItem(3)],
		counts: { words: 0, sentences: 3, total: 3, reviewedToday: 2, remaining: 8 },
		dailyLimit: 10,
	});
	assert.equal(sentencesOnly.flowKind, "sentences_only");
	assert.equal(sentencesOnly.canStartWordSession, false);
	assert.equal(sentencesOnly.canStartSentenceSession, true);
	assert.equal(sentencesOnly.sentenceBatchCount, 3);
	assert.equal(SENTENCE_REVIEW_TODAY_HREF, "/app/tu-dien/on-tap/cau?source=today");

	const over30 = buildTodayReviewPlan({
		...base,
		items: [wordItem, ...Array.from({ length: 35 }, (_, i) => sentenceItem(i + 1))],
		counts: { words: 1, sentences: 42, total: 43, reviewedToday: 5, remaining: 45 },
		dailyLimit: 50,
	});
	assert.equal(over30.flowKind, "mixed");
	assert.equal(over30.wordStepCount, 1);
	assert.equal(over30.sentenceStepCount, 30);
	assert.equal(over30.sentenceBatchCount, 30);
	assert.equal(over30.totalDueSentences, 42);
	assert.equal(over30.hasSentenceOverflowBeyondBatch, true);
	assert.equal(over30.sentenceCappedByDailyGoal, false);

	// Shared allocation parity with Flutter: 4 due words, 42 due sentences, 7 remaining, 5 phút -> 4 words + 3 sentences
	const shared4and7 = buildTodayReviewPlan(
		{
			...base,
			items: [wordItem, ...Array.from({ length: 6 }, (_, i) => sentenceItem(i + 1))],
			counts: { words: 4, sentences: 42, total: 46, reviewedToday: 3, remaining: 7 },
			dailyLimit: 10,
		},
		5,
	);
	assert.equal(shared4and7.flowKind, "mixed");
	assert.equal(shared4and7.availableWordsForSession, 4);
	assert.equal(shared4and7.wordStepCount, 4);
	assert.equal(shared4and7.remainingAfterWords, 3);
	assert.equal(shared4and7.sentenceStepCount, 3);

	// Duration-bounded allocation: 12 words, 42 sentences, 15 remaining -> 10+5 at 5 min, 12+3 at 10 min
	const sharedDurationQueue = {
		...base,
		items: [
			...Array.from({ length: 12 }, (_, i) => ({
				...wordItem,
				entryId: `11111111111111111111${String(i + 1).padStart(4, "0")}`,
			})),
			...Array.from({ length: 3 }, (_, i) => sentenceItem(i + 1)),
		],
		counts: { words: 12, sentences: 42, total: 54, reviewedToday: 5, remaining: 15 },
		dailyLimit: 20,
	};
	const at5Min = buildTodayReviewPlan(sharedDurationQueue, 5);
	assert.equal(at5Min.wordStepCount, 10);
	assert.equal(at5Min.sentenceStepCount, 5);
	const at10Min = buildTodayReviewPlan(sharedDurationQueue, 10);
	assert.equal(at10Min.wordStepCount, 12);
	assert.equal(at10Min.sentenceStepCount, 3);

	const cappedByDay = buildTodayReviewPlan({
		...base,
		items: Array.from({ length: 4 }, (_, i) => sentenceItem(i + 1)),
		counts: { words: 0, sentences: 12, total: 12, reviewedToday: 6, remaining: 4 },
		dailyLimit: 10,
	});
	assert.equal(cappedByDay.flowKind, "sentences_only");
	assert.equal(cappedByDay.sentenceBatchCount, 4);
	assert.equal(cappedByDay.sentenceCappedByDailyGoal, true);

	const limitHit = buildTodayReviewPlan({
		...base,
		items: [],
		counts: { words: 2, sentences: 4, total: 6, reviewedToday: 10, remaining: 0 },
		dailyLimit: 10,
	});
	assert.equal(limitHit.flowKind, "limit_reached");
	assert.equal(limitHit.canStartWordSession, false);
	assert.equal(limitHit.canStartSentenceSession, false);

	// Format preference persistence per account
	const backing = new Map<string, string>();
	const storage = {
		getItem: (key: string) => backing.get(key) ?? null,
		setItem: (key: string, value: string) => {
			backing.set(key, value);
		},
	};
	assert.deepEqual(readPreferredReviewFormat("user-a", storage), {
		format: WEB_DEFAULT_REVIEW_FORMAT,
		remembered: false,
	});
	writePreferredReviewFormat("RECALL", "user-a", storage);
	assert.deepEqual(readPreferredReviewFormat("user-a", storage), {
		format: "RECALL",
		remembered: true,
	});
	assert.deepEqual(readPreferredReviewFormat("user-b", storage), {
		format: WEB_DEFAULT_REVIEW_FORMAT,
		remembered: false,
	});
});

/* ==================== F2: Sổ lỗi ==================== */

test("decodeMistakesList decodes valid pages and strictly rejects malformed payloads", () => {
	const valid = decodeMistakesList({
		items: [
			{
				_id: entryA,
				entryId: entryA,
				word: "Mẹ",
				topicId: topicA,
				topicName: "Gia đình",
				attempts: 3,
				misses: 2,
				missRate: 67,
				resolved: false,
				latestMatched: false,
				lastWrongAt: "2026-12-08T06:00:00.000Z",
				lastReviewedAt: "2026-12-08T06:00:00.000Z",
				definition: "Người mẹ",
				usageExample: "",
				notes: "",
				videoUrl: `/sign-media/${shaA}.mp4`,
				thumbnailUrl: "",
				imageUrls: [],
				signTemplate: null,
				cameraExempt: false,
				mediaUnavailable: false,
			},
			{
				_id: entryB,
				entryId: entryB,
				word: "Bố",
				topicId: topicA,
				topicName: "Gia đình",
				attempts: 4,
				misses: 1,
				missRate: 25,
				resolved: true,
				latestMatched: true,
				lastWrongAt: "2026-12-06T06:00:00.000Z",
				lastReviewedAt: "2026-12-08T06:00:00.000Z",
			},
		],
		windowDays: 90,
		counts: { total: 2, unresolved: 1, resolved: 1 },
		pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
	});
	assert.ok(valid);
	assert.equal(valid.items.length, 2);
	assert.equal(valid.items[0].videoPath, `/sign-media/${shaA}.mp4`);
	assert.equal(filterMistakeItems(valid.items, "unresolved").length, 1);
	assert.equal(filterMistakeItems(valid.items, "all").length, 2);

	const empty = decodeMistakesList({
		items: [],
		windowDays: 90,
		counts: { total: 0, unresolved: 0, resolved: 0 },
		pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
	});
	assert.ok(empty);
	assert.equal(empty.pagination.totalPages, 0);

	// Malformed cases
	assert.equal(decodeMistakesList(null), undefined);
	assert.equal(decodeMistakesList({ items: [], windowDays: 0, counts: { total: 0, unresolved: 0, resolved: 0 }, pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } }), undefined);
	assert.equal(
		decodeMistakesList({
			items: [{ entryId: "not-hex", word: "Mẹ", topicId: topicA, topicName: "A", attempts: 1, misses: 1, missRate: 100, resolved: false, lastWrongAt: null, lastReviewedAt: null }],
			windowDays: 90,
			counts: { total: 1, unresolved: 1, resolved: 0 },
			pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
		}),
		undefined,
	);
	assert.equal(
		decodeMistakesList({
			items: [{ entryId: entryA, word: "Mẹ", topicId: topicA, topicName: "A", attempts: 1, misses: 1, missRate: 150, resolved: false, lastWrongAt: null, lastReviewedAt: null }],
			windowDays: 90,
			counts: { total: 1, unresolved: 1, resolved: 0 },
			pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
		}),
		undefined,
	);
});

test("F2 selection, payload builder, date formatting, and mistakes practice API work cleanly", async () => {
	assert.equal(buildMistakesListUrl(0, 100), "/api/v1/learning/mistakes?page=1&pageSize=50");
	assert.equal(buildMistakesListUrl(2, 20), "/api/v1/learning/mistakes?page=2&pageSize=20");

	let selected: string[] = [];
	selected = toggleMistakeSelection(selected, entryA);
	assert.deepEqual(selected, [entryA]);
	selected = toggleMistakeSelection(selected, entryB);
	assert.deepEqual(selected, [entryA, entryB]);
	selected = toggleMistakeSelection(selected, entryA);
	assert.deepEqual(selected, [entryB]);

	// Max selection cap respected
	const capped = toggleMistakeSelection([entryA], entryB, 1);
	assert.deepEqual(capped, [entryA]);

	assert.deepEqual(buildMistakesPracticePayload([]), { limit: 10 });
	assert.deepEqual(buildMistakesPracticePayload([entryA, entryA.toUpperCase(), "bad"]), {
		entryIds: [entryA],
		limit: 1,
	});

	const now = new Date("2026-12-08T10:00:00.000Z");
	assert.equal(formatMistakeDate("2026-12-08T05:00:00.000Z", now), "Hôm nay");
	assert.equal(formatMistakeDate("2026-12-07T05:00:00.000Z", now), "Hôm qua");
	assert.equal(formatMistakeDate(null, now), "Chưa rõ ngày");

	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest = (async (path: string, decode: (v: unknown) => unknown, options?: { method?: string; body?: unknown }) => {
		calls.push({ path, method: options?.method, body: options?.body });
		if (path.startsWith("/api/v1/learning/mistakes?")) {
			return decode({
				items: [],
				windowDays: 90,
				counts: { total: 0, unresolved: 0, resolved: 0 },
				pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
			});
		}
		return decode({
			sessionId,
			status: "OPEN",
			page: 1,
			expiresAt: "2026-12-08T08:00:00.000Z",
			cameraRequired: false,
			remaining: 1,
			questions: [
				{
					questionId: uuidQ,
					direction: "WORD_TO_VIDEO",
					type: "quiz",
					prompt: { label: "Mẹ" },
					options: [
						{ optionId: uuidA, videoUrl: `/sign-media/${shaA}.mp4`, posterUrl: "", answerMaskKind: null, answerMasked: true },
						{ optionId: uuidB, videoUrl: `/sign-media/${shaA}.mp4`, posterUrl: "", answerMaskKind: null, answerMasked: true },
						{ optionId: uuidC, videoUrl: `/sign-media/${shaA}.mp4`, posterUrl: "", answerMaskKind: null, answerMasked: true },
						{ optionId: uuidD, videoUrl: `/sign-media/${shaA}.mp4`, posterUrl: "", answerMaskKind: null, answerMasked: true },
					],
					attempts: 0,
					lastCorrect: null,
					solved: false,
					exhausted: false,
				},
			],
		});
	}) as Parameters<typeof fetchLearningMistakes>[0];

	await fetchLearningMistakes(mockRequest, { page: 1, pageSize: 20 });
	const session = await startMistakesPractice(mockRequest, { entryIds: [entryA], limit: 1 });
	assert.equal(session.sessionId, sessionId);
	assert.deepEqual(calls[1], {
		path: "/api/v1/learning/mistakes/practice",
		method: "POST",
		body: { entryIds: [entryA], limit: 1 },
	});

	assert.ok(mapMistakesError(new ApiError(409, "EMPTY_MISTAKES"), "fallback").includes("chưa khắc phục"));
	assert.ok(mapMistakesError(new ApiError(409, "MISTAKES_CHANGED"), "fallback").includes("thay đổi"));
	assert.ok(mapMistakesError(new ApiError(400, "INVALID_MISTAKE_ENTRY"), "fallback").includes("90 ngày"));
});

/* ==================== F3: Admin Analytics ==================== */

test("decodeAdminTopicFunnel & decodeAdminHardWordsPage validate strictly and reject malformed payloads", () => {
	const funnel = decodeAdminTopicFunnel({
		topicId: topicA,
		topicTitle: "Gia đình",
		wordCount: 12,
		enrolled: 10,
		started: 8,
		remembered: 5,
		completed: 3,
		dropOff: {
			enrolledToStarted: { count: 2, rate: 0.2 },
			startedToRemembered: { count: 3, rate: 0.375 },
			rememberedToCompleted: { count: 2, rate: 0.4 },
		},
	});
	assert.ok(funnel);
	const bars = buildFunnelStageBars(funnel);
	assert.equal(bars.length, 4);
	assert.equal(bars[0].cohortPercent, 100);
	assert.equal(bars[1].dropOffFromPrev?.count, 2);
	assert.equal(bars[3].cohortPercent, 30);

	// Zero-enrolled topic is valid
	const zeroFunnel = decodeAdminTopicFunnel({
		topicId: topicA,
		topicTitle: "Chủ đề mới",
		wordCount: 5,
		enrolled: 0,
		started: 0,
		remembered: 0,
		completed: 0,
		dropOff: {
			enrolledToStarted: { count: 0, rate: 0 },
			startedToRemembered: { count: 0, rate: 0 },
			rememberedToCompleted: { count: 0, rate: 0 },
		},
	});
	assert.ok(zeroFunnel);
	assert.equal(buildFunnelStageBars(zeroFunnel)[0].barPercent, 0);

	// Reject malformed funnel
	assert.equal(decodeAdminTopicFunnel(null), undefined);
	assert.equal(decodeAdminTopicFunnel({ topicId: "bad", topicTitle: "A", wordCount: 1, enrolled: 1, started: 1, remembered: 1, completed: 1, dropOff: { enrolledToStarted: { count: 0, rate: 0 }, startedToRemembered: { count: 0, rate: 0 }, rememberedToCompleted: { count: 0, rate: 0 } } }), undefined);
	assert.equal(decodeAdminTopicFunnel({ topicId: topicA, topicTitle: "A", wordCount: 1, enrolled: 1, started: 1, remembered: 1, completed: 1, dropOff: { enrolledToStarted: { count: 0, rate: 1.5 }, startedToRemembered: { count: 0, rate: 0 }, rememberedToCompleted: { count: 0, rate: 0 } } }), undefined);

	const hardWords = decodeAdminHardWordsPage({
		items: [
			{
				entryId: entryA,
				word: "Mẹ",
				topicId: topicA,
				topicTitle: "Gia đình",
				attempts: 10,
				wrong: 4,
				wrongRate: 0.4,
				cameraAttempts: 8,
				cameraFailures: 3,
				cameraFailureRate: 0.375,
				topCameraReasons: [
					{ reason: "NO_HANDS", count: 2 },
					{ reason: "LOW_LIGHT", count: 1 },
				],
			},
			{
				entryId: entryB,
				word: "Bố",
				topicId: topicA,
				topicTitle: "Gia đình",
				attempts: 10,
				wrong: 2,
				wrongRate: 0.2,
				cameraAttempts: 10,
				cameraFailures: 8,
				cameraFailureRate: 0.8,
				topCameraReasons: [],
			},
		],
		pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
	});
	assert.ok(hardWords);
	assert.equal(hardWords.items.length, 2);

	// Sorting helper
	const byCamDesc = sortHardWords(hardWords.items, "cameraFailureRate", "desc");
	assert.equal(byCamDesc[0].entryId, entryB);
	const byWrongAsc = sortHardWords(hardWords.items, "wrongRate", "asc");
	assert.equal(byWrongAsc[0].entryId, entryB);

	// Reject malformed hard-words payload
	assert.equal(decodeAdminHardWordsPage({ items: [{ entryId: entryA, word: "Mẹ", topicId: topicA, topicTitle: "A", attempts: 1, wrong: 1, wrongRate: 2, cameraAttempts: 0, cameraFailures: 0, cameraFailureRate: 0, topCameraReasons: [] }], pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } }), undefined);
	assert.equal(decodeAdminHardWordsPage({ items: [], pagination: { page: 0, pageSize: 20, total: 0, totalPages: 0 } }), undefined);
});

test("F3 URL builders, formatting, filename sanitization, toast options, routes, and fixture client", async () => {
	assert.equal(buildAdminTopicFunnelUrl(topicA), `/api/v1/admin/learning/topics/${topicA}/funnel`);
	assert.equal(buildAdminHardWordsUrl({ page: 2, pageSize: 100 }), "/api/v1/admin/learning/hard-words?page=2&pageSize=50");
	assert.equal(buildAdminHardWordsUrl({ topicId: topicA, page: 1, pageSize: 20 }), `/api/v1/admin/learning/hard-words?topicId=${topicA}&page=1&pageSize=20`);
	assert.equal(buildAdminHardWordsUrl({ topicId: "invalid-id" }), "/api/v1/admin/learning/hard-words?page=1&pageSize=20");
	assert.equal(buildAdminLearningExportUrl("hard-words"), "/api/v1/admin/learning/export?type=hard-words");

	assert.equal(formatRatePercent(0.375), "37,5%");
	assert.equal(formatRatePercent(0.4), "40%");
	assert.equal(formatRatePercent(0), "0%");
	assert.equal(formatCameraReasonLabel("NO_HANDS"), "Không thấy tay");
	assert.equal(formatCameraReasonLabel("CUSTOM_REASON"), "CUSTOM_REASON");

	assert.equal(
		parseCsvDownloadFilename('attachment; filename="hoc-tap-funnel.csv"', "funnel"),
		"hoc-tap-funnel.csv",
	);
	assert.equal(
		parseCsvDownloadFilename('attachment; filename="../evil.exe"', "learners"),
		"hoc-tap-learners.csv",
	);
	assert.equal(parseCsvDownloadFilename(null, "hard-words"), "hoc-tap-hard-words.csv");

	assert.equal(analyticsToastOptions("success").duration, 6000);
	assert.equal(analyticsToastOptions("error").duration, 10000);
	assert.equal(analyticsToastOptions("error").role, "alert");
	assert.equal(analyticsToastOptions("success").role, "status");

	assert.equal(appTitle(todayReviewRoute.next, true), "Ôn hôm nay");
	assert.equal(appTitle(mistakesNotebookRoute.next, true), "Sổ lỗi");

	const fixture = createFixtureLearningAdminClient();
	const topics = await fixture.listTopics();
	const fixtureFunnel = await fixture.getTopicFunnel(topics.items[0].id);
	assert.equal(fixtureFunnel.topicId, topics.items[0].id);
	const fixtureHard = await fixture.listHardWords();
	assert.ok(fixtureHard.items.length > 0);
	const fixtureCsv = await fixture.exportCsv("funnel");
	assert.equal(fixtureCsv.filename, "hoc-tap-funnel.csv");
	assert.ok(fixtureCsv.text.startsWith("\uFEFF"));
});

test("createAppSession.requestText sends Bearer token, refreshes on 401, and parses JSON error responses", async () => {
	const user = { id: "a".repeat(24), displayName: "Admin", isGuest: false, email: "admin@example.invalid" };
	let refreshCalls = 0;
	let exportCalls = 0;
	const seenAuth: string[] = [];
	const token = (tag: number) => `h.${Buffer.from(JSON.stringify({ userId: user.id, tag })).toString("base64url")}.s`;

	const session = createAppSession(
		() => assert.fail("should not expire"),
		(input, init) => {
			const path = String(input);
			if (path.endsWith("/refresh")) {
				refreshCalls += 1;
				return Promise.resolve(
					Response.json({ success: true, data: { accessToken: token(refreshCalls) } }),
				);
			}
			if (path.endsWith("/me")) {
				return Promise.resolve(Response.json({ success: true, data: user }));
			}
			const auth = new Headers(init?.headers).get("Authorization") ?? "";
			seenAuth.push(auth);
			if (path.includes("type=funnel")) {
				exportCalls += 1;
				if (exportCalls === 1) {
					return Promise.resolve(
						Response.json(
							{ success: false, error: { code: "TOKEN_EXPIRED", message: "Hết hạn" } },
							{ status: 401 },
						),
					);
				}
				return Promise.resolve(
					new Response('\uFEFF"Mã chủ đề","Chủ đề"\r\n', {
						status: 200,
						headers: {
							"Content-Type": "text/csv; charset=utf-8",
							"Content-Disposition": 'attachment; filename="hoc-tap-funnel.csv"',
						},
					}),
				);
			}
			return Promise.resolve(
				Response.json(
					{ success: false, error: { code: "FORBIDDEN", message: "Không có quyền xuất" } },
					{ status: 403 },
				),
			);
		},
	);

	await session.restore(true);
	const res = await session.requestText("/api/v1/admin/learning/export?type=funnel");
	assert.equal(res.text, '"Mã chủ đề","Chủ đề"\r\n');
	assert.equal(res.contentDisposition, 'attachment; filename="hoc-tap-funnel.csv"');
	assert.deepEqual(seenAuth, [`Bearer ${token(1)}`, `Bearer ${token(2)}`]);

	await assert.rejects(
		session.requestText("/api/v1/admin/learning/export?type=learners"),
		(err: unknown) =>
			err instanceof ApiError &&
			err.status === 403 &&
			err.code === "FORBIDDEN" &&
			err.serverMessage === "Không có quyền xuất",
	);
	session.close();
});
