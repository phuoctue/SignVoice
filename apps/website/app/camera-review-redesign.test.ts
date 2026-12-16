import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_CAMERA_POLICY, type SignTemplateRef } from "../lib/camera-practice-api.ts";
import {
	SENTENCE_REVIEW_TODAY_HREF,
	startTodayReview,
} from "../lib/learning-review-queue.ts";
import { saveReviewQuizCapture, type SessionRequest } from "../lib/review-quiz-api.ts";
import {
	decodeCameraSentenceReviewDue,
	decodeCameraTopicSentences,
	fetchCameraSentenceReviewDue,
	fetchTopicCameraSentences,
	submitSentenceCameraReview,
} from "../lib/sentence-api.ts";
import {
	buildCombinedReviewItems,
	buildSentenceCameraReviewWords,
	cameraSentenceUnitToReviewItem,
	createSentenceSequenceState,
	isSentenceSequencePassed,
	mapFallbackToSelfCheckReason,
	recordSentenceWordOutcome,
	resolveWordReviewMode,
	retrySentenceWordAt,
	summarizeSentenceStates,
} from "./(app)/app/tu-dien/on-tap/camera-review-model.ts";
import {
	classifyResultItem,
	countAnsweredQuestions,
	decodeReviewQuiz,
	firstUnansweredIndex,
	isQuestionDone,
	isQuizComplete,
} from "./(app)/app/tu-dien/on-tap/review-quiz-model.ts";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const ENTRY_1 = "000000000000000000000001";
const ENTRY_2 = "000000000000000000000002";
const ENTRY_3 = "000000000000000000000003";
const TOPIC_ID = "1123456789abcdef01234567";
const CROSS_TOPIC_ID = "1123456789abcdef01234568";
const UNIT_1 = "5123456789abcdef01234561";
const UNIT_2 = "5123456789abcdef01234562";
const QUIZ_ID = "6123456789abcdef01234567";
const ASSIGNMENT_ID = "7123456789abcdef01234567";

const readyTemplate: SignTemplateRef = {
	status: "READY",
	url: `/sign-media/tpl/${SHA_A}.json`,
	version: "1",
};

const reviewTemplate: SignTemplateRef = {
	status: "NEEDS_REVIEW",
	url: `/sign-media/tpl/${SHA_A}.json`,
	version: "1",
};

test("resolveWordReviewMode selects camera only when template and camera are available, else self_check fallback", () => {
	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
		}),
		{ mode: "camera", fallbackReason: "none" },
	);

	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: null,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
		}),
		{ mode: "self_check", fallbackReason: "no_template" },
	);

	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: reviewTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
		}),
		{ mode: "self_check", fallbackReason: "no_template" },
	);

	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: false,
		}),
		{ mode: "self_check", fallbackReason: "no_camera" },
	);

	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
			permissionDenied: true,
		}),
		{ mode: "self_check", fallbackReason: "permission_denied" },
	);

	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
			cameraUnsupported: true,
		}),
		{ mode: "self_check", fallbackReason: "unsupported" },
	);

	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
			manualSelfCheck: true,
		}),
		{ mode: "self_check", fallbackReason: "manual" },
	);

	// Camera-exempt word always falls back to self_check even when camera and READY template are present.
	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			cameraExempt: true,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
		}),
		{ mode: "self_check", fallbackReason: "no_template" },
	);

	// Provisional sentence order forces self_check even when template and camera are ready.
	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: readyTemplate,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
			forceSelfCheckReason: "order_not_approved",
		}),
		{ mode: "self_check", fallbackReason: "order_not_approved" },
	);

	assert.equal(mapFallbackToSelfCheckReason("no_template"), "NO_TEMPLATE");
	assert.equal(mapFallbackToSelfCheckReason("no_camera"), "NO_CAMERA");
	assert.equal(mapFallbackToSelfCheckReason("permission_denied"), "PERMISSION_DENIED");
	assert.equal(mapFallbackToSelfCheckReason("manual"), "CAMERA_DISABLED");
	assert.equal(mapFallbackToSelfCheckReason("order_not_approved"), "CAMERA_DISABLED");
});

