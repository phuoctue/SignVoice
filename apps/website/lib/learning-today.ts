import { insightsRead, progressRead } from "./app-reads.ts";
import { reviewPlaceholderRoute, topicHref } from "./app-routes.ts";
import type { createAppSession } from "./app-session.ts";
import { record } from "./auth-session.ts";
import {decodeRetention} from './learning-retention.ts';
import {readStudyCursor, type StudyCursor} from './study-cursor.ts';

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export const LEARNING_TODAY_PATH = "/api/v1/learning/today" as const;
export const LEARNING_INSIGHTS_30_PATH = "/api/v1/learning/insights?days=30&page=1" as const;
export const LEARNING_REVIEW_PROGRESS_PATH = "/api/v1/learning/progress?page=1&stage=REVIEW" as const;
export const LEARNING_CACHE_TTL_MS = 45_000;
export const STUDY_PAGE_SIZE = 10;

const DAY_MS = 86_400_000;
const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OFFLINE_STORAGE_PREFIX = "signvoice.home.learning.v1:";
const STUDY_POSITION_PREFIX = "signvoice.study.position.v1:";

export type LearningActivityDay = {
	date: string;
	learned: number;
	newWords: number;
	reviewed: number;
};

export type LearningGoalsSummary = {
	date: string | null;
	newWordsDone: number;
	newWordsTarget: number;
	reviewedDone: number;
	reviewedTarget: number;
	allCompleted: boolean;
};

export type EnrolledTopicProgress = {
	id: string;
	name: string;
	dueCount: number;
	learningCount: number;
	rememberedCount: number;
	totalCount: number;
};

export type ContinueLessonSuggestion = {
	topicId: string;
	topicName: string;
	lessonNumber: number;
	rememberedCount: number;
	totalCount: number;
	href: string;
	word?: string;
};

export type RecentStudyDay = {
	date: string;
	active: boolean;
	isToday: boolean;
};

export type StudyStreakSummary = {
	days: number;
	studiedToday: boolean;
	canExtendToday: boolean;
	activeDaysInWindow: number;
	windowDays: number;
	capped: boolean;
	recentDays: readonly RecentStudyDay[];
};

export type HomeReviewMode = "due" | "caught_up" | "new_learner" | "unknown";

export type HomeReviewViewModel = {
	mode: HomeReviewMode;
	dueTotal: number;
	sentenceDue?: number | null;
	reviewUnknown?: boolean;
	dueTopicCount: number;
	largestDueTopic: EnrolledTopicProgress | null;
	continueSuggestion: ContinueLessonSuggestion | null;
	streak: StudyStreakSummary;
	goals: LearningGoalsSummary;
	reviewHref: string;
	totalRemembered: number;
	totalEnrolledTopics: number;
	lastQuizAt: string | null;
};

export type LearningHomePayload = {
	insights: Record<string, unknown>;
	progress: Record<string, unknown>;
	streakActivity?: Record<string, unknown>[];
	reviewProgress?: Record<string, unknown>;
	continueCursor?: StudyCursor & {topicId: string};
};

export type LearningHomeCacheEntry = {
	data: LearningHomePayload;
	loadedAt: number;
};

const sessionCache = new Map<string, LearningHomeCacheEntry>();

function nonNegativeInt(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.trunc(value)
		: 0;
}

function cleanText(value: unknown): string {
	return typeof value === "string" ? value.trim() : "";
}

function recordList(value: unknown): Record<string, unknown>[] {
	return Array.isArray(value)
		? value.map(record).filter((item): item is Record<string, unknown> => item !== undefined)
		: [];
}

/** Parses YYYY-MM-DD as UTC midnight milliseconds, rejecting impossible dates like 2026-02-31. */
export function parseIsoDayUtcMs(date: unknown): number | null {
	if (typeof date !== "string" || !ISO_DATE_RE.test(date)) return null;
	const ms = Date.parse(`${date}T00:00:00.000Z`);
	if (!Number.isFinite(ms)) return null;
	return new Date(ms).toISOString().slice(0, 10) === date ? ms : null;
}

function isoDayFromUtcMs(ms: number): string {
	return new Date(ms).toISOString().slice(0, 10);
}

