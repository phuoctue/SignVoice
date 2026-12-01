import assert from "node:assert/strict";
import { test } from "node:test";
import {
	cameraRecoveryHref,
	cameraRecoveryTopicId,
	classifyResultItem,
	cleanQuizDefinition,
	countAnsweredQuestions,
	decodeDueOverview,
	decodeReviewQuiz,
	decodeTopicReviewSummary,
	firstUnansweredIndex,
	isQuestionDone,
	isQuizComplete,
	isSessionExpiredError,
	itemNeedsCameraPractice,
	ladderStatusLabel,
	quizErrorMessage,
	REVIEW_LADDER_DAYS,
	quizAnswerMask,
	summarizeResultBuckets,
} from "./(app)/app/tu-dien/on-tap/review-quiz-model.ts";
import { ApiError } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";
import {
	assessRecallAnswer,
	checkRecallAnswer,
	fetchDueTopics,
	fetchReviewQuiz,
	fetchTopicReviewSummary,
	requestRecallHint,
	saveReviewQuizAnswers,
	startTopicReviewQuiz,
	submitReviewQuiz,
	type SessionRequest,
} from "../lib/review-quiz-api.ts";

const topicId = "1123456789abcdef01234567";
const quizId = "2123456789abcdef01234567";
const entryA = "000000000000000000000001";
const entryB = "000000000000000000000002";
const shaA = "a".repeat(64);
const shaB = "b".repeat(64);

function makeChoiceQuizRaw(answers: string[] = ["", ""]) {
	return {
		_id: quizId,
		topicId,
		status: "DRAFT",
		kind: "VIDEO_CHOICE",
		answers,
		questions: [
			{
				entryId: entryA,
				prompt: "Ký hiệu trong video hoặc chuỗi ảnh có nghĩa là gì?",
				videoUrl: `/sign-media/${shaA}.mp4`,
				thumbnailUrl: `/sign-media/${shaA}-3.jpg`,
				imageUrls: [`/sign-media/${shaA}-1.jpg`, `/sign-media/${shaA}-3.jpg`],
				answerMasked: true,
				options: [
					{ value: "opt-1", label: "Xin chào", answerMasked: true },
					{ value: "opt-2", label: "Cảm ơn", answerMasked: false },
					{ value: "opt-3", label: "Xin lỗi", answerMasked: true },
					{ value: "opt-4", label: "Tạm biệt", answerMasked: true },
				],
			},
			{
				entryId: entryB,
				prompt: "Ký hiệu trong video hoặc chuỗi ảnh có nghĩa là gì?",
				videoUrl: `/sign-media/${shaB}.mp4`,
				thumbnailUrl: `/sign-media/${shaB}-3.jpg`,
				imageUrls: [],
				answerMasked: false,
				options: [
					{ value: "opt-5", label: "Cảm ơn", answerMasked: false },
					{ value: "opt-6", label: "Xin chào", answerMasked: true },
					{ value: "opt-7", label: "Xin lỗi", answerMasked: true },
					{ value: "opt-8", label: "Tạm biệt", answerMasked: true },
				],
			},
		],
		result: null,
		libraryChanged: false,
		grading: false,
		createdAt: "2026-11-28T00:00:00.000Z",
	};
}

test("decodes due overview and topic source lookup safely", () => {
	const overview = decodeDueOverview({
		items: [
			{ topic: { _id: topicId, name: "Giao tiếp" }, summary: { total: 20, learning: 5, remembered: 10, review: 5 } },
		],
		summary: { total: 20, learning: 5, remembered: 10, review: 5 },
		pagination: { page: 1, pages: 1, total: 1 },
	});
	assert.ok(overview);
	assert.equal(overview.summary.review, 5);
	assert.equal(overview.items[0].name, "Giao tiếp");
	assert.equal(overview.items[0].review, 5);
	assert.equal(decodeDueOverview({ items: [{ bad: true }] }), undefined);

	const topicSummary = decodeTopicReviewSummary({
		topic: { _id: topicId, name: "Giao tiếp" },
		summary: { review: 3 },
	});
	assert.deepEqual(topicSummary, {
		reviewCount: 3,
		topicName: "Giao tiếp",
	});
});