test("B1: dedicated camera-sentence DTO decodes TRUE ordered words and vietnameseMeaning (no ARRANGE_SIGNS)", async () => {
	const rawUnit = {
		id: UNIT_1,
		topicId: TOPIC_ID,
		order: 1,
		title: "Bài học câu 1",
		type: "SENTENCE",
		contentVersion: 3,
		locked: false,
		lockReason: null,
		unlock: { required: 2, remembered: 2, threshold: 2 },
		availableExerciseTypes: ["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"],
		progress: {
			seen: true,
			meaningCorrect: true,
			orderCorrect: false,
			attempts: 2,
			firstTryCorrect: 1,
			nextReviewAt: null,
		},
		videoUrl: `/sign-media/${SHA_A}.mp4`,
		reviewStatus: "OWNER_APPROVED",
		orderReviewStatus: "OWNER_APPROVED",
		orderApproved: true,
		vietnameseMeaning: "Tôi uống nước.",
		progressAttempts: 2,
		words: [
			{
				entryId: ENTRY_2,
				word: "tôi",
				videoUrl: `/sign-media/${SHA_A}.mp4`,
				thumbnailUrl: `/sign-media/${SHA_A}-3.jpg`,
				signTemplate: readyTemplate,
			},
			{
				entryId: ENTRY_1,
				word: "uống nước",
				videoUrl: `/sign-media/${SHA_B}.mp4`,
				thumbnailUrl: "",
				signTemplate: null,
			},
		],
	};

	const topicPayload = {
		units: [rawUnit],
		summary: { total: 1, unlocked: 1, seen: 1, meaningCorrect: 1, due: 1 },
	};
	const decodedTopic = decodeCameraTopicSentences(topicPayload);
	assert.ok(decodedTopic);
	assert.equal(decodedTopic.units[0].vietnameseMeaning, "Tôi uống nước.");
	assert.equal(decodedTopic.units[0].orderApproved, true);
	assert.equal(decodedTopic.units[0].progressAttempts, 2);
	assert.deepEqual(
		decodedTopic.units[0].words.map((w) => [w.entryId, w.word]),
		[
			[ENTRY_2, "tôi"],
			[ENTRY_1, "uống nước"],
		],
	);
	assert.equal(decodedTopic.units[0].words[0].signTemplate?.url, readyTemplate.url);
	assert.equal(decodedTopic.units[0].words[1].signTemplate, null);

	const duePayload = { units: [rawUnit], summary: { due: 1 }, limit: 30 };
	const decodedDue = decodeCameraSentenceReviewDue(duePayload);
	assert.ok(decodedDue);
	assert.equal(decodedDue.units[0].words.length, 2);

	const reviewItem = cameraSentenceUnitToReviewItem(decodedTopic.units[0]);
	assert.equal(reviewItem.sentenceText, "Tôi uống nước.");
	assert.equal(reviewItem.contentVersion, 3);
	assert.equal(reviewItem.progressAttempts, 2);
	assert.deepEqual(
		reviewItem.words.map((w) => w.entryId),
		[ENTRY_2, ENTRY_1],
	);

	// Verify API helper paths send zero unexpected query params on /sentences/camera.
	const calls: Array<{ path: string; method?: string }> = [];
	const mockReq: SessionRequest = async (path, decode, options) => {
		calls.push({ path, method: options?.method });
		const out = decode(path.includes("camera-review-due") ? duePayload : topicPayload);
		if (!out) throw new Error("decode failed");
		return out;
	};
	await fetchTopicCameraSentences(mockReq, TOPIC_ID);
	await fetchCameraSentenceReviewDue(mockReq, TOPIC_ID, undefined, 15);
	assert.deepEqual(calls, [
		{ path: `/api/v1/learning/topics/${TOPIC_ID}/sentences/camera`, method: undefined },
		{ path: `/api/v1/learning/sentences/camera-review-due?limit=15&topicId=${TOPIC_ID}`, method: undefined },
	]);
});

