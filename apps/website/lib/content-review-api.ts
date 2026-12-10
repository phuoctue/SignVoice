import type { ApiPath, createAppSession } from "./app-session.ts";
import { record } from "./auth-session.ts";
import { normalizePreviewMediaUrl } from "./preview-media-url.ts";
import {decodeMeaningEn, validateMeaningText, type MeaningEn, type MeaningEnInput} from "@signvoice/api-client/dictionary-meaning";

export type SessionRequest = ReturnType<typeof createAppSession>["request"];

export type ContentSource = "AI_DRAFT" | "HUMAN" | "UNKNOWN";

export type EditorialReviewStatus =
	| "UNREVIEWED"
	| "CHANGES_REQUESTED"
	| "APPROVED";

export type MediaRightsState =
	| "UNKNOWN"
	| "OWNER_APPROVED"
	| "CLEARED"
	| "RESTRICTED";

export type OriginalSource =
	| "VSL400"
	| "VIESIGN_10K"
	| "DICTNEW"
	| "LEGACY_NOTES"
	| "AI_DRAFT"
	| "HUMAN"
	| "UNKNOWN";

export type PriorityReason =
	| "REPORTED"
	| "HARD_WORD"
	| "UNREVIEWED"
	| "UNKNOWN_SOURCE"
	| "OTHER";

export type ContentReviewQueueTab =
	| "reported"
	| "hardWord"
	| "unreviewed"
	| "unknownSource"
	| "all";

export type ContentReviewSort = "priority" | "updatedAt";

export type ContentReviewFilterPreset =
	| "needsReview"
	| "aiDraft"
	| "human"
	| "all";

export const DEFINITION_MIN = 5;
export const DEFINITION_MAX = 300;
export const USAGE_EXAMPLE_MAX = 200;
export const NOTE_MAX = 1000;
export const EVIDENCE_REF_MAX = 2000;
export const CONTENT_REVIEW_DEFAULT_LIMIT = 20;
export const CONTENT_REVIEW_MAX_LIMIT = 50;

export const AI_DRAFT_TRANSPARENCY_LABEL =
	"Nghĩa tham khảo (soạn bằng AI, đang chờ biên tập)";