test("decodes VIDEO_CHOICE quiz, tracks completion, and blocks invalid option values", () => {
	const draft = decodeReviewQuiz(makeChoiceQuizRaw(["opt-1", ""]));
	assert.ok(draft);
	assert.equal(draft.id, quizId);
	assert.equal(isQuestionDone(draft, 0), true);
	assert.equal(isQuestionDone(draft, 1), false);
	assert.equal(countAnsweredQuestions(draft), 1);
	assert.equal(firstUnansweredIndex(draft), 1);
	assert.equal(isQuizComplete(draft), false);

	const complete = decodeReviewQuiz(makeChoiceQuizRaw(["opt-1", "opt-5"]));
	assert.ok(complete);
	assert.equal(isQuizComplete(complete), true);
	assert.equal(countAnsweredQuestions(complete), 2);

	const forged = decodeReviewQuiz(makeChoiceQuizRaw(["not-a-valid-option", ""]));
	assert.ok(forged);
	assert.equal(isQuestionDone(forged, 0), false);
});

test("decodes VIDEO_RECALL quiz and requires self-assessment on CLOSE/DIFFERENT", () => {
	const recall = decodeReviewQuiz({
		_id: quizId,
		topicId,
		status: "DRAFT",
		kind: "VIDEO_RECALL",
		answers: ["xin chao", "chao"],
		questions: [
			{
				entryId: entryA,
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${shaA}.mp4`,
				thumbnailUrl: `/sign-media/${shaA}-3.jpg`,
				imageUrls: [],
				hint: "Gồm 2 tiếng, bắt đầu bằng chữ “x”.",
				response: {
					entryId: entryA,
					answer: "xin chao",
					usedHint: true,
					match: "EXACT",
					assessment: null,
					correctAnswer: "Xin chào",
					definition: "Lời chào thân thiện.",
					usageExample: "",
				},
			},
			{
				entryId: entryB,
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${shaB}.mp4`,
				thumbnailUrl: `/sign-media/${shaB}-3.jpg`,
				imageUrls: [],
				hint: null,
				response: {
					entryId: entryB,
					answer: "chao",
					usedHint: false,
					match: "CLOSE",
					assessment: null,
					correctAnswer: "Xin chào",
					definition: "Mẫu ký hiệu tham khảo cho “Xin chào”, theo nhãn trong dataset nguồn.",
					usageExample: "",
				},
			},
		],
		result: null,
		libraryChanged: false,
		grading: false,
		createdAt: "2026-11-28T00:00:00.000Z",
	});
	assert.ok(recall);
	assert.equal(isQuestionDone(recall, 0), true);
	assert.equal(isQuestionDone(recall, 1), false, "CLOSE without assessment is not complete");
	assert.equal(isQuizComplete(recall), false);
	const firstResponse = recall.questions[0].response;
	const secondResponse = recall.questions[1].response;
	assert.ok(firstResponse && secondResponse);
	assert.equal(cleanQuizDefinition(secondResponse.definition), "");
	assert.equal(cleanQuizDefinition(firstResponse.definition), "Lời chào thân thiện.");

	secondResponse.assessment = "SAME_MEANING";
	assert.equal(isQuestionDone(recall, 1), true);
	assert.equal(isQuizComplete(recall), true);
});

test("quiz decodes per-media mask kinds and covers both regions for a legacy boolean-only response", () => {
	const raw = makeChoiceQuizRaw();
	Object.assign(raw.questions[0], { answerMaskKind: "QIPEDC_TOP_RIGHT" });
	Object.assign(raw.questions[1], { answerMaskKind: null });
	Object.assign(raw.questions[0].options[0], {
		answerMaskKind: "VIESIGN_BOTTOM_RIGHT",
		videoUrl: `/sign-media/${shaA}.mp4`,
	});
	Object.assign(raw.questions[0].options[1], { answerMaskKind: null });
	const decoded = decodeReviewQuiz(raw);
	assert.ok(decoded);
	assert.deepEqual(decoded.questions.map(quizAnswerMask), ["QIPEDC_TOP_RIGHT", false]);
	const options = decoded.questions[0].options;
	assert.ok(options);
	assert.deepEqual(options.map(quizAnswerMask), ["VIESIGN_BOTTOM_RIGHT", false, true, true]);
	assert.equal(options[0].videoPath, `/sign-media/${shaA}.mp4`);

	const legacy = decodeReviewQuiz(makeChoiceQuizRaw());
	assert.ok(legacy);
	assert.deepEqual(legacy.questions.map(quizAnswerMask), [true, true]);
	assert.ok(legacy.questions.every((question) => question.options?.every((option) => quizAnswerMask(option) === true)));
});

