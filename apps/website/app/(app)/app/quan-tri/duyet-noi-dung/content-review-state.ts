import {
  isMeaningEnChanged,
	type ContentReviewCounts,
	type ContentReviewItem,
	type ContentReviewPage,
	type ContentReviewQueueTab,
	type ContentReviewSort,
	createEditorialDraft,
	type EditorialDraft,
	type EditorialReviewStatus,
	type MediaRightsState,
	type OriginalSource,
	type PriorityReason,
	type ReviewApiErrorInfo,
	type ReviewFieldErrors,
} from "../../../../../lib/content-review-api.ts";
import type { AdminBadgeVariant } from "../quan-tri-data.ts";

export type ConflictState = {
	itemId: string;
	word: string;
	baseItem: ContentReviewItem;
	localDraft: EditorialDraft;
	intendedStatus: EditorialReviewStatus;
	latestItem: ContentReviewItem | null;
	loadingLatest: boolean;
	latestError: string | null;
};

export type ContentReviewQueueState = {
  meaningEnStatus: "" | "DRAFT" | "APPROVED";
  meaningEnSource: "" | "AI_DRAFT" | "EDITOR" | "IMPORT";
	tab: ContentReviewQueueTab;
	category: string;
	searchInput: string;
	search: string;
	rightsFilter: "" | MediaRightsState;
	reviewStatusFilter: "" | EditorialReviewStatus;
	sort: ContentReviewSort;
	items: ContentReviewItem[];
	nextCursor: string | null;
	hasMore: boolean;
	total: number;
	counts: ContentReviewCounts;
	status: "loading" | "loadingMore" | "ready" | "error";
	loadError: ReviewApiErrorInfo | null;
	loadMoreError: ReviewApiErrorInfo | null;
	selectedId: string | null;
	mobileView: "queue" | "detail";
	draft: EditorialDraft | null;
	fieldErrors: ReviewFieldErrors;
	savingAction: EditorialReviewStatus | null;
	saveError: ReviewApiErrorInfo | null;
	conflict: ConflictState | null;
};

export type ContentReviewQueueAction =
  | {type: "SET_MEANING_EN_FILTER"; field: "meaningEnStatus"; value: ContentReviewQueueState["meaningEnStatus"]}
  | {type: "SET_MEANING_EN_FILTER"; field: "meaningEnSource"; value: ContentReviewQueueState["meaningEnSource"]}
	| { type: "SET_TAB"; tab: ContentReviewQueueTab }
	| { type: "SET_CATEGORY"; category: string }
	| { type: "SET_SEARCH_INPUT"; value: string }
	| { type: "APPLY_SEARCH"; value?: string }
	| { type: "SET_RIGHTS_FILTER"; rights: "" | MediaRightsState }
	| {
			type: "SET_REVIEW_STATUS_FILTER";
			reviewStatus: "" | EditorialReviewStatus;
	  }
	| { type: "SET_SORT"; sort: ContentReviewSort }
	| { type: "RESET_FILTERS" }
	| { type: "LOAD_START" }
	| {
			type: "LOAD_SUCCESS";
			page: ContentReviewPage;
			items: ContentReviewItem[];
			nextCursor: string | null;
			hasMore: boolean;
			preferredSelectedId?: string | null;
			fallbackIndex?: number;
	  }
	| { type: "LOAD_ERROR"; error: ReviewApiErrorInfo }
	| { type: "LOAD_MORE_START" }
	| {
			type: "LOAD_MORE_SUCCESS";
			page: ContentReviewPage;
			items: ContentReviewItem[];
			nextCursor: string | null;
			hasMore: boolean;
	  }
	| { type: "LOAD_MORE_ERROR"; error: ReviewApiErrorInfo; resetCursor?: boolean }
	| { type: "SELECT_ITEM"; id: string; openMobileDetail?: boolean }
	| { type: "MOVE_SELECTION"; direction: "next" | "prev" }
	| { type: "SET_MOBILE_VIEW"; view: "queue" | "detail" }
	| { type: "UPDATE_DRAFT"; patch: Partial<EditorialDraft> }
	| { type: "RESET_TEXT_TO_SERVER" }
	| { type: "SET_FIELD_ERRORS"; errors: ReviewFieldErrors }
	| { type: "SAVE_START"; action: EditorialReviewStatus }
	| { type: "SAVE_DONE" }
	| { type: "SAVE_ERROR"; error: ReviewApiErrorInfo }
	| {
			type: "SAVE_CONFLICT";
			item: ContentReviewItem;
			localDraft: EditorialDraft;
			intendedStatus: EditorialReviewStatus;
	  }
	| { type: "CONFLICT_LATEST_START" }
	| { type: "CONFLICT_LATEST_LOADED"; latestItem: ContentReviewItem | null }
	| { type: "CONFLICT_LATEST_ERROR"; message: string }
	| { type: "CONFLICT_RELOAD_DISCARD" }
	| { type: "CONFLICT_RELOAD_KEEP_DRAFT" }
	| { type: "CONFLICT_DISMISS" };

