import type { ApiPath, createAppSession } from "./app-session.ts";
import { record } from "./auth-session.ts";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export type ContentSource = "AI_DRAFT" | "HUMAN" | "UNKNOWN";

export type ContentReviewFilterPreset = "needsReview" | "aiDraft" | "human" | "all";

export const DEFINITION_MIN = 5;
export const DEFINITION_MAX = 300;
export const USAGE_EXAMPLE_MAX = 200;
export const CONTENT_REVIEW_DEFAULT_LIMIT = 20;
export const CONTENT_REVIEW_MAX_LIMIT = 100;

export const AI_DRAFT_TRANSPARENCY_LABEL =
	"Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)";

// Keep in sync with backend/src/validation/admin.validation.ts (`unsafeContent`).
const UNSAFE_CONTENT_PATTERN =
	/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]|&(?:#x?[\da-f]+|[a-z]+);|\b(?:[a-z][a-z\d+.-]*:\/\/|mailto:|data:|javascript:|www\.)|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:[\p{L}]{2,63}|xn--[\p{L}\p{N}-]{2,59})(?![\p{L}\p{N}-])/iu;

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

export type ContentReviewItem = {
	id: string;
	word: string;
	definition: string;
	usageExample: string;
	notes: string;
	status: string;
	categoryId: string;
	categoryName: string;
	videoUrl: string;
	thumbnailUrl: string;
	contentSource: ContentSource;
	needsReview: boolean;
	reviewedAt: string | null;
	reviewedBy: string | null;
	createdBy: string;
	updatedAt: string | null;
};

export type ContentReviewCounts = {
	byContentSource: {
		AI_DRAFT: number;
		HUMAN: number;
		UNKNOWN: number;
	};
	byNeedsReview: {
		true: number;
		false: number;
	};
};

export type ContentReviewPage = {
	items: ContentReviewItem[];
	pagination: {
		page: number;
		limit: number;
		total: number;
		pages: number;
	};
	counts: ContentReviewCounts;
};

export type ContentReviewCategory = {
	id: string;
	name: string;
};

export type ContentReviewQuery = {
	preset?: ContentReviewFilterPreset;
	needsReview?: boolean;
	contentSource?: ContentSource;
	category?: string;
	search?: string;
	page?: number;
	limit?: number;
};

export type ReviewContentPayload = {
	definition?: string;
	usageExample?: string;
	markReviewed?: boolean;
};

export type ReviewFieldErrors = {
	definition?: string;
	usageExample?: string;
};

export type ReviewApiErrorInfo = {
	message: string;
	status: number;
	code: string;
	forbidden: boolean;
	conflict: boolean;
	retryable: boolean;
};

export type ReviewAuthLike = {
	id: string;
	isAdmin: boolean;
	can: (permission: string) => boolean;
};

export function isAiDraftContent(source: unknown): boolean {
	return source === "AI_DRAFT";
}

function safeNonNegInt(value: unknown, fallback = 0): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.trunc(value)
		: fallback;
}

function extractId(value: unknown): string {
	if (typeof value === "string") return value.trim();
	const obj = record(value);
	if (obj && typeof obj._id === "string") return obj._id.trim();
	if (obj && typeof obj.id === "string") return obj.id.trim();
	return "";
}

