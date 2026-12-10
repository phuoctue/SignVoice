"use client";

import { useAdminCopy } from "../../../../../lib/i18n/admin-client";
import { AdminEnglishMeaning } from "../../../../../lib/i18n/admin-word-meaning";
import { StudyVslNote } from "../../../../../components/study-word-meaning";
import {EnglishMeaningFields} from "../../../../../components/english-meaning-fields";

import {
	AlertTriangle,
	ArrowLeft,
	CheckCircle2,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ExternalLink,
	FileWarning,
	FilterX,
	Info,
	Lock,
	RefreshCw,
	Save,
	Search,
	ShieldCheck,
	X,
} from "lucide-react";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import {
	buildEditorialPatchBody,
	canReviewEntry,
	CONTENT_REVIEW_DEFAULT_LIMIT,
	type ContentReviewCategory,
	type ContentReviewItem,
	type ContentReviewPage,
	type ContentReviewQuery,
	DEFINITION_MAX,
	DEFINITION_MIN,
	decodeContentReviewCategories,
	type EditorialReviewStatus,
	EVIDENCE_REF_MAX,
	evaluateApprovalReadiness,
	explainReviewPermissionLock,
	fetchContentReviewList,
	formatSafeEvidenceUrl,
	type MediaRightsState,
	mapContentReviewError,
	NOTE_MAX,
	patchDictionaryContentReview,
	USAGE_EXAMPLE_MAX,
	validateReviewFields,
} from "../../../../../lib/content-review-api";
import { notify } from "../../../../../lib/notify";
import { AdminAccessDenied, AdminBadge } from "../admin-ui";
import {
	type AdminAuth,
	adminStatusLabels,
	adminStatusTone,
	decodeAdminAuth,
	formatModerationDate,
} from "../quan-tri-data";
import "../quan-tri.css";
import {
	contentReviewReducer,
	createInitialQueueState,
	editorialStatusMeta,
	filterQueuePageForTab,
	formatAiProvenanceNotice,
	isDraftDirty,
	isTextChanged,
	mediaRightsMeta,
	priorityReasonMeta,
	provenanceSourceMeta,
	QUEUE_TABS,
	shouldShowPriorityReason,
} from "./content-review-state";
import { ReviewConflictDialog } from "./review-conflict-dialog";
import { ReviewDiffSummary } from "./review-diff-view";
import {
	ReviewVideoPlayer,
	type ReviewVideoPlayerHandle,
} from "./review-video-player";
import "./duyet-noi-dung.css";

const MAX_TIER_SCAN_PAGES = 5;

const CHECKLIST_ITEMS: ReadonlyArray<{
	key: "meaning" | "example" | "videoMatch" | "rights";
	label: string;
	hint: string;
}> = [
	{
		key: "meaning",
		label: "Nghĩa đúng",
		hint: "Định nghĩa tiếng Việt chính xác, dễ hiểu; kiểm tra nghĩa tiếng Anh và nguồn/trạng thái nếu có, đúng ngôn ngữ ký hiệu Việt Nam.",
	},
	{
		key: "example",
		label: "Ví dụ đúng",
		hint: "Câu ví dụ tự nhiên, khớp ngữ cảnh sử dụng của từ.",
	},
	{
		key: "videoMatch",
		label: "Video khớp từ",
		hint: "Động tác trong video thể hiện đúng mục từ này và xem rõ ràng.",
	},
	{
		key: "rights",
		label: "Quyền media rõ",
		hint: "Đã xác minh nguồn gốc và quyền sử dụng media kèm chứng từ.",
	},
];

const RIGHTS_OPTIONS: ReadonlyArray<{ value: MediaRightsState; label: string }> = [
	{ value: "UNKNOWN", label: "Chưa rõ (UNKNOWN)" },
	{ value: "OWNER_APPROVED", label: "Chủ dự án duyệt / miễn trừ (OWNER_APPROVED)" },
	{ value: "CLEARED", label: "Đã có chứng từ quyền (CLEARED)" },
	{ value: "RESTRICTED", label: "Hạn chế sử dụng (RESTRICTED)" },
];