test("sentence sequence state machine advances in order, flushes pending on chip switch (SF2), and summarizes", () => {
	let state = createSentenceSequenceState({
		unitId: UNIT_1,
		topicId: TOPIC_ID,
		title: "Bài học câu 1",
		sentenceText: "Xin chào cảm ơn tạm biệt",
		contentVersion: 1,
		progressAttempts: 0,
		orderApproved: true,
		words: [
			{ entryId: ENTRY_1, topicId: TOPIC_ID, word: "Xin chào", signTemplate: readyTemplate },
			{ entryId: ENTRY_2, topicId: TOPIC_ID, word: "Cảm ơn", signTemplate: null },
			{ entryId: ENTRY_3, topicId: TOPIC_ID, word: "Tạm biệt", signTemplate: readyTemplate },
		],
	});

	// Word 1 fails via camera
	state = recordSentenceWordOutcome(state, {
		passed: false,
		mode: "camera",
		scorePercent: 30,
		attemptId: "cam-attempt-0001",
		cameraAttemptSaved: true,
	});
	assert.equal(state.activeIndex, 1);

	// SF2: user finishes word 2 and clicks failed chip 0 — flushing word 2 first must preserve word 2's passed outcome.
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "self_check",
		fallbackReason: "no_template",
	});
	state = retrySentenceWordAt(state, 0);
	assert.equal(state.activeIndex, 0);
	assert.equal(state.chips[1].status, "passed");
	assert.equal(state.chips[2].status, "pending");

	// Retry word 1 passes via camera, then word 3 passes via camera.
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "camera",
		scorePercent: 86,
		attemptId: "cam-attempt-0002",
		cameraAttemptSaved: true,
	});
	assert.equal(state.activeIndex, 2);
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "camera",
		scorePercent: 91,
		attemptId: "cam-attempt-0003",
		cameraAttemptSaved: true,
	});
	assert.equal(state.completed, true);
	assert.equal(isSentenceSequencePassed(state), true);

	const summary = summarizeSentenceStates([state]);
	assert.equal(summary.passedSentences, 1);
	assert.equal(summary.passedWords, 3);
	assert.equal(summary.retryWords.length, 0);
});