export function isSafePreviewMediaUrl(raw: unknown): string {
	if (typeof raw !== "string") return "";
	const trimmed = raw.trim();
	if (!trimmed) return "";
	if (/^\/sign-media\/(?!.*(?:\.\.|%2e|%2f|%5c))[^\s"'<>\\]+$/i.test(trimmed)) {
		return trimmed;
	}
	try {
		const parsed = new URL(trimmed);
		if (
			(parsed.protocol === "https:" || parsed.protocol === "http:") &&
			parsed.hostname.length > 0 &&
			!/[\s"'<>\\]/.test(trimmed)
		) {
			return trimmed;
		}
	} catch {
		return "";
	}
	return "";
}

export function normalizeContentSource(value: unknown): ContentSource {
	if (value === "AI_DRAFT" || value === "HUMAN") return value;
	return "UNKNOWN";
}

export function buildContentReviewUrl(query: ContentReviewQuery = {}): ApiPath {
	const params = new URLSearchParams();
	const page = Math.max(1, Math.trunc(query.page ?? 1));
	const limit = Math.min(
		CONTENT_REVIEW_MAX_LIMIT,
		Math.max(1, Math.trunc(query.limit ?? CONTENT_REVIEW_DEFAULT_LIMIT)),
	);
	params.set("page", String(page));
	params.set("limit", String(limit));

	let needsReview = query.needsReview;
	let contentSource = query.contentSource;

	if (query.preset === "needsReview") {
		needsReview = true;
		contentSource = undefined;
	} else if (query.preset === "aiDraft") {
		needsReview = undefined;
		contentSource = "AI_DRAFT";
	} else if (query.preset === "human") {
		needsReview = undefined;
		contentSource = "HUMAN";
	} else if (query.preset === "all") {
		needsReview = undefined;
		contentSource = undefined;
	}

	if (typeof needsReview === "boolean") {
		params.set("needsReview", needsReview ? "true" : "false");
	}
	if (contentSource) {
		params.set("contentSource", contentSource);
	}
	const category = (query.category ?? "").trim();
	if (category && OBJECT_ID_PATTERN.test(category)) {
		params.set("category", category);
	}
	const search = (query.search ?? "").trim().slice(0, 100);
	if (search.length > 0) {
		params.set("search", search);
	}
	return `/api/v1/admin/dictionary/content-review?${params.toString()}`;
}

export function decodeContentReviewItem(value: unknown): ContentReviewItem | null {
	const row = record(value);
	if (!row) return null;
	const id = extractId(row._id) || extractId(row.id);
	if (!id) return null;
	const category = record(row.categoryId);
	const categoryId = extractId(row.categoryId);
	const categoryName =
		category && typeof category.name === "string" && category.name.trim()
			? category.name.trim()
			: "Chưa phân loại";
	const review = record(row.contentReview);
	const needsReview = review?.needsReview === true;
	const reviewedAt =
		typeof review?.reviewedAt === "string" && review.reviewedAt.trim()
			? review.reviewedAt
			: null;
	const reviewedBy = extractId(review?.reviewedBy) || null;

	return {
		id,
		word: typeof row.word === "string" && row.word.trim() ? row.word.trim() : "Mục từ",
		definition: typeof row.definition === "string" ? row.definition : "",
		usageExample: typeof row.usageExample === "string" ? row.usageExample : "",
		notes: typeof row.notes === "string" ? row.notes : "",
		status: typeof row.status === "string" ? row.status.trim().toUpperCase() : "DRAFT",
		categoryId,
		categoryName,
		videoUrl: isSafePreviewMediaUrl(row.videoUrl),
		thumbnailUrl: isSafePreviewMediaUrl(row.thumbnailUrl),
		contentSource: normalizeContentSource(row.contentSource),
		needsReview,
		reviewedAt,
		reviewedBy,
		createdBy: extractId(row.createdBy),
		updatedAt:
			typeof row.updatedAt === "string" && row.updatedAt.trim() ? row.updatedAt : null,
	};
}

export function decodeContentReviewCounts(value: unknown): ContentReviewCounts {
	const root = record(value) ?? {};
	const bySource = record(root.byContentSource) ?? {};
	const byNeeds = record(root.byNeedsReview) ?? {};
	return {
		byContentSource: {
			AI_DRAFT: safeNonNegInt(bySource.AI_DRAFT),
			HUMAN: safeNonNegInt(bySource.HUMAN),
			UNKNOWN: safeNonNegInt(bySource.UNKNOWN),
		},
		byNeedsReview: {
			true: safeNonNegInt(byNeeds.true),
			false: safeNonNegInt(byNeeds.false),
		},
	};
}

export function decodeContentReviewPage(value: unknown): ContentReviewPage {
	const root = record(value) ?? {};
	const rawItems = Array.isArray(root.items) ? root.items : [];
	const items: ContentReviewItem[] = [];
	for (const raw of rawItems) {
		const decoded = decodeContentReviewItem(raw);
		if (decoded) items.push(decoded);
	}
	const pagination = record(root.pagination) ?? {};
	const total = safeNonNegInt(pagination.total, items.length);
	const limit = Math.max(1, safeNonNegInt(pagination.limit, CONTENT_REVIEW_DEFAULT_LIMIT));
	const page = Math.max(1, safeNonNegInt(pagination.page, 1));
	const pages = Math.max(
		1,
		safeNonNegInt(pagination.pages, Math.ceil(total / limit) || 1),
	);
	return {
		items,
		pagination: { page, limit, total, pages },
		counts: decodeContentReviewCounts(root.counts),
	};
}

export function decodeContentReviewCategories(value: unknown): ContentReviewCategory[] {
	const list = Array.isArray(value)
		? value
		: Array.isArray(record(value)?.items)
			? (record(value)?.items as unknown[])
			: [];
	const out: ContentReviewCategory[] = [];
	const seen = new Set<string>();
	for (const raw of list) {
		const row = record(raw);
		if (!row) continue;
		const id = extractId(row._id) || extractId(row.id);
		const name = typeof row.name === "string" ? row.name.trim() : "";
		if (!id || !OBJECT_ID_PATTERN.test(id) || !name || seen.has(id)) continue;
		seen.add(id);
		out.push({ id, name });
	}
	return out;
}

export function validateReviewDefinition(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (trimmed.length < DEFINITION_MIN) {
		return `Định nghĩa cần ít nhất ${DEFINITION_MIN} ký tự.`;
	}
	if (trimmed.length > DEFINITION_MAX) {
		return `Định nghĩa tối đa ${DEFINITION_MAX} ký tự.`;
	}
	if (UNSAFE_CONTENT_PATTERN.test(trimmed)) {
		return "Chỉ dùng văn bản thuần, không chứa thẻ HTML, đường dẫn web hoặc ký tự điều khiển.";
	}
	return undefined;
}

export function validateReviewUsageExample(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (trimmed.length > USAGE_EXAMPLE_MAX) {
		return `Ví dụ sử dụng tối đa ${USAGE_EXAMPLE_MAX} ký tự.`;
	}
	if (trimmed.length > 0 && UNSAFE_CONTENT_PATTERN.test(trimmed)) {
		return "Chỉ dùng văn bản thuần, không chứa thẻ HTML, đường dẫn web hoặc ký tự điều khiển.";
	}
	return undefined;
}

export function validateReviewFields(input: {
	definition: string;
	usageExample: string;
}): {
	errors: ReviewFieldErrors;
	valid: boolean;
	trimmed: { definition: string; usageExample: string };
} {
	const trimmed = {
		definition: input.definition.trim(),
		usageExample: input.usageExample.trim(),
	};
	const errors: ReviewFieldErrors = {};
	const defError = validateReviewDefinition(trimmed.definition);
	if (defError) errors.definition = defError;
	const exError = validateReviewUsageExample(trimmed.usageExample);
	if (exError) errors.usageExample = exError;
	return {
		errors,
		valid: !errors.definition && !errors.usageExample,
		trimmed,
	};
}

export function buildReviewPatchBody(
	original: Pick<ContentReviewItem, "definition" | "usageExample">,
	draft?: { definition: string; usageExample: string },
): ReviewContentPayload {
	if (!draft) {
		return { markReviewed: true };
	}
	const nextDef = draft.definition.trim();
	const nextEx = draft.usageExample.trim();
	const body: ReviewContentPayload = {};
	if (nextDef !== original.definition.trim()) {
		body.definition = nextDef;
	}
	if (nextEx !== original.usageExample.trim()) {
		body.usageExample = nextEx;
	}
	body.markReviewed = true;
	return body;
}

export function canReviewEntry(
	auth: ReviewAuthLike,
	item: Pick<ContentReviewItem, "status" | "createdBy">,
): boolean {
	if (!auth.can("dictionary:write")) return false;
	const status = item.status.toUpperCase();
	if (status === "PUBLISHED" && !auth.can("content:publish")) return false;
	if (
		!auth.can("content:publish") &&
		!auth.isAdmin &&
		(status !== "DRAFT" || !auth.id || item.createdBy !== auth.id)
	) {
		return false;
	}
	return true;
}

export function mapContentReviewError(
	error: unknown,
	context: "load" | "save",
): ReviewApiErrorInfo {
	const err = record(error);
	const status = typeof err?.status === "number" ? err.status : 0;
	const code = typeof err?.code === "string" ? err.code.trim().toUpperCase() : "";

	if (
		status === 403 ||
		code === "AUTH_FORBIDDEN" ||
		code === "FORBIDDEN" ||
		code === "RBAC_INSUFFICIENT_PERMISSIONS" ||
		code === "RBAC_FORBIDDEN_ACTION"
	) {
		return {
			message:
				context === "load"
					? "Bạn không có quyền xem danh sách duyệt nội dung."
					: "Bạn không có quyền chỉnh sửa hoặc duyệt mục nội dung này (403).",
			status: status || 403,
			code: code || "AUTH_FORBIDDEN",
			forbidden: true,
			conflict: false,
			retryable: false,
		};
	}

	if (status === 409 || code === "CONFLICT") {
		return {
			message:
				"Mục này vừa được người khác cập nhật (409). Hãy tải lại danh sách để xem bản mới nhất.",
			status: status || 409,
			code: code || "CONFLICT",
			forbidden: false,
			conflict: true,
			retryable: true,
		};
	}

	if (status === 404 || code === "NOT_FOUND" || code === "DICT_ENTRY_NOT_FOUND") {
		return {
			message: "Không tìm thấy mục từ này. Có thể mục đã bị xóa hoặc chuyển trạng thái.",
			status: status || 404,
			code: code || "NOT_FOUND",
			forbidden: false,
			conflict: false,
			retryable: true,
		};
	}

	if (status === 400 || status === 422 || code === "VALIDATION_ERROR" || code === "BAD_REQUEST") {
		return {
			message:
				"Nội dung chưa hợp lệ theo quy định máy chủ (chỉ dùng văn bản thuần, đúng giới hạn ký tự).",
			status: status || 400,
			code: code || "VALIDATION_ERROR",
			forbidden: false,
			conflict: false,
			retryable: false,
		};
	}

	return {
		message:
			context === "load"
				? "Không thể tải danh sách duyệt nội dung. Hãy kiểm tra kết nối mạng và thử lại."
				: "Lỗi kết nối mạng khi lưu. Nội dung bạn đang sửa vẫn được giữ nguyên; hãy thử lại.",
		status,
		code: code || "NETWORK_ERROR",
		forbidden: false,
		conflict: false,
		retryable: true,
	};
}

export function fetchContentReviewList(
	request: SessionRequest,
	query: ContentReviewQuery,
	signal?: AbortSignal,
): Promise<ContentReviewPage> {
	return request(buildContentReviewUrl(query), decodeContentReviewPage, { signal });
}

export function fetchContentReviewSummary(
	request: SessionRequest,
	signal?: AbortSignal,
): Promise<ContentReviewCounts> {
	return request(
		buildContentReviewUrl({ preset: "all", page: 1, limit: 1 }),
		(raw) => decodeContentReviewPage(raw).counts,
		{ signal },
	);
}

export function patchDictionaryContentReview(
	request: SessionRequest,
	id: string,
	body: ReviewContentPayload,
	signal?: AbortSignal,
): Promise<ContentReviewItem | null> {
	return request(
		`/api/v1/admin/dictionary/${id}/content`,
		decodeContentReviewItem,
		{
			method: "PATCH",
			body,
			signal,
		},
	);
}
