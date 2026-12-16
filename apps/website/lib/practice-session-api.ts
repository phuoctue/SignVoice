import { decodeSignTemplate, type SignTemplateRef } from "./camera-practice-api.ts";
import { managedMedia, picture } from "@signvoice/api-client/featured";
import { isObjectId, videoMediaPattern } from "../app/(app)/app/tu-dien/library.ts";
import { ApiError, type createAppSession } from "./app-session.ts";
import { sessionExpired } from "./auth-rules.ts";
import { record } from "./auth-session.ts";
import type { AnswerMask, AnswerMaskKind } from "./learning-text.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];
export type PracticeDirection = "WORD_TO_VIDEO" | "VIDEO_TO_MEANING";

export type PracticeTextPrompt = {
	label: string;
};

export type PracticeVideoMedia = {
	videoUrl: string;
	posterUrl: string;
	answerMaskKind: AnswerMaskKind | null;
	answerMasked: boolean;
};

export type PracticeVideoOption = PracticeVideoMedia & {
	optionId: string;
};

export type PracticeTextOption = {
	optionId: string;
	label: string;
};

type PracticeQuestionBase = {
	questionId: string;
	attempts: number;
	lastCorrect: boolean | null;
	solved: boolean;
	exhausted: boolean;
	correctOptionId?: string;
};

export type WordToVideoQuestion = PracticeQuestionBase & {
	direction: "WORD_TO_VIDEO";
	prompt: PracticeTextPrompt;
	options: PracticeVideoOption[];
};

export type VideoToMeaningQuestion = PracticeQuestionBase & {
	direction: "VIDEO_TO_MEANING";
	prompt: PracticeVideoMedia;
	options: PracticeTextOption[];
};

export type CameraSessionQuestion = PracticeQuestionBase & {
  type: "camera"; direction: "CAMERA"; locked?: false; entryId: string; required: boolean; cameraExempt?: boolean;
  prompt: PracticeTextPrompt; sample?: PracticeVideoMedia; signTemplate: SignTemplateRef | null; options: [];
};
export type LockedCameraSessionQuestion = PracticeQuestionBase & {
  type: "camera"; direction: "CAMERA"; locked: true; options: [];
  entryId?: never; required?: never; prompt?: never; sample?: never; signTemplate?: never;
};
export type PracticeSessionQuestion = WordToVideoQuestion | VideoToMeaningQuestion | CameraSessionQuestion | LockedCameraSessionQuestion;

export type PracticeSession = {
  cameraRequired?: boolean;
	sessionId: string;
	status: "OPEN" | "COMPLETED";
	page: number;
	expiresAt: string;
	remaining: number;
	questions: PracticeSessionQuestion[];
};

export type PracticeAnswerPayload = {
	questionId: string;
	optionId: string;
	attempt: number;
	assignmentId?: string;
};

export type PracticeAnswerVerdict = {
	correct: boolean;
	attempts: number;
	requeue: boolean;
	remaining: number;
	correctOptionId?: string;
};

export type PracticeUpdatedWord = {
	entryId: string;
	stage: "LEARNING" | "REMEMBERED" | "REVIEW";
	nextReviewAt: string | null;
	promoted: boolean;
};

export type PracticeCompletionResult = {
	summary: {
		score: number;
		total: number;
	};
	updated: PracticeUpdatedWord[];
};

export type PracticeErrorKind =
	| "unavailable"
	| "expired"
	| "completed"
	| "conflict"
	| "incomplete"
	| "not_found"
	| "not_enrolled"
	| "rate_limited"
	| "guest_expired"
	| "auth_expired"
	| "network";

export type PracticeErrorInfo = {
	kind: PracticeErrorKind;
	message: string;
	retryable: boolean;
	status?: number;
	code?: string;
};

export const MAX_PRACTICE_ATTEMPTS = 5;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
	return typeof value === "string" && UUID_PATTERN.test(value);
}

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isIsoDate(value: unknown): value is string {
	return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
}

function decodeMaskKind(value: unknown): AnswerMaskKind | null | undefined {
	if (value === "QIPEDC_TOP_RIGHT" || value === "VIESIGN_BOTTOM_RIGHT" || value === null) return value;
	return undefined;
}