test("B3 anti-cheat: buildSentenceCameraReviewWords and submitSentenceCameraReview emit honest outcomes", async () => {
	let state = createSentenceSequenceState({
		unitId: UNIT_1,
		topicId: TOPIC_ID,
		title: "Câu 1",
		sentenceText: "Tôi uống nước",
		contentVersion: 3,
		progressAttempts: 2,
		orderApproved: true,
		words: [
			{ entryId: ENTRY_1, topicId: TOPIC_ID, word: "tôi", signTemplate: readyTemplate },
			{ entryId: ENTRY_2, topicId: TOPIC_ID, word: "uống nước", signTemplate: null },
			{ entryId: ENTRY_3, topicId: TOPIC_ID, word: "nhiều", signTemplate: readyTemplate },
		],
	});
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "camera",
		attemptId: "word_capture_0001",
		cameraAttemptSaved: true,
	});
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "self_check",
		fallbackReason: "no_template",
	});
	// Unpersisted camera attempt must downgrade honestly to SELF_CHECK (never send invalid receipt).
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "camera",
		attemptId: "word_capture_unsaved",
		cameraAttemptSaved: false,
	});

	const words = buildSentenceCameraReviewWords(state);
	assert.deepEqual(words, [
		{ entryId: ENTRY_1, source: "CAMERA", outcome: "PASS", cameraAttemptId: "word_capture_0001" },
		{ entryId: ENTRY_2, source: "SELF_CHECK", outcome: "PASS", bypassReason: "NO_TEMPLATE" },
		{ entryId: ENTRY_3, source: "SELF_CHECK", outcome: "PASS", bypassReason: "CAMERA_DISABLED" },
	]);

	// Provisional order (orderApproved: false) must NEVER emit source:"CAMERA".
	const provisionalWords = buildSentenceCameraReviewWords({ ...state, orderApproved: false });
	assert.equal(provisionalWords.some((w) => w.source === "CAMERA"), false);

	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest: SessionRequest = async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		const out = decode({
			unitId: UNIT_1,
			contentVersion: 3,
			correct: true,
			cameraPass: false,
			score: 0,
			selfCheck: true,
			stage: "REMEMBERED",
			reviewStep: 2,
			nextReviewAt: "2026-12-19T00:00:00.000Z",
			progressAttempts: 3,
			replayed: false,
			applied: true,
		});
		if (!out) throw new Error("decode failed");
		return out;
	};

	const result = await submitSentenceCameraReview(mockRequest, UNIT_1, {
		attemptId: "sentence_review_0001",
		contentVersion: 3,
		progressAttempts: 2,
		mode: "REVIEW",
		quizId: QUIZ_ID,
		assignmentId: ASSIGNMENT_ID,
		words,
	});
	assert.equal(result.cameraPass, false);
	assert.equal(result.score, 0);
	assert.equal(result.selfCheck, true);
	assert.equal(result.progressAttempts, 3);
	assert.deepEqual(calls, [
		{
			path: `/api/v1/learning/sentences/${UNIT_1}/camera-review`,
			method: "POST",
			body: {
				attemptId: "sentence_review_0001",
				contentVersion: 3,
				progressAttempts: 2,
				mode: "REVIEW",
				quizId: QUIZ_ID,
				assignmentId: ASSIGNMENT_ID,
				words,
			},
		},
	]);
});

test("B2, B3, B6 anti-cheat: saveReviewQuizCapture attaches cameraAttemptId or honest selfCheck with empty recognizedLabel and forwards assignmentId", async () => {
	const rawQuiz = {
		_id: QUIZ_ID,
		topicId: TOPIC_ID,
		status: "DRAFT",
		kind: "CAMERA",
		questions: [
			{
				type: "WORD",
				entryId: ENTRY_1,
				topicId: TOPIC_ID,
				word: "Xin chào",
				definition: "Lời chào thân thiện",
				signTemplate: readyTemplate,
				cameraExempt: false,
				captured: true,
				capturedAt: "2026-12-16T00:01:00.000Z",
				selfCheck: false,
				correct: true,
				bypassReason: null,
				recognizedLabel: "",
				videoUrl: `/sign-media/${SHA_A}.mp4`,
				thumbnailUrl: `/sign-media/${SHA_A}-3.jpg`,
				imageUrls: [],
			},
		],
		result: null,
		libraryChanged: false,
		grading: false,
		createdAt: "2026-12-16T00:00:00.000Z",
	};

	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest: SessionRequest = async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		const out = decode(rawQuiz);
		if (!out) throw new Error("decode failed");
		return out;
	};

	// Verified camera capture: uses cameraAttemptId, recognizedLabel is ALWAYS "", no duplicate metrics/label spoofing.
	await saveReviewQuizCapture(
		mockRequest,
		QUIZ_ID,
		{ entryId: ENTRY_1, recognizedLabel: "", cameraAttemptId: "word_capture_0001" },
		undefined,
		ASSIGNMENT_ID,
	);
	// Self-check capture: recognizedLabel is ALWAYS "", never sends cameraAttemptId, sends explicit selfCheck/correct/bypassReason.
	await saveReviewQuizCapture(
		mockRequest,
		QUIZ_ID,
		{ entryId: ENTRY_2, recognizedLabel: "", selfCheck: true, correct: true, bypassReason: "NO_TEMPLATE" },
		undefined,
		ASSIGNMENT_ID,
	);

	assert.deepEqual(calls, [
		{
			path: `/api/v1/learning/quizzes/${QUIZ_ID}/captures`,
			method: "PATCH",
			body: {
				entryId: ENTRY_1,
				recognizedLabel: "",
				cameraAttemptId: "word_capture_0001",
				assignmentId: ASSIGNMENT_ID,
			},
		},
		{
			path: `/api/v1/learning/quizzes/${QUIZ_ID}/captures`,
			method: "PATCH",
			body: {
				entryId: ENTRY_2,
				recognizedLabel: "",
				selfCheck: true,
				correct: true,
				bypassReason: "NO_TEMPLATE",
				assignmentId: ASSIGNMENT_ID,
			},
		},
	]);
});

