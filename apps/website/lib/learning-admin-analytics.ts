import { isObjectId } from "../app/(app)/app/tu-dien/library.ts";
import type { ApiPath } from "./app-session.ts";
import { record } from "./auth-session.ts";

export const HARD_WORDS_DEFAULT_PAGE_SIZE = 20;
export const HARD_WORDS_MAX_PAGE_SIZE = 50;

export type AdminLearningExportType = "funnel" | "hard-words" | "learners";
export type HardWordsSortKey = "wrongRate" | "cameraFailureRate" | "wrong";
export type SortDirection = "desc" | "asc";

export type FunnelDropOffStep = {
	count: number;
	rate: number;
};

export type AdminTopicFunnel = {
	topicId: string;
	topicTitle: string;
	wordCount: number;
	enrolled: number;
	started: number;
	remembered: number;
	completed: number;
	dropOff: {
		enrolledToStarted: FunnelDropOffStep;
		startedToRemembered: FunnelDropOffStep;
		rememberedToCompleted: FunnelDropOffStep;
	};
};

export type HardWordCameraReason = {
	reason: string;
	count: number;
};

export type AdminHardWordItem = {
	entryId: string;
	word: string;
	topicId: string;
	topicTitle: string;
	attempts: number;
	wrong: number;
	wrongRate: number;
	cameraAttempts: number;
	cameraFailures: number;
	cameraFailureRate: number;
	topCameraReasons: HardWordCameraReason[];
};

export type AdminHardWordsPage = {
	items: AdminHardWordItem[];
	pagination: {
		page: number;
		pageSize: number;
		total: number;
		totalPages: number;
	};
};

export type FunnelStageBar = {
	key: "enrolled" | "started" | "remembered" | "completed";
	label: string;
	count: number;
	cohortPercent: number;
	barPercent: number;
	dropOffFromPrev: FunnelDropOffStep | null;
};

const CAMERA_REASON_LABELS: Record<string, string> = {
	NO_HANDS: "Không thấy tay",
	LOW_LIGHT: "Thiếu ánh sáng",
	TOO_DARK: "Quá tối",
	BLUR: "Hình bị mờ",
	MOTION_BLUR: "Mờ chuyển động",
	OUT_OF_FRAME: "Ngoài khung hình",
	HAND_OUT_OF_FRAME: "Tay ngoài khung",
	TOO_FAR: "Quá xa camera",
	TOO_CLOSE: "Quá gần camera",
	OCCLUDED: "Tay bị che khuất",
	POSE_MISMATCH: "Sai tư thế ký hiệu",
	HAND_SHAPE_MISMATCH: "Sai hình bàn tay",
	MOVEMENT_MISMATCH: "Sai chuyển động",
	LOW_CONFIDENCE: "Độ tin cậy thấp",
	TIMEOUT: "Hết thời gian thử",
	SHORT_CLIP: "Động tác quá ngắn",
};