test("classifies backend-graded results and formats 1/3/7/14/30 spaced repetition ladder", () => {
	assert.deepEqual(REVIEW_LADDER_DAYS, [1, 3, 7, 14, 30]);
	const solidItem = {
		entryId: entryA,
		word: "Xin chào",
		selectedAnswer: "Xin chào",
		correctAnswer: "Xin chào",
		definition: "Lời chào thân thiện.",
		usageExample: "",
		score: 10,
		feedback: "Bạn tự nhớ đúng nghĩa ký hiệu.",
		stage: "REMEMBERED" as const,
		applied: true,
		reviewStep: 2,
	};
	const assistedItem = {
		entryId: entryB,
		word: "Cảm ơn",
		selectedAnswer: "Cảm ơn",
		correctAnswer: "Cảm ơn",
		definition: "",
		usageExample: "",
		matchStatus: "EXACT" as const,
		usedHint: true,
		score: 0,
		feedback: "Từ đã dùng gợi ý được giữ ở Ôn tập.",
		stage: "REVIEW" as const,
		applied: true,
	};
	const wrongItem = {
		entryId: "000000000000000000000003",
		word: "Xin lỗi",
		selectedAnswer: "Tạm biệt",
		correctAnswer: "Xin lỗi",
		definition: "",
		usageExample: "",
		score: 0,
		feedback: "Chưa đúng.",
		stage: "REVIEW" as const,
		applied: true,
	};
	assert.equal(classifyResultItem(solidItem), "solid");
	assert.equal(classifyResultItem(assistedItem), "assisted");
	assert.equal(classifyResultItem(wrongItem), "review");
	assert.equal(ladderStatusLabel(solidItem), "Vững · Ôn lại sau 7 ngày");
	assert.match(ladderStatusLabel(assistedItem), /Có hỗ trợ/);
	assert.match(ladderStatusLabel(wrongItem), /Lùi bậc/);

	const buckets = summarizeResultBuckets({
		source: "video-choice",
		score: 3.3,
		total: 3,
		feedback: "",
		items: [solidItem, assistedItem, wrongItem],
	});
	assert.deepEqual(buckets, { solid: 1, assisted: 1, review: 1 });
});

test("maps backend quiz errors and session expiry to actionable messages", () => {
	assert.equal(isSessionExpiredError(new ApiError(401, "AUTH_TOKEN_EXPIRED")), true);
	assert.equal(isSessionExpiredError(new Error(sessionExpired)), true);
	assert.equal(quizErrorMessage(new ApiError(401, "AUTH_TOKEN_EXPIRED"), "fallback"), sessionExpired);
	assert.match(quizErrorMessage(new ApiError(409, "QUIZ_UPDATED"), "fallback"), /tự nhớ nghĩa/);
	assert.match(quizErrorMessage(new ApiError(409, "EMPTY_REVIEW"), "fallback"), /không còn từ/);
	assert.match(quizErrorMessage(new ApiError(429, "RATE_LIMIT"), "fallback"), /nhanh/);
	assert.match(quizErrorMessage(new ApiError(503, undefined), "fallback"), /Máy chủ/);
	assert.match(quizErrorMessage(new ApiError(409, "CAMERA_REQUIRED"), "fallback"), /camera/i);
	assert.equal(
		quizErrorMessage(new ApiError(409, "CUSTOM_CONFLICT", undefined, "Cần luyện camera trước."), "fallback"),
		"Cần luyện camera trước.",
	);
	assert.equal(
		quizErrorMessage(new ApiError(400, "UNKNOWN_CODE"), "fallback"),
		"fallback (Mã lỗi: UNKNOWN_CODE)",
	);
	assert.equal(quizErrorMessage(new Error("offline"), "fallback"), "fallback");
});