export function isActiveLearningDay(day: Pick<LearningActivityDay, "learned" | "newWords" | "reviewed">): boolean {
	return day.learned > 0 || day.newWords > 0 || day.reviewed > 0;
}

export function decodeActivityDays(value: unknown): LearningActivityDay[] {
	const byDate = new Map<string, LearningActivityDay>();
	for (const row of recordList(value)) {
		const date = typeof row.date === "string" ? row.date : "";
		if (parseIsoDayUtcMs(date) === null) continue;
		const parsed: LearningActivityDay = {
			date,
			learned: nonNegativeInt(row.learned),
			newWords: nonNegativeInt(row.newWords),
			reviewed: nonNegativeInt(row.reviewed),
		};
		const existing = byDate.get(date);
		if (!existing) {
			byDate.set(date, parsed);
		} else {
			byDate.set(date, {
				date,
				learned: Math.max(existing.learned, parsed.learned),
				newWords: Math.max(existing.newWords, parsed.newWords),
				reviewed: Math.max(existing.reviewed, parsed.reviewed),
			});
		}
	}
	return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Computes the learner's consecutive-day study streak from daily activity rows.
 *
 * Rules:
 * - A day is active when `learned > 0 || newWords > 0 || reviewed > 0`.
 * - If today is active, counts consecutive active calendar days backwards from today.
 * - If today is not yet active, checks yesterday: if yesterday was active, preserves that
 *   streak with `canExtendToday = true` so the learner is gently invited to continue today
 *   rather than shown a punitive reset mid-day.
 * - If neither today nor yesterday is active, returns `days = 0`.
 */
export function computeStudyStreak(
	rawActivity: readonly LearningActivityDay[],
	referenceDate?: string | null,
): StudyStreakSummary {
	const daysList = decodeActivityDays(rawActivity);
	const byDate = new Map(daysList.map((entry) => [entry.date, entry]));
	const refMs = parseIsoDayUtcMs(referenceDate);
	const latestDay = daysList.at(-1);
	const todayMs = refMs ?? (latestDay ? parseIsoDayUtcMs(latestDay.date) : null);

	if (todayMs === null) {
		return {
			days: 0,
			studiedToday: false,
			canExtendToday: false,
			activeDaysInWindow: 0,
			windowDays: daysList.length,
			capped: false,
			recentDays: [],
		};
	}

	const todayIso = isoDayFromUtcMs(todayMs);
	const todayEntry = byDate.get(todayIso);
	const studiedToday = todayEntry ? isActiveLearningDay(todayEntry) : false;

	let streakDays = 0;
	let canExtendToday = false;

	if (studiedToday) {
		let cursorMs = todayMs;
		while (true) {
			const entry = byDate.get(isoDayFromUtcMs(cursorMs));
			if (!entry || !isActiveLearningDay(entry)) break;
			streakDays += 1;
			cursorMs -= DAY_MS;
		}
	} else {
		const yesterdayMs = todayMs - DAY_MS;
		const yesterdayEntry = byDate.get(isoDayFromUtcMs(yesterdayMs));
		if (yesterdayEntry && isActiveLearningDay(yesterdayEntry)) {
			canExtendToday = true;
			let cursorMs = yesterdayMs;
			while (true) {
				const entry = byDate.get(isoDayFromUtcMs(cursorMs));
				if (!entry || !isActiveLearningDay(entry)) break;
				streakDays += 1;
				cursorMs -= DAY_MS;
			}
		}
	}

	const activeDaysInWindow = daysList.filter(isActiveLearningDay).length;
	const windowDays = daysList.length;
	const maxPossibleInWindow = studiedToday ? windowDays : Math.max(0, windowDays - 1);
	const capped = streakDays > 0 && windowDays >= 7 && streakDays >= maxPossibleInWindow;

	const recentDays: RecentStudyDay[] = Array.from({ length: 7 }, (_, index) => {
		const dayMs = todayMs - (6 - index) * DAY_MS;
		const iso = isoDayFromUtcMs(dayMs);
		const entry = byDate.get(iso);
		return {
			date: iso,
			active: entry ? isActiveLearningDay(entry) : false,
			isToday: index === 6,
		};
	});

	return {
		days: streakDays,
		studiedToday,
		canExtendToday,
		activeDaysInWindow,
		windowDays,
		capped,
		recentDays,
	};
}

export function decodeEnrolledTopics(progress: Record<string, unknown> | undefined): {
	items: EnrolledTopicProgress[];
	summary: {
		total: number;
		learning: number;
		remembered: number;
		review: number;
	};
	pages: number;
	totalEnrolledTopics: number;
} {
	const summaryRecord = record(progress?.summary);
	const paginationRecord = record(progress?.pagination);
	const items: EnrolledTopicProgress[] = [];

	for (const row of recordList(progress?.items)) {
		const topic = record(row.topic) ?? row;
		const id = typeof topic._id === "string" && OBJECT_ID_RE.test(topic._id) ? topic._id.toLowerCase() : "";
		if (!id) continue;
		const stats = record(row.summary);
		const dueCount = nonNegativeInt(stats?.review);
		const learningCount = nonNegativeInt(stats?.learning);
		const rememberedCount = nonNegativeInt(stats?.remembered);
		const rawTotal = nonNegativeInt(stats?.total);
		const totalCount = Math.max(rawTotal, dueCount + learningCount + rememberedCount);
		items.push({
			id,
			name: cleanText(topic.name),
			dueCount,
			learningCount,
			rememberedCount,
			totalCount,
		});
	}

	const pages = Math.max(1, nonNegativeInt(paginationRecord?.pages) || 1);
	const totalFromPagination = nonNegativeInt(paginationRecord?.total);

	return {
		items,
		summary: {
			total: nonNegativeInt(summaryRecord?.total),
			learning: nonNegativeInt(summaryRecord?.learning),
			remembered: nonNegativeInt(summaryRecord?.remembered),
			review: nonNegativeInt(summaryRecord?.review),
		},
		pages,
		totalEnrolledTopics: Math.max(totalFromPagination, items.length),
	};
}

export function pickLargestDueTopic(topics: readonly EnrolledTopicProgress[]): {
	largest: EnrolledTopicProgress | null;
	dueTopicCount: number;
} {
	let largest: EnrolledTopicProgress | null = null;
	let dueTopicCount = 0;

	for (const topic of topics) {
		if (topic.dueCount <= 0) continue;
		dueTopicCount += 1;
		if (!largest || topic.dueCount > largest.dueCount) {
			largest = topic;
		}
	}

	return { largest, dueTopicCount };
}

export function pickContinueSuggestion(
	topics: readonly EnrolledTopicProgress[],
	savedPages?: Readonly<Record<string, number>>,
	cursor?: StudyCursor & {topicId: string},
): ContinueLessonSuggestion | null {
	const active = topics.find((topic) => topic.learningCount > 0);
	if (!active) return null;

	const total = Math.max(active.totalCount, active.learningCount + active.rememberedCount + active.dueCount);
	const progressed = active.rememberedCount + active.dueCount;
	const savedPage = savedPages?.[active.id];
	const fromSavedPage =
		typeof savedPage === "number" && Number.isSafeInteger(savedPage) && savedPage >= 1
			? (savedPage - 1) * STUDY_PAGE_SIZE + 1
			: 1;
	const candidate = Math.max(1, progressed + 1, fromSavedPage);
	const serverPosition = cursor?.topicId === active.id && cursor.version > 0 && cursor.ordinal > 0;
	const lessonNumber = serverPosition ? cursor.ordinal
		: total > 0 ? Math.min(total, candidate) : candidate;

	return {
		topicId: active.id,
		topicName: active.name,
		lessonNumber,
		rememberedCount: active.rememberedCount,
		totalCount: total,
		href: topicHref(active.id, true),
		...(serverPosition && cursor.word ? {word: cursor.word} : {}),
	};
}

export function decodeGoalsSummary(
	insights: Record<string, unknown> | undefined,
	todayFallback?: Record<string, unknown>,
): LearningGoalsSummary {
	const today = record(insights?.today) ?? record(todayFallback?.today);
	const goals = record(insights?.goals) ?? record(todayFallback?.goals);
	const date = parseIsoDayUtcMs(today?.date) !== null ? String(today?.date) : null;
	const newWordsDone = nonNegativeInt(today?.newWords);
	const reviewedDone = nonNegativeInt(today?.reviewed);
	const newWordsTarget = nonNegativeInt(goals?.newWords) || 5;
	const reviewedTarget = nonNegativeInt(goals?.reviewWords) || 10;
	const allCompleted =
		newWordsTarget > 0 &&
		reviewedTarget > 0 &&
		newWordsDone >= newWordsTarget &&
		reviewedDone >= reviewedTarget;

	return {
		date,
		newWordsDone,
		newWordsTarget,
		reviewedDone,
		reviewedTarget,
		allCompleted,
	};
}

export function buildHomeReviewModel({
	insights,
	today,
	progress,
	reviewProgress,
	streakActivity,
	savedPages,
	continueCursor,
}: {
	insights?: Record<string, unknown>;
	today?: Record<string, unknown>;
	progress?: Record<string, unknown>;
	reviewProgress?: Record<string, unknown>;
	streakActivity?: readonly Record<string, unknown>[];
	savedPages?: Readonly<Record<string, number>>;
	continueCursor?: StudyCursor & {topicId: string};
}): HomeReviewViewModel {
	const goals = decodeGoalsSummary(insights, today);
	const rawActivity = streakActivity?.length
		? streakActivity
		: Array.isArray(insights?.activity)
			? insights.activity
			: [];
	const activityDays = decodeActivityDays(rawActivity);
	const server = decodeRetention(insights?.retention ?? today?.retention);
	const fallback = computeStudyStreak(activityDays, goals.date);
	const streak = server ? {...fallback, ...server.streak, capped: false} : fallback;

	const allProgress = decodeEnrolledTopics(progress);
	const dueOnlyProgress = reviewProgress ? decodeEnrolledTopics(reviewProgress) : undefined;

	const mergedTopics = new Map<string, EnrolledTopicProgress>();
	for (const topic of allProgress.items) mergedTopics.set(topic.id, topic);
	if (dueOnlyProgress) {
		for (const topic of dueOnlyProgress.items) {
			const existing = mergedTopics.get(topic.id);
			if (!existing || topic.dueCount > existing.dueCount || (!existing.name && topic.name)) {
				mergedTopics.set(topic.id, topic);
			}
		}
	}

	const mergedList = [...mergedTopics.values()];
	const { largest: largestDueTopic, dueTopicCount } = pickLargestDueTopic(mergedList);
	const sumDueInItems = mergedList.reduce((acc, item) => acc + item.dueCount, 0);
	const dueTotal = Math.max(
		allProgress.summary.review,
		dueOnlyProgress?.summary.review ?? 0,
		sumDueInItems,
	);
	const totalRemembered = allProgress.summary.remembered;
	const totalEnrolledTopics = Math.max(
		allProgress.totalEnrolledTopics,
		dueOnlyProgress?.totalEnrolledTopics ?? 0,
	);
	const continueSuggestion = pickContinueSuggestion(allProgress.items, savedPages, continueCursor);

	const hasStartedLearning =
		totalEnrolledTopics > 0 ||
		totalRemembered > 0 ||
		allProgress.summary.learning > 0 ||
		streak.activeDaysInWindow > 0 ||
		goals.newWordsDone > 0 ||
		goals.reviewedDone > 0;

	const rawSentenceDue = record(progress?.summary)?.sentenceReview;
	const sentenceDue = typeof rawSentenceDue === 'number' && Number.isFinite(rawSentenceDue) && rawSentenceDue >= 0
		? Math.trunc(rawSentenceDue) : null;
	const reviewUnknown = progress?.degraded === true || sentenceDue === null;
	const mode: HomeReviewMode =
		dueTotal + (sentenceDue ?? 0) > 0
			? "due"
			: reviewUnknown ? "unknown"
			: hasStartedLearning
				? "caught_up"
				: "new_learner";

	const rawLastQuizAt = insights?.lastQuizAt ?? today?.lastQuizAt;
	const lastQuizAt =
		typeof rawLastQuizAt === "string" && Number.isFinite(Date.parse(rawLastQuizAt))
			? rawLastQuizAt
			: null;

	return {
		mode,
		reviewUnknown,
		sentenceDue,
		dueTotal,
		dueTopicCount: Math.max(dueTopicCount, dueTotal > 0 ? 1 : 0),
		largestDueTopic,
		continueSuggestion,
		streak,
		goals,
		reviewHref: reviewPlaceholderRoute.next,
		totalRemembered,
		totalEnrolledTopics,
		lastQuizAt,
	};
}

export function readSavedStudyPages(
	accountId: string | null | undefined,
	topicIds: readonly string[],
	storage?: Pick<Storage, "getItem">,
): Record<string, number> {
	const store = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
	if (!store || topicIds.length === 0) return {};
	const normalizedAccount = accountId || "anon";
	const result: Record<string, number> = {};
	for (const topicId of topicIds) {
		try {
			const raw = store.getItem(`${STUDY_POSITION_PREFIX}${normalizedAccount}:${topicId}`);
			if (!raw) continue;
			const parsed = record(JSON.parse(raw));
			if (
				parsed &&
				parsed.accountId === normalizedAccount &&
				typeof parsed.page === "number" &&
				Number.isSafeInteger(parsed.page) &&
				parsed.page >= 1
			) {
				// Normalize API-sized pages to the legacy ten-word coordinate used by savedPages.
				const size = typeof parsed.pageSize === 'number' && Number.isSafeInteger(parsed.pageSize) && parsed.pageSize > 0 ? parsed.pageSize : 10;
				result[topicId] = Math.floor((parsed.page - 1) * size / 10) + 1;
			}
		} catch {
			// Ignore malformed or restricted storage entries.
		}
	}
	return result;
}

function cacheKey(accountId: string | null | undefined): string {
	return accountId || "anon";
}

export function readLearningCache(
	accountId: string | null | undefined,
	now = Date.now(),
	ttlMs = LEARNING_CACHE_TTL_MS,
): LearningHomeCacheEntry | undefined {
	const entry = sessionCache.get(cacheKey(accountId));
	if (!entry) return undefined;
	if (now - entry.loadedAt > ttlMs) return undefined;
	return entry;
}

export function readStaleLearningCache(
	accountId: string | null | undefined,
): LearningHomeCacheEntry | undefined {
	return sessionCache.get(cacheKey(accountId));
}

export function writeLearningCache(
	accountId: string | null | undefined,
	data: LearningHomePayload,
	loadedAt = Date.now(),
): LearningHomeCacheEntry {
	const entry: LearningHomeCacheEntry = { data, loadedAt };
	sessionCache.set(cacheKey(accountId), entry);
	return entry;
}

export function clearLearningCache(
	accountId?: string | null,
	storage?: Pick<Storage, "length" | "key" | "removeItem">,
): void {
	if (accountId === undefined) sessionCache.clear();
	else sessionCache.delete(cacheKey(accountId));
	try {
		const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		if (!store) return;
		if (accountId !== undefined) {
			store.removeItem(`${OFFLINE_STORAGE_PREFIX}${cacheKey(accountId)}`);
			return;
		}
		reconcileLearningSnapshotOwner(null, store);
	} catch {
		// Best-effort cleanup when browser storage is restricted.
	}
}

/** Discard snapshots without the current owner before accepting the session baseline. */
export function reconcileLearningSnapshotOwner(
	accountId: string | null,
	storage?: Pick<Storage, "length" | "key" | "removeItem">,
): void {
	try {
		const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		if (!store) return;
		for (let index = store.length - 1; index >= 0; index--) {
			const key = store.key(index);
			if ((key === "signvoice.home.learning.v1" || key?.startsWith(OFFLINE_STORAGE_PREFIX)) &&
				(!accountId || key !== `${OFFLINE_STORAGE_PREFIX}${accountId}`)) store.removeItem(key);
		}
	} catch {
		// Best-effort cleanup when browser storage is restricted.
	}
}

export function writeOfflineLearningSnapshot(
	accountId: string | null | undefined,
	entry: LearningHomeCacheEntry,
	storage?: Pick<Storage, "setItem">,
): void {
	if (!accountId) return;
	try {
		const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		if (!store) return;
		store.setItem(`${OFFLINE_STORAGE_PREFIX}${cacheKey(accountId)}`, JSON.stringify(entry));
	} catch {
		// Session storage may be unavailable in private browsing or restricted contexts.
	}
}

export function readOfflineLearningSnapshot(
	accountId: string | null | undefined,
	storage?: Pick<Storage, "getItem">,
): LearningHomeCacheEntry | undefined {
	if (!accountId) return undefined;
	try {
		const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
		if (!store) return undefined;
		const raw = store.getItem(`${OFFLINE_STORAGE_PREFIX}${cacheKey(accountId)}`);
		if (!raw) return undefined;
		const parsed = record(JSON.parse(raw));
		const data = record(parsed?.data);
		const insights = record(data?.insights);
		const progress = record(data?.progress);
		const loadedAt = typeof parsed?.loadedAt === "number" && Number.isFinite(parsed.loadedAt) ? parsed.loadedAt : 0;
		if (!insights || !progress || loadedAt <= 0) return undefined;
		const streakActivity = Array.isArray(data?.streakActivity) ? recordList(data.streakActivity) : undefined;
		const reviewProgress = record(data?.reviewProgress);
		return {
			data: { insights, progress, streakActivity, reviewProgress },
			loadedAt,
		};
	} catch {
		return undefined;
	}
}

export function fetchLearningToday(request: SessionRequest, signal?: AbortSignal) {
	return request(LEARNING_TODAY_PATH, record, { signal });
}

export async function fetchLearningHomeData(
	request: SessionRequest,
	signal?: AbortSignal,
	onCoreData?: (payload: LearningHomePayload) => void,
): Promise<LearningHomePayload> {
	const [insights, progress] = await Promise.all([
		request(insightsRead, record, { signal }).then((result) => {
			if (typeof window !== "undefined") {
				window.dispatchEvent(new CustomEvent("signvoice:learning-insights", { detail: result }));
			}
			return result;
		}),
		request(progressRead, record, { signal }),
	]);

	const payload: LearningHomePayload = { insights, progress };
	if (signal?.aborted) return payload;
	onCoreData?.({...payload});

	const initialStreak = computeStudyStreak(
		decodeActivityDays(insights.activity),
		typeof record(insights.today)?.date === "string" ? String(record(insights.today)?.date) : null,
	);
	const decodedProgress = decodeEnrolledTopics(progress);

	const enrichments: Promise<void>[] = [];
	const active = decodedProgress.items.find(topic => topic.learningCount > 0);
	if (active) enrichments.push(readStudyCursor(request, active.id, signal).then(cursor => {
		payload.continueCursor = {...cursor, topicId: active.id};
	}).catch(() => { /* Keep local/legacy fallback when the cursor service is unavailable. */ }));

	// If the 7-day window is fully active, query 30-day insights so streaks longer than 7 days stay accurate.
	if (initialStreak.capped && initialStreak.windowDays <= 7) {
		enrichments.push(
			request(LEARNING_INSIGHTS_30_PATH, record, { signal })
				.then((insights30) => {
					const rows = recordList(insights30.activity);
					if (rows.length > 0) payload.streakActivity = rows;
				})
				.catch(() => {
					// Keep the 7-day streak gracefully if 30-day enrichment fails.
				}),
		);
	}

	// If the learner has > 10 enrolled topics and due words exist, fetch page 1 of REVIEW topics to find the largest due topic.
	if (decodedProgress.summary.review > 0 && decodedProgress.pages > 1) {
		enrichments.push(
			request(LEARNING_REVIEW_PROGRESS_PATH, record, { signal })
				.then((reviewProgress) => {
					payload.reviewProgress = reviewProgress;
				})
				.catch(() => {
					// Keep page 1 progress topics gracefully if enrichment fails.
				}),
		);
	}

	if (enrichments.length > 0) {
		await Promise.all(enrichments);
	}

	return payload;
}