function isNonNegativeInt(value: unknown): value is number {
	return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isUnitRate(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

function decodeDropOffStep(value: unknown): FunnelDropOffStep | undefined {
	const raw = record(value);
	if (!raw || !isNonNegativeInt(raw.count) || !isUnitRate(raw.rate)) {
		return undefined;
	}
	return {
		count: raw.count,
		rate: raw.rate,
	};
}

/**
 * Strictly decodes GET /api/v1/admin/learning/topics/:id/funnel payload.
 * Rejects malformed payloads by returning undefined.
 */
export function decodeAdminTopicFunnel(value: unknown): AdminTopicFunnel | undefined {
	const data = record(value);
	if (!data || !isObjectId(data.topicId)) return undefined;
	if (typeof data.topicTitle !== "string") return undefined;
	if (
		!isNonNegativeInt(data.wordCount) ||
		!isNonNegativeInt(data.enrolled) ||
		!isNonNegativeInt(data.started) ||
		!isNonNegativeInt(data.remembered) ||
		!isNonNegativeInt(data.completed)
	) {
		return undefined;
	}
	const rawDropOff = record(data.dropOff);
	if (!rawDropOff) return undefined;
	const enrolledToStarted = decodeDropOffStep(rawDropOff.enrolledToStarted);
	const startedToRemembered = decodeDropOffStep(rawDropOff.startedToRemembered);
	const rememberedToCompleted = decodeDropOffStep(rawDropOff.rememberedToCompleted);
	if (!enrolledToStarted || !startedToRemembered || !rememberedToCompleted) {
		return undefined;
	}
	return {
		topicId: data.topicId.toLowerCase(),
		topicTitle: data.topicTitle.trim(),
		wordCount: data.wordCount,
		enrolled: data.enrolled,
		started: data.started,
		remembered: data.remembered,
		completed: data.completed,
		dropOff: {
			enrolledToStarted,
			startedToRemembered,
			rememberedToCompleted,
		},
	};
}

function decodeHardWordReason(value: unknown): HardWordCameraReason | undefined {
	const raw = record(value);
	if (!raw || typeof raw.reason !== "string" || !raw.reason.trim()) return undefined;
	if (!isNonNegativeInt(raw.count)) return undefined;
	return {
		reason: raw.reason.trim(),
		count: raw.count,
	};
}

function decodeHardWordItem(value: unknown): AdminHardWordItem | undefined {
	const raw = record(value);
	if (!raw || !isObjectId(raw.entryId) || !isObjectId(raw.topicId)) return undefined;
	if (typeof raw.word !== "string" || !raw.word.trim()) return undefined;
	if (typeof raw.topicTitle !== "string") return undefined;
	if (
		!isNonNegativeInt(raw.attempts) ||
		!isNonNegativeInt(raw.wrong) ||
		!isUnitRate(raw.wrongRate) ||
		!isNonNegativeInt(raw.cameraAttempts) ||
		!isNonNegativeInt(raw.cameraFailures) ||
		!isUnitRate(raw.cameraFailureRate) ||
		!Array.isArray(raw.topCameraReasons)
	) {
		return undefined;
	}
	const topCameraReasons: HardWordCameraReason[] = [];
	for (const entry of raw.topCameraReasons) {
		const decoded = decodeHardWordReason(entry);
		if (!decoded) return undefined;
		topCameraReasons.push(decoded);
	}
	return {
		entryId: raw.entryId.toLowerCase(),
		word: raw.word.trim(),
		topicId: raw.topicId.toLowerCase(),
		topicTitle: raw.topicTitle.trim(),
		attempts: raw.attempts,
		wrong: raw.wrong,
		wrongRate: raw.wrongRate,
		cameraAttempts: raw.cameraAttempts,
		cameraFailures: raw.cameraFailures,
		cameraFailureRate: raw.cameraFailureRate,
		topCameraReasons,
	};
}

/**
 * Strictly decodes GET /api/v1/admin/learning/hard-words payload.
 * Rejects malformed payloads by returning undefined.
 */
export function decodeAdminHardWordsPage(value: unknown): AdminHardWordsPage | undefined {
	const data = record(value);
	if (!data || !Array.isArray(data.items)) return undefined;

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

	const items: AdminHardWordItem[] = [];
	for (const entry of data.items) {
		const decoded = decodeHardWordItem(entry);
		if (!decoded) return undefined;
		items.push(decoded);
	}

	return {
		items,
		pagination: {
			page: rawPagination.page,
			pageSize: rawPagination.pageSize,
			total: rawPagination.total,
			totalPages: rawPagination.totalPages,
		},
	};
}

export function buildAdminTopicFunnelUrl(topicId: string): ApiPath {
	const cleanId = topicId.trim().toLowerCase();
	return `/api/v1/admin/learning/topics/${encodeURIComponent(cleanId)}/funnel`;
}

export function buildAdminHardWordsUrl(query: {
	topicId?: string;
	page?: number;
	pageSize?: number;
} = {}): ApiPath {
	const params = new URLSearchParams();
	const topicId = query.topicId?.trim().toLowerCase();
	if (topicId && isObjectId(topicId)) {
		params.set("topicId", topicId);
	}
	const page = Math.max(1, Math.min(10_000, Math.trunc(query.page ?? 1) || 1));
	const pageSize = Math.max(
		1,
		Math.min(HARD_WORDS_MAX_PAGE_SIZE, Math.trunc(query.pageSize ?? HARD_WORDS_DEFAULT_PAGE_SIZE) || HARD_WORDS_DEFAULT_PAGE_SIZE),
	);
	params.set("page", String(page));
	params.set("pageSize", String(pageSize));
	return `/api/v1/admin/learning/hard-words?${params.toString()}`;
}

export function buildAdminLearningExportUrl(type: AdminLearningExportType): ApiPath {
	return `/api/v1/admin/learning/export?type=${type}`;
}

export function buildFunnelStageBars(funnel: AdminTopicFunnel): FunnelStageBar[] {
	const base = Math.max(funnel.enrolled, 0);
	const ratioPct = (count: number) => {
		if (base <= 0) return 0;
		return Math.max(0, Math.min(100, Math.round((count / base) * 1000) / 10));
	};
	const barPct = (count: number) => {
		if (base <= 0 || count <= 0) return 0;
		return Math.max(3, Math.min(100, Math.round((count / base) * 100)));
	};

	return [
		{
			key: "enrolled",
			label: "Đăng ký",
			count: funnel.enrolled,
			cohortPercent: base > 0 ? 100 : 0,
			barPercent: funnel.enrolled > 0 ? 100 : 0,
			dropOffFromPrev: null,
		},
		{
			key: "started",
			label: "Bắt đầu",
			count: funnel.started,
			cohortPercent: ratioPct(funnel.started),
			barPercent: barPct(funnel.started),
			dropOffFromPrev: funnel.dropOff.enrolledToStarted,
		},
		{
			key: "remembered",
			label: "Đã nhớ",
			count: funnel.remembered,
			cohortPercent: ratioPct(funnel.remembered),
			barPercent: barPct(funnel.remembered),
			dropOffFromPrev: funnel.dropOff.startedToRemembered,
		},
		{
			key: "completed",
			label: "Hoàn thành",
			count: funnel.completed,
			cohortPercent: ratioPct(funnel.completed),
			barPercent: barPct(funnel.completed),
			dropOffFromPrev: funnel.dropOff.rememberedToCompleted,
		},
	];
}

export function sortHardWords(
	items: readonly AdminHardWordItem[],
	key: HardWordsSortKey,
	direction: SortDirection,
): AdminHardWordItem[] {
	const factor = direction === "asc" ? 1 : -1;
	return [...items].sort((a, b) => {
		const primary = (a[key] - b[key]) * factor;
		if (primary !== 0) return primary;
		const secondary = (b.wrongRate - a.wrongRate) || (b.wrong - a.wrong) || (b.cameraFailures - a.cameraFailures);
		if (secondary !== 0) return secondary;
		return a.entryId.localeCompare(b.entryId);
	});
}

export function formatRatePercent(rate: number): string {
	if (!Number.isFinite(rate) || rate <= 0) return "0%";
	const pct = Math.max(0, Math.min(100, Math.round(rate * 1000) / 10));
	return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1).replace(".", ",")}%`;
}

export function formatCameraReasonLabel(reason: string): string {
	const key = reason.trim().toUpperCase();
	return CAMERA_REASON_LABELS[key] ?? reason.trim();
}

export function parseCsvDownloadFilename(
	contentDisposition: string | null | undefined,
	fallbackType: AdminLearningExportType,
): string {
	const fallback = `hoc-tap-${fallbackType}.csv`;
	if (!contentDisposition) return fallback;
	const match = /filename\*?=(?:UTF-8''|"?)([^";\r\n]+)"?/i.exec(contentDisposition);
	if (!match?.[1]) return fallback;
	try {
		const decoded = decodeURIComponent(match[1].trim());
		const sanitized = decoded.replace(/[\\/:*?"<>|\r\n]+/g, "").trim();
		return sanitized.endsWith(".csv") && sanitized.length >= 5 && sanitized.length <= 100
			? sanitized
			: fallback;
	} catch {
		return fallback;
	}
}

export function analyticsToastOptions(tone: "success" | "info" | "error") {
	return {
		duration: tone === "error" ? 10000 : 6000,
		closeButton: true,
		role: tone === "error" ? ("alert" as const) : ("status" as const),
	};
}