export const EMPTY_COUNTS: ContentReviewCounts = {
	byContentSource: { AI_DRAFT: 0, HUMAN: 0, UNKNOWN: 0 },
	byNeedsReview: { true: 0, false: 0 },
};

export function createInitialQueueState(
	tab: ContentReviewQueueTab = "unreviewed",
): ContentReviewQueueState {
	return {
		tab,
		category: "",
		searchInput: "",
		search: "",
		rightsFilter: "",
		reviewStatusFilter: "",
    meaningEnStatus: "",
    meaningEnSource: "",
		sort: "priority",
		items: [],
		nextCursor: null,
		hasMore: false,
		total: 0,
		counts: EMPTY_COUNTS,
		status: "loading",
		loadError: null,
		loadMoreError: null,
		selectedId: null,
		mobileView: "queue",
		draft: null,
		fieldErrors: {},
		savingAction: null,
		saveError: null,
		conflict: null,
	};
}

/**
 * Slices a priority-sorted server page for tabs that map to priority tiers
 * (`reported` = priority 0, `hardWord` = priority 1), stopping cursor paging
 * as soon as the server stream passes that tier.
 */
export function filterQueuePageForTab(
	tab: ContentReviewQueueTab,
	rawItems: readonly ContentReviewItem[],
	rawNextCursor: string | null,
): {
	items: ContentReviewItem[];
	nextCursor: string | null;
	hasMore: boolean;
	shouldAdvanceToFindTier: boolean;
} {
	if (tab === "reported") {
		const matched = rawItems.filter((item) => item.priorityReason === "REPORTED");
		const last = rawItems[rawItems.length - 1];
		const canHaveMore = Boolean(rawNextCursor && last && last.priority === 0);
		return {
			items: matched,
			nextCursor: canHaveMore ? rawNextCursor : null,
			hasMore: canHaveMore,
			shouldAdvanceToFindTier: false,
		};
	}
	if (tab === "hardWord") {
		const matched = rawItems.filter(
			(item) => item.priorityReason === "HARD_WORD",
		);
		const last = rawItems[rawItems.length - 1];
		const canHaveMore = Boolean(rawNextCursor && last && last.priority <= 1);
		const stillBeforeHardTier = Boolean(
			matched.length === 0 && rawNextCursor && last && last.priority === 0,
		);
		return {
			items: matched,
			nextCursor: canHaveMore ? rawNextCursor : null,
			hasMore: canHaveMore,
			shouldAdvanceToFindTier: stillBeforeHardTier,
		};
	}
	return {
		items: [...rawItems],
		nextCursor: rawNextCursor,
		hasMore: Boolean(rawNextCursor),
		shouldAdvanceToFindTier: false,
	};
}

function mergeUniqueItems(
	existing: readonly ContentReviewItem[],
	incoming: readonly ContentReviewItem[],
): ContentReviewItem[] {
	const seen = new Set(existing.map((item) => item.id));
	const next = [...existing];
	for (const item of incoming) {
		if (!seen.has(item.id)) {
			seen.add(item.id);
			next.push(item);
		}
	}
	return next;
}