test("B4, SF1, SF4: mixed CAMERA review quiz decodes WORD + SENTENCE questions, page>=2 templates, failed reload state, and sentence results", async () => {
	const rawMixedDraft = {
		_id: QUIZ_ID,
		status: "DRAFT",
		kind: "CAMERA",
		questions: [
			{
				type: "WORD",
				entryId: ENTRY_1,
				topicId: TOPIC_ID,
				word: "Từ trang 2",
				definition: "Nghĩa từ trang 2",
				signTemplate: readyTemplate,
				cameraExempt: false,
				captured: true,
				capturedAt: "2026-12-16T00:02:00.000Z",
				selfCheck: false,
				correct: false,
				bypassReason: null,
				recognizedLabel: "",
				videoUrl: `/sign-media/${SHA_A}.mp4`,
				thumbnailUrl: `/sign-media/${SHA_A}-3.jpg`,
				imageUrls: [],
			},
			{
				type: "SENTENCE",
				unitId: UNIT_1,
				topicId: TOPIC_ID,
				sentence: {
					id: UNIT_1,
					topicId: TOPIC_ID,
					contentVersion: 3,
					progressAttempts: 2,
					orderApproved: true,
					vietnameseMeaning: "Tôi uống nước.",
					words: [
						{
							entryId: ENTRY_1,
							word: "tôi",
							videoUrl: `/sign-media/${SHA_A}.mp4`,
							thumbnailUrl: "",
							signTemplate: readyTemplate,
						},
					],
				},
				captured: false,
				capturedAt: null,
				result: null,
			},
		],
		result: null,
		libraryChanged: false,
		grading: false,
		createdAt: "2026-12-16T00:00:00.000Z",
	};

	const decoded = decodeReviewQuiz(rawMixedDraft);
	assert.ok(decoded);
	assert.equal(decoded.kind, "CAMERA");
	// SF1: definition & signTemplate come straight from quiz question DTO.
	assert.equal(decoded.questions[0].definition, "Nghĩa từ trang 2");
	assert.equal(decoded.questions[0].signTemplate?.url, readyTemplate.url);
	// SF4: failed capture (recognizedLabel: "", captured: true, correct: false) stays done across reload without in-memory state.
	assert.equal(isQuestionDone(decoded, 0), true);
	assert.equal(isQuestionDone(decoded, 1), false);
	assert.equal(countAnsweredQuestions(decoded), 1);
	assert.equal(firstUnansweredIndex(decoded), 1);
	assert.equal(isQuizComplete(decoded), false);
	assert.equal(decoded.questions[1].type, "SENTENCE");
	assert.equal(decoded.questions[1].sentence?.vietnameseMeaning, "Tôi uống nước.");

	// B4: startTodayReview sends format:"CAMERA" and includeSentences
	const startCalls: Array<{ path: string; body?: unknown }> = [];
	const mockStartReq: SessionRequest = async (path, decode, options) => {
		startCalls.push({ path, body: options?.body });
		const out = decode(rawMixedDraft);
		if (!out) throw new Error("decode failed");
		return out;
	};
	await startTodayReview(mockStartReq, { format: "CAMERA", minutes: 5, includeSentences: true });
	assert.deepEqual(startCalls, [
		{
			path: "/api/v1/learning/review/start",
			body: { format: "CAMERA", minutes: 5, includeSentences: true },
		},
	]);

	// Completed mixed quiz decodes SENTENCE items (entryId: null, unitId) and distinguishes selfCheck from camera PASS.
	const completed = decodeReviewQuiz({
		...rawMixedDraft,
		status: "COMPLETED",
		result: {
			source: "sign-ai-camera",
			score: 5,
			total: 2,
			feedback: "",
			items: [
				{
					entryId: ENTRY_1,
					topicId: TOPIC_ID,
					word: "Từ trang 2",
					recognizedLabel: "",
					score: 0,
					feedback: "Đã lưu tự đối chiếu; đây không phải kết quả camera đạt.",
					stage: "REMEMBERED",
					applied: true,
					cameraPass: false,
					selfCheck: true,
					correct: true,
				},
				{
					entryId: null,
					unitId: UNIT_1,
					type: "SENTENCE",
					topicId: TOPIC_ID,
					word: "",
					score: 10,
					stage: "REMEMBERED",
					applied: true,
					cameraPass: true,
					selfCheck: false,
					correct: true,
					sentenceResult: {
						unitId: UNIT_1,
						contentVersion: 3,
						correct: true,
						cameraPass: true,
						score: 10,
						selfCheck: false,
						stage: "REMEMBERED",
						progressAttempts: 3,
						nextReviewAt: null,
						replayed: false,
						applied: true,
					},
				},
			],
		},
	});
	assert.ok(completed?.result);
	assert.equal(completed.result.items.length, 2);
	// Self-check pass (score: 0, cameraPass: false) is classified as "assisted", never "solid" camera pass.
	assert.equal(classifyResultItem(completed.result.items[0]), "assisted");
	assert.equal(classifyResultItem(completed.result.items[1]), "solid");
	assert.equal(completed.result.items[1].type, "SENTENCE");
});

