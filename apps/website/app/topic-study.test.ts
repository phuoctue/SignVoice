import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "../lib/app-session.ts";
import { sessionExpired } from "../lib/auth-rules.ts";
import {
	applyAnswerVerdict,
	buildPracticeQueue,
	classifyPracticeError,
	clearPracticeSessionId,
	completePracticeSession,
	decodePracticeAnswerVerdict,
	decodePracticeCompletion,
	decodePracticeSession,
	getPracticeSession,
	type PracticeSession,
	practiceSessionStorageKey,
	practiceVideoMask,
	readPracticeSessionId,
	type SessionRequest,
	startPracticeSession,
	submitPracticeAnswer,
	writePracticeSessionId,
} from "../lib/practice-session-api.ts";
import {
	decodeTopic,
	readStudyPosition,
	resolveResumeTarget,
	stageLabels,
	studyPositionKey,
	topicPageUrl,
	writeStudyPosition,
} from "./(app)/app/tu-dien/learn-data.ts";
import {
	ANSWER_MASK,
	computeVideoMaskRect,
	firstUnseenWord,
	isLessonUnlocked,
	isWordSeen,
	lessonCopy,
	needsAnswerMask,
	nextLessonButtonLabel,
	seenStorageKey,
	type StudyWord,
} from "./(app)/app/tu-dien/study-model.ts";

function word(
	id: string,
	stage: StudyWord["stage"] = "LEARNING",
	videoPath: string | undefined = `/sign-media/${id}.mp4`,
): StudyWord {
	return { id, stage, word: id, videoPath, definition: "", usageExample: "", categoryName: "Chủ đề", imagePaths: [] };
}

function createMemoryStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		},
		removeItem: (key: string) => {
			map.delete(key);
		},
	};
}

const HASH_A = "1".repeat(64);
const HASH_B = "2".repeat(64);
const HASH_C = "3".repeat(64);
const HASH_D = "4".repeat(64);
const SESSION_ID = "507f1f77bcf86cd799439011";
const TOPIC_ID = "1123456789abcdef01234567";
const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";
const Q3 = "33333333-3333-4333-8333-333333333333";
const O1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const O2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const O3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3";
const O4 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4";
const O5 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const O6 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const O7 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3";
const O8 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4";

function sampleSessionDto() {
	return {
		sessionId: SESSION_ID,
		status: "OPEN",
		page: 1,
		expiresAt: "2026-12-01T12:00:00.000Z",
		remaining: 2,
		questions: [
			{
				questionId: Q1,
				direction: "WORD_TO_VIDEO",
				prompt: { label: "Xin chào" },
				options: [
					{
						optionId: O1,
						videoUrl: `/sign-media/${HASH_A}.mp4`,
						posterUrl: `/sign-media/${HASH_A}-3.jpg`,
						answerMaskKind: "QIPEDC_TOP_RIGHT",
						answerMasked: true,
					},
					{
						optionId: O2,
						videoUrl: `/sign-media/${HASH_B}.mp4`,
						posterUrl: "",
						answerMaskKind: "VIESIGN_BOTTOM_RIGHT",
						answerMasked: true,
					},
					{
						optionId: O3,
						videoUrl: `/sign-media/${HASH_C}.mp4`,
						posterUrl: "",
						answerMaskKind: null,
						answerMasked: false,
					},
					{
						optionId: O4,
						videoUrl: `/sign-media/${HASH_D}.mp4`,
						posterUrl: "",
						answerMaskKind: null,
						answerMasked: true,
					},
				],
				attempts: 0,
				lastCorrect: null,
				solved: false,
				exhausted: false,
			},
			{
				questionId: Q2,
				direction: "VIDEO_TO_MEANING",
				prompt: {
					videoUrl: `/sign-media/${HASH_B}.mp4`,
					posterUrl: `/sign-media/${HASH_B}-3.jpg`,
					answerMaskKind: "QIPEDC_TOP_RIGHT",
					answerMasked: true,
				},
				options: [
					{ optionId: O5, label: "Cảm ơn" },
					{ optionId: O6, label: "Xin lỗi" },
					{ optionId: O7, label: "Tạm biệt" },
					{ optionId: O8, label: "Xin chào" },
				],
				attempts: 1,
				lastCorrect: false,
				solved: false,
				exhausted: false,
			},
		],
	};
}