test("decodes cameraRequired result items and flags camera practice note when cameraRequired or not applied", () => {
	const raw = {
		...makeChoiceQuizRaw(["opt-1", "opt-5"]),
		status: "COMPLETED",
		result: {
			source: "video-choice",
			score: 5,
			total: 2,
			feedback: "",
			items: [
				{
					entryId: entryA,
					word: "Xin chào",
					selectedAnswer: "Xin chào",
					correctAnswer: "Xin chào",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REMEMBERED",
					applied: true,
				},
				{
					entryId: entryB,
					word: "Cảm ơn",
					selectedAnswer: "Cảm ơn",
					correctAnswer: "Cảm ơn",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REVIEW",
					applied: false,
					cameraRequired: true,
				},
			],
		},
	};
	const decoded = decodeReviewQuiz(raw);
	assert.ok(decoded?.result);
	assert.equal(decoded.result.items[0].cameraRequired, undefined);
	assert.equal(itemNeedsCameraPractice(decoded.result.items[0]), false);
	assert.equal(decoded.result.items[1].cameraRequired, true);
	assert.equal(itemNeedsCameraPractice(decoded.result.items[1]), true);
	assert.equal(itemNeedsCameraPractice({ ...decoded.result.items[0], applied: false }), true);
	assert.equal(
		cameraRecoveryHref(decoded, decoded.result.items[1], decoded.questions[1]),
		`/app/tu-dien/dang-hoc?topic=${topicId}&word=${entryB}&step=camera`,
	);
});

test("collection quiz without top-level topicId decodes per-item/question topicId and builds camera recovery links", () => {
	const topicAlpha = "a123456789abcdef01234567";
	const topicBeta = "b123456789abcdef01234567";
	const collectionId = "c123456789abcdef01234567";
	const entryC = "000000000000000000000003";
	const decoded = decodeReviewQuiz({
		_id: quizId,
		collectionId,
		collectionName: "Bộ ôn giao tiếp",
		status: "COMPLETED",
		kind: "VIDEO_RECALL",
		answers: ["xin chào", "cảm ơn", "tạm biệt"],
		questions: [
			{
				entryId: entryA,
				topicId: topicAlpha.toUpperCase(),
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${shaA}.mp4`,
				imageUrls: [],
				hint: null,
				response: null,
			},
			{
				entryId: entryB,
				topicId: topicBeta,
				studyPage: 2,
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${shaB}.mp4`,
				imageUrls: [],
				hint: null,
				response: null,
			},
			{
				entryId: entryC,
				prompt: "Ký hiệu này có nghĩa là gì?",
				videoUrl: `/sign-media/${shaA}.mp4`,
				imageUrls: [],
				hint: null,
				response: null,
			},
		],
		result: {
			source: "video-recall",
			score: 3.3,
			total: 3,
			feedback: "",
			items: [
				{
					entryId: entryA,
					topicId: topicAlpha,
					studyPage: 3,
					word: "Xin chào",
					selectedAnswer: "Xin chào",
					correctAnswer: "Xin chào",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REVIEW",
					applied: false,
					cameraRequired: true,
				},
				{
					entryId: entryB,
					word: "Cảm ơn",
					selectedAnswer: "Cảm ơn",
					correctAnswer: "Cảm ơn",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REVIEW",
					applied: false,
					cameraRequired: true,
				},
				{
					entryId: entryC,
					word: "Tạm biệt",
					selectedAnswer: "Tạm biệt",
					correctAnswer: "Tạm biệt",
					definition: "",
					usageExample: "",
					score: 10,
					feedback: "",
					stage: "REVIEW",
					applied: false,
					cameraRequired: true,
				},
			],
		},
		libraryChanged: false,
		grading: false,
		createdAt: "2026-12-01T00:00:00.000Z",
	});
	assert.ok(decoded?.result);
	assert.equal(decoded.topicId, undefined);
	assert.equal(decoded.collectionId, collectionId);
	assert.equal(decoded.result.items[0].topicId, topicAlpha);
	assert.equal(decoded.result.items[0].studyPage, 3);
	assert.equal(decoded.questions[0].topicId, topicAlpha);
	assert.equal(decoded.questions[1].topicId, topicBeta);
	assert.equal(decoded.questions[1].studyPage, 2);

	assert.equal(cameraRecoveryTopicId(decoded, decoded.result.items[0], decoded.questions[0]), topicAlpha);
	assert.equal(
		cameraRecoveryHref(decoded, decoded.result.items[0], decoded.questions[0]),
		`/app/tu-dien/dang-hoc?topic=${topicAlpha}&word=${entryA}&step=camera&page=3`,
	);
	// Falls back to question.topicId & question.studyPage when result item omits them
	assert.equal(
		cameraRecoveryHref(decoded, decoded.result.items[1], decoded.questions[1]),
		`/app/tu-dien/dang-hoc?topic=${topicBeta}&word=${entryB}&step=camera&page=2`,
	);
	// Omits link cleanly when neither item, question, nor quiz carries a topicId
	assert.equal(cameraRecoveryHref(decoded, decoded.result.items[2], decoded.questions[2]), undefined);
});