test("B5: sentence review CTA routes to camera sentence review instead of legacy /on-tap/cau", () => {
	assert.equal(SENTENCE_REVIEW_TODAY_HREF, "/app/tu-dien/on-tap/hom-nay?mode=sentences");
});

test("buildCombinedReviewItems interleaves words and sentences cleanly", () => {
	const words = [ENTRY_1, ENTRY_2, ENTRY_3].map((id, i) => ({
		kind: "word" as const,
		key: `w:${id}`,
		entryId: id,
		topicId: TOPIC_ID,
		word: `Từ ${i + 1}`,
	}));
	const sentences = [UNIT_1, UNIT_2].map((id, i) => ({
		kind: "sentence" as const,
		key: `s:${id}`,
		sentence: {
			unitId: id,
			topicId: TOPIC_ID,
			title: `Câu ${i + 1}`,
			sentenceText: `Câu ${i + 1}`,
			contentVersion: 1,
			progressAttempts: 0,
			orderApproved: true,
			words: [],
		},
	}));
	assert.deepEqual(
		buildCombinedReviewItems(words, sentences).map((item) => item.key),
		[`w:${ENTRY_1}`, `w:${ENTRY_2}`, `s:${UNIT_1}`, `w:${ENTRY_3}`, `s:${UNIT_2}`],
	);
});