// Keep in sync with backend/src/validation/admin.validation.ts (`unsafeContent`).
const UNSAFE_CONTENT_PATTERN =
	/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>]|&(?:#x?[\da-f]+|[a-z]+);|\b(?:[a-z][a-z\d+.-]*:\/\/|mailto:|data:|javascript:|www\.)|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:[\p{L}]{2,63}|xn--[\p{L}\p{N}-]{2,59})(?![\p{L}\p{N}-])/iu;

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

export type ReviewChecklist = {
	meaning: boolean;
	example: boolean;
	videoMatch: boolean;
	rights: boolean;
};

export type ContentProvenance = {
	originalSource: OriginalSource;
	sourceRef: string;
	importedAt: string | null;
	generatedAt: string | null;
	modelVersion: string | null;
};

export type EditorialReviewInfo = {
	status: EditorialReviewStatus;
	version: number;
	reviewerId: string | null;
	reviewedAt: string | null;
	checklist: ReviewChecklist;
	note: string;
};

export type MediaRightsInfo = {
	state: MediaRightsState;
	evidenceRef: string;
};

export type ContentReviewItem = {
  meaningEn?: MeaningEn;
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
	referenceMissing: boolean;
	contentSource: ContentSource;
	needsReview: boolean;
	reviewedAt: string | null;
	reviewedBy: string | null;
	createdBy: string;
	updatedAt: string | null;
	provenance: ContentProvenance;
	editorialReview: EditorialReviewInfo;
	mediaRights: MediaRightsInfo;
	priority: number;
	priorityReason: PriorityReason;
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
	nextCursor: string | null;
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
  meaningEnStatus?: MeaningEnInput["status"];
  meaningEnSource?: MeaningEnInput["source"];
	tab?: ContentReviewQueueTab;
	preset?: ContentReviewFilterPreset;
	reviewStatus?: EditorialReviewStatus;
	rights?: MediaRightsState;
	source?: OriginalSource;
	sort?: ContentReviewSort;
	needsReview?: boolean;
	contentSource?: ContentSource;
	category?: string;
	search?: string;
	page?: number;
	pageSize?: number;
	limit?: number;
	cursor?: string | null;
};

export type ReviewContentPayload = {
  meaningEn?: MeaningEnInput;
	expectedVersion?: number;
	definition?: string;
	usageExample?: string;
	status?: EditorialReviewStatus;
	checklist?: ReviewChecklist;
	mediaRights?: {
		state: MediaRightsState;
		evidenceRef?: string;
	};
	note?: string;
	markReviewed?: boolean;
};

export type EditorialDraft = {
  meaningEn?: MeaningEnInput;
	definition: string;
	usageExample: string;
	checklist: ReviewChecklist;
	mediaRights: MediaRightsInfo;
	note: string;
};

export type ReviewFieldErrors = {
  meaningEn?: string;
	definition?: string;
	usageExample?: string;
	note?: string;
	evidenceRef?: string;
};

export type ApprovalBlockerCode =
	| "MISSING_VIDEO"
	| "CHECK_MEANING"
	| "CHECK_EXAMPLE"
	| "CHECK_VIDEO"
	| "CHECK_RIGHTS"
	| "RIGHTS_UNRESOLVED"
	| "MISSING_EVIDENCE"
	| "INVALID_FIELDS";

export type ApprovalBlocker = {
	code: ApprovalBlockerCode;
	message: string;
};

export type ReviewApiErrorInfo = {
	message: string;
	status: number;
	code: string;
	forbidden: boolean;
	conflict: boolean;
	invalidReview: boolean;
	notFound: boolean;
	retryable: boolean;
};

export type ReviewAuthLike = {
	id: string;
	isAdmin: boolean;
	can: (permission: string) => boolean;
};

export type DiffSegment = {
	type: "same" | "remove" | "add";
	text: string;
};

export function emptyReviewChecklist(): ReviewChecklist {
	return {
		meaning: false,
		example: false,
		videoMatch: false,
		rights: false,
	};
}

export function createEditorialDraft(item: ContentReviewItem): EditorialDraft {
	return {
    meaningEn: item.meaningEn ? {text: item.meaningEn.text, source: item.meaningEn.source, status: item.meaningEn.status} : {text: "", source: "EDITOR", status: "DRAFT"},
		definition: item.definition,
		usageExample: item.usageExample,
		checklist: { ...item.editorialReview.checklist },
		mediaRights: { ...item.mediaRights },
		note: item.editorialReview.note,
	};
}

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

function optionalIsoString(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function isSafePreviewMediaUrl(raw: unknown): string {
	return normalizePreviewMediaUrl(raw);
}

export function formatSafeEvidenceUrl(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	const trimmed = raw.trim();
	if (!trimmed || /[\s"'<>\\]/.test(trimmed)) return null;
	try {
		const parsed = new URL(trimmed);
		if (
			(parsed.protocol === "https:" || parsed.protocol === "http:") &&
			parsed.hostname.length > 0
		) {
			return trimmed;
		}
	} catch {
		return null;
	}
	return null;
}

export function normalizeContentSource(value: unknown): ContentSource {
	if (value === "AI_DRAFT" || value === "HUMAN") return value;
	return "UNKNOWN";
}

export function normalizeEditorialStatus(value: unknown): EditorialReviewStatus {
	if (
		value === "UNREVIEWED" ||
		value === "CHANGES_REQUESTED" ||
		value === "APPROVED"
	) {
		return value;
	}
	return "UNREVIEWED";
}

export function normalizeMediaRightsState(value: unknown): MediaRightsState {
	if (
		value === "UNKNOWN" ||
		value === "OWNER_APPROVED" ||
		value === "CLEARED" ||
		value === "RESTRICTED"
	) {
		return value;
	}
	return "UNKNOWN";
}

export function normalizeOriginalSource(
	value: unknown,
	fallbackContentSource: ContentSource = "UNKNOWN",
): OriginalSource {
	switch (value) {
		case "VSL400":
		case "VIESIGN_10K":
		case "DICTNEW":
		case "LEGACY_NOTES":
		case "AI_DRAFT":
		case "HUMAN":
		case "UNKNOWN":
			return value;
		default:
			return fallbackContentSource;
	}
}

export function normalizePriorityReason(
	value: unknown,
	priorityFallback = 4,
): PriorityReason {
	switch (value) {
		case "REPORTED":
		case "HARD_WORD":
		case "UNREVIEWED":
		case "UNKNOWN_SOURCE":
		case "OTHER":
			return value;
		default:
			if (priorityFallback === 0) return "REPORTED";
			if (priorityFallback === 1) return "HARD_WORD";
			if (priorityFallback === 2) return "UNREVIEWED";
			if (priorityFallback === 3) return "UNKNOWN_SOURCE";
			return "OTHER";
	}
}

export function buildContentReviewUrl(query: ContentReviewQuery = {}): ApiPath {
	const params = new URLSearchParams();
	const cursor =
		typeof query.cursor === "string" ? query.cursor.trim() : "";
	const rawSize = query.pageSize ?? query.limit ?? CONTENT_REVIEW_DEFAULT_LIMIT;
	const pageSize = Math.min(
		CONTENT_REVIEW_MAX_LIMIT,
		Math.max(1, Math.trunc(rawSize)),
	);

	if (cursor.length > 0) {
		params.set("pageSize", String(pageSize));
		params.set("cursor", cursor);
	} else if (query.pageSize !== undefined || query.tab !== undefined) {
		params.set("pageSize", String(pageSize));
	} else {
		const page = Math.max(1, Math.trunc(query.page ?? 1));
		params.set("page", String(page));
		params.set("limit", String(pageSize));
	}

	let reviewStatus = query.reviewStatus;
	let source = query.source;
	const rights = query.rights;
	let needsReview = query.needsReview;
	let contentSource = query.contentSource;
	let sort: ContentReviewSort | undefined = query.sort;

	if (query.tab) {
		sort = sort ?? "priority";
		if (query.tab === "unreviewed") {
			reviewStatus = "UNREVIEWED";
			source = undefined;
		} else if (query.tab === "unknownSource") {
			source = "UNKNOWN";
		} else if (query.tab === "reported" || query.tab === "hardWord") {
			sort = "priority";
		}
	} else if (query.preset) {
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
	}

	if (sort) {
		params.set("sort", sort);
	}
	if (reviewStatus) {
		params.set("reviewStatus", reviewStatus);
	}
	if (rights) {
		params.set("rights", rights);
	}
	if (source) {
		params.set("source", source);
	}
  if (query.meaningEnStatus) params.set("meaningEnStatus", query.meaningEnStatus);
  if (query.meaningEnSource) params.set("meaningEnSource", query.meaningEnSource);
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
	const legacyReview = record(row.contentReview);
	const needsReview = legacyReview?.needsReview === true;
	const reviewedAt = optionalIsoString(legacyReview?.reviewedAt);
	const reviewedBy = extractId(legacyReview?.reviewedBy) || null;
	const contentSource = normalizeContentSource(row.contentSource);

	const rawProv = record(row.provenance);
	const provenance: ContentProvenance = {
		originalSource: normalizeOriginalSource(rawProv?.originalSource, contentSource),
		sourceRef: typeof rawProv?.sourceRef === "string" ? rawProv.sourceRef.trim() : "",
		importedAt: optionalIsoString(rawProv?.importedAt),
		generatedAt: optionalIsoString(rawProv?.generatedAt),
		modelVersion:
			typeof rawProv?.modelVersion === "string" && rawProv.modelVersion.trim()
				? rawProv.modelVersion.trim()
				: null,
	};

	const rawEditorial = record(row.editorialReview);
	const rawCheck = record(rawEditorial?.checklist);
	const editorialReview: EditorialReviewInfo = {
		status: normalizeEditorialStatus(rawEditorial?.status),
		version: safeNonNegInt(rawEditorial?.version, 0),
		reviewerId: extractId(rawEditorial?.reviewerId) || null,
		reviewedAt: optionalIsoString(rawEditorial?.reviewedAt),
		checklist: {
			meaning: rawCheck?.meaning === true,
			example: rawCheck?.example === true,
			videoMatch: rawCheck?.videoMatch === true,
			rights: rawCheck?.rights === true,
		},
		note: typeof rawEditorial?.note === "string" ? rawEditorial.note : "",
	};

	const rawRights = record(row.mediaRights);
	const mediaRights: MediaRightsInfo = {
		state: normalizeMediaRightsState(rawRights?.state),
		evidenceRef:
			typeof rawRights?.evidenceRef === "string" ? rawRights.evidenceRef.trim() : "",
	};

	const priority =
		typeof row.priority === "number" &&
		Number.isInteger(row.priority) &&
		row.priority >= 0 &&
		row.priority <= 4
			? row.priority
			: editorialReview.status === "UNREVIEWED"
				? 2
				: provenance.originalSource === "UNKNOWN"
					? 3
					: 4;
	const priorityReason = normalizePriorityReason(row.priorityReason, priority);

	return {
		id,
		word:
			typeof row.word === "string" && row.word.trim() ? row.word.trim() : "Mục từ",
		definition: typeof row.definition === "string" ? row.definition : "",
    meaningEn: decodeMeaningEn(row.meaningEn),
		usageExample: typeof row.usageExample === "string" ? row.usageExample : "",
		notes: typeof row.notes === "string" ? row.notes : "",
		status:
			typeof row.status === "string" ? row.status.trim().toUpperCase() : "DRAFT",
		categoryId,
		categoryName,
		videoUrl: isSafePreviewMediaUrl(row.videoUrl),
		thumbnailUrl: isSafePreviewMediaUrl(row.thumbnailUrl),
		referenceMissing: row.referenceMissing === true,
		contentSource,
		needsReview,
		reviewedAt,
		reviewedBy,
		createdBy: extractId(row.createdBy),
		updatedAt: optionalIsoString(row.updatedAt),
		provenance,
		editorialReview,
		mediaRights,
		priority,
		priorityReason,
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
	const nextCursor =
		typeof root.nextCursor === "string" && root.nextCursor.trim().length > 0
			? root.nextCursor.trim()
			: null;
	const pagination = record(root.pagination) ?? {};
	const total = safeNonNegInt(pagination.total, items.length);
	const limit = Math.max(
		1,
		safeNonNegInt(pagination.limit, CONTENT_REVIEW_DEFAULT_LIMIT),
	);
	const page = Math.max(1, safeNonNegInt(pagination.page, 1));
	const pages = Math.max(
		1,
		safeNonNegInt(pagination.pages, Math.ceil(total / limit) || 1),
	);
	return {
		items,
		nextCursor,
		pagination: { page, limit, total, pages },
		counts: decodeContentReviewCounts(root.counts),
	};
}

export function decodeContentReviewCategories(
	value: unknown,
): ContentReviewCategory[] {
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

export function validateReviewNote(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (trimmed.length > NOTE_MAX) {
		return `Ghi chú tối đa ${NOTE_MAX} ký tự.`;
	}
	if (trimmed.length > 0 && UNSAFE_CONTENT_PATTERN.test(trimmed)) {
		return "Ghi chú chỉ dùng văn bản thuần, không chứa thẻ HTML, đường dẫn web hoặc ký tự điều khiển.";
	}
	return undefined;
}

export function validateEvidenceRef(raw: string): string | undefined {
	const trimmed = raw.trim();
	if (trimmed.length > EVIDENCE_REF_MAX) {
		return `Mã/liên kết chứng từ tối đa ${EVIDENCE_REF_MAX} ký tự.`;
	}
	return undefined;
}

export function validateReviewFields(input: {
  meaningEn?: MeaningEnInput;
	definition: string;
	usageExample: string;
	note?: string;
	evidenceRef?: string;
}): {
	errors: ReviewFieldErrors;
	valid: boolean;
	trimmed: {
		definition: string;
		usageExample: string;
		note: string;
		evidenceRef: string;
	};
} {
	const trimmed = {
		definition: input.definition.trim(),
		usageExample: input.usageExample.trim(),
		note: (input.note ?? "").trim(),
		evidenceRef: (input.evidenceRef ?? "").trim(),
	};
	const errors: ReviewFieldErrors = {};
  if (input.meaningEn?.text) errors.meaningEn = validateMeaningText(input.meaningEn.text);
	const defError = validateReviewDefinition(trimmed.definition);
	if (defError) errors.definition = defError;
	const exError = validateReviewUsageExample(trimmed.usageExample);
	if (exError) errors.usageExample = exError;
	const noteError = validateReviewNote(trimmed.note);
	if (noteError) errors.note = noteError;
	const evidenceError = validateEvidenceRef(trimmed.evidenceRef);
	if (evidenceError) errors.evidenceRef = evidenceError;
	return {
		errors,
		valid:
      !errors.meaningEn &&
			!errors.definition &&
			!errors.usageExample &&
			!errors.note &&
			!errors.evidenceRef,
		trimmed,
	};
}

export function evaluateApprovalReadiness(
	item: Pick<ContentReviewItem, "videoUrl" | "referenceMissing">,
	draft: EditorialDraft,
): { canApprove: boolean; blockers: ApprovalBlocker[] } {
	const blockers: ApprovalBlocker[] = [];
	if (!item.videoUrl || item.referenceMissing) {
		blockers.push({
			code: "MISSING_VIDEO",
			message: "Cần có video hợp lệ (không thiếu tham chiếu) trước khi duyệt.",
		});
	}
	if (!draft.checklist.meaning) {
		blockers.push({
			code: "CHECK_MEANING",
			message: "Chưa đánh dấu kiểm tra: Nghĩa đúng.",
		});
	}
	if (!draft.checklist.example) {
		blockers.push({
			code: "CHECK_EXAMPLE",
			message: "Chưa đánh dấu kiểm tra: Ví dụ đúng.",
		});
	}
	if (!draft.checklist.videoMatch) {
		blockers.push({
			code: "CHECK_VIDEO",
			message: "Chưa đánh dấu kiểm tra: Video khớp từ.",
		});
	}
	if (!draft.checklist.rights) {
		blockers.push({
			code: "CHECK_RIGHTS",
			message: "Chưa đánh dấu kiểm tra: Quyền media rõ.",
		});
	}
	if (
		draft.mediaRights.state !== "OWNER_APPROVED" &&
		draft.mediaRights.state !== "CLEARED"
	) {
		blockers.push({
			code: "RIGHTS_UNRESOLVED",
			message:
				"Quyền media phải là Chủ dự án duyệt hoặc Đã có chứng từ quyền (không duyệt mục Chưa rõ/Hạn chế).",
		});
	}
	if (!draft.mediaRights.evidenceRef.trim()) {
		blockers.push({
			code: "MISSING_EVIDENCE",
			message: "Cần nhập mã hoặc liên kết chứng từ quyền media.",
		});
	}
	const fieldCheck = validateReviewFields({
    meaningEn: draft.meaningEn,
		definition: draft.definition,
		usageExample: draft.usageExample,
		note: draft.note,
		evidenceRef: draft.mediaRights.evidenceRef,
	});
	if (!fieldCheck.valid) {
		blockers.push({
			code: "INVALID_FIELDS",
			message: "Vui lòng sửa các lỗi định dạng nội dung trước khi duyệt.",
		});
	}
	return {
		canApprove: blockers.length === 0,
		blockers,
	};
}

export function buildEditorialPatchBody(
	original: Pick<
		ContentReviewItem,
		"definition" | "usageExample" | "editorialReview" | "meaningEn"
	> & Partial<Pick<ContentReviewItem, "mediaRights">>,
	draft: EditorialDraft,
	targetStatus: EditorialReviewStatus,
): ReviewContentPayload {
	const nextDef = draft.definition.trim();
	const nextEx = draft.usageExample.trim();
	const nextNote = draft.note.trim();
	const nextEvidence = draft.mediaRights.evidenceRef.trim();

	const body: ReviewContentPayload = {
		expectedVersion: original.editorialReview.version,
		status: targetStatus,
		checklist: {
			meaning: Boolean(draft.checklist.meaning),
			example: Boolean(draft.checklist.example),
			videoMatch: Boolean(draft.checklist.videoMatch),
			rights: Boolean(draft.checklist.rights),
		},
		mediaRights: {
			state: draft.mediaRights.state,
			...(nextEvidence.length > 0 ? { evidenceRef: nextEvidence } : {}),
		},
		note: nextNote,
	};

	if (nextDef !== original.definition.trim()) {
		body.definition = nextDef;
	}
	if (nextEx !== original.usageExample.trim()) {
		body.usageExample = nextEx;
	}
  if (draft.meaningEn && isMeaningEnChanged(original, draft)) {
    body.meaningEn = {...draft.meaningEn, text: draft.meaningEn.text.trim()};
    if (body.definition === undefined && body.usageExample === undefined && nextNote === original.editorialReview.note.trim() &&
      JSON.stringify(draft.checklist) === JSON.stringify(original.editorialReview.checklist) &&
      original.mediaRights && draft.mediaRights.state === original.mediaRights.state &&
      nextEvidence === original.mediaRights.evidenceRef.trim() &&
      (targetStatus === original.editorialReview.status || targetStatus === "UNREVIEWED")) {
      return {expectedVersion: original.editorialReview.version, meaningEn: body.meaningEn};
    }
  }
	return body;
}

export function isMeaningEnChanged(original: {meaningEn?: MeaningEnInput}, draft: {meaningEn?: MeaningEnInput}) {
  if (!draft.meaningEn || !original.meaningEn && !draft.meaningEn.text.trim()) return false;
  return draft.meaningEn.text.trim() !== (original.meaningEn?.text.trim() ?? "") ||
    draft.meaningEn.source !== original.meaningEn?.source || draft.meaningEn.status !== original.meaningEn?.status;
}

/** Compatibility helper preserved for legacy callers/tests. */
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

export function explainReviewPermissionLock(
	auth: ReviewAuthLike,
	item: Pick<ContentReviewItem, "status" | "createdBy">,
): string {
	if (!auth.can("dictionary:write")) {
		return "Tài khoản của bạn chỉ có quyền xem (dictionary:read). Các thao tác lưu nháp, yêu cầu sửa và duyệt đang được ẩn.";
	}
	const status = item.status.toUpperCase();
	if (status === "PUBLISHED" && !auth.can("content:publish")) {
		return "Mục này đã xuất bản. Cần quyền xuất bản (content:publish) để chỉnh sửa hoặc duyệt.";
	}
	if (!auth.can("content:publish") && !auth.isAdmin) {
		return "Bạn chỉ có thể biên tập bản nháp do chính mình tạo.";
	}
	return "Bạn không có quyền thao tác với mục nội dung này.";
}

export function mapContentReviewError(
	error: unknown,
	context: "load" | "save",
): ReviewApiErrorInfo {
	const err = record(error);
	const status = typeof err?.status === "number" ? err.status : 0;
	const code =
		typeof err?.code === "string" ? err.code.trim().toUpperCase() : "";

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
					? "Bạn không có quyền xem danh sách duyệt nội dung (403)."
					: "Bạn không có quyền chỉnh sửa hoặc duyệt mục nội dung này (403).",
			status: status || 403,
			code: code || "AUTH_FORBIDDEN",
			forbidden: true,
			conflict: false,
			invalidReview: false,
			notFound: false,
			retryable: false,
		};
	}

	if (
		status === 409 ||
		code === "CONTENT_REVIEW_CONFLICT" ||
		code === "CONFLICT"
	) {
		return {
			message:
				"Có người vừa cập nhật mục này (409). Hãy tải lại và so sánh bản mới trước khi lưu tiếp.",
			status: status || 409,
			code: code || "CONTENT_REVIEW_CONFLICT",
			forbidden: false,
			conflict: true,
			invalidReview: false,
			notFound: false,
			retryable: true,
		};
	}

	if (status === 422 || code === "CONTENT_REVIEW_INVALID") {
		return {
			message:
				"Chưa đủ điều kiện duyệt (422): cần đủ 4 mục kiểm tra, video hợp lệ và quyền media đã xác nhận kèm chứng từ.",
			status: status || 422,
			code: code || "CONTENT_REVIEW_INVALID",
			forbidden: false,
			conflict: false,
			invalidReview: true,
			notFound: false,
			retryable: false,
		};
	}

	if (
		status === 404 ||
		code === "NOT_FOUND" ||
		code === "DICT_ENTRY_NOT_FOUND"
	) {
		return {
			message:
				"Không tìm thấy mục từ này (404). Có thể mục đã bị xóa; hãy làm mới hàng chờ.",
			status: status || 404,
			code: code || "NOT_FOUND",
			forbidden: false,
			conflict: false,
			invalidReview: false,
			notFound: true,
			retryable: true,
		};
	}

	if (status === 400 || code === "VALIDATION_ERROR" || code === "BAD_REQUEST") {
		return {
			message:
				context === "load"
					? "Bộ lọc hoặc con trỏ trang không còn hợp lệ (400). Hãy làm mới từ trang đầu."
					: "Nội dung chưa hợp lệ theo quy định máy chủ (400): chỉ dùng văn bản thuần, đúng giới hạn ký tự.",
			status: status || 400,
			code: code || "VALIDATION_ERROR",
			forbidden: false,
			conflict: false,
			invalidReview: false,
			notFound: false,
			retryable: context === "load",
		};
	}

	if (status === 401 || code === "AUTH_REQUIRED") {
		return {
			message: "Phiên đăng nhập đã hết hạn (401). Vui lòng đăng nhập lại.",
			status: status || 401,
			code: code || "AUTH_REQUIRED",
			forbidden: false,
			conflict: false,
			invalidReview: false,
			notFound: false,
			retryable: false,
		};
	}

	if (status >= 500) {
		return {
			message:
				context === "load"
					? "Máy chủ gặp sự cố hoặc quá thời gian khi tải hàng chờ. Hãy thử lại."
					: "Máy chủ gặp sự cố khi lưu (500). Bản nháp của bạn vẫn được giữ nguyên; hãy thử lại.",
			status,
			code: code || "SERVER_ERROR",
			forbidden: false,
			conflict: false,
			invalidReview: false,
			notFound: false,
			retryable: true,
		};
	}

	return {
		message:
			context === "load"
				? "Không thể tải hàng chờ duyệt nội dung. Hãy kiểm tra kết nối mạng và thử lại."
				: "Lỗi kết nối mạng khi lưu. Nội dung bạn đang sửa vẫn được giữ nguyên; hãy thử lại.",
		status,
		code: code || "NETWORK_ERROR",
		forbidden: false,
		conflict: false,
		invalidReview: false,
		notFound: false,
		retryable: true,
	};
}

/** Word-level diff for comparing editable definition/example against the current server value. */
export function computeTextDiff(before: string, after: string): DiffSegment[] {
	const left = before.trim();
	const right = after.trim();
	if (left === right) {
		return left ? [{ type: "same", text: left }] : [];
	}
	if (!left) return [{ type: "add", text: right }];
	if (!right) return [{ type: "remove", text: left }];

	const a = left.split(/(\s+)/).filter((token) => token.length > 0);
	const b = right.split(/(\s+)/).filter((token) => token.length > 0);

	// Guard against pathological inputs; definition/example are <= 300 chars.
	if (a.length * b.length > 16000) {
		return [
			{ type: "remove", text: left },
			{ type: "add", text: right },
		];
	}

	const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
		new Array<number>(b.length + 1).fill(0),
	);
	for (let i = a.length - 1; i >= 0; i -= 1) {
		for (let j = b.length - 1; j >= 0; j -= 1) {
			if (a[i] === b[j]) {
				dp[i][j] = dp[i + 1][j + 1] + 1;
			} else {
				dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
			}
		}
	}

	const raw: DiffSegment[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) {
			raw.push({ type: "same", text: a[i] });
			i += 1;
			j += 1;
		} else if (dp[i + 1][j] >= dp[i][j + 1]) {
			raw.push({ type: "remove", text: a[i] });
			i += 1;
		} else {
			raw.push({ type: "add", text: b[j] });
			j += 1;
		}
	}
	while (i < a.length) {
		raw.push({ type: "remove", text: a[i] });
		i += 1;
	}
	while (j < b.length) {
		raw.push({ type: "add", text: b[j] });
		j += 1;
	}

	const merged: DiffSegment[] = [];
	for (const seg of raw) {
		const prev = merged[merged.length - 1];
		if (prev && prev.type === seg.type) {
			prev.text += seg.text;
		} else {
			merged.push({ ...seg });
		}
	}
	return merged;
}

export function fetchContentReviewList(
	request: SessionRequest,
	query: ContentReviewQuery,
	signal?: AbortSignal,
): Promise<ContentReviewPage> {
	return request(buildContentReviewUrl(query), decodeContentReviewPage, {
		signal,
	});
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