export function ContentReviewWorkspace() {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const { request } = useAppAccount();
	const [state, dispatch] = useReducer(
		contentReviewReducer,
		undefined,
		() => createInitialQueueState("unreviewed"),
	);

	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [authError, setAuthError] = useState<string | null>(null);
	const [categories, setCategories] = useState<ContentReviewCategory[]>([]);
	const [liveAnnouncement, setLiveAnnouncement] = useState("");

	const listAbortRef = useRef<AbortController | null>(null);
	const loadVersionRef = useRef(0);
	const conflictAbortRef = useRef<AbortController | null>(null);
	const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
	const videoPlayerRef = useRef<ReviewVideoPlayerHandle | null>(null);
	const errorSummaryRef = useRef<HTMLDivElement | null>(null);
	const pendingFocusIdRef = useRef<string | null>(null);

	const searchFieldId = useId();
	const categoryFieldId = useId();
	const rightsFilterId = useId();
	const statusFilterId = useId();
  const meaningStatusFilterId = useId();
  const meaningSourceFilterId = useId();
	const sortFieldId = useId();
	const defFieldId = useId();
	const exFieldId = useId();
	const rightsStateId = useId();
	const evidenceRefId = useId();
	const noteFieldId = useId();
	const approvalBlockersId = useId();

	const selectedItem = useMemo(
		() => state.items.find((item) => item.id === state.selectedId) ?? null,
		[state.items, state.selectedId],
	);

	const selectedIndex = useMemo(
		() => state.items.findIndex((item) => item.id === state.selectedId),
		[state.items, state.selectedId],
	);

	const announce = useCallback((message: string) => {
		setLiveAnnouncement(message);
	}, []);

	const focusQueueRow = useCallback((id: string) => {
		window.requestAnimationFrame(() => {
			const el = rowRefs.current.get(id);
			if (el) {
				el.focus({ preventScroll: false });
				el.scrollIntoView({ block: "nearest" });
			}
		});
	}, []);

	const loadCategories = useCallback(
		async (currentAuth: AdminAuth, signal: AbortSignal) => {
			if (currentAuth.can("categories:read")) {
				try {
					const raw = await request("/api/v1/admin/categories", (v) => v, {
						signal,
					});
					if (!signal.aborted) {
						setCategories(decodeContentReviewCategories(raw));
					}
					return;
				} catch {
					// Fallback to public dictionary categories below.
				}
			}
			try {
				const raw = await request("/api/v1/dictionary/categories", (v) => v, {
					signal,
				});
				if (!signal.aborted) {
					setCategories(decodeContentReviewCategories(raw));
				}
			} catch {
				// Topic filter still functions with "Tất cả chủ đề".
			}
		},
		[request],
	);

	const buildCurrentQuery = useCallback(
		(cursor?: string | null): ContentReviewQuery => ({
			tab: state.tab,
			category: state.category || undefined,
			search: state.search || undefined,
			rights: state.rightsFilter || undefined,
      meaningEnStatus: state.meaningEnStatus || undefined,
      meaningEnSource: state.meaningEnSource || undefined,
			reviewStatus:
				state.tab === "all" && state.reviewStatusFilter
					? state.reviewStatusFilter
					: undefined,
			sort:
				state.tab === "reported" || state.tab === "hardWord"
					? "priority"
					: state.sort,
			pageSize: CONTENT_REVIEW_DEFAULT_LIMIT,
			cursor: cursor ?? undefined,
		}),
		[
			state.category,
			state.rightsFilter,
      state.meaningEnStatus,
      state.meaningEnSource,
			state.reviewStatusFilter,
			state.search,
			state.sort,
			state.tab,
		],
	);

	const fetchPageForActiveTab = useCallback(
		async (
			initialCursor: string | null,
			signal: AbortSignal,
		): Promise<{
			page: ContentReviewPage;
			items: ContentReviewItem[];
			nextCursor: string | null;
			hasMore: boolean;
		}> => {
			let cursorToUse = initialCursor;
			let hops = 0;
			let collected: ContentReviewItem[] = [];
			let lastPage: ContentReviewPage | null = null;
			let finalNextCursor: string | null = null;
			let finalHasMore = false;

			while (hops < MAX_TIER_SCAN_PAGES) {
				hops += 1;
				const pageResult = await fetchContentReviewList(
					request,
					buildCurrentQuery(cursorToUse),
					signal,
				);
				lastPage = pageResult;
				const sliced = filterQueuePageForTab(
					state.tab,
					pageResult.items,
					pageResult.nextCursor,
				);
				if (sliced.items.length > 0) {
					collected = [...collected, ...sliced.items];
				}
				finalNextCursor = sliced.nextCursor;
				finalHasMore = sliced.hasMore;

				if (!sliced.shouldAdvanceToFindTier || !sliced.nextCursor) {
					break;
				}
				cursorToUse = sliced.nextCursor;
			}

			if (!lastPage) {
				throw new Error(adminT("noResponseReceivedForTheContentReviewList"));
			}
			return {
				page: lastPage,
				items: collected,
				nextCursor: finalNextCursor,
				hasMore: finalHasMore,
			};
		},
		[buildCurrentQuery, request, state.tab, adminT],
	);

	const loadFirstPage = useCallback(
		async (options?: {
			preferredSelectedId?: string | null;
			fallbackIndex?: number;
			returnFocusToRow?: boolean;
		}) => {
			listAbortRef.current?.abort();
			const controller = new AbortController();
			listAbortRef.current = controller;
			const version = ++loadVersionRef.current;

			dispatch({ type: "LOAD_START" });
			setAuthError(null);

			try {
				let currentAuth = auth;
				if (!currentAuth) {
					currentAuth = await request(
						"/api/v1/auth/me",
						(raw) => decodeAdminAuth(raw),
						{ signal: controller.signal },
					);
					if (controller.signal.aborted || version !== loadVersionRef.current)
						return;
					setAuth(currentAuth);
				}

				if (!currentAuth.isStaff || !currentAuth.can("dictionary:read")) {
					dispatch({
						type: "LOAD_SUCCESS",
						page: {
							items: [],
							nextCursor: null,
							pagination: {
								page: 1,
								limit: CONTENT_REVIEW_DEFAULT_LIMIT,
								total: 0,
								pages: 1,
							},
							counts: {
								byContentSource: { AI_DRAFT: 0, HUMAN: 0, UNKNOWN: 0 },
								byNeedsReview: { true: 0, false: 0 },
							},
						},
						items: [],
						nextCursor: null,
						hasMore: false,
					});
					return;
				}

				if (categories.length === 0) {
					void loadCategories(currentAuth, controller.signal);
				}

				const result = await fetchPageForActiveTab(null, controller.signal);
				if (controller.signal.aborted || version !== loadVersionRef.current)
					return;

				if (options?.returnFocusToRow) {
					const fallbackTarget =
						(options.preferredSelectedId &&
							result.items.find((entry) => entry.id === options.preferredSelectedId)
								?.id) ||
						(typeof options.fallbackIndex === "number" &&
							result.items[
								Math.min(options.fallbackIndex, Math.max(0, result.items.length - 1))
							]?.id) ||
						result.items[0]?.id ||
						null;
					pendingFocusIdRef.current = fallbackTarget;
				}

				dispatch({
					type: "LOAD_SUCCESS",
					page: result.page,
					items: result.items,
					nextCursor: result.nextCursor,
					hasMore: result.hasMore,
					preferredSelectedId: options?.preferredSelectedId,
					fallbackIndex: options?.fallbackIndex,
				});
			} catch (err) {
				if (controller.signal.aborted || version !== loadVersionRef.current)
					return;
				if (!auth) {
					setAuthError(adminT("couldnTVerifyTheAdminSessionTryAgain"));
				}
				const mapped = mapContentReviewError(err, "load");
				dispatch({ type: "LOAD_ERROR", error: mapped });
				announce(mapped.message);
			}
		},
		[announce, auth, categories.length, fetchPageForActiveTab, loadCategories, request, adminT],
	);

	// Reload queue whenever active tab/filters/sort change.
	useEffect(() => {
		void loadFirstPage({ preferredSelectedId: null });
		return () => {
			listAbortRef.current?.abort();
		};
	}, [loadFirstPage]);

	// Restore focus to the target queue row after a save refreshes the queue.
	useEffect(() => {
		const targetId = pendingFocusIdRef.current;
		if (!targetId || state.status !== "ready") return;
		if (state.items.some((item) => item.id === targetId)) {
			pendingFocusIdRef.current = null;
			focusQueueRow(targetId);
		}
	}, [focusQueueRow, state.items, state.status]);

	// On mobile full-screen detail view, scroll to top so the back bar and word header are immediately visible.
	useEffect(() => {
		if (
			state.mobileView === "detail" &&
			state.selectedId &&
			typeof window !== "undefined"
		) {
			window.scrollTo({ top: 0, behavior: "auto" });
		}
	}, [state.mobileView, state.selectedId]);

	const handleLoadMore = useCallback(async () => {
		if (!state.nextCursor || !state.hasMore || state.status !== "ready") return;
		listAbortRef.current?.abort();
		const controller = new AbortController();
		listAbortRef.current = controller;
		const version = ++loadVersionRef.current;

		dispatch({ type: "LOAD_MORE_START" });
		try {
			const result = await fetchPageForActiveTab(
				state.nextCursor,
				controller.signal,
			);
			if (controller.signal.aborted || version !== loadVersionRef.current)
				return;
			dispatch({
				type: "LOAD_MORE_SUCCESS",
				page: result.page,
				items: result.items,
				nextCursor: result.nextCursor,
				hasMore: result.hasMore,
			});
			announce(
				result.items.length > 0
					? adminT("addedValueEntriesToTheQueue", { v0: String(result.items.length) })
					: adminT("allMatchingQueueEntriesHaveBeenLoaded"),
			);
		} catch (err) {
			if (controller.signal.aborted || version !== loadVersionRef.current)
				return;
			const mapped = mapContentReviewError(err, "load");
			const staleCursor = mapped.status === 400;
			dispatch({
				type: "LOAD_MORE_ERROR",
				error: mapped,
				resetCursor: staleCursor,
			});
			notify.error(mapped.message);
			announce(mapped.message);
		}
	}, [announce, fetchPageForActiveTab, state.hasMore, state.nextCursor, state.status, adminT]);

	const fetchLatestForConflict = useCallback(
		async (itemId: string, word: string) => {
			conflictAbortRef.current?.abort();
			const controller = new AbortController();
			conflictAbortRef.current = controller;
			dispatch({ type: "CONFLICT_LATEST_START" });

			try {
				const byWord = await fetchContentReviewList(
					request,
					{
						tab: "all",
						search: word,
						pageSize: 50,
						sort: "updatedAt",
					},
					controller.signal,
				);
				if (controller.signal.aborted) return;
				let found = byWord.items.find((entry) => entry.id === itemId) ?? null;
				if (!found) {
					const fallback = await fetchContentReviewList(
						request,
						{
							tab: "all",
							pageSize: 50,
							sort: "updatedAt",
						},
						controller.signal,
					);
					if (controller.signal.aborted) return;
					found = fallback.items.find((entry) => entry.id === itemId) ?? null;
				}
				dispatch({ type: "CONFLICT_LATEST_LOADED", latestItem: found });
			} catch (err) {
				if (controller.signal.aborted) return;
				const mapped = mapContentReviewError(err, "load");
				dispatch({ type: "CONFLICT_LATEST_ERROR", message: mapped.message });
			}
		},
		[request],
	);

	useEffect(() => {
		return () => {
			conflictAbortRef.current?.abort();
		};
	}, []);

	const handleSubmitReview = useCallback(
		async (targetStatus: EditorialReviewStatus) => {
			if (!selectedItem || !state.draft || !auth || state.savingAction) return;
			if (!canReviewEntry(auth, selectedItem)) {
				const forbidden = mapContentReviewError({ status: 403 }, "save");
				dispatch({ type: "SAVE_ERROR", error: forbidden });
				notify.error(forbidden.message);
				return;
			}

			const fieldCheck = validateReviewFields({
        meaningEn: state.draft.meaningEn,
				definition: state.draft.definition,
				usageExample: state.draft.usageExample,
				note: state.draft.note,
				evidenceRef: state.draft.mediaRights.evidenceRef,
			});
			dispatch({ type: "SET_FIELD_ERRORS", errors: fieldCheck.errors });
			if (!fieldCheck.valid) {
				notify.error(adminT("checkTheInvalidContentFields"));
				announce(adminT("theContentReviewFormContainsInvalidData"));
				window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
				return;
			}

			if (targetStatus === "APPROVED") {
				const readiness = evaluateApprovalReadiness(selectedItem, state.draft);
				if (!readiness.canApprove) {
					const firstReason =
						readiness.blockers[0]?.message ??
						adminT("thisEntryIsnTReadyForApproval");
					notify.warning(firstReason);
					announce(firstReason);
					return;
				}
			}

			const payload = buildEditorialPatchBody(
				selectedItem,
				state.draft,
				targetStatus,
			);
			const currentIdx = Math.max(0, selectedIndex);

			dispatch({ type: "SAVE_START", action: targetStatus });
			try {
				await patchDictionaryContentReview(request, selectedItem.id, payload);
				dispatch({ type: "SAVE_DONE" });

				const actionLabel =
					targetStatus === "APPROVED"
						? adminT("reviewed")
						: targetStatus === "CHANGES_REQUESTED"
							? adminT("changesRequested460")
							: adminT("draftSaved");
				const successMsg = adminT("valueValue462", { v0: String(actionLabel), v1: String(selectedItem.word) });
				notify.success(successMsg);
				announce(successMsg);

				// Per REV1 API contract, refresh page 1 after saving because review/report changes can shift priority groups.
				await loadFirstPage({
					preferredSelectedId: selectedItem.id,
					fallbackIndex: currentIdx,
					returnFocusToRow: true,
				});
			} catch (err) {
				const mapped = mapContentReviewError(err, "save");
				if (mapped.conflict) {
					dispatch({
						type: "SAVE_CONFLICT",
						item: selectedItem,
						localDraft: state.draft,
						intendedStatus: targetStatus,
					});
					notify.warning(
						adminT("someoneJustUpdatedValueReloadAndCompare", { v0: String(selectedItem.word) }),
					);
					announce(
						adminT("versionConflictForValueLoadingTheLatestVersion", { v0: String(selectedItem.word) }),
					);
					void fetchLatestForConflict(selectedItem.id, selectedItem.word);
					return;
				}
				dispatch({ type: "SAVE_ERROR", error: mapped });
				notify.error(mapped.message);
				announce(mapped.message);
				if (mapped.notFound) {
					void loadFirstPage({ fallbackIndex: currentIdx });
				} else {
					window.requestAnimationFrame(() => errorSummaryRef.current?.focus());
				}
			}
		},
		[
			announce,
			auth,
			fetchLatestForConflict,
			loadFirstPage,
			request,
			selectedIndex,
			selectedItem,
			state.draft,
			state.savingAction,
		adminT],
	);

	// Global keyboard shortcuts: j/k or ArrowDown/ArrowUp to move queue, Space to play/pause video.
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			if (state.conflict) return;
			const target = event.target as HTMLElement | null;
			const inEditable = Boolean(
				target &&
					(target.isContentEditable ||
						target.closest("input, textarea, select, [role='dialog']")),
			);
			const inInteractive = Boolean(
				target?.closest("button, a, summary, [role='tab']"),
			);

			if (event.key === " " || event.code === "Space") {
				if (inEditable || inInteractive) return;
				if (!selectedItem?.videoUrl || selectedItem.referenceMissing) return;
				event.preventDefault();
				videoPlayerRef.current?.togglePlay();
				return;
			}

			if (inEditable || state.items.length === 0) return;

			if (
				event.key === "j" ||
				event.key === "J" ||
				event.key === "ArrowDown"
			) {
				event.preventDefault();
				const nextIdx =
					selectedIndex < 0
						? 0
						: Math.min(state.items.length - 1, selectedIndex + 1);
				const nextItem = state.items[nextIdx];
				if (nextItem) {
					dispatch({ type: "MOVE_SELECTION", direction: "next" });
					focusQueueRow(nextItem.id);
					announce(adminT("selectedValue465", { v0: String(nextItem.word) }));
				}
			} else if (
				event.key === "k" ||
				event.key === "K" ||
				event.key === "ArrowUp"
			) {
				event.preventDefault();
				const prevIdx =
					selectedIndex < 0 ? 0 : Math.max(0, selectedIndex - 1);
				const prevItem = state.items[prevIdx];
				if (prevItem) {
					dispatch({ type: "MOVE_SELECTION", direction: "prev" });
					focusQueueRow(prevItem.id);
					announce(adminT("selectedValue465", { v0: String(prevItem.word) }));
				}
			}
		}

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		announce,
		focusQueueRow,
		selectedIndex,
		selectedItem,
		state.conflict,
		state.items,
	adminT]);

	function handleSearchSubmit(event: FormEvent) {
		event.preventDefault();
		dispatch({ type: "APPLY_SEARCH" });
	}

	if (auth && (!auth.isStaff || !auth.can("dictionary:read"))) {
		return (
			<AdminAccessDenied
				testId="content-review-unauthorized"
				routeLabel={adminT("contentReview")}
				canBackOverview={auth.isStaff}
			/>
		);
	}

	const canWriteAny = Boolean(auth?.can("dictionary:write"));
	const canEditSelected = Boolean(
		auth && selectedItem && canReviewEntry(auth, selectedItem),
	);
	const approvalReadiness =
		selectedItem && state.draft
			? evaluateApprovalReadiness(selectedItem, state.draft)
			: { canApprove: false, blockers: [] };
	const dirty = isDraftDirty(selectedItem, state.draft);
	const textModified =
		selectedItem && state.draft ? isTextChanged(selectedItem, state.draft) : false;
	const staleApprovalWarning = Boolean(
		selectedItem &&
			selectedItem.editorialReview.status === "APPROVED" &&
			textModified,
	);
	const hasActiveFilters =
		state.tab !== "unreviewed" ||
		state.category.length > 0 ||
		state.search.length > 0 ||
		state.rightsFilter.length > 0 ||
		state.reviewStatusFilter.length > 0 || state.meaningEnStatus.length > 0 || state.meaningEnSource.length > 0;

	const isClientTierTab = state.tab === "reported" || state.tab === "hardWord";
	const evidenceSafeUrl = selectedItem
		? formatSafeEvidenceUrl(
				state.draft?.mediaRights.evidenceRef ?? selectedItem.mediaRights.evidenceRef,
			)
		: null;
	const aiNotice = selectedItem
		? formatAiProvenanceNotice(selectedItem, formatModerationDate)
		: null;

	const checkedCount = state.draft
		? CHECKLIST_ITEMS.filter((item) => state.draft?.checklist[item.key]).length
		: 0;

	return (
		<div
			className="qt-page cr-page"
			data-testid="content-review-page"
			data-mobile-view={state.mobileView}
		>
			<div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
				{liveAnnouncement}
			</div>

			<header className="qt-page-header cr-page-header">
				<div className="qt-page-heading">
					<AdminBadge variant="blue">{adminT("qualityReview")}</AdminBadge>
					<h1>{adminT("dictionaryContentReview")}</h1>
					<p>
						{adminT("compareSignVideosCheckMeaningsAndExamplesAnd")}</p>
				</div>
				<div className="qt-page-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={state.status === "loading"}
						onClick={() =>
							void loadFirstPage({ preferredSelectedId: state.selectedId })
						}
						data-testid="review-refresh-btn"
					>
						<RefreshCw
							size={16}
							className={state.status === "loading" ? "cr-spin" : undefined}
							aria-hidden="true"
						/>
						<span>{adminT("refresh")}</span>
					</button>
				</div>
			</header>

			{authError && (
				<div className="qt-error-card" role="alert" data-testid="review-auth-error">
					<div className="qt-error-msg">
						<AlertTriangle size={18} aria-hidden="true" />
						<span>{authError}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void loadFirstPage()}
					>
						{adminT("tryAgain")}</button>
				</div>
			)}

			{auth && !canWriteAny && (
				<div
					className="cr-readonly-banner"
					role="status"
					data-testid="review-readonly-banner"
				>
					<Lock size={18} aria-hidden="true" />
					<span>
						{adminT("yourAccountHasReadOnlyAccessDictionaryRead")}</span>
				</div>
			)}

			{/* Main 2-column desktop split / single-column mobile */}
      <StudyVslNote />
			<div className="cr-workspace-grid">
				{/* LEFT COLUMN: Queue Tabs + Filters + Rows + Cursor Paging */}
				<section
					className="cr-queue-pane"
					aria-label={adminT("contentReviewQueue")}
					data-testid="review-queue-pane"
				>
					<div className="cr-queue-controls">
						<div
							className="cr-tabs"
							role="tablist"
							aria-label={adminT("priorityQueueGroups")}
							data-testid="review-queue-tabs"
						>
							{QUEUE_TABS.map((tabItem) => {
								const active = state.tab === tabItem.id;
								return (
									<button
										key={tabItem.id}
										type="button"
										role="tab"
										aria-selected={active}
										title={tabItem.shortHint}
										className="cr-tab-btn"
										data-testid={`review-tab-${tabItem.id}`}
										onClick={() => {
											if (!active) {
												dispatch({ type: "SET_TAB", tab: tabItem.id });
												announce(adminT("switchedToTheValueGroup", { v0: String(tabItem.label) }));
											}
										}}
									>
										<span>{adminLabel(tabItem.label)}</span>
									</button>
								);
							})}
						</div>

						<form
							className="cr-queue-filters"
							onSubmit={handleSearchSubmit}
							data-testid="review-filters"
						>
							<div className="cr-filter-group">
								<label htmlFor={categoryFieldId} className="cr-filter-label">
									{adminT("topic")}</label>
								<select
									id={categoryFieldId}
									className="cr-select"
									value={state.category}
									data-testid="review-category-filter"
									onChange={(event) =>
										dispatch({
											type: "SET_CATEGORY",
											category: event.currentTarget.value,
										})
									}
								>
									<option value="">{adminT("allTopics")}</option>
									{categories.map((cat) => (
										<option key={cat.id} value={cat.id}>
											{cat.name}
										</option>
									))}
								</select>
							</div>

							<div className="cr-filter-group">
								<label htmlFor={searchFieldId} className="cr-filter-label">
									{adminT("searchByWord")}</label>
								<div className="cr-search-box">
									<Search size={16} aria-hidden="true" className="cr-muted-icon" />
									<input
										id={searchFieldId}
										type="search"
										className="cr-search-input"
										placeholder={adminT("enterAWordToReview")}
										maxLength={100}
										value={state.searchInput}
										data-testid="review-search-input"
										onChange={(event) =>
											dispatch({
												type: "SET_SEARCH_INPUT",
												value: event.currentTarget.value,
											})
										}
									/>
									{state.searchInput && (
										<button
											type="button"
											className="qt-icon-btn"
											aria-label={adminT("clearSearch")}
											onClick={() =>
												dispatch({ type: "APPLY_SEARCH", value: "" })
											}
										>
											<X size={15} aria-hidden="true" />
										</button>
									)}
									<button
										type="submit"
										className="qt-btn qt-btn-outline qt-btn-sm"
										data-testid="review-search-submit"
									>
										{adminT("search273")}</button>
								</div>
							</div>

							<div className="cr-filter-subrow">
                <div className="cr-filter-group">
                  <label htmlFor={meaningStatusFilterId} className="cr-filter-label">{adminT("englishMeaningStatusLabel")}</label>
                  <select id={meaningStatusFilterId} className="cr-select" value={state.meaningEnStatus}
                    data-testid="review-meaning-en-status-filter" onChange={(event) => dispatch({type: "SET_MEANING_EN_FILTER",
                      field: "meaningEnStatus", value: event.currentTarget.value as "" | "DRAFT" | "APPROVED"})}>
                    <option value="">{adminT("allStatuses")}</option>
                    <option value="DRAFT">{adminT("englishMeaningStatusDraft")}</option>
                    <option value="APPROVED">{adminT("englishMeaningStatusApproved")}</option>
                  </select>
                </div>
                <div className="cr-filter-group">
                  <label htmlFor={meaningSourceFilterId} className="cr-filter-label">{adminT("englishMeaningSource")}</label>
                  <select id={meaningSourceFilterId} className="cr-select" value={state.meaningEnSource}
                    data-testid="review-meaning-en-source-filter" onChange={(event) => dispatch({type: "SET_MEANING_EN_FILTER",
                      field: "meaningEnSource", value: event.currentTarget.value as "" | "AI_DRAFT" | "EDITOR" | "IMPORT"})}>
                    <option value="">{adminT("all")}</option>
                    <option value="AI_DRAFT">AI (AI_DRAFT)</option>
                    <option value="EDITOR">{adminT("englishMeaningSourceEditor")}</option>
                    <option value="IMPORT">{adminT("englishMeaningSourceImport")}</option>
                  </select>
                </div>
								<div className="cr-filter-group">
									<label htmlFor={rightsFilterId} className="cr-filter-label">
										{adminT("mediaRights")}</label>
									<select
										id={rightsFilterId}
										className="cr-select"
										value={state.rightsFilter}
										data-testid="review-rights-filter"
										onChange={(event) =>
											dispatch({
												type: "SET_RIGHTS_FILTER",
												rights: event.currentTarget.value as "" | MediaRightsState,
											})
										}
									>
										<option value="">{adminT("allRights")}</option>
										<option value="UNKNOWN">{adminT("unknown")}</option>
										<option value="OWNER_APPROVED">{adminT("ownerApproved")}</option>
										<option value="CLEARED">{adminT("documented481")}</option>
										<option value="RESTRICTED">{adminT("restricted")}</option>
									</select>
								</div>

								{state.tab === "all" ? (
									<div className="cr-filter-group">
										<label htmlFor={statusFilterId} className="cr-filter-label">
											{adminT("reviewStatus")}</label>
										<select
											id={statusFilterId}
											className="cr-select"
											value={state.reviewStatusFilter}
											data-testid="review-status-filter"
											onChange={(event) =>
												dispatch({
													type: "SET_REVIEW_STATUS_FILTER",
													reviewStatus: event.currentTarget.value as
														| ""
														| EditorialReviewStatus,
												})
											}
										>
											<option value="">{adminT("allStatuses")}</option>
											<option value="UNREVIEWED">{adminT("notReviewed")}</option>
											<option value="CHANGES_REQUESTED">{adminT("changesRequested")}</option>
											<option value="APPROVED">{adminT("reviewed")}</option>
										</select>
									</div>
								) : (
									<div className="cr-filter-group">
										<label htmlFor={sortFieldId} className="cr-filter-label">
											{adminT("sort")}</label>
										<select
											id={sortFieldId}
											className="cr-select"
											value={state.sort}
											disabled={isClientTierTab}
											data-testid="review-sort-select"
											onChange={(event) =>
												dispatch({
													type: "SET_SORT",
													sort: event.currentTarget.value as "priority" | "updatedAt",
												})
											}
										>
											<option value="priority">{adminT("byPriority")}</option>
											<option value="updatedAt">{adminT("recentlyUpdated")}</option>
										</select>
									</div>
								)}
							</div>

							{hasActiveFilters && (
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm cr-reset-btn"
									onClick={() => dispatch({ type: "RESET_FILTERS" })}
									data-testid="review-reset-filters-btn"
								>
									<FilterX size={15} aria-hidden="true" />
									<span>{adminT("resetFilters")}</span>
								</button>
							)}
						</form>

						<div className="cr-queue-summary" data-testid="review-queue-summary">
							<span>
								{isClientTierTab
									? adminT("showingValueEntries", { v0: String(state.items.length) })
									: adminT("showingValueValueEntries", { v0: String(state.items.length), v1: String(state.total) })}
							</span>
							<span className="cr-kbd-hints" aria-hidden="true">
								<kbd className="cr-kbd">J</kbd>/<kbd className="cr-kbd">K</kbd>{" "}
								{adminT("toNavigate")}{" "}<kbd className="cr-kbd">Space</kbd> {" "}{adminT("toPlay")}</span>
						</div>
					</div>

					{/* Queue body: loading / error / empty / list */}
					{state.status === "loading" && (
						<div className="cr-queue-skeleton" data-testid="review-queue-loading">
							<ListSkeleton variant="rows" count={6} />
						</div>
					)}

					{state.status === "error" && state.loadError && (
						<div
							className="cr-queue-state is-error"
							role="alert"
							data-testid="review-queue-error"
						>
							<AlertTriangle size={24} aria-hidden="true" />
							<h2>{adminT("couldnTLoadTheQueue")}</h2>
							<p>{adminLabel(state.loadError.message)}</p>
							<button
								type="button"
								className="qt-btn qt-btn-primary qt-btn-sm"
								onClick={() => void loadFirstPage()}
								data-testid="review-queue-retry-btn"
							>
								{adminT("retryLoading")}</button>
						</div>
					)}

					{state.status !== "loading" &&
						state.status !== "error" &&
						state.items.length === 0 && (
							<div
								className="cr-queue-state"
								data-testid="review-queue-empty"
							>
								<CheckCircle2 size={28} aria-hidden="true" />
								<h2>{adminT("noEntriesInThisGroup")}</h2>
								<p>
									{state.tab === "reported"
										? adminT("noDictionaryEntriesCurrentlyHaveOpenErrorReports")
										: state.tab === "hardWord"
											? adminT("noDifficultWordsMatchTheCurrentFilters")
											: adminT("tryAnotherQueueGroupClearTheTopicFilter")}
								</p>
								{hasActiveFilters && (
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										onClick={() => dispatch({ type: "RESET_FILTERS" })}
									>
										{adminT("viewUnreviewedQueue")}</button>
								)}
							</div>
						)}

					{state.status !== "loading" &&
						state.status !== "error" &&
						state.items.length > 0 && (
							<>
								<ul
									className="cr-queue-list"
									aria-label={adminT("wordsToReview")}
									data-testid="review-queue-list"
								>
									{state.items.map((item) => {
										const isSelected = item.id === state.selectedId;
										const reviewMeta = editorialStatusMeta(
											item.editorialReview.status,
										);
										const reasonMeta = priorityReasonMeta(item.priorityReason);
										const rightsMeta = mediaRightsMeta(item.mediaRights.state);
										return (
											<li key={item.id}>
												<button
													ref={(node) => {
														if (node) rowRefs.current.set(item.id, node);
														else rowRefs.current.delete(item.id);
													}}
													type="button"
													className="cr-queue-row"
													data-selected={isSelected ? "true" : "false"}
													aria-current={isSelected ? "true" : undefined}
													data-testid={`review-row-${item.id}`}
													onClick={() =>
														dispatch({
															type: "SELECT_ITEM",
															id: item.id,
															openMobileDetail: true,
														})
													}
												>
													<div className="cr-row-top">
														<span className="cr-row-word" lang="vi">{item.word}</span>
														<span className="cr-row-version">
															v{item.editorialReview.version}
														</span>
													</div>
													<div className="cr-row-line">
														<AdminBadge variant={reviewMeta.variant}>
															{adminLabel(reviewMeta.label)}
														</AdminBadge>
														{shouldShowPriorityReason(
															item.editorialReview.status,
															item.priorityReason,
														) && (
															<>
																<span className="cr-row-dot" aria-hidden="true">
																	·
																</span>
																<AdminBadge variant={reasonMeta.variant}>
																	{adminLabel(reasonMeta.label)}
																</AdminBadge>
															</>
														)}
													</div>
													<div className="cr-row-meta">
														<span>{item.categoryName}</span>
														<span aria-hidden="true">·</span>
														<span>{adminLabel(rightsMeta.shortLabel)}</span>
														{(!item.videoUrl || item.referenceMissing) && (
															<>
																<span aria-hidden="true">·</span>
																<span className="cr-row-warn">{adminT("missingVideo")}</span>
															</>
														)}
													</div>
												</button>
											</li>
										);
									})}
								</ul>

								{state.loadMoreError && (
									<div
										className="cr-loadmore-error"
										role="alert"
										data-testid="review-loadmore-error"
									>
										<span>{adminLabel(state.loadMoreError.message)}</span>
										<button
											type="button"
											className="qt-btn qt-btn-outline qt-btn-sm"
											onClick={() =>
												state.loadMoreError?.status === 400
													? void loadFirstPage({
															preferredSelectedId: state.selectedId,
														})
													: void handleLoadMore()
											}
										>
											{state.loadMoreError.status === 400
												? adminT("reloadFromTheStart")
												: adminT("tryAgain")}
										</button>
									</div>
								)}

								<div className="cr-queue-footer" data-testid="review-cursor-footer">
									{state.hasMore ? (
										<button
											type="button"
											className="qt-btn qt-btn-outline cr-loadmore-btn"
											disabled={state.status === "loadingMore"}
											onClick={() => void handleLoadMore()}
											data-testid="review-load-more-btn"
										>
											<ChevronDown size={16} aria-hidden="true" />
											<span>
												{state.status === "loadingMore"
													? adminT("loadingMore")
													: adminT("loadMoreEntries")}
											</span>
										</button>
									) : (
										<span className="cr-queue-end">
											{adminT("allCurrentEntriesAreDisplayed")}</span>
									)}
								</div>
							</>
						)}
				</section>

				{/* RIGHT COLUMN: Detail Panel (Desktop) / Full-screen Single Item (Mobile) */}
				<section
					className="cr-detail-pane"
					aria-label={adminT("entryReviewDetails")}
					data-testid="review-detail-pane"
				>
					{!selectedItem || !state.draft ? (
						<div className="cr-detail-empty" data-testid="review-detail-empty">
							<Info size={28} aria-hidden="true" />
							<h2>{adminT("selectAnEntryToReview")}</h2>
							<p>
								{adminT("useTheMouseOrPress")}{" "}<kbd className="cr-kbd">J</kbd> /{" "}
								<kbd className="cr-kbd">K</kbd> {" "}{adminT("toSelectAnEntryFromTheQueueOn")}</p>
						</div>
					) : (
						<article
							className="cr-detail-card"
							data-testid={`review-detail-${selectedItem.id}`}
						>
							{/* Mobile full-screen top bar */}
							<div className="cr-mobile-detail-bar">
								<button
									type="button"
									className="qt-btn qt-btn-outline qt-btn-sm"
									onClick={() =>
										dispatch({ type: "SET_MOBILE_VIEW", view: "queue" })
									}
									data-testid="review-mobile-back-btn"
								>
									<ArrowLeft size={16} aria-hidden="true" />
									<span>{adminT("queue")}</span>
								</button>
								<div className="cr-mobile-nav-btns">
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										aria-label={adminT("previousEntry")}
										disabled={selectedIndex <= 0}
										onClick={() =>
											dispatch({ type: "MOVE_SELECTION", direction: "prev" })
										}
									>
										<ChevronLeft size={16} aria-hidden="true" />
									</button>
									<span className="cr-mobile-pos">
										{selectedIndex + 1}/{state.items.length}
									</span>
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										aria-label={adminT("nextEntry")}
										disabled={
											selectedIndex < 0 || selectedIndex >= state.items.length - 1
										}
										onClick={() =>
											dispatch({ type: "MOVE_SELECTION", direction: "next" })
										}
									>
										<ChevronRight size={16} aria-hidden="true" />
									</button>
								</div>
							</div>

							{/* Detail Header */}
							<header className="cr-detail-header">
								<div className="cr-detail-title-group">
									<div className="cr-detail-title-row">
										<h2 lang="vi">{selectedItem.word}</h2>
										<AdminBadge variant="neutral">
											v{selectedItem.editorialReview.version}
										</AdminBadge>
										{dirty && (
											<AdminBadge variant="amber">{adminT("unsaved")}</AdminBadge>
										)}
									</div>
									<div className="cr-card-badges">
										<AdminBadge
											variant={
												editorialStatusMeta(selectedItem.editorialReview.status)
													.variant
											}
										>
											{
												adminLabel(editorialStatusMeta(selectedItem.editorialReview.status)
													.label)
											}
										</AdminBadge>
										{shouldShowPriorityReason(
											selectedItem.editorialReview.status,
											selectedItem.priorityReason,
										) && (
											<AdminBadge
												variant={
													priorityReasonMeta(selectedItem.priorityReason).variant
												}
											>
												{adminT("priority")}{" "}{adminLabel(priorityReasonMeta(selectedItem.priorityReason).label)}
											</AdminBadge>
										)}
										<AdminBadge variant={adminStatusTone(selectedItem.status)}>
											{adminLabel(adminStatusLabels[selectedItem.status] ?? selectedItem.status)}
										</AdminBadge>
										<AdminBadge variant="neutral">
											{selectedItem.categoryName}
										</AdminBadge>
									</div>
								</div>

								{aiNotice && (
									<div
										className="cr-ai-notice"
										data-testid="review-ai-provenance-notice"
									>
										<Info size={16} aria-hidden="true" />
										<span>{adminLabel(aiNotice)}</span>
									</div>
								)}
							</header>

							{/* 1. Video Player */}
							<ReviewVideoPlayer
								key={`${selectedItem.id}:${selectedItem.videoUrl}`}
								videoUrl={selectedItem.videoUrl}
								thumbnailUrl={selectedItem.thumbnailUrl}
								word={selectedItem.word}
								referenceMissing={selectedItem.referenceMissing}
								playerRef={videoPlayerRef}
								onStatusAnnounce={announce}
							/>

							{/* Permission notice when user lacks write/publish permission for this entry */}
							{auth && !canEditSelected && (
								<div
									className="cr-readonly-banner"
									role="status"
									data-testid="review-entry-readonly"
								>
									<Lock size={17} aria-hidden="true" />
									<span>{adminLabel(explainReviewPermissionLock(auth, selectedItem))}</span>
								</div>
							)}

							{/* 2. Editable Meaning & Usage Example + Diff vs Current */}
							<section
								className="cr-section-block"
								aria-label={adminT("definitionAndUsageExamples")}
							>
								<h3 className="cr-block-heading">{adminT("textContent")}</h3>

								{staleApprovalWarning && (
									<div
										className="cr-stale-warning"
										role="status"
										data-testid="review-stale-approval-warning"
									>
										<FileWarning size={17} aria-hidden="true" />
										<span>
											{adminT("thisEntryIsReviewedEditingTextAndSaving")}</span>
									</div>
								)}

								<div className="cr-field">
									<div className="cr-field-head">
										<label htmlFor={defFieldId} className="cr-field-label">
											{adminT("definition")}</label>
										<span
											className={`cr-char-count${
												state.draft.definition.trim().length < DEFINITION_MIN ||
												state.draft.definition.trim().length > DEFINITION_MAX
													? " is-invalid"
													: ""
											}`}
										>
											{state.draft.definition.trim().length}/{DEFINITION_MAX}
										</span>
									</div>
									<textarea
										id={defFieldId}
										className="cr-textarea"
										rows={3}
										maxLength={DEFINITION_MAX + 50}
										readOnly={!canEditSelected}
										disabled={Boolean(state.savingAction)}
										aria-invalid={Boolean(state.fieldErrors.definition)}
										value={state.draft.definition}
										lang="vi"
                      data-testid="review-definition-input"
										onChange={(event) => {
											dispatch({
												type: "UPDATE_DRAFT",
												patch: { definition: event.currentTarget.value },
											});
											if (state.fieldErrors.definition) {
												dispatch({
													type: "SET_FIELD_ERRORS",
													errors: { ...state.fieldErrors, definition: undefined },
												});
											}
										}}
									/>
									<span className="cr-field-hint">
										{adminT("word")}{" "}{DEFINITION_MIN} {" "}{adminT("to")}{" "}{DEFINITION_MAX} {" "}{adminT("plainTextCharactersNoHtmlOrWebLinks")}</span>
									{state.fieldErrors.definition && (
										<span
											className="cr-field-error"
											role="alert"
											data-testid="review-definition-error"
										>
											{adminLabel(state.fieldErrors.definition)}
										</span>
									)}
								</div>

								<div className="cr-field">
									<div className="cr-field-head">
										<label htmlFor={exFieldId} className="cr-field-label">
											{adminT("usageExample")}</label>
										<span
											className={`cr-char-count${
												state.draft.usageExample.trim().length > USAGE_EXAMPLE_MAX
													? " is-invalid"
													: ""
											}`}
										>
											{state.draft.usageExample.trim().length}/{USAGE_EXAMPLE_MAX}
										</span>
									</div>
									<textarea
										id={exFieldId}
										className="cr-textarea is-compact"
										rows={2}
										maxLength={USAGE_EXAMPLE_MAX + 50}
										readOnly={!canEditSelected}
										disabled={Boolean(state.savingAction)}
										aria-invalid={Boolean(state.fieldErrors.usageExample)}
										value={state.draft.usageExample}
										lang="vi"
                      data-testid="review-example-input"
										onChange={(event) => {
											dispatch({
												type: "UPDATE_DRAFT",
												patch: { usageExample: event.currentTarget.value },
											});
											if (state.fieldErrors.usageExample) {
												dispatch({
													type: "SET_FIELD_ERRORS",
													errors: {
														...state.fieldErrors,
														usageExample: undefined,
													},
												});
											}
										}}
									/>
									{state.fieldErrors.usageExample && (
										<span
											className="cr-field-error"
											role="alert"
											data-testid="review-example-error"
										>
											{adminLabel(state.fieldErrors.usageExample)}
										</span>
									)}
								</div>

                <AdminEnglishMeaning meaning={selectedItem.meaningEn} />
                <EnglishMeaningFields value={state.draft.meaningEn} disabled={!canEditSelected || Boolean(state.savingAction)}
                  onChange={meaningEn => dispatch({type: "UPDATE_DRAFT", patch: {meaningEn}})} />
								<ReviewDiffSummary
									originalDefinition={selectedItem.definition}
									draftDefinition={state.draft.definition}
									originalUsageExample={selectedItem.usageExample}
									draftUsageExample={state.draft.usageExample}
									canEdit={canEditSelected && !state.savingAction}
									onResetText={() => dispatch({ type: "RESET_TEXT_TO_SERVER" })}
								/>
							</section>

							{/* 3. Provenance + Media Rights */}
							<section
								className="cr-section-block"
								aria-label={adminT("mediaSourceAndUsageRights")}
								data-testid="review-provenance-section"
							>
								<div className="cr-block-head-row">
									<h3 className="cr-block-heading">{adminT("sourceMediaRights")}</h3>
									<div className="cr-card-badges">
										<AdminBadge
											variant={
												provenanceSourceMeta(
													selectedItem.provenance.originalSource,
												).variant
											}
										>
											{
												adminLabel(provenanceSourceMeta(
													selectedItem.provenance.originalSource,
												).label)
											}
										</AdminBadge>
										<AdminBadge
											variant={
												mediaRightsMeta(state.draft.mediaRights.state).variant
											}
										>
											{adminLabel(mediaRightsMeta(state.draft.mediaRights.state).label)}
										</AdminBadge>
									</div>
								</div>

								<dl className="cr-provenance-grid">
									<div>
										<dt>{adminT("sourceReference")}</dt>
										<dd>{selectedItem.provenance.sourceRef || adminT("none")}</dd>
									</div>
									<div>
										<dt>{adminT("systemRecord")}</dt>
										<dd>
											{selectedItem.provenance.importedAt
												? formatModerationDate(
														selectedItem.provenance.importedAt,
													)
												: adminT("noneYet")}
										</dd>
									</div>
									{selectedItem.provenance.modelVersion && (
										<div>
											<dt>{adminT("modelVersion")}</dt>
											<dd>{selectedItem.provenance.modelVersion}</dd>
										</div>
									)}
									{selectedItem.provenance.generatedAt && (
										<div>
											<dt>{adminT("draftCreationTime")}</dt>
											<dd>
												{formatModerationDate(
													selectedItem.provenance.generatedAt,
												)}
											</dd>
										</div>
									)}
									<div>
										<dt>{adminT("currentDocumentationLicence")}</dt>
										<dd>
											{evidenceSafeUrl ? (
												<a
													href={evidenceSafeUrl}
													target="_blank"
													rel="noopener noreferrer"
													className="cr-evidence-link"
													data-testid="review-evidence-link"
												>
													<span>{evidenceSafeUrl}</span>
													<ExternalLink size={14} aria-hidden="true" />
												</a>
											) : state.draft.mediaRights.evidenceRef.trim() ? (
												<code
													className="cr-evidence-code"
													data-testid="review-evidence-ref-badge"
												>
													{state.draft.mediaRights.evidenceRef.trim()}
												</code>
											) : (
												<span className="cr-read-empty">
													{adminT("noDocumentIdOrLink")}</span>
											)}
										</dd>
									</div>
								</dl>

								{canEditSelected && (
									<div className="cr-rights-form">
										<div className="cr-field">
											<label
												htmlFor={rightsStateId}
												className="cr-field-label"
											>
												{adminT("mediaRightsStatus")}</label>
											<select
												id={rightsStateId}
												className="cr-select"
												disabled={Boolean(state.savingAction)}
												value={state.draft.mediaRights.state}
												data-testid="review-rights-state-select"
												onChange={(event) => {
													if (!state.draft) return;
													dispatch({
														type: "UPDATE_DRAFT",
														patch: {
															mediaRights: {
																...state.draft.mediaRights,
																state: event.currentTarget
																	.value as MediaRightsState,
															},
														},
													});
												}}
											>
												{RIGHTS_OPTIONS.map((opt) => (
													<option key={opt.value} value={opt.value}>
														{adminLabel(opt.label)}
													</option>
												))}
											</select>
											<span className="cr-field-hint">
												{adminLabel(mediaRightsMeta(state.draft.mediaRights.state).description)}
											</span>
										</div>

										<div className="cr-field">
											<label
												htmlFor={evidenceRefId}
												className="cr-field-label"
											>
												{adminT("decisionIdRightsDocumentLink")}</label>
											<input
												id={evidenceRefId}
												type="text"
												className="cr-text-input"
												maxLength={EVIDENCE_REF_MAX}
												disabled={Boolean(state.savingAction)}
												placeholder={adminT("eGDocsLicensesVsl400MdOrProject")}
												value={state.draft.mediaRights.evidenceRef}
												aria-invalid={Boolean(state.fieldErrors.evidenceRef)}
												data-testid="review-evidence-input"
												onChange={(event) => {
													if (!state.draft) return;
													dispatch({
														type: "UPDATE_DRAFT",
														patch: {
															mediaRights: {
																...state.draft.mediaRights,
																evidenceRef: event.currentTarget.value,
															},
														},
													});
												}}
											/>
											{state.fieldErrors.evidenceRef && (
												<span className="cr-field-error" role="alert">
													{adminLabel(state.fieldErrors.evidenceRef)}
												</span>
											)}
										</div>
									</div>
								)}
							</section>

							{/* 4. 4-Item Checklist */}
							<section
								className="cr-section-block"
								aria-label={adminT("fourItemPreApprovalChecklist")}
								data-testid="review-checklist-section"
							>
								<div className="cr-block-head-row">
									<h3 className="cr-block-heading">
										<ShieldCheck size={17} aria-hidden="true" />
										<span>{adminT("reviewChecklist")}</span>
									</h3>
									<AdminBadge variant={checkedCount === 4 ? "green" : "amber"}>
										{checkedCount}{adminT("4ItemsChecked")}</AdminBadge>
								</div>

								<div className="cr-checklist-grid">
									{CHECKLIST_ITEMS.map((check) => {
										const currentChecklist = state.draft?.checklist;
										const checked = Boolean(currentChecklist?.[check.key]);
										return (
											<label
												key={check.key}
												className={`cr-check-item${checked ? " is-checked" : ""}${
													!canEditSelected ? " is-disabled" : ""
												}`}
											>
												<input
													type="checkbox"
													checked={checked}
													disabled={!canEditSelected || Boolean(state.savingAction)}
													data-testid={`review-check-${check.key}`}
													onChange={(event) => {
														if (!currentChecklist) return;
														dispatch({
															type: "UPDATE_DRAFT",
															patch: {
																checklist: {
																	...currentChecklist,
																	[check.key]: event.currentTarget.checked,
																},
															},
														});
													}}
												/>
												<span className="cr-check-copy">
													<span className="cr-check-title">{adminLabel(check.label)}</span>
													<span className="cr-check-hint">{adminLabel(check.hint)}</span>
												</span>
											</label>
										);
									})}
								</div>
							</section>

							{/* 5. Editorial Note */}
							<section
								className="cr-section-block"
								aria-label={adminT("editorialNote")}
							>
								<div className="cr-field">
									<div className="cr-field-head">
										<label htmlFor={noteFieldId} className="cr-field-label">
											{adminT("editorialNoteInternal")}</label>
										<span
											className={`cr-char-count${
												state.draft.note.trim().length > NOTE_MAX
													? " is-invalid"
													: ""
											}`}
										>
											{state.draft.note.trim().length}/{NOTE_MAX}
										</span>
									</div>
									<textarea
										id={noteFieldId}
										className="cr-textarea is-compact"
										rows={2}
										maxLength={NOTE_MAX + 50}
										readOnly={!canEditSelected}
										disabled={Boolean(state.savingAction)}
										placeholder={adminT("recordRequestedChangesSigningComparisonsOrRightsDecisions")}
										aria-invalid={Boolean(state.fieldErrors.note)}
										value={state.draft.note}
										data-testid="review-note-input"
										onChange={(event) => {
											dispatch({
												type: "UPDATE_DRAFT",
												patch: { note: event.currentTarget.value },
											});
											if (state.fieldErrors.note) {
												dispatch({
													type: "SET_FIELD_ERRORS",
													errors: { ...state.fieldErrors, note: undefined },
												});
											}
										}}
									/>
									{state.fieldErrors.note && (
										<span
											className="cr-field-error"
											role="alert"
											data-testid="review-note-error"
										>
											{adminLabel(state.fieldErrors.note)}
										</span>
									)}
								</div>
							</section>

							{/* Inline Save Error */}
							{state.saveError && (
								<div
									ref={errorSummaryRef}
									tabIndex={-1}
									className="qt-error-card"
									role="alert"
									data-testid="review-save-error"
								>
									<div className="qt-error-msg">
										<AlertTriangle size={18} aria-hidden="true" />
										<span>{adminLabel(state.saveError.message)}</span>
									</div>
								</div>
							)}

							{/* Approval gating explanation & Action buttons (permission-aware) */}
							{canEditSelected && (
								<footer
									className="cr-action-footer"
									data-testid="review-action-bar"
								>
									{!approvalReadiness.canApprove && (
										<div
											id={approvalBlockersId}
											className="cr-gate-box"
											data-testid="review-approval-blockers"
										>
											<p className="cr-gate-title">
												{adminT("stillNeededBeforeApproval")}</p>
											<ul className="cr-gate-list">
												{approvalReadiness.blockers.map((blocker) => (
													<li key={blocker.code}>{adminLabel(blocker.message)}</li>
												))}
											</ul>
										</div>
									)}

									<div className="cr-action-buttons">
										<button
											type="button"
											className="qt-btn qt-btn-outline"
											disabled={Boolean(state.savingAction)}
											onClick={() => void handleSubmitReview("UNREVIEWED")}
											data-testid="review-save-draft-btn"
										>
											<Save size={16} aria-hidden="true" />
											<span>
												{state.savingAction === "UNREVIEWED"
													? adminT("savingDraft")
													: adminT("saveDraft")}
											</span>
										</button>

										<button
											type="button"
											className="qt-btn cr-btn-warn"
											disabled={Boolean(state.savingAction)}
											onClick={() =>
												void handleSubmitReview("CHANGES_REQUESTED")
											}
											data-testid="review-request-changes-btn"
										>
											<AlertTriangle size={16} aria-hidden="true" />
											<span>
												{state.savingAction === "CHANGES_REQUESTED"
													? adminT("sending")
													: adminT("changesRequested")}
											</span>
										</button>

										<button
											type="button"
											className="qt-btn qt-btn-primary"
											disabled={
												Boolean(state.savingAction) ||
												!approvalReadiness.canApprove
											}
											aria-describedby={
												!approvalReadiness.canApprove
													? approvalBlockersId
													: undefined
											}
											onClick={() => void handleSubmitReview("APPROVED")}
											data-testid="review-approve-btn"
										>
											<CheckCircle2 size={16} aria-hidden="true" />
											<span>
												{state.savingAction === "APPROVED"
													? adminT("approving")
													: adminT("approve")}
											</span>
										</button>
									</div>
								</footer>
							)}
						</article>
					)}
				</section>
			</div>

			{/* 409 Version Conflict Modal */}
			<ReviewConflictDialog
				conflict={state.conflict}
				onReloadCompare={() => {
					if (state.conflict) {
						void fetchLatestForConflict(
							state.conflict.itemId,
							state.conflict.word,
						);
					}
				}}
				onUseLatest={() => {
					const word = state.conflict?.word ?? "";
					const latestId = state.conflict?.latestItem?.id ?? state.selectedId;
					dispatch({ type: "CONFLICT_RELOAD_DISCARD" });
					notify.info(adminT("loadedTheLatestVersionOfValue", { v0: String(word) }));
					announce(adminT("loadedTheLatestVersionOfValueAndDiscarded", { v0: String(word) }));
					if (!state.conflict?.latestItem) {
						void loadFirstPage({ preferredSelectedId: latestId });
					} else if (latestId) {
						focusQueueRow(latestId);
					}
				}}
				onReapplyDraft={() => {
					const latestVersion =
						state.conflict?.latestItem?.editorialReview.version;
					const word = state.conflict?.word ?? "";
					dispatch({ type: "CONFLICT_RELOAD_KEEP_DRAFT" });
					notify.info(
						adminT("updatedTheBaseToVValueAndKept", { v0: String(latestVersion ?? "?") }),
					);
					announce(
						adminT("keptTheDraftOnVValueForValue", { v0: String(latestVersion ?? "?"), v1: String(word) }),
					);
				}}
				onDismiss={() => dispatch({ type: "CONFLICT_DISMISS" })}
			/>
		</div>
	);
}
