import { managedMedia, picture } from "@signvoice/api-client/featured";
import { isObjectId, videoMediaPattern } from "../app/(app)/app/tu-dien/library.ts";
import { ApiError, type ApiPath, type createAppSession } from "./app-session.ts";
import { sessionExpired } from "./auth-rules.ts";
import { record } from "./auth-session.ts";
import { decodePracticeSession, type PracticeSession } from "./practice-session-api.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export const MISTAKES_DEFAULT_PAGE_SIZE = 20;
export const MISTAKES_MAX_PAGE_SIZE = 50;
export const MISTAKES_DEFAULT_PRACTICE_LIMIT = 10;
export const MISTAKES_MAX_PRACTICE_LIMIT = 20;
export const LEARNING_MISTAKES_PRACTICE_PATH: ApiPath = "/api/v1/learning/mistakes/practice";

export type MistakesFilter = "unresolved" | "all";

export type MistakeWordItem = {
	entryId: string;
	word: string;
	topicId: string;
	topicName: string;
	attempts: number;
	misses: number;
	missRate: number;
	resolved: boolean;
	latestMatched: boolean;
	lastWrongAt: string | null;
	lastReviewedAt: string | null;
	definition: string;
	usageExample: string;
	notes: string;
	videoPath?: string;
	posterPath?: string;
	imagePaths: string[];
	cameraExempt: boolean;
	mediaUnavailable: boolean;
};

export type MistakeCounts = {
	total: number;
	unresolved: number;
	resolved: number;
};

export type MistakePagination = {
	page: number;
	pageSize: number;
	total: number;
	totalPages: number;
};

export type MistakesListData = {
	items: MistakeWordItem[];
	windowDays: number;
	counts: MistakeCounts;
	pagination: MistakePagination;
};

export type MistakesPracticePayload = {
	entryIds?: string[];
	limit?: number;
};

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isNullableIsoDate(value: unknown): value is string | null {
	if (value === null) return true;
	return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
}

function decodeMistakeItem(value: unknown): MistakeWordItem | undefined {
	const raw = record(value);
	if (!raw) return undefined;
	const entryId = isObjectId(raw.entryId) ? raw.entryId.toLowerCase() : "";
	if (!entryId) return undefined;
	if (!isObjectId(raw.topicId)) return undefined;
	if (typeof raw.word !== "string" || !raw.word.trim()) return undefined;
	if (typeof raw.topicName !== "string") return undefined;
	if (!isNonNegativeInt(raw.attempts) || !isNonNegativeInt(raw.misses)) return undefined;
	if (!isNonNegativeInt(raw.missRate) || raw.missRate > 100) return undefined;
	if (typeof raw.resolved !== "boolean") return undefined;
	if (raw.latestMatched !== undefined && typeof raw.latestMatched !== "boolean") return undefined;
	if (!isNullableIsoDate(raw.lastWrongAt)) return undefined;
	if (!isNullableIsoDate(raw.lastReviewedAt)) return undefined;

	const videoPath = managedMedia(raw.videoUrl, videoMediaPattern);
	const posterPath = managedMedia(raw.thumbnailUrl, picture);
	const imagePaths = Array.isArray(raw.imageUrls)
		? raw.imageUrls.flatMap((img: unknown) => managedMedia(img, picture) ?? [])
		: [];

	return {
		entryId,
		word: raw.word.trim(),
		topicId: raw.topicId.toLowerCase(),
		topicName: raw.topicName.trim(),
		attempts: raw.attempts,
		misses: raw.misses,
		missRate: raw.missRate,
		resolved: raw.resolved,
		latestMatched: typeof raw.latestMatched === "boolean" ? raw.latestMatched : raw.resolved,
		lastWrongAt: raw.lastWrongAt,
		lastReviewedAt: raw.lastReviewedAt,
		definition: typeof raw.definition === "string" ? raw.definition.trim() : "",
		usageExample: typeof raw.usageExample === "string" ? raw.usageExample.trim() : "",
		notes: typeof raw.notes === "string" ? raw.notes.trim() : "",
		...(videoPath ? { videoPath } : {}),
		...(posterPath ? { posterPath } : {}),
		imagePaths,
		cameraExempt: raw.cameraExempt === true,
		mediaUnavailable: raw.mediaUnavailable === true,
	};
}