test("QIPEDC mask is normalized and includes both known types and falls back for unknown sources", () => {
	assert.deepEqual(ANSWER_MASK, { x: 0.365, y: 0.055, w: 0.635, h: 0.082 });
	assert.equal(needsAnswerMask({ notes: "Nguồn: QIPEDC." }), true);
	assert.equal(needsAnswerMask({ notes: "Nguồn: Từ điển trong dataset do người vận hành cung cấp" }), true);
	assert.equal(needsAnswerMask({ notes: "Nguồn: namwu/ViSignLanguage" }), false);
	assert.equal(needsAnswerMask({ notes: "Nguồn: VieSign-10K" }), true);
	assert.equal(needsAnswerMask({ notes: "" }), true);
});

test("lesson copy exposes only real meaning, example, ordered frames and short source", () => {
	const copy = lessonCopy({
		...word("Xin chào"),
		definition: "Lời chào khi gặp nhau.",
		usageExample: "Chào bạn!",
		imagePaths: ["-1.jpg", "-2.jpg", "-3.jpg", "-4.jpg", "-5.jpg", "-6.jpg"],
		notes: "Nguồn: QIPEDC. SHA256 gốc: 12345678901234567890123456789012",
	});
	assert.deepEqual(copy, {
		meaning: "Lời chào khi gặp nhau.",
		example: "Chào bạn!",
		frames: ["-1.jpg", "-2.jpg", "-3.jpg", "-4.jpg", "-5.jpg"],
		source: "Nguồn: QIPEDC",
	});
	const empty = lessonCopy(word("empty"));
	assert.equal("meaning" in empty, false);
	assert.equal("example" in empty, false);
	assert.equal("source" in empty, false);
	assert.deepEqual(empty.frames, []);
	assert.equal(
		lessonCopy({ ...word("draft"), definition: "Mẫu ký hiệu tham khảo cho “draft”, theo nhãn trong dataset nguồn." }).meaning,
		undefined,
	);
});

test("seen-based progression unlocks next lesson without promoting stage to REMEMBERED", () => {
	const words = [word("a"), word("b"), word("c", "REMEMBERED"), word("d", "REVIEW")];
	const seen = new Set<string>();
	assert.equal(isWordSeen(words[0], seen), false);
	assert.equal(isWordSeen(words[2], seen), true);
	assert.equal(isWordSeen(words[3], seen), true);
	assert.equal(isLessonUnlocked(words, 0, seen), true);
	assert.equal(isLessonUnlocked(words, 1, seen), false);
	assert.equal(isLessonUnlocked(words, 2, seen), true);
	assert.equal(isLessonUnlocked(words, 3, seen), true);
	assert.equal(firstUnseenWord(words, seen), "a");
	seen.add("a");
	assert.equal(isLessonUnlocked(words, 1, seen), true);
	assert.equal(firstUnseenWord(words, seen), "b");
	assert.equal(seenStorageKey("user1", "topic1"), "signvoice.study.seen.v1:user1:topic1");
	assert.equal(seenStorageKey(null, "topic1"), "signvoice.study.seen.v1:anon:topic1");
});

test("lesson button label matches the exact next step", () => {
	assert.equal(nextLessonButtonLabel({ isLastOnPage: false, hasPractice: true, hasNextPage: true }), "Bài tiếp theo");
	assert.equal(nextLessonButtonLabel({ isLastOnPage: true, hasPractice: true, hasNextPage: true }), "Sang trang kế");
	assert.equal(nextLessonButtonLabel({ isLastOnPage: true, hasPractice: false, hasNextPage: true }), "Sang trang kế");
	assert.equal(nextLessonButtonLabel({ isLastOnPage: true, hasPractice: false, hasNextPage: false }), "Hoàn thành");
});

