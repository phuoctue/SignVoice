import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_CAMERA_POLICY, type SignTemplateRef } from "../lib/camera-practice-api.ts";
import { saveReviewQuizCapture, type SessionRequest } from "../lib/review-quiz-api.ts";
import {
	buildCombinedReviewItems,
	createSentenceSequenceState,
	isSentenceSequencePassed,
	recordSentenceWordOutcome,
	resolveWordReviewMode,
	retrySentenceWordAt,
	summarizeSentenceStates,
} from "./(app)/app/tu-dien/on-tap/camera-review-model.ts";
import {
	countAnsweredQuestions,
	decodeReviewQuiz,
	firstUnansweredIndex,
	isQuestionDone,
	isQuizComplete,
} from "./(app)/app/tu-dien/on-tap/review-quiz-model.ts";

const SHA_A = "a".repeat(64);
const ENTRY_1 = "000000000000000000000001";
const ENTRY_2 = "000000000000000000000002";
const ENTRY_3 = "000000000000000000000003";
const TOPIC_ID = "1123456789abcdef01234567";
const UNIT_1 = "5123456789abcdef01234561";
const UNIT_2 = "5123456789abcdef01234562";
const QUIZ_ID = "6123456789abcdef01234567";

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

	// NEEDS_REVIEW is rejected when policy only allows READY -> falls back to self_check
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
});

test("sentence sequence state machine advances words strictly in order, tracks retries, and summarizes", () => {
	let state = createSentenceSequenceState({
		unitId: UNIT_1,
		topicId: TOPIC_ID,
		title: "Bài học câu 1",
		sentenceText: "Xin chào cảm ơn",
		words: [
			{ entryId: ENTRY_1, topicId: TOPIC_ID, word: "Xin chào", signTemplate: readyTemplate },
			{ entryId: ENTRY_2, topicId: TOPIC_ID, word: "Cảm ơn", signTemplate: null },
			{ entryId: ENTRY_3, topicId: TOPIC_ID, word: "Tạm biệt", signTemplate: readyTemplate },
		],
	});

	assert.equal(state.activeIndex, 0);
	assert.deepEqual(
		state.chips.map((c) => c.status),
		["active", "pending", "pending"],
	);
	assert.equal(state.completed, false);

	// Word 1 passes via camera
	state = recordSentenceWordOutcome(state, { passed: true, mode: "camera", scorePercent: 86 });
	assert.equal(state.activeIndex, 1);
	assert.deepEqual(
		state.chips.map((c) => c.status),
		["passed", "active", "pending"],
	);

	// Word 2 (no template) fails via self-check
	state = recordSentenceWordOutcome(state, { passed: false, mode: "self_check" });
	assert.equal(state.activeIndex, 2);
	assert.deepEqual(
		state.chips.map((c) => c.status),
		["passed", "failed", "active"],
	);

	// Word 3 passes via camera -> sentence completes with 1 missed word
	state = recordSentenceWordOutcome(state, { passed: true, mode: "camera", scorePercent: 91 });
	assert.equal(state.completed, true);
	assert.equal(isSentenceSequencePassed(state), false);

	const beforeRetrySummary = summarizeSentenceStates([state]);
	assert.equal(beforeRetrySummary.totalSentences, 1);
	assert.equal(beforeRetrySummary.passedSentences, 0);
	assert.equal(beforeRetrySummary.passedWords, 2);
	assert.equal(beforeRetrySummary.totalWords, 3);
	assert.deepEqual(
		beforeRetrySummary.retryWords.map((w) => w.entryId),
		[ENTRY_2],
	);
	assert.deepEqual(beforeRetrySummary.passedEntryIds, [ENTRY_1, ENTRY_3]);

	// Retry missed word 2 and pass it -> whole sentence now passes
	state = retrySentenceWordAt(state, 1);
	assert.equal(state.completed, false);
	assert.equal(state.activeIndex, 1);
	state = recordSentenceWordOutcome(state, { passed: true, mode: "self_check" });
	assert.equal(state.completed, true);
	assert.equal(isSentenceSequencePassed(state), true);

	const afterRetrySummary = summarizeSentenceStates([state]);
	assert.equal(afterRetrySummary.passedSentences, 1);
	assert.equal(afterRetrySummary.retryWords.length, 0);
});