test("RVBE-FIX1: cross-topic camera sentence preserves per-word topicId and cameraExempt across listing, due, and mixed quiz DTOs", () => {
	const crossTopicUnit = {
		id: UNIT_1,
		topicId: TOPIC_ID,
		order: 1,
		title: "Bài học câu 1",
		type: "SENTENCE",
		contentVersion: 3,
		locked: false,
		lockReason: null,
		unlock: { required: 2, remembered: 2, threshold: 2 },
		availableExerciseTypes: ["WATCH_AND_PICK_MEANING", "ARRANGE_SIGNS"],
		progress: {
			seen: true,
			meaningCorrect: true,
			orderCorrect: false,
			attempts: 2,
			firstTryCorrect: 1,
			nextReviewAt: null,
		},
		reviewStatus: "OWNER_APPROVED",
		orderReviewStatus: "OWNER_APPROVED",
		orderApproved: true,
		vietnameseMeaning: "Tôi lắc đầu.",
		progressAttempts: 2,
		words: [
			{
				entryId: ENTRY_1,
				topicId: CROSS_TOPIC_ID.toUpperCase(),
				word: "tôi",
				cameraExempt: false,
				videoUrl: `/sign-media/${SHA_A}.mp4`,
				thumbnailUrl: `/sign-media/${SHA_A}-3.jpg`,
				signTemplate: readyTemplate,
			},
			{
				entryId: ENTRY_2,
				topicId: TOPIC_ID,
				word: "lắc đầu",
				cameraExempt: true,
				videoUrl: `/sign-media/${SHA_B}.mp4`,
				thumbnailUrl: "",
				signTemplate: readyTemplate,
			},
		],
	};

	const decodedTopic = decodeCameraTopicSentences({
		units: [crossTopicUnit],
		summary: { total: 1, unlocked: 1, seen: 1, meaningCorrect: 1, due: 1 },
	});
	assert.ok(decodedTopic);
	assert.equal(decodedTopic.units[0].words[0].topicId, CROSS_TOPIC_ID);
	assert.equal(decodedTopic.units[0].words[0].cameraExempt, false);
	assert.equal(decodedTopic.units[0].words[1].topicId, TOPIC_ID);
	assert.equal(decodedTopic.units[0].words[1].cameraExempt, true);

	const decodedDue = decodeCameraSentenceReviewDue({
		units: [crossTopicUnit],
		summary: { due: 1 },
		limit: 30,
	});
	assert.ok(decodedDue);
	assert.equal(decodedDue.units[0].words[0].topicId, CROSS_TOPIC_ID);
	assert.equal(decodedDue.units[0].words[1].cameraExempt, true);

	const reviewItem = cameraSentenceUnitToReviewItem(decodedTopic.units[0]);
	assert.equal(reviewItem.topicId, TOPIC_ID);
	assert.equal(reviewItem.words[0].topicId, CROSS_TOPIC_ID);
	assert.equal(reviewItem.words[0].cameraExempt, false);
	assert.equal(reviewItem.words[1].topicId, TOPIC_ID);
	assert.equal(reviewItem.words[1].cameraExempt, true);

	// Mixed CAMERA review quiz SENTENCE question preserves cross-topic word topicId and cameraExempt too.
	const decodedQuiz = decodeReviewQuiz({
		_id: QUIZ_ID,
		status: "DRAFT",
		kind: "CAMERA",
		questions: [
			{
				type: "SENTENCE",
				unitId: UNIT_1,
				topicId: TOPIC_ID,
				sentence: crossTopicUnit,
				captured: false,
				capturedAt: null,
				result: null,
			},
		],
		result: null,
		libraryChanged: false,
		grading: false,
		createdAt: "2026-12-16T00:00:00.000Z",
	});
	assert.ok(decodedQuiz);
	const quizSentence = decodedQuiz.questions[0].sentence;
	assert.ok(quizSentence);
	const quizItem = cameraSentenceUnitToReviewItem(quizSentence);
	assert.equal(quizItem.words[0].topicId, CROSS_TOPIC_ID);
	assert.equal(quizItem.words[1].cameraExempt, true);
	assert.deepEqual(
		resolveWordReviewMode({
			signTemplate: quizItem.words[1].signTemplate,
			cameraExempt: quizItem.words[1].cameraExempt,
			policy: DEFAULT_CAMERA_POLICY,
			cameraAvailable: true,
		}),
		{ mode: "self_check", fallbackReason: "no_template" },
	);
});