test("learn-data uses Cần ôn for REVIEW, requests inlineThumbs=0, and decodes resumePage", () => {
	assert.equal(stageLabels.REVIEW, "Cần ôn");
	assert.equal(topicPageUrl(TOPIC_ID, 2), `/api/v1/learning/topics/${TOPIC_ID}?page=2&stage=ALL&inlineThumbs=0`);
	const decoded = decodeTopic({
		topic: { _id: TOPIC_ID, name: "Chủ đề", learnerCount: 3 },
		enrolled: true,
		summary: { total: 12, learning: 2, remembered: 10, review: 0 },
		items: [],
		pagination: { page: 1, pages: 2, total: 12 },
		resumePage: 2,
	});
	assert.equal(decoded?.resumePage, 2);
	const doneTopic = decodeTopic({
		topic: { _id: TOPIC_ID, name: "Chủ đề", learnerCount: 3 },
		enrolled: true,
		summary: { total: 10, learning: 0, remembered: 10, review: 0 },
		items: [],
		pagination: { page: 1, pages: 1, total: 10 },
		resumePage: null,
	});
	assert.equal(doneTopic?.resumePage, null);
});

test("computeVideoMaskRect tracks real rendered video frame across letterbox and pillarbox ratios", () => {
	assert.deepEqual(
		computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 180 }, { width: 1280, height: 720 }, ANSWER_MASK, "contain"),
		{ left: 116, top: 9, width: 204, height: 16 },
	);
	assert.deepEqual(
		computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 240 }, { width: 1280, height: 720 }, ANSWER_MASK, "contain"),
		{ left: 116, top: 39, width: 204, height: 16 },
	);
	assert.deepEqual(
		computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 180 }, { width: 800, height: 600 }, ANSWER_MASK, "contain"),
		{ left: 127, top: 9, width: 153, height: 16 },
	);
	const portrait = computeVideoMaskRect({ left: 0, top: 0, width: 320, height: 180 }, { width: 720, height: 1280 }, ANSWER_MASK, "contain");
	assert.deepEqual(portrait, { left: 146, top: 9, width: 65, height: 16 });
});

test("study position storage validates account/corruption and resolves resume target", () => {
	const storage = createMemoryStorage();
	const key = studyPositionKey("user-a", "topic-1");
	assert.equal(key, "signvoice.study.position.v1:user-a:topic-1");

	writeStudyPosition(key, { accountId: "user-a", page: 2, wordId: "w12" }, storage);
	assert.deepEqual(readStudyPosition(key, "user-a", storage), { accountId: "user-a", page: 2, wordId: "w12" });
	assert.equal(readStudyPosition(key, "user-b", storage), undefined, "rejects another account");

	storage.setItem(key, "{not-valid-json");
	assert.equal(readStudyPosition(key, "user-a", storage), undefined, "ignores corrupted JSON");

	storage.setItem(key, JSON.stringify({ accountId: "user-a", page: 0, wordId: "w12" }));
	assert.equal(readStudyPosition(key, "user-a", storage), undefined, "rejects non-positive page");

	const page2Items = [word("w11"), word("w12"), word("w13")];
	const seenW11 = new Set(["w11"]);
	assert.deepEqual(
		resolveResumeTarget({
			items: page2Items,
			page: 2,
			pages: 3,
			resumePage: 1,
			savedPosition: { accountId: "user-a", page: 2, wordId: "w12" },
			seenIds: seenW11,
		}),
		{ action: "select", wordId: "w12" },
	);
	assert.deepEqual(
		resolveResumeTarget({
			items: page2Items,
			page: 2,
			pages: 3,
			resumePage: 1,
			savedPosition: { accountId: "user-a", page: 2, wordId: "w13" },
			seenIds: seenW11,
		}),
		{ action: "redirect", page: 1 },
	);
	assert.deepEqual(
		resolveResumeTarget({
			items: [word("w1")],
			page: 1,
			pages: 3,
			resumePage: 3,
			savedPosition: undefined,
			seenIds: new Set(),
		}),
		{ action: "redirect", page: 3 },
	);
});