function pickSelectedItem(
	items: readonly ContentReviewItem[],
	preferredId: string | null | undefined,
	fallbackIndex?: number,
): ContentReviewItem | null {
	if (items.length === 0) return null;
	if (preferredId) {
		const found = items.find((item) => item.id === preferredId);
		if (found) return found;
	}
	if (typeof fallbackIndex === "number" && fallbackIndex >= 0) {
		return items[Math.min(fallbackIndex, items.length - 1)] ?? items[0] ?? null;
	}
	return items[0] ?? null;
}

export function isDraftDirty(
	item: ContentReviewItem | null | undefined,
	draft: EditorialDraft | null | undefined,
): boolean {
	if (!item || !draft) return false;
	return (
    isMeaningEnChanged(item, draft) ||
		draft.definition.trim() !== item.definition.trim() ||
		draft.usageExample.trim() !== item.usageExample.trim() ||
		draft.note.trim() !== item.editorialReview.note.trim() ||
		draft.mediaRights.state !== item.mediaRights.state ||
		draft.mediaRights.evidenceRef.trim() !== item.mediaRights.evidenceRef.trim() ||
		draft.checklist.meaning !== item.editorialReview.checklist.meaning ||
		draft.checklist.example !== item.editorialReview.checklist.example ||
		draft.checklist.videoMatch !== item.editorialReview.checklist.videoMatch ||
		draft.checklist.rights !== item.editorialReview.checklist.rights
	);
}

export function isTextChanged(
	item: Pick<ContentReviewItem, "definition" | "usageExample">,
	draft: Pick<EditorialDraft, "definition" | "usageExample">,
): boolean {
	return (
		draft.definition.trim() !== item.definition.trim() ||
		draft.usageExample.trim() !== item.usageExample.trim()
	);
}