/**
 * Strictly decodes GET /api/v1/learning/mistakes payload.
 * Rejects malformed responses by returning undefined.
 */
export function decodeMistakesList(value: unknown): MistakesListData | undefined {
	const data = record(value);
	if (!data || !Array.isArray(data.items)) return undefined;
	if (!isNonNegativeInt(data.windowDays) || data.windowDays < 1) return undefined;

	const rawCounts = record(data.counts);
	if (
		!rawCounts ||
		!isNonNegativeInt(rawCounts.total) ||
		!isNonNegativeInt(rawCounts.unresolved) ||
		!isNonNegativeInt(rawCounts.resolved)
	) {
		return undefined;
	}

	const rawPagination = record(data.pagination);
	if (
		!rawPagination ||
		!isNonNegativeInt(rawPagination.page) ||
		rawPagination.page < 1 ||
		!isNonNegativeInt(rawPagination.pageSize) ||
		rawPagination.pageSize < 1 ||
		!isNonNegativeInt(rawPagination.total) ||
		!isNonNegativeInt(rawPagination.totalPages)
	) {
		return undefined;
	}

	const items: MistakeWordItem[] = [];
	for (const entry of data.items) {
		const decoded = decodeMistakeItem(entry);
		if (!decoded) return undefined;
		items.push(decoded);
	}

	return {
		items,
		windowDays: data.windowDays,
		counts: {
			total: rawCounts.total,
			unresolved: rawCounts.unresolved,
			resolved: rawCounts.resolved,
		},
		pagination: {
			page: rawPagination.page,
			pageSize: rawPagination.pageSize,
			total: rawPagination.total,
			totalPages: rawPagination.totalPages,
		},
	};
}

export function buildMistakesListUrl(
	page = 1,
	pageSize = MISTAKES_DEFAULT_PAGE_SIZE,
): ApiPath {
	const safePage = Math.max(1, Math.min(10_000, Math.trunc(page) || 1));
	const safeSize = Math.max(
		1,
		Math.min(MISTAKES_MAX_PAGE_SIZE, Math.trunc(pageSize) || MISTAKES_DEFAULT_PAGE_SIZE),
	);
	return `/api/v1/learning/mistakes?page=${safePage}&pageSize=${safeSize}`;
}

export function filterMistakeItems(
	items: readonly MistakeWordItem[],
	filter: MistakesFilter,
): MistakeWordItem[] {
	if (filter === "unresolved") {
		return items.filter((item) => !item.resolved);
	}
	return [...items];
}

export function toggleMistakeSelection(
	selected: readonly string[],
	entryId: string,
	maxSelection = MISTAKES_MAX_PRACTICE_LIMIT,
): string[] {
	const normalized = entryId.toLowerCase();
	if (selected.includes(normalized)) {
		return selected.filter((id) => id !== normalized);
	}
	if (selected.length >= maxSelection) {
		return [...selected];
	}
	return [...selected, normalized];
}

export function buildMistakesPracticePayload(
	selectedIds: readonly string[],
	defaultLimit = MISTAKES_DEFAULT_PRACTICE_LIMIT,
): MistakesPracticePayload {
	const uniqueValid: string[] = [];
	const seen = new Set<string>();
	for (const rawId of selectedIds) {
		const id = rawId.toLowerCase();
		if (isObjectId(id) && !seen.has(id)) {
			seen.add(id);
			uniqueValid.push(id);
			if (uniqueValid.length >= MISTAKES_MAX_PRACTICE_LIMIT) break;
		}
	}
	if (uniqueValid.length > 0) {
		return {
			entryIds: uniqueValid,
			limit: uniqueValid.length,
		};
	}
	const safeLimit = Math.max(
		1,
		Math.min(MISTAKES_MAX_PRACTICE_LIMIT, Math.trunc(defaultLimit) || MISTAKES_DEFAULT_PRACTICE_LIMIT),
	);
	return { limit: safeLimit };
}

