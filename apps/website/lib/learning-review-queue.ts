import {decodeLearningMeaningEn, type MeaningEn} from "@signvoice/api-client/dictionary-meaning";
import {
	decodeReviewQuiz,
	type ReviewQuizData,
} from "../app/(app)/app/tu-dien/on-tap/review-quiz-model.ts";
import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import { ApiError, type ApiPath, type createAppSession } from "./app-session.ts";
import { sessionExpired } from "./auth-rules.ts";
import { type ReviewCopy, serverText, viCopy } from "./i18n/learning-review.ts";
import { record } from "./auth-session.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export const LEARNING_REVIEW_QUEUE_PATH: ApiPath = "/api/v1/learning/review/queue";
export const LEARNING_REVIEW_START_PATH: ApiPath = "/api/v1/learning/review/start";

export const REVIEW_DURATION_OPTIONS = [5, 10, 15] as const;
export type ReviewStartMinutes = (typeof REVIEW_DURATION_OPTIONS)[number];
export type ReviewStartFormat = "VIDEO_CHOICE" | "RECALL";

export const REVIEW_MAX_SESSION_QUESTIONS = 20;
export const REVIEW_SENTENCE_BATCH_LIMIT = 30;
export const WEB_DEFAULT_REVIEW_FORMAT: ReviewStartFormat = "VIDEO_CHOICE";
export const REVIEW_FORMAT_STORAGE_PREFIX = "signvoice:today-review-format:";
export const SENTENCE_REVIEW_TODAY_HREF = "/app/tu-dien/on-tap/cau?source=today" as const;

export type ReviewQueueWordItem = {
	type: "WORD";
	meaningEn?: MeaningEn;
	entryId: string;
	topicId: string;
	topicTitle: string;
	word: string;
	stage: string;
	dueAt: string | null;
	stubborn: boolean;
};

export type ReviewQueueSentenceItem = {
	type: "SENTENCE";
	entryId: null;
	unitId: string;
	topicId: string;
	topicTitle: string;
	word: string;
	stage: string;
	dueAt: string | null;
	stubborn: false;
};

export type ReviewQueueItem = ReviewQueueWordItem | ReviewQueueSentenceItem;

export type ReviewQueueCounts = {
	words: number | null;
	sentences: number | null;
	total: number | null;
	reviewedToday: number | null;
	remaining: number | null;
};

export type ReviewQueueData = {
	items: ReviewQueueItem[];
	counts: ReviewQueueCounts;
	dailyLimit: number | null;
	timeZone: string | null;
	date: string | null;
	estimatedMinutes: number;
	degraded: boolean;
	message: string;
};

export type ReviewQueueSummaryMode = "degraded" | "due" | "limit_reached" | "caught_up";

export type ReviewQueueSummary = {
	mode: ReviewQueueSummaryMode;
	dueTotal: number | null;
	dueWords: number | null;
	dueSentences: number | null;
	wordItemCount: number;
	sentenceItemCount: number;
	stubbornWordCount: number;
	estimatedMinutes: number;
	reviewedToday: number | null;
	dailyLimit: number | null;
	remaining: number | null;
	canStartWordSession: boolean;
	hasSentenceItems: boolean;
};

const ISO_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNullableNonNegativeInt(value: unknown): value is number | null {
	return value === null || isNonNegativeInt(value);
}

function isNullableIsoDate(value: unknown): value is string | null {
	if (value === null) return true;
	return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
}