export function contentReviewReducer(
	state: ContentReviewQueueState,
	action: ContentReviewQueueAction,
): ContentReviewQueueState {
	switch (action.type) {
		case "SET_TAB": {
			const forcePriority =
				action.tab === "reported" || action.tab === "hardWord";
			return {
				...state,
				tab: action.tab,
				sort: forcePriority ? "priority" : state.sort,
				reviewStatusFilter:
					action.tab === "all" ? state.reviewStatusFilter : "",
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
				saveError: null,
				fieldErrors: {},
				conflict: null,
				mobileView: "queue",
			};
		}
		case "SET_CATEGORY":
			return {
				...state,
				category: action.category,
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
				saveError: null,
				conflict: null,
			};
		case "SET_SEARCH_INPUT":
			return { ...state, searchInput: action.value };
		case "APPLY_SEARCH": {
			const nextSearch = (action.value ?? state.searchInput).trim();
			return {
				...state,
				searchInput: nextSearch,
				search: nextSearch,
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
				saveError: null,
				conflict: null,
			};
		}
    case "SET_MEANING_EN_FILTER":
      return {...state, [action.field]: action.value, nextCursor: null, hasMore: false,
        loadError: null, loadMoreError: null, saveError: null, conflict: null};
		case "SET_RIGHTS_FILTER":
			return {
				...state,
				rightsFilter: action.rights,
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
				saveError: null,
				conflict: null,
			};
		case "SET_REVIEW_STATUS_FILTER":
			return {
				...state,
				reviewStatusFilter: action.reviewStatus,
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
				saveError: null,
				conflict: null,
			};
		case "SET_SORT":
			return {
				...state,
				sort:
					state.tab === "reported" || state.tab === "hardWord"
						? "priority"
						: action.sort,
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
			};
		case "RESET_FILTERS":
			return {
				...state,
        meaningEnStatus: "",
        meaningEnSource: "",
				tab: "unreviewed",
				category: "",
				searchInput: "",
				search: "",
				rightsFilter: "",
				reviewStatusFilter: "",
				sort: "priority",
				nextCursor: null,
				hasMore: false,
				loadError: null,
				loadMoreError: null,
				saveError: null,
				fieldErrors: {},
				conflict: null,
				mobileView: "queue",
			};
		case "LOAD_START":
			return {
				...state,
				status: "loading",
				loadError: null,
				loadMoreError: null,
			};
		case "LOAD_SUCCESS": {
			const target = pickSelectedItem(
				action.items,
				action.preferredSelectedId !== undefined
					? action.preferredSelectedId
					: state.selectedId,
				action.fallbackIndex,
			);
			return {
				...state,
				items: action.items,
				nextCursor: action.nextCursor,
				hasMore: action.hasMore,
				total: action.page.pagination.total,
				counts: action.page.counts,
				status: "ready",
				loadError: null,
				loadMoreError: null,
				selectedId: target?.id ?? null,
				draft: target ? createEditorialDraft(target) : null,
				fieldErrors: {},
				saveError: null,
				mobileView: target ? state.mobileView : "queue",
			};
		}
		case "LOAD_ERROR":
			return {
				...state,
				status: "error",
				loadError: action.error,
				items: [],
				nextCursor: null,
				hasMore: false,
				selectedId: null,
				draft: null,
				mobileView: "queue",
			};
		case "LOAD_MORE_START":
			return {
				...state,
				status: "loadingMore",
				loadMoreError: null,
			};
		case "LOAD_MORE_SUCCESS": {
			const merged = mergeUniqueItems(state.items, action.items);
			const nextSelected =
				state.selectedId && merged.some((item) => item.id === state.selectedId)
					? state.selectedId
					: (merged[0]?.id ?? null);
			const selectedFromMerged = nextSelected
				? merged.find((item) => item.id === nextSelected)
				: undefined;
			const nextDraft =
				nextSelected === state.selectedId
					? state.draft
					: selectedFromMerged
						? createEditorialDraft(selectedFromMerged)
						: null;
			return {
				...state,
				items: merged,
				nextCursor: action.nextCursor,
				hasMore: action.hasMore,
				total: action.page.pagination.total,
				counts: action.page.counts,
				status: "ready",
				loadMoreError: null,
				selectedId: nextSelected,
				draft: nextDraft,
			};
		}
		case "LOAD_MORE_ERROR":
			return {
				...state,
				status: "ready",
				loadMoreError: action.error,
				...(action.resetCursor ? { nextCursor: null, hasMore: false } : {}),
			};
		case "SELECT_ITEM": {
			const item = state.items.find((entry) => entry.id === action.id);
			if (!item) return state;
			const sameItem = state.selectedId === item.id;
			return {
				...state,
				selectedId: item.id,
				draft: sameItem && state.draft ? state.draft : createEditorialDraft(item),
				fieldErrors: sameItem ? state.fieldErrors : {},
				saveError: sameItem ? state.saveError : null,
				conflict: sameItem ? state.conflict : null,
				mobileView: action.openMobileDetail ? "detail" : state.mobileView,
			};
		}
		case "MOVE_SELECTION": {
			if (state.items.length === 0) return state;
			const currentIdx = state.items.findIndex(
				(item) => item.id === state.selectedId,
			);
			const nextIdx =
				currentIdx < 0
					? 0
					: action.direction === "next"
						? Math.min(state.items.length - 1, currentIdx + 1)
						: Math.max(0, currentIdx - 1);
			const nextItem = state.items[nextIdx];
			if (!nextItem || nextItem.id === state.selectedId) return state;
			return {
				...state,
				selectedId: nextItem.id,
				draft: createEditorialDraft(nextItem),
				fieldErrors: {},
				saveError: null,
				conflict: null,
			};
		}
		case "SET_MOBILE_VIEW":
			return { ...state, mobileView: action.view };
		case "UPDATE_DRAFT": {
			if (!state.draft) return state;
			return {
				...state,
				draft: {
					...state.draft,
					...action.patch,
					checklist: action.patch.checklist
						? { ...state.draft.checklist, ...action.patch.checklist }
						: state.draft.checklist,
					mediaRights: action.patch.mediaRights
						? { ...state.draft.mediaRights, ...action.patch.mediaRights }
						: state.draft.mediaRights,
				},
				saveError: null,
			};
		}
		case "RESET_TEXT_TO_SERVER": {
			const current = state.items.find((item) => item.id === state.selectedId);
			if (!current || !state.draft) return state;
			return {
				...state,
				draft: {
					...state.draft,
					definition: current.definition,
					usageExample: current.usageExample,
				},
				fieldErrors: {
					...state.fieldErrors,
					definition: undefined,
					usageExample: undefined,
				},
			};
		}
		case "SET_FIELD_ERRORS":
			return { ...state, fieldErrors: action.errors };
		case "SAVE_START":
			return {
				...state,
				savingAction: action.action,
				saveError: null,
			};
		case "SAVE_DONE":
			return {
				...state,
				savingAction: null,
				saveError: null,
				conflict: null,
			};
		case "SAVE_ERROR":
			return {
				...state,
				savingAction: null,
				saveError: action.error,
			};
		case "SAVE_CONFLICT":
			return {
				...state,
				savingAction: null,
				saveError: null,
				conflict: {
					itemId: action.item.id,
					word: action.item.word,
					baseItem: action.item,
					localDraft: {
						...action.localDraft,
						checklist: { ...action.localDraft.checklist },
						mediaRights: { ...action.localDraft.mediaRights },
					},
					intendedStatus: action.intendedStatus,
					latestItem: null,
					loadingLatest: true,
					latestError: null,
				},
			};
		case "CONFLICT_LATEST_START":
			if (!state.conflict) return state;
			return {
				...state,
				conflict: {
					...state.conflict,
					loadingLatest: true,
					latestError: null,
				},
			};
		case "CONFLICT_LATEST_LOADED":
			if (!state.conflict) return state;
			return {
				...state,
				conflict: {
					...state.conflict,
					latestItem: action.latestItem,
					loadingLatest: false,
					latestError: action.latestItem
						? null
						: "Không tìm thấy bản mới nhất trong hàng chờ (mục có thể đã bị xóa hoặc đổi từ).",
				},
			};
		case "CONFLICT_LATEST_ERROR":
			if (!state.conflict) return state;
			return {
				...state,
				conflict: {
					...state.conflict,
					loadingLatest: false,
					latestError: action.message,
				},
			};
		case "CONFLICT_RELOAD_DISCARD": {
			if (!state.conflict) return state;
			const latest = state.conflict.latestItem;
			if (!latest) {
				return {
					...state,
					conflict: null,
					saveError: null,
				};
			}
			const updatedItems = state.items.map((item) =>
				item.id === latest.id ? latest : item,
			);
			return {
				...state,
				items: updatedItems,
				selectedId: latest.id,
				draft: createEditorialDraft(latest),
				fieldErrors: {},
				saveError: null,
				conflict: null,
			};
		}
		case "CONFLICT_RELOAD_KEEP_DRAFT": {
			if (!state.conflict?.latestItem) return state;
			const latest = state.conflict.latestItem;
			const localDraft = state.conflict.localDraft;
			const updatedItems = state.items.map((item) =>
				item.id === latest.id ? latest : item,
			);
			return {
				...state,
				items: updatedItems,
				selectedId: latest.id,
				draft: {
					...localDraft,
					checklist: { ...localDraft.checklist },
					mediaRights: { ...localDraft.mediaRights },
				},
				fieldErrors: {},
				saveError: null,
				conflict: null,
			};
		}
		case "CONFLICT_DISMISS":
			return {
				...state,
				conflict: null,
			};
		default:
			return state;
	}
}