test("decodePracticeSession validates server DTO strictly and maps video masks", () => {
	const session = decodePracticeSession(sampleSessionDto());
	assert.ok(session);
	assert.equal(session.sessionId, SESSION_ID);
	assert.equal(session.status, "OPEN");
	assert.equal(session.questions.length, 2);
	assert.equal(session.questions[0].direction, "WORD_TO_VIDEO");
	assert.equal(session.questions[1].direction, "VIDEO_TO_MEANING");

	if (session.questions[0].direction === "WORD_TO_VIDEO") {
		assert.equal(practiceVideoMask(session.questions[0].options[0]), "QIPEDC_TOP_RIGHT");
		assert.equal(practiceVideoMask(session.questions[0].options[1]), "VIESIGN_BOTTOM_RIGHT");
		assert.equal(practiceVideoMask(session.questions[0].options[2]), false);
		assert.equal(practiceVideoMask(session.questions[0].options[3]), true, "null kind + answerMasked true masks both regions");
	}

	// Rejects malformed / unsafe payloads
	assert.equal(decodePracticeSession({ ...sampleSessionDto(), sessionId: "not-object-id" }), undefined);
	assert.equal(decodePracticeSession({ ...sampleSessionDto(), status: "EXPIRED" }), undefined);
	const badOptions = sampleSessionDto();
	badOptions.questions[0].options.pop();
	assert.equal(decodePracticeSession(badOptions), undefined, "requires exactly 4 options");

	const unsafeVideo = sampleSessionDto();
	(unsafeVideo.questions[0].options[0] as { videoUrl: string }).videoUrl = "https://evil.example/a.mp4";
	assert.equal(decodePracticeSession(unsafeVideo), undefined, "rejects unmanaged videoUrl");

	const mismatchedCorrect = sampleSessionDto();
	(mismatchedCorrect.questions[0] as Record<string, unknown>).correctOptionId = O5;
	assert.equal(decodePracticeSession(mismatchedCorrect), undefined, "correctOptionId must belong to question options");

	const overAttempts = sampleSessionDto();
	overAttempts.questions[0].attempts = 6;
	assert.equal(decodePracticeSession(overAttempts), undefined, "rejects attempts > 5");
});

test("decodePracticeAnswerVerdict and decodePracticeCompletion enforce contract invariants", () => {
	assert.deepEqual(
		decodePracticeAnswerVerdict({ correct: false, attempts: 1, requeue: true, remaining: 5 }),
		{ correct: false, attempts: 1, requeue: true, remaining: 5 },
	);
	assert.deepEqual(
		decodePracticeAnswerVerdict({ correct: true, attempts: 2, requeue: false, remaining: 4, correctOptionId: O1 }),
		{ correct: true, attempts: 2, requeue: false, remaining: 4, correctOptionId: O1 },
	);
	assert.equal(decodePracticeAnswerVerdict({ correct: true, attempts: 0, requeue: false, remaining: 4 }), undefined);
	assert.equal(decodePracticeAnswerVerdict({ correct: false, attempts: 6, requeue: false, remaining: 4 }), undefined);
	assert.equal(
		decodePracticeAnswerVerdict({ correct: true, attempts: 1, requeue: false, remaining: 4, correctOptionId: "bad" }),
		undefined,
	);

	const completion = decodePracticeCompletion({
		summary: { score: 8, total: 10 },
		updated: [
			{
				entryId: "000000000000000000000001",
				stage: "REMEMBERED",
				nextReviewAt: "2026-12-03T00:00:00.000Z",
				promoted: true,
			},
			{
				entryId: "000000000000000000000002",
				stage: "LEARNING",
				nextReviewAt: null,
				promoted: false,
			},
		],
	});
	assert.ok(completion);
	assert.deepEqual(completion.summary, { score: 8, total: 10 });
	assert.equal(completion.updated.length, 2);

	assert.equal(decodePracticeCompletion({ summary: { score: 11, total: 10 }, updated: [] }), undefined);
	assert.equal(
		decodePracticeCompletion({
			summary: { score: 1, total: 1 },
			updated: [{ entryId: "bad", stage: "REMEMBERED", nextReviewAt: null, promoted: true }],
		}),
		undefined,
	);
});