function decodeQueueItem(value: unknown): ReviewQueueItem | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	if (!isObjectId(raw.topicId)) return undefined;
	if (typeof raw.topicTitle !== "string") return undefined;
	if (typeof raw.word !== "string" || !raw.word.trim()) return undefined;
	if (typeof raw.stage !== "string" || !raw.stage.trim()) return undefined;
	if (!isNullableIsoDate(raw.dueAt)) return undefined;
	if (typeof raw.stubborn !== "boolean") return undefined;

	if (raw.type === "WORD") {
		if (!isObjectId(raw.entryId)) return undefined;
		return {
			type: "WORD",
			meaningEn: decodeLearningMeaningEn(raw.meaningEn),
			entryId: raw.entryId.toLowerCase(),
			topicId: raw.topicId.toLowerCase(),
			topicTitle: raw.topicTitle.trim(),
			word: raw.word.trim(),
			stage: raw.stage.trim(),
			dueAt: raw.dueAt,
			stubborn: raw.stubborn,
		};
	}

	if (raw.type === "SENTENCE") {
		if (raw.entryId !== null || !isObjectId(raw.unitId)) return undefined;
		return {
			type: "SENTENCE",
			entryId: null,
			unitId: raw.unitId.toLowerCase(),
			topicId: raw.topicId.toLowerCase(),
			topicTitle: raw.topicTitle.trim(),
			word: raw.word.trim(),
			stage: raw.stage.trim(),
			dueAt: raw.dueAt,
			stubborn: false,
		};
	}

	return undefined;
}

/**
 * Strictly decodes GET /api/v1/learning/review/queue payload.
 * Preserves nullable counts on degraded responses (never converts null to 0).
 * Rejects malformed payloads by returning undefined.
 */
export function decodeReviewQueue(value: unknown): ReviewQueueData | undefined {
	const data = record(value);
	if (!data || !Array.isArray(data.items)) return undefined;

	const rawCounts = record(data.counts);
	if (!rawCounts) return undefined;
	if (
		!isNullableNonNegativeInt(rawCounts.words) ||
		!isNullableNonNegativeInt(rawCounts.sentences) ||
		!isNullableNonNegativeInt(rawCounts.total) ||
		!isNullableNonNegativeInt(rawCounts.reviewedToday) ||
		!isNullableNonNegativeInt(rawCounts.remaining)
	) {
		return undefined;
	}

	if (data.dailyLimit !== null && (!isNonNegativeInt(data.dailyLimit) || data.dailyLimit < 1)) {
		return undefined;
	}
	if (data.timeZone !== null && (typeof data.timeZone !== "string" || !data.timeZone.trim())) {
		return undefined;
	}
	if (data.date !== null && (typeof data.date !== "string" || !ISO_DAY_PATTERN.test(data.date))) {
		return undefined;
	}
	if (!isNonNegativeInt(data.estimatedMinutes)) return undefined;
	if (typeof data.degraded !== "boolean") return undefined;
	if (typeof data.message !== "string") return undefined;

	const items: ReviewQueueItem[] = [];
	for (const entry of data.items) {
		const decoded = decodeQueueItem(entry);
		if (!decoded) return undefined;
		items.push(decoded);
	}

	return {
		items,
		counts: {
			words: rawCounts.words,
			sentences: rawCounts.sentences,
			total: rawCounts.total,
			reviewedToday: rawCounts.reviewedToday,
			remaining: rawCounts.remaining,
		},
		dailyLimit: data.dailyLimit,
		timeZone: data.timeZone === null ? null : data.timeZone.trim(),
		date: data.date,
		estimatedMinutes: data.estimatedMinutes,
		degraded: data.degraded,
		message: data.message.trim(),
	};
}

export function countStubbornWords(items: readonly ReviewQueueItem[]): number {
	let count = 0;
	for (const item of items) {
		if (item.type === "WORD" && item.stubborn) count += 1;
	}
	return count;
}

export function estimateSessionQuestions(
	minutes: ReviewStartMinutes,
	remaining: number | null,
	availableWords: number,
): number {
	const capByDuration = Math.min(minutes * 2, REVIEW_MAX_SESSION_QUESTIONS);
	const capByRemaining = remaining === null ? capByDuration : Math.max(0, remaining);
	return Math.max(0, Math.min(capByDuration, capByRemaining, Math.max(0, availableWords)));
}