export const QUEUE_TABS: ReadonlyArray<{
	id: ContentReviewQueueTab;
	label: string;
	shortHint: string;
}> = [
	{
		id: "reported",
		label: "Báo sai",
		shortHint: "Ưu tiên 1: có báo cáo lỗi đang mở",
	},
	{
		id: "hardWord",
		label: "Từ khó",
		shortHint: "Ưu tiên 2: người học sai hoặc nhận diện lỗi",
	},
	{
		id: "unreviewed",
		label: "Chưa duyệt",
		shortHint: "Ưu tiên 3: chưa được chuyên gia duyệt",
	},
	{
		id: "unknownSource",
		label: "Nguồn chưa rõ",
		shortHint: "Ưu tiên 4: chưa xác định nguồn gốc dữ liệu",
	},
	{
		id: "all",
		label: "Tất cả",
		shortHint: "Toàn bộ hàng chờ theo mức ưu tiên",
	},
];

export function editorialStatusMeta(status: EditorialReviewStatus): {
	label: string;
	variant: AdminBadgeVariant;
} {
	switch (status) {
		case "APPROVED":
			return { label: "Đã duyệt", variant: "green" };
		case "CHANGES_REQUESTED":
			return { label: "Yêu cầu sửa", variant: "amber" };
		default:
			return { label: "Chưa duyệt", variant: "blue" };
	}
}