test("buildPracticeQueue orders untouched before retried and applyAnswerVerdict tracks solved/exhausted", () => {
	const base = decodePracticeSession(sampleSessionDto()) as PracticeSession;
	const q3 = {
		...base.questions[0],
		questionId: Q3,
		attempts: 0,
		solved: true,
		correctOptionId: O1,
	};
	const session: PracticeSession = {
		...base,
		questions: [base.questions[1], q3, base.questions[0]],
	};

	// Q1 (attempts=0) comes before Q2 (attempts=1), Q3 (solved) excluded
	assert.deepEqual(buildPracticeQueue(session.questions), [Q1, Q2]);
	// Prior order is preserved during resync
	assert.deepEqual(buildPracticeQueue(session.questions, [Q2, Q1]), [Q2, Q1]);

	const afterWrong5 = applyAnswerVerdict(session, Q2, {
		correct: false,
		attempts: 5,
		requeue: false,
		remaining: 2,
		correctOptionId: O5,
	});
	const updatedQ2 = afterWrong5.questions.find((q) => q.questionId === Q2);
	assert.equal(updatedQ2?.exhausted, true);
	assert.equal(updatedQ2?.solved, false);
	assert.equal(updatedQ2?.correctOptionId, O5);
	assert.deepEqual(buildPracticeQueue(afterWrong5.questions), [Q1]);

	const afterSolved = applyAnswerVerdict(afterWrong5, Q1, {
		correct: true,
		attempts: 1,
		requeue: false,
		remaining: 1,
		correctOptionId: O1,
	});
	assert.equal(afterSolved.remaining, 1);
	assert.deepEqual(buildPracticeQueue(afterSolved.questions), []);
});

test("classifyPracticeError maps backend error codes and network failures to clear recovery states", () => {
	assert.equal(classifyPracticeError(new ApiError(409, "PRACTICE_UNAVAILABLE")).kind, "unavailable");
	assert.equal(classifyPracticeError(new ApiError(410, "PRACTICE_SESSION_EXPIRED")).kind, "expired");
	assert.equal(classifyPracticeError(new ApiError(409, "PRACTICE_SESSION_COMPLETED")).kind, "completed");
	assert.equal(classifyPracticeError(new ApiError(409, "PRACTICE_ATTEMPT_CONFLICT")).kind, "conflict");
	assert.equal(classifyPracticeError(new ApiError(409, "PRACTICE_INCOMPLETE")).kind, "incomplete");
	assert.equal(classifyPracticeError(new ApiError(409, "NOT_ENROLLED")).kind, "not_enrolled");
	assert.equal(classifyPracticeError(new ApiError(404, "PRACTICE_SESSION_NOT_FOUND")).kind, "not_found");
	const rateLimited = classifyPracticeError(new ApiError(429, "TOO_MANY_REQUESTS"));
	assert.equal(rateLimited.kind, "rate_limited");
	assert.equal(rateLimited.retryable, true);
	const guest = classifyPracticeError(new ApiError(403, "GUEST_TRIAL_EXPIRED"));
	assert.equal(guest.kind, "guest_expired");
	assert.equal(guest.retryable, false);
	assert.equal(classifyPracticeError(new Error(sessionExpired)).kind, "auth_expired");
	const network = classifyPracticeError(new TypeError("Failed to fetch"));
	assert.equal(network.kind, "network");
	assert.equal(network.retryable, true);
});