test("review-quiz-api calls exact backend endpoints and payloads", async () => {
	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest: SessionRequest = async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		const decoded = path.startsWith("/api/v1/learning/progress")
			? decode({
					items: [],
					summary: { total: 0, learning: 0, remembered: 0, review: 0 },
					pagination: { page: 1, pages: 1, total: 0 },
				})
			: path.startsWith(`/api/v1/learning/topics/${topicId}?`)
				? decode({
						topic: { _id: topicId, name: "Giao tiếp" },
						summary: { review: 4 },
					})
				: decode(makeChoiceQuizRaw(["opt-1", "opt-5"]));
		if (decoded === undefined) throw new Error("unexpected decode failure in test");
		return decoded;
	};

	await fetchDueTopics(mockRequest, 2);
	const topicSummary = await fetchTopicReviewSummary(mockRequest, topicId);
	assert.deepEqual(topicSummary, { reviewCount: 4, topicName: "Giao tiếp" });
	await startTopicReviewQuiz(mockRequest, topicId, "VIDEO_CHOICE");
	await fetchReviewQuiz(mockRequest, quizId);
	await saveReviewQuizAnswers(mockRequest, quizId, ["opt-1", "opt-5"]);
	await requestRecallHint(mockRequest, quizId, entryA);
	await checkRecallAnswer(mockRequest, quizId, entryA, "Xin chào", false);
	await assessRecallAnswer(mockRequest, quizId, entryA, "SAME_MEANING");
	await submitReviewQuiz(mockRequest, quizId);

	assert.deepEqual(calls, [
		{ path: "/api/v1/learning/progress?page=2&stage=REVIEW", method: undefined, body: undefined },
		{ path: `/api/v1/learning/topics/${topicId}?page=1&stage=REVIEW&inlineThumbs=0`, method: undefined, body: undefined },
		{ path: `/api/v1/learning/topics/${topicId}/quiz`, method: "POST", body: { format: "VIDEO_CHOICE" } },
		{ path: `/api/v1/learning/quizzes/${quizId}`, method: undefined, body: undefined },
		{ path: `/api/v1/learning/quizzes/${quizId}/answers`, method: "PATCH", body: { answers: ["opt-1", "opt-5"] } },
		{ path: `/api/v1/learning/quizzes/${quizId}/hint`, method: "POST", body: { entryId: entryA } },
		{ path: `/api/v1/learning/quizzes/${quizId}/check`, method: "POST", body: { entryId: entryA, answer: "Xin chào", skip: false } },
		{ path: `/api/v1/learning/quizzes/${quizId}/assessment`, method: "POST", body: { entryId: entryA, assessment: "SAME_MEANING" } },
		{ path: `/api/v1/learning/quizzes/${quizId}/submit`, method: "POST", body: {} },
	]);
});