export function shouldShowPriorityReason(
	status: EditorialReviewStatus,
	reason: PriorityReason,
): boolean {
	return status !== reason;
}

export function priorityReasonMeta(reason: PriorityReason): {
	label: string;
	variant: AdminBadgeVariant;
} {
	switch (reason) {
		case "REPORTED":
			return { label: "Báo sai", variant: "red" };
		case "HARD_WORD":
			return { label: "Từ khó", variant: "amber" };
		case "UNREVIEWED":
			return { label: "Chưa duyệt", variant: "blue" };
		case "UNKNOWN_SOURCE":
			return { label: "Nguồn chưa rõ", variant: "neutral" };
		default:
			return { label: "Khác", variant: "neutral" };
	}
}

export function provenanceSourceMeta(source: OriginalSource): {
	label: string;
	variant: AdminBadgeVariant;
} {
	switch (source) {
		case "VSL400":
			return { label: "Nguồn: VSL400", variant: "teal" };
		case "VIESIGN_10K":
			return { label: "Nguồn: VieSign-10K", variant: "teal" };
		case "DICTNEW":
			return { label: "Nguồn: DictNew", variant: "teal" };
		case "LEGACY_NOTES":
			return { label: "Nguồn: Ghi chú cũ", variant: "neutral" };
		case "AI_DRAFT":
			return { label: "Nguồn: Nháp AI", variant: "blue" };
		case "HUMAN":
			return { label: "Nguồn: Biên tập viên", variant: "green" };
		default:
			return { label: "Nguồn: Chưa rõ", variant: "neutral" };
	}
}

export function mediaRightsMeta(state: MediaRightsState): {
	label: string;
	shortLabel: string;
	variant: AdminBadgeVariant;
	description: string;
} {
	switch (state) {
		case "CLEARED":
			return {
				label: "Quyền media: Đã có chứng từ",
				shortLabel: "Có chứng từ",
				variant: "green",
				description: "Đã có giấy phép hoặc chứng từ tái phân phối rõ ràng.",
			};
		case "OWNER_APPROVED":
			return {
				label: "Quyền media: Chủ dự án duyệt",
				shortLabel: "Chủ dự án duyệt",
				variant: "blue",
				description:
					"Miễn trừ do chủ dự án phê duyệt (tách biệt với chứng từ bản quyền).",
			};
		case "RESTRICTED":
			return {
				label: "Quyền media: Hạn chế",
				shortLabel: "Hạn chế",
				variant: "red",
				description: "Không được phép duyệt hoặc phát hành công khai.",
			};
		default:
			return {
				label: "Quyền media: Chưa rõ",
				shortLabel: "Quyền chưa rõ",
				variant: "amber",
				description: "Chưa có xác nhận quyền sử dụng; không thể duyệt.",
			};
	}
}

export function formatAiProvenanceNotice(
	item: Pick<ContentReviewItem, "provenance" | "editorialReview">,
	formatDate: (iso: string | null) => string,
): string | null {
	if (item.provenance.originalSource !== "AI_DRAFT") return null;
	if (item.editorialReview.status === "APPROVED") {
		const dateText = formatDate(item.editorialReview.reviewedAt);
		return dateText && dateText !== "—"
			? `Được tạo từ AI; chuyên gia đã duyệt ngày ${dateText}.`
			: "Được tạo từ AI; chuyên gia đã duyệt.";
	}
	if (item.editorialReview.status === "CHANGES_REQUESTED") {
		return "Được tạo từ AI; đang yêu cầu chỉnh sửa thêm.";
	}
	return "Được tạo từ AI; chưa được chuyên gia duyệt.";
}