test("practice-session-api calls the 4 backend routes with strict bodies", async () => {
	const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
	const mockRequest: SessionRequest = (async (path, decode, options) => {
		calls.push({ path, method: options?.method, body: options?.body });
		if (path.endsWith("/practice-sessions") || path.endsWith(`/practice-sessions/${SESSION_ID}`)) {
			const decoded = decode(sampleSessionDto());
			assert.ok(decoded);
			return decoded;
		}
		if (path.endsWith("/answers")) {
			const decoded = decode({ correct: true, attempts: 1, requeue: false, remaining: 1, correctOptionId: O1 });
			assert.ok(decoded);
			return decoded;
		}
		const decoded = decode({ summary: { score: 2, total: 2 }, updated: [] });
		assert.ok(decoded);
		return decoded;
	}) as SessionRequest;

	await startPracticeSession(mockRequest, TOPIC_ID, { page: 2, review: true, seedSalt: "salt-1" });
	await getPracticeSession(mockRequest, SESSION_ID);
	await submitPracticeAnswer(mockRequest, SESSION_ID, { questionId: Q1, optionId: O1, attempt: 1 });
	await completePracticeSession(mockRequest, SESSION_ID);
	await completePracticeSession(mockRequest, SESSION_ID, { skipRemaining: true });

	assert.deepEqual(calls, [
		{
			path: `/api/v1/learning/topics/${TOPIC_ID}/practice-sessions`,
			method: "POST",
			body: { page: 2, review: true, seedSalt: "salt-1" },
		},
		{
			path: `/api/v1/learning/practice-sessions/${SESSION_ID}`,
			method: undefined,
			body: undefined,
		},
		{
			path: `/api/v1/learning/practice-sessions/${SESSION_ID}/answers`,
			method: "POST",
			body: { questionId: Q1, optionId: O1, attempt: 1 },
		},
		{
			path: `/api/v1/learning/practice-sessions/${SESSION_ID}/complete`,
			method: "POST",
			body: {},
		},
		{
			path: `/api/v1/learning/practice-sessions/${SESSION_ID}/complete`,
			method: "POST",
			body: { skipRemaining: true },
		},
	]);
});

test("practice sessionId storage scopes by account/topic/page and rejects invalid values", () => {
	const storage = createMemoryStorage();
	const key = practiceSessionStorageKey("u1", TOPIC_ID, 1);
	writePracticeSessionId(key, { accountId: "u1", topicId: TOPIC_ID, page: 1, sessionId: SESSION_ID }, storage);

	assert.equal(readPracticeSessionId(key, { accountId: "u1", topicId: TOPIC_ID, page: 1 }, storage), SESSION_ID);
	assert.equal(readPracticeSessionId(key, { accountId: "u2", topicId: TOPIC_ID, page: 1 }, storage), undefined);
	assert.equal(readPracticeSessionId(key, { accountId: "u1", topicId: TOPIC_ID, page: 2 }, storage), undefined);

	storage.setItem(key, "{bad-json");
	assert.equal(readPracticeSessionId(key, { accountId: "u1", topicId: TOPIC_ID, page: 1 }, storage), undefined);

	clearPracticeSessionId(key, storage);
	assert.equal(storage.getItem(key), null);
});

test("V102 retains the topic page size for lesson numbering", () => {
  const data = decodeTopic({topic: {_id: "1123456789abcdef01234567", name: "13 words"}, items: [], pagination: {page: 1, pageSize: 20, total: 13, pages: 1}});
  assert.equal(data?.pageSize, 20);
});