function decodeVideoMedia(value: unknown): PracticeVideoMedia | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	const videoUrl = managedMedia(raw.videoUrl, videoMediaPattern);
	if (!videoUrl) return undefined;
	if (typeof raw.posterUrl !== "string") return undefined;
	const posterUrl = raw.posterUrl.length > 0 ? (managedMedia(raw.posterUrl, picture) ?? "") : "";
	const answerMaskKind = decodeMaskKind(raw.answerMaskKind);
	if (answerMaskKind === undefined || typeof raw.answerMasked !== "boolean") return undefined;
	return { videoUrl, posterUrl, answerMaskKind, answerMasked: raw.answerMasked };
}

function decodeTextLabel(value: unknown): string | undefined {
	return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

function decodeSessionQuestion(value: unknown): PracticeSessionQuestion | undefined {
	const raw = record(value);
	if (!raw || !isUuid(raw.questionId)) return undefined;
	if (raw.direction === "CAMERA") {
    if (raw.locked === true) {
      if (raw.type !== "camera" || Object.keys(raw).some(key => !["questionId", "type", "direction", "locked"].includes(key))) return undefined;
      return { questionId: raw.questionId, type: "camera", direction: "CAMERA", locked: true,
        options: [], attempts: 0, lastCorrect: null, solved: false, exhausted: false };
    }
    const prompt = record(raw.prompt);
    if (raw.type !== "camera" || !isObjectId(raw.entryId) || typeof raw.required !== "boolean" ||
      !decodeTextLabel(prompt?.label) || !isNonNegativeInt(raw.attempts) ||
      (raw.lastCorrect !== null && typeof raw.lastCorrect !== "boolean") ||
      typeof raw.solved !== "boolean" || raw.exhausted !== false ||
      !Array.isArray(raw.options) || raw.options.length !== 0) return undefined;
    const signTemplate = raw.signTemplate === null ? null : decodeSignTemplate(raw.signTemplate);
    if (raw.signTemplate !== null && !signTemplate) return undefined;
    return { questionId: raw.questionId, type: "camera", direction: "CAMERA", locked: false, entryId: raw.entryId,
      sample: decodeVideoMedia(raw.sample), required: raw.required, cameraExempt: raw.cameraExempt === true, prompt: { label: prompt!.label as string }, signTemplate,
      options: [], attempts: raw.attempts, lastCorrect: raw.lastCorrect, solved: raw.solved, exhausted: false };
  }
	if (raw.direction !== "WORD_TO_VIDEO" && raw.direction !== "VIDEO_TO_MEANING") return undefined;
	if (!isNonNegativeInt(raw.attempts) || raw.attempts > MAX_PRACTICE_ATTEMPTS) return undefined;
	if (raw.lastCorrect !== null && typeof raw.lastCorrect !== "boolean") return undefined;
	if (typeof raw.solved !== "boolean" || typeof raw.exhausted !== "boolean") return undefined;
	if (!Array.isArray(raw.options) || raw.options.length !== 4) return undefined;

	const seenOptions = new Set<string>();
	let correctOptionId: string | undefined;
	if (raw.correctOptionId !== undefined) {
		if (!isUuid(raw.correctOptionId)) return undefined;
		correctOptionId = raw.correctOptionId;
	}

	const base: PracticeQuestionBase = {
		questionId: raw.questionId,
		attempts: raw.attempts,
		lastCorrect: raw.lastCorrect,
		solved: raw.solved,
		exhausted: raw.exhausted,
		...(correctOptionId ? { correctOptionId } : {}),
	};

	if (raw.direction === "WORD_TO_VIDEO") {
		const prompt = record(raw.prompt);
		const label = decodeTextLabel(prompt?.label);
		if (!label) return undefined;
		const options: PracticeVideoOption[] = [];
		for (const rawOption of raw.options) {
			const option = record(rawOption);
			if (!option || !isUuid(option.optionId) || seenOptions.has(option.optionId)) return undefined;
			const media = decodeVideoMedia(option);
			if (!media) return undefined;
			seenOptions.add(option.optionId);
			options.push({ optionId: option.optionId, ...media });
		}
		if (correctOptionId && !seenOptions.has(correctOptionId)) return undefined;
		return { ...base, direction: "WORD_TO_VIDEO", prompt: { label }, options };
	}

	const promptMedia = decodeVideoMedia(raw.prompt);
	if (!promptMedia) return undefined;
	const options: PracticeTextOption[] = [];
	for (const rawOption of raw.options) {
		const option = record(rawOption);
		const label = decodeTextLabel(option?.label);
		if (!option || !isUuid(option.optionId) || !label || seenOptions.has(option.optionId)) return undefined;
		seenOptions.add(option.optionId);
		options.push({ optionId: option.optionId, label });
	}
	if (correctOptionId && !seenOptions.has(correctOptionId)) return undefined;
	return { ...base, direction: "VIDEO_TO_MEANING", prompt: promptMedia, options };
}

export function decodePracticeSession(value: unknown): PracticeSession | undefined {
	const data = record(value);
	if (!data || !isObjectId(data.sessionId)) return undefined;
  if (data.cameraRequired !== undefined && typeof data.cameraRequired !== "boolean") return undefined;
	if (data.status !== "OPEN" && data.status !== "COMPLETED") return undefined;
	if (!isNonNegativeInt(data.page) || data.page < 1 || data.page > 10_000) return undefined;
	if (!isIsoDate(data.expiresAt) || !isNonNegativeInt(data.remaining)) return undefined;
	if (!Array.isArray(data.questions) || data.questions.length < 1) return undefined;

	const questions: PracticeSessionQuestion[] = [];
	const seenQuestions = new Set<string>();
	for (const rawQuestion of data.questions) {
		const decoded = decodeSessionQuestion(rawQuestion);
		if (!decoded || seenQuestions.has(decoded.questionId)) return undefined;
		seenQuestions.add(decoded.questionId);
		questions.push(decoded);
	}
	return {
		cameraRequired: typeof data.cameraRequired === "boolean" ? data.cameraRequired : questions.some(q => q.direction === "CAMERA" && !q.locked && q.required),
		sessionId: data.sessionId.toLowerCase(),
		status: data.status,
		page: data.page,
		expiresAt: data.expiresAt,
		remaining: data.remaining,
		questions,
	};
}

export function decodePracticeAnswerVerdict(value: unknown, camera = false): PracticeAnswerVerdict | undefined {
	const data = record(value);
	if (!data || typeof data.correct !== "boolean" || typeof data.requeue !== "boolean") return undefined;
	if (!isNonNegativeInt(data.attempts) || data.attempts < 1 || (!camera && data.attempts > MAX_PRACTICE_ATTEMPTS)) return undefined;
	if (!isNonNegativeInt(data.remaining)) return undefined;
	if (data.correctOptionId !== undefined && !isUuid(data.correctOptionId)) return undefined;
	return {
		correct: data.correct,
		attempts: data.attempts,
		requeue: data.requeue,
		remaining: data.remaining,
		...(typeof data.correctOptionId === "string" ? { correctOptionId: data.correctOptionId } : {}),
	};
}

export function decodePracticeCompletion(value: unknown): PracticeCompletionResult | undefined {
	const data = record(value);
	const summary = record(data?.summary);
	if (!data || !summary || !Array.isArray(data.updated)) return undefined;
	if (!isNonNegativeInt(summary.score) || !isNonNegativeInt(summary.total) || summary.score > summary.total) {
		return undefined;
	}
	const updated: PracticeUpdatedWord[] = [];
	for (const rawRow of data.updated) {
		const row = record(rawRow);
		if (!row || !isObjectId(row.entryId)) return undefined;
		if (row.stage !== "LEARNING" && row.stage !== "REMEMBERED" && row.stage !== "REVIEW") return undefined;
		if (row.nextReviewAt !== null && !isIsoDate(row.nextReviewAt)) return undefined;
		if (typeof row.promoted !== "boolean") return undefined;
		updated.push({
			entryId: row.entryId.toLowerCase(),
			stage: row.stage,
			nextReviewAt: row.nextReviewAt,
			promoted: row.promoted,
		});
	}
	return { summary: { score: summary.score, total: summary.total }, updated };
}

/** Maps server answerMaskKind + answerMasked to SignVideo's AnswerMask prop (null + true masks both regions). */
export function practiceVideoMask(media: Pick<PracticeVideoMedia, "answerMaskKind" | "answerMasked">): AnswerMask {
	if (media.answerMaskKind === "QIPEDC_TOP_RIGHT" || media.answerMaskKind === "VIESIGN_BOTTOM_RIGHT") {
		return media.answerMaskKind;
	}
	return media.answerMasked;
}

/** Rebuilds the active question queue from server state: untouched first, previously missed at the end. */
export function buildPracticeQueue(
	questions: readonly PracticeSessionQuestion[],
	priorOrder?: readonly string[],
): string[] {
	const activeById = new Map<string, PracticeSessionQuestion>();
	for (const q of questions) {
		if (!q.solved && !q.exhausted && !(q.direction === "CAMERA" && q.locked)) activeById.set(q.questionId, q);
	}
	const ordered: string[] = [];
	const placed = new Set<string>();
	if (priorOrder) {
		for (const id of priorOrder) {
			if (activeById.has(id) && !placed.has(id)) {
				ordered.push(id);
				placed.add(id);
			}
		}
	}
	const untouched: string[] = [];
	const retried: string[] = [];
	for (const q of questions) {
		if (!activeById.has(q.questionId) || placed.has(q.questionId)) continue;
		if (q.attempts === 0) untouched.push(q.questionId);
		else retried.push(q.questionId);
	}
	return [...ordered, ...untouched, ...retried];
}

export function applyAnswerVerdict(
	session: PracticeSession,
	questionId: string,
	verdict: PracticeAnswerVerdict,
): PracticeSession {
	return {
		...session,
		remaining: verdict.remaining,
		questions: session.questions.map((question) => {
			if (question.questionId !== questionId) return question;
			return {
				...question,
				attempts: verdict.attempts,
				lastCorrect: verdict.correct,
				solved: verdict.correct,
				exhausted: question.direction !== "CAMERA" && !verdict.correct && (!verdict.requeue || verdict.attempts >= MAX_PRACTICE_ATTEMPTS),
				...(verdict.correctOptionId ? { correctOptionId: verdict.correctOptionId } : {}),
			};
		}),
	};
}

export function classifyPracticeError(error: unknown): PracticeErrorInfo {
	if (error instanceof ApiError) {
		const code = typeof error.code === "string" ? error.code : undefined;
		if (error.status === 403 && (code === "GUEST_TRIAL_EXPIRED" || code === "GUEST_DATA_EXPIRED")) {
			return {
				kind: "guest_expired",
				message: "Phiên dùng thử đã hết hạn. Hãy đăng ký hoặc đăng nhập để tiếp tục luyện tập.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (code === "PRACTICE_UNAVAILABLE" || (error.status === 404 && code === "PRACTICE_PAGE_NOT_FOUND")) {
			return {
				kind: "unavailable",
				message: "Trang này chưa đủ video và nghĩa khác nhau để tạo câu hỏi 4 lựa chọn.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 410 || code === "PRACTICE_SESSION_EXPIRED") {
			return {
				kind: "expired",
				message: "Phiên luyện tập đã hết hạn. Hãy tạo phiên mới để tiếp tục.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "PRACTICE_SESSION_COMPLETED") {
			return {
				kind: "completed",
				message: "Phiên luyện tập này đã hoàn tất trước đó. Hãy tạo phiên mới để luyện thêm.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "PRACTICE_ATTEMPT_CONFLICT") {
			return {
				kind: "conflict",
				message: "Trạng thái câu hỏi đã thay đổi. Đang đồng bộ lại phiên luyện tập…",
				retryable: true,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "PRACTICE_INCOMPLETE") {
			return {
				kind: "incomplete",
				message: "Vẫn còn câu chưa giải xong. Hãy hoàn thành hoặc chủ động chọn bỏ qua để kết thúc phiên.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 409 && code === "NOT_ENROLLED") {
			return {
				kind: "not_enrolled",
				message: "Bạn chưa ghi danh chủ đề này. Hãy quay lại bài học để bắt đầu.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 404 && code === "PRACTICE_SESSION_NOT_FOUND") {
			return {
				kind: "not_found",
				message: "Không tìm thấy phiên luyện tập này. Hãy tạo phiên mới để tiếp tục.",
				retryable: false,
				status: error.status,
				code,
			};
		}
		if (error.status === 429 || code === "TOO_MANY_REQUESTS") {
			return {
				kind: "rate_limited",
				message: "Bạn thao tác hơi nhanh. Hãy chờ vài giây rồi thử lại.",
				retryable: true,
				status: error.status,
				code,
			};
		}
		return {
			kind: "network",
			message: "Không kết nối được máy chủ luyện tập. Trạng thái hiện tại vẫn được giữ nguyên; hãy thử lại.",
			retryable: true,
			status: error.status,
			code,
		};
	}
	if (error instanceof Error && error.message === sessionExpired) {
		return {
			kind: "auth_expired",
			message: "Phiên đăng nhập đã hết hạn. Đang chuyển về trang đăng nhập…",
			retryable: false,
		};
	}
	return {
		kind: "network",
		message: "Mất kết nối mạng hoặc máy chủ tạm bận. Trạng thái hiện tại vẫn được giữ nguyên; hãy thử lại.",
		retryable: true,
	};
}

function validAssignmentId(value: string | undefined): string | undefined {
	return value && isObjectId(value) ? value.toLowerCase() : undefined;
}

export function startPracticeSession(
	request: SessionRequest,
	topicId: string,
	options: { page: number; review?: boolean; seedSalt?: string; assignmentId?: string },
	signal?: AbortSignal,
): Promise<PracticeSession> {
	const seedSalt = options.seedSalt?.trim().slice(0, 32);
	const assignmentId = validAssignmentId(options.assignmentId);
	return request(`/api/v1/learning/topics/${topicId}/practice-sessions`, decodePracticeSession, {
		method: "POST",
		body: {
			page: options.page,
			review: options.review ?? true,
			...(seedSalt ? { seedSalt } : {}),
			...(assignmentId ? { assignmentId } : {}),
		},
		signal,
	});
}

export function getPracticeSession(
	request: SessionRequest,
	sessionId: string,
	signal?: AbortSignal,
): Promise<PracticeSession> {
	return request(`/api/v1/learning/practice-sessions/${sessionId}`, decodePracticeSession, { signal });
}

export function submitPracticeAnswer(
	request: SessionRequest,
	sessionId: string,
	payload: PracticeAnswerPayload,
	signal?: AbortSignal,
): Promise<PracticeAnswerVerdict> {
	const assignmentId = validAssignmentId(payload.assignmentId);
	return request(`/api/v1/learning/practice-sessions/${sessionId}/answers`, decodePracticeAnswerVerdict, {
		method: "POST",
		body: {
			questionId: payload.questionId,
			optionId: payload.optionId,
			attempt: payload.attempt,
			...(assignmentId ? { assignmentId } : {}),
		},
		signal,
	});
}

export function submitPracticeCameraResult(request: SessionRequest, sessionId: string,
  payload: { questionId: string; attemptId: string; assignmentId?: string }, signal?: AbortSignal): Promise<PracticeAnswerVerdict> {
  const assignmentId = validAssignmentId(payload.assignmentId);
  return request(`/api/v1/learning/practice-sessions/${sessionId}/camera-results`, value => decodePracticeAnswerVerdict(value, true),
    {
      method: "POST",
      body: {
        questionId: payload.questionId,
        attemptId: payload.attemptId,
        ...(assignmentId ? { assignmentId } : {}),
      },
      signal,
    });
}

export function completePracticeSession(
	request: SessionRequest,
	sessionId: string,
	options: { skipRemaining?: boolean; assignmentId?: string } = {},
	signal?: AbortSignal,
): Promise<PracticeCompletionResult> {
	const assignmentId = validAssignmentId(options.assignmentId);
	return request(`/api/v1/learning/practice-sessions/${sessionId}/complete`, decodePracticeCompletion, {
		method: "POST",
		body: {
			...(options.skipRemaining ? { skipRemaining: true } : {}),
			...(assignmentId ? { assignmentId } : {}),
		},
		signal,
	});
}

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;
type StorageRemover = Pick<Storage, "removeItem">;

function normalizedAccount(accountId: string | null | undefined) {
	return accountId || "anon";
}

export function practiceSessionStorageKey(accountId: string | null | undefined, topicId: string, page: number) {
	return `signvoice.study.practice.session.v1:${normalizedAccount(accountId)}:${topicId}:${page}`;
}

export function readPracticeSessionId(
	key: string,
	expected: { accountId: string | null | undefined; topicId: string; page: number },
	storage?: StorageReader,
): string | undefined {
	const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
	if (!store) return undefined;
	try {
		const data = record(JSON.parse(store.getItem(key) ?? "null"));
		if (!data) return undefined;
		if (
			data.accountId !== normalizedAccount(expected.accountId) ||
			data.topicId !== expected.topicId ||
			data.page !== expected.page ||
			!isObjectId(data.sessionId)
		) {
			return undefined;
		}
		return data.sessionId.toLowerCase();
	} catch {
		return undefined;
	}
}

export function writePracticeSessionId(
	key: string,
	entry: { accountId: string | null | undefined; topicId: string; page: number; sessionId: string },
	storage?: StorageWriter,
) {
	if (!isObjectId(entry.sessionId)) return;
	const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
	if (!store) return;
	try {
		store.setItem(
			key,
			JSON.stringify({
				accountId: normalizedAccount(entry.accountId),
				topicId: entry.topicId,
				page: entry.page,
				sessionId: entry.sessionId.toLowerCase(),
			}),
		);
	} catch {
		// Best-effort when sessionStorage is restricted.
	}
}

export function clearPracticeSessionId(key: string, storage?: StorageRemover) {
	const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
	if (!store) return;
	try {
		store.removeItem(key);
	} catch {
		// Best-effort when sessionStorage is restricted.
	}
}