export function formatMistakeDate(iso: string | null, now: Date = new Date()): string {
	if (!iso) return "Chưa rõ ngày";
	const ms = Date.parse(iso);
	if (!Number.isFinite(ms)) return "Chưa rõ ngày";
	const date = new Date(ms);
	const dayFormatter = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Ho_Chi_Minh",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const dateDay = dayFormatter.format(date);
	const todayDay = dayFormatter.format(now);
	const yesterdayDay = dayFormatter.format(new Date(now.getTime() - 86_400_000));
	if (dateDay === todayDay) return "Hôm nay";
	if (dateDay === yesterdayDay) return "Hôm qua";
	return new Intl.DateTimeFormat("vi-VN", {
		timeZone: "Asia/Ho_Chi_Minh",
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
	}).format(date);
}

export function fetchLearningMistakes(
	request: SessionRequest,
	options: { page?: number; pageSize?: number } = {},
	signal?: AbortSignal,
): Promise<MistakesListData> {
	return request(buildMistakesListUrl(options.page, options.pageSize), decodeMistakesList, { signal });
}

export function startMistakesPractice(
	request: SessionRequest,
	payload: MistakesPracticePayload = {},
	signal?: AbortSignal,
): Promise<PracticeSession> {
	const body: Record<string, unknown> = {};
	if (payload.entryIds && payload.entryIds.length > 0) {
		body.entryIds = payload.entryIds;
	}
	if (typeof payload.limit === "number") {
		body.limit = payload.limit;
	}
	return request(LEARNING_MISTAKES_PRACTICE_PATH, decodePracticeSession, {
		method: "POST",
		body,
		signal,
	});
}

function safeApiMessage(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const trimmed = value.replace(/\s+/g, " ").trim();
	if (!trimmed || trimmed.length > 240 || /<[a-z!/]/i.test(trimmed)) return undefined;
	return trimmed;
}

export function mapMistakesError(error: unknown, fallback: string): string {
	if (error instanceof Error && error.message === sessionExpired) return sessionExpired;
	if (error instanceof ApiError) {
		if (error.status === 401) return sessionExpired;
		if (error.status === 429) return "Bạn thao tác hơi nhanh. Vui lòng đợi vài giây rồi thử lại.";
		switch (error.code) {
			case "EMPTY_MISTAKES":
				return "Không còn từ chưa khắc phục để tạo bài luyện tập.";
			case "MISTAKES_CHANGED":
				return "Danh sách Sổ lỗi vừa thay đổi. Hãy tải lại danh sách rồi thử lại.";
			case "PRACTICE_UNAVAILABLE":
				return "Chưa đủ video và đáp án khác nhau để tạo câu hỏi luyện tập cho các từ này.";
			case "INVALID_MISTAKE_ENTRY":
				return "Một số từ bạn chọn không còn nằm trong Sổ lỗi 90 ngày. Hãy tải lại danh sách.";
			case "INVALID_LEARNING_INPUT":
				return "Tham số yêu cầu không hợp lệ. Vui lòng chọn tối đa 20 từ rồi thử lại.";
			case "GUEST_TRIAL_EXPIRED":
			case "GUEST_DATA_EXPIRED":
				return "Phiên dùng thử đã hết hạn. Hãy đăng ký hoặc đăng nhập để tiếp tục luyện tập.";
			default: {
				const msg = safeApiMessage(error.serverMessage);
				if (msg) return msg;
				if (error.status >= 500) return "Máy chủ đang bận hoặc mất kết nối. Vui lòng thử lại.";
			}
		}
	}
	return fallback;
}