test("RVBE-FIX1: partial-topic homework forwards assignmentId to GET /topics/:id/sentences/camera and omits invalid/absent IDs", async () => {
	const topicPayload = {
		units: [
			{
				id: UNIT_1,
				topicId: TOPIC_ID,
				order: 1,
				title: "Bài học câu 1",
				type: "SENTENCE",
				contentVersion: 3,
				locked: false,
				lockReason: null,
				unlock: { required: 1, remembered: 1, threshold: 1 },
				availableExerciseTypes: ["WATCH_AND_PICK_MEANING"],
				progress: null,
				orderApproved: true,
				vietnameseMeaning: "Tôi đi học.",
				progressAttempts: 0,
				words: [
					{
						entryId: ENTRY_1,
						topicId: CROSS_TOPIC_ID,
						word: "tôi",
						cameraExempt: false,
						videoUrl: `/sign-media/${SHA_A}.mp4`,
						thumbnailUrl: "",
						signTemplate: readyTemplate,
					},
				],
			},
		],
		summary: { total: 1, unlocked: 1, seen: 0, meaningCorrect: 0, due: 0 },
	};

	const paths: string[] = [];
	const mockReq: SessionRequest = async (path, decode) => {
		paths.push(path);
		const out = decode(topicPayload);
		if (!out) throw new Error("decode failed");
		return out;
	};

	await fetchTopicCameraSentences(mockReq, TOPIC_ID, undefined, ASSIGNMENT_ID.toUpperCase());
	await fetchTopicCameraSentences(mockReq, TOPIC_ID, undefined, "not-an-object-id");
	await fetchTopicCameraSentences(mockReq, TOPIC_ID);

	assert.deepEqual(paths, [
		`/api/v1/learning/topics/${TOPIC_ID}/sentences/camera?assignmentId=${ASSIGNMENT_ID}`,
		`/api/v1/learning/topics/${TOPIC_ID}/sentences/camera`,
		`/api/v1/learning/topics/${TOPIC_ID}/sentences/camera`,
	]);
});

test("RVBE-FIX1: single-use camera receipts are never reused across chips or after sentence submission", () => {
	let state = createSentenceSequenceState({
		unitId: UNIT_1,
		topicId: TOPIC_ID,
		title: "Câu 1",
		sentenceText: "Tôi uống nước",
		contentVersion: 3,
		progressAttempts: 0,
		orderApproved: true,
		words: [
			{ entryId: ENTRY_1, topicId: CROSS_TOPIC_ID, word: "tôi", signTemplate: readyTemplate },
			{ entryId: ENTRY_2, topicId: TOPIC_ID, word: "uống nước", signTemplate: readyTemplate },
		],
	});
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "camera",
		attemptId: "receipt_single_0001",
		cameraAttemptSaved: true,
	});
	state = recordSentenceWordOutcome(state, {
		passed: true,
		mode: "camera",
		attemptId: "receipt_single_0001",
		cameraAttemptSaved: true,
	});

	// Duplicate receipt within one sentence payload must never be emitted twice.
	const deduped = buildSentenceCameraReviewWords(state);
	assert.equal(deduped[0].source, "CAMERA");
	assert.equal(deduped[0].source === "CAMERA" ? deduped[0].cameraAttemptId : "", "receipt_single_0001");
	assert.equal(deduped[1].source, "SELF_CHECK");

	// Previously consumed receipt (e.g. spent on an earlier WORD question or sentence) must never be reused.
	const consumed = new Set(["receipt_single_0001"]);
	const afterConsumed = buildSentenceCameraReviewWords(state, consumed);
	assert.equal(afterConsumed.some((w) => w.source === "CAMERA"), false);

	// Once a sentence is submitted, retrySentenceWordAt refuses partial chip retry so sibling consumed receipts are never resubmitted.
	const submittedState = { ...state, submitted: true };
	assert.equal(retrySentenceWordAt(submittedState, 1), submittedState);
});