export function summarizeReviewQueue(queue: ReviewQueueData): ReviewQueueSummary {
	let wordItemCount = 0;
	let sentenceItemCount = 0;
	let stubbornWordCount = 0;
	for (const item of queue.items) {
		if (item.type === "WORD") {
			wordItemCount += 1;
			if (item.stubborn) stubbornWordCount += 1;
		} else {
			sentenceItemCount += 1;
		}
	}

	const wordsUnavailable = queue.degraded && queue.counts.words === null && wordItemCount === 0;
	const limitReached =
		!wordsUnavailable &&
		queue.counts.remaining === 0 &&
		queue.items.length === 0;
	const hasAnyQueueItem = queue.items.length > 0;
	const hasDueCount =
		(queue.counts.total !== null && queue.counts.total > 0) ||
		(queue.counts.words !== null && queue.counts.words > 0) ||
		(queue.counts.sentences !== null && queue.counts.sentences > 0);

	const mode: ReviewQueueSummaryMode = wordsUnavailable
		? "degraded"
		: limitReached
			? "limit_reached"
			: hasAnyQueueItem || hasDueCount
				? "due"
				: "caught_up";

	return {
		mode,
		dueTotal: queue.counts.total,
		dueWords: queue.counts.words,
		dueSentences: queue.counts.sentences,
		wordItemCount,
		sentenceItemCount,
		stubbornWordCount,
		estimatedMinutes: queue.estimatedMinutes,
		reviewedToday: queue.counts.reviewedToday,
		dailyLimit: queue.dailyLimit,
		remaining: queue.counts.remaining,
		canStartWordSession: wordItemCount > 0 && (queue.counts.remaining === null || queue.counts.remaining > 0),
		hasSentenceItems: sentenceItemCount > 0,
	};
}

export type TodayReviewFlowKind =
	| "degraded"
	| "limit_reached"
	| "caught_up"
	| "words_only"
	| "sentences_only"
	| "mixed";

export type TodayReviewPlan = {
	summary: ReviewQueueSummary;
	flowKind: TodayReviewFlowKind;
	canStartWordSession: boolean;
	canStartSentenceSession: boolean;
	availableWordsForSession: number;
	wordStepCount: number;
	remainingAfterWords: number | null;
	sentenceStepCount: number;
	sentenceBatchCount: number;
	totalDueSentences: number;
	hasSentenceOverflowBeyondBatch: boolean;
	sentenceCappedByDailyGoal: boolean;
};

export function buildTodayReviewPlan(
	queue: ReviewQueueData,
	minutes: ReviewStartMinutes = 5,
): TodayReviewPlan {
	const summary = summarizeReviewQueue(queue);
	const remainingAllows = summary.remaining === null || summary.remaining > 0;
	const canStartWordSession = summary.canStartWordSession;
	const canStartSentenceSession = summary.hasSentenceItems && remainingAllows;
	const totalDueSentences = summary.dueSentences ?? summary.sentenceItemCount;
	const availableWordsForSession = !canStartWordSession
		? 0
		: summary.remaining !== null &&
				queue.items.length >= summary.remaining &&
				summary.dueWords !== null
			? Math.max(summary.wordItemCount, Math.min(summary.dueWords, summary.remaining))
			: summary.wordItemCount;
	const wordStepCount = canStartWordSession
		? estimateSessionQuestions(minutes, summary.remaining, availableWordsForSession)
		: 0;
	const remainingAfterWords =
		summary.remaining === null ? null : Math.max(0, summary.remaining - wordStepCount);
	const sentencePool = Math.max(summary.sentenceItemCount, totalDueSentences);
	const capByRemaining = summary.remaining === null ? REVIEW_SENTENCE_BATCH_LIMIT : summary.remaining;
	const sentenceBatchCount = canStartSentenceSession
		? Math.min(REVIEW_SENTENCE_BATCH_LIMIT, capByRemaining, sentencePool)
		: 0;
	const sentenceStepCount = !canStartSentenceSession
		? 0
		: canStartWordSession
			? Math.min(
					REVIEW_SENTENCE_BATCH_LIMIT,
					remainingAfterWords ?? REVIEW_SENTENCE_BATCH_LIMIT,
					sentencePool,
				)
			: sentenceBatchCount;

	let flowKind: TodayReviewFlowKind;
	if (summary.mode === "degraded") {
		flowKind = "degraded";
	} else if (summary.mode === "limit_reached") {
		flowKind = "limit_reached";
	} else if (canStartWordSession && canStartSentenceSession) {
		flowKind = "mixed";
	} else if (canStartWordSession) {
		flowKind = "words_only";
	} else if (canStartSentenceSession) {
		flowKind = "sentences_only";
	} else {
		flowKind = "caught_up";
	}

	return {
		summary,
		flowKind,
		canStartWordSession,
		canStartSentenceSession,
		availableWordsForSession,
		wordStepCount,
		remainingAfterWords,
		sentenceStepCount,
		sentenceBatchCount,
		totalDueSentences,
		hasSentenceOverflowBeyondBatch: totalDueSentences > REVIEW_SENTENCE_BATCH_LIMIT,
		sentenceCappedByDailyGoal:
			summary.remaining !== null && totalDueSentences > summary.remaining,
	};
}