test("sentence sequence supports whole-sentence self-check when constituent words are empty", () => {
	let state = createSentenceSequenceState({
		unitId: UNIT_2,
		topicId: TOPIC_ID,
		title: "Bài học câu 2",
		sentenceText: "Bài học câu 2",
		videoUrl: `/sign-media/${SHA_A}.mp4`,
		words: [],
	});
	assert.equal(state.completed, false);
	state = recordSentenceWordOutcome(state, { passed: true, mode: "self_check" });
	assert.equal(state.completed, true);
	assert.equal(isSentenceSequencePassed(state), true);
});

test("buildCombinedReviewItems interleaves words and sentences with 2:1 cadence and respects caps", () => {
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
			words: [],
		},
	}));

	const combined = buildCombinedReviewItems(words, sentences);
	assert.deepEqual(
		combined.map((item) => item.key),
		[`w:${ENTRY_1}`, `w:${ENTRY_2}`, `s:${UNIT_1}`, `w:${ENTRY_3}`, `s:${UNIT_2}`],
	);

	const capped = buildCombinedReviewItems(words, sentences, { maxItems: 3 });
	assert.deepEqual(
		capped.map((item) => item.key),
		[`w:${ENTRY_1}`, `w:${ENTRY_2}`, `s:${UNIT_1}`],
	);

	assert.deepEqual(
		buildCombinedReviewItems([], sentences).map((i) => i.key),
		[`s:${UNIT_1}`, `s:${UNIT_2}`],
	);
});

test("CAMERA review quiz decodes word/template/capture state and calls PATCH /captures cleanly", async () => {
	const rawCameraQuiz = {
		_id: QUIZ_ID,
		topicId: TOPIC_ID,
		status: "DRAFT",
		kind: "CAMERA",
		questions: [
			{
				entryId: ENTRY_1,
				topicId: TOPIC_ID,
				word: "Xin chào",
				aliases: ["chào"],
				prompt: "Hãy thực hiện ký hiệu “Xin chào” trước camera.",
				videoUrl: `/sign-media/${SHA_A}.mp4`,
				thumbnailUrl: `/sign-media/${SHA_A}-3.jpg`,
				imageUrls: [],
				recognizedLabel: "Xin chào",
				signTemplate: readyTemplate,
			},
			{
				entryId: ENTRY_2,
				topicId: TOPIC_ID,
				word: "Cảm ơn",
				prompt: "Hãy thực hiện ký hiệu “Cảm ơn” trước camera.",
				videoUrl: `/sign-media/${SHA_A}.mp4`,
				thumbnailUrl: `/sign-media/${SHA_A}-3.jpg`,
				imageUrls: [],
				recognizedLabel: "",
			},
		],
		result: null,
		libraryChanged: false,
		grading: false,
		createdAt: "2026-12-16T00:00:00.000Z",
	};

	const decoded = decodeReviewQuiz(rawCameraQuiz);
	assert.ok(decoded);
	assert.equal(decoded.kind, "CAMERA");
	assert.equal(decoded.questions[0].word, "Xin chào");
	assert.equal(decoded.questions[0].signTemplate?.url, readyTemplate.url);
	assert.equal(isQuestionDone(decoded, 0), true);
	assert.equal(isQuestionDone(decoded, 1), false);
	assert.equal(countAnsweredQuestions(decoded), 1);
	assert.equal(firstUnansweredIndex(decoded), 1);
	assert.equal(isQuizComplete(decoded), false);

	// Client recorded set marks empty-label failed captures as completed so submit is enabled
	const recorded = new Set([ENTRY_1, ENTRY_2]);
	assert.equal(isQuestionDone(decoded, 1, recorded), true);
	assert.equal(isQuizComplete(decoded, recorded), true);

	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest: SessionRequest = async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		const out = decode(rawCameraQuiz);
		if (!out) throw new Error("decode failed");
		return out;
	};
	await saveReviewQuizCapture(mockRequest, QUIZ_ID, {
		entryId: ENTRY_1,
		recognizedLabel: "Xin chào",
		score: 0.88,
		quality: 0.92,
		durationMs: 2400,
	});
	assert.deepEqual(calls, [
		{
			path: `/api/v1/learning/quizzes/${QUIZ_ID}/captures`,
			method: "PATCH",
			body: {
				entryId: ENTRY_1,
				recognizedLabel: "Xin chào",
				score: 0.88,
				quality: 0.92,
				durationMs: 2400,
			},
		},
	]);
});