export function readPreferredReviewFormat(
	accountKey = "default",
	storage?: Pick<Storage, "getItem">,
): { format: ReviewStartFormat; remembered: boolean } {
	try {
		const target = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
		const stored = target?.getItem(`${REVIEW_FORMAT_STORAGE_PREFIX}${accountKey}`);
		if (stored === "VIDEO_CHOICE" || stored === "RECALL") {
			return { format: stored, remembered: true };
		}
	} catch {
		// Ignore unavailable/blocked browser storage.
	}
	return { format: WEB_DEFAULT_REVIEW_FORMAT, remembered: false };
}

export function writePreferredReviewFormat(
	format: ReviewStartFormat,
	accountKey = "default",
	storage?: Pick<Storage, "setItem">,
): void {
	try {
		const target = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
		target?.setItem(`${REVIEW_FORMAT_STORAGE_PREFIX}${accountKey}`, format);
	} catch {
		// Ignore unavailable/blocked browser storage.
	}
}

export function fetchReviewQueue(
	request: SessionRequest,
	signal?: AbortSignal,
): Promise<ReviewQueueData> {
	return request(LEARNING_REVIEW_QUEUE_PATH, decodeReviewQueue, { signal });
}

export function startTodayReview(
	request: SessionRequest,
	payload: { format: ReviewStartFormat; minutes: ReviewStartMinutes },
	signal?: AbortSignal,
): Promise<ReviewQuizData> {
	return request(LEARNING_REVIEW_START_PATH, decodeReviewQuiz, {
		method: "POST",
		body: { format: payload.format, minutes: payload.minutes },
		signal,
	});
}

function safeApiMessage(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const trimmed = value.replace(/\s+/g, " ").trim();
	if (!trimmed || trimmed.length > 240 || /<[a-z!/]/i.test(trimmed)) return undefined;
	return trimmed;
}

export function mapReviewQueueError(error: unknown, fallback: string, copy: ReviewCopy = viCopy): string {
	const expired = copy.locale === "vi" ? sessionExpired : copy.t("errSessionExpired");
	if (error instanceof Error && error.message === sessionExpired) return expired;
	if (error instanceof ApiError) {
		if (error.status === 401) return expired;
		if (error.status === 429) return copy.t("errRateLimit");
		switch (error.code) {
			case "EMPTY_REVIEW":
				return copy.t("rqErrNothingDue");
			case "REVIEW_DAILY_LIMIT":
				return copy.t("rqErrDailyLimit");
			case "QUIZ_MEDIA_UNAVAILABLE":
				return copy.t("rqErrMediaUnavailable");
			case "REVIEW_QUEUE_UNAVAILABLE":
				return copy.t("rqErrQueueUnavailable");
			case "GUEST_TRIAL_EXPIRED":
			case "GUEST_DATA_EXPIRED":
				return copy.t("rqErrGuestExpired");
			case "INVALID_LEARNING_INPUT":
				return copy.t("rqErrInvalidChoice");
			default: {
				const msg = serverText(copy, safeApiMessage(error.serverMessage));
				if (msg) return msg;
				if (error.status >= 500) return copy.t("rqErrServerBusy");
			}
		}
	}
	return fallback;
}
