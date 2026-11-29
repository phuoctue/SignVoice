"use client";

import {
	AlertTriangle,
	Check,
	CheckCircle2,
	ChevronLeft,
	ChevronRight,
	Edit3,
	Film,
	FilterX,
	RefreshCw,
	RotateCcw,
	Save,
	Search,
	X,
} from "lucide-react";
import {
	type FormEvent,
	type KeyboardEvent as ReactKeyboardEvent,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useAppAccount } from "../../../../../components/app-session-guard";
import { SignVideo } from "../../../../../components/ui/sign-video";
import { ListSkeleton } from "../../../../../components/ui-app/list-skeleton";
import {
	buildReviewPatchBody,
	canReviewEntry,
	CONTENT_REVIEW_DEFAULT_LIMIT,
	type ContentReviewCategory,
	type ContentReviewCounts,
	type ContentReviewFilterPreset,
	type ContentReviewItem,
	type ContentReviewPage,
	DEFINITION_MAX,
	DEFINITION_MIN,
	decodeContentReviewCategories,
	fetchContentReviewList,
	fetchContentReviewSummary,
	mapContentReviewError,
	patchDictionaryContentReview,
	type ReviewApiErrorInfo,
	type ReviewFieldErrors,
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
import "./duyet-noi-dung.css";

type PendingConfirm =
	| {
			mode: "save";
			item: ContentReviewItem;
			draft: { definition: string; usageExample: string };
	  }
	| {
			mode: "approve";
			item: ContentReviewItem;
	  };

type LastSavedUndo = {
	itemId: string;
	word: string;
	previousDefinition: string;
	previousUsageExample: string;
	textChanged: boolean;
};

const EMPTY_COUNTS: ContentReviewCounts = {
	byContentSource: { AI_DRAFT: 0, HUMAN: 0, UNKNOWN: 0 },
	byNeedsReview: { true: 0, false: 0 },
};

function sourceBadgeMeta(source: ContentReviewItem["contentSource"]): {
	label: string;
	variant: "blue" | "green" | "neutral";
} {
	switch (source) {
		case "AI_DRAFT":
			return { label: "Nháp AI", variant: "blue" };
		case "HUMAN":
			return { label: "Đã duyệt (HUMAN)", variant: "green" };
		default:
			return { label: "Chưa rõ nguồn", variant: "neutral" };
	}
}

export function ContentReviewWorkspace() {
	const { request } = useAppAccount();

	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [authError, setAuthError] = useState<string | null>(null);

	const [preset, setPreset] = useState<ContentReviewFilterPreset>("needsReview");
	const [category, setCategory] = useState("");
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);

	const [categories, setCategories] = useState<ContentReviewCategory[]>([]);
	const [listData, setListData] = useState<ContentReviewPage | null>(null);
	const [summaryCounts, setSummaryCounts] = useState<ContentReviewCounts>(EMPTY_COUNTS);
	const [initialPendingTarget, setInitialPendingTarget] = useState<number | null>(null);
	const [sessionApprovedCount, setSessionApprovedCount] = useState(0);

	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<ReviewApiErrorInfo | null>(null);

	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [draft, setDraft] = useState<{ definition: string; usageExample: string }>({
		definition: "",
		usageExample: "",
	});
	const [fieldErrors, setFieldErrors] = useState<ReviewFieldErrors>({});
	const [rowErrors, setRowErrors] = useState<Record<string, ReviewApiErrorInfo>>({});
	const [videoOpenIds, setVideoOpenIds] = useState<Record<string, boolean>>({});

	const [quickMode, setQuickMode] = useState(false);
	const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
	const [savingId, setSavingId] = useState<string | null>(null);
	const [undoing, setUndoing] = useState(false);
	const [liveAnnouncement, setLiveAnnouncement] = useState("");
	const [lastSaved, setLastSaved] = useState<LastSavedUndo | null>(null);

	const listAbortRef = useRef<AbortController | null>(null);
	const loadVersionRef = useRef(0);
	const rowRefs = useRef<Map<string, HTMLElement>>(new Map());
	const defInputRef = useRef<HTMLTextAreaElement | null>(null);
	const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
	const errorSummaryRef = useRef<HTMLDivElement | null>(null);

	const searchFieldId = useId();
	const categoryFieldId = useId();

	const items = listData?.items ?? [];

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
				// Category filter stays functional with "Tất cả danh mục".
			}
		},
		[request],
	);

	const loadQueue = useCallback(
		async (
			override?: {
				preset?: ContentReviewFilterPreset;
				category?: string;
				search?: string;
				page?: number;
			},
			options?: { preserveFocusId?: string | null },
		) => {
			listAbortRef.current?.abort();
			const controller = new AbortController();
			listAbortRef.current = controller;
			const version = ++loadVersionRef.current;

			const activePreset = override?.preset ?? preset;
			const activeCategory = override?.category ?? category;
			const activeSearch = override?.search ?? search;
			const activePage = override?.page ?? page;

			setLoading(true);
			setLoadError(null);
			setAuthError(null);

			try {
				let currentAuth = auth;
				if (!currentAuth) {
					currentAuth = await request(
						"/api/v1/auth/me",
						(raw) => decodeAdminAuth(raw),
						{ signal: controller.signal },
					);
					if (controller.signal.aborted || version !== loadVersionRef.current) return;
					setAuth(currentAuth);
				}

				if (!currentAuth.isStaff || !currentAuth.can("dictionary:read")) {
					setLoading(false);
					return;
				}

				if (categories.length === 0) {
					void loadCategories(currentAuth, controller.signal);
				}

				const [pageResult, summaryResult] = await Promise.all([
					fetchContentReviewList(
						request,
						{
							preset: activePreset,
							category: activeCategory,
							search: activeSearch,
							page: activePage,
							limit: CONTENT_REVIEW_DEFAULT_LIMIT,
						},
						controller.signal,
					),
					fetchContentReviewSummary(request, controller.signal).catch(() => null),
				]);

				if (controller.signal.aborted || version !== loadVersionRef.current) return;

				setListData(pageResult);
				const nextSummary = summaryResult ?? pageResult.counts;
				setSummaryCounts(nextSummary);
				setInitialPendingTarget((prev) =>
					prev === null ? nextSummary.byNeedsReview.true : prev,
				);

				setSelectedId((prev) => {
					const target = options?.preserveFocusId ?? prev;
					if (target && pageResult.items.some((item) => item.id === target)) {
						return target;
					}
					return pageResult.items[0]?.id ?? null;
				});
			} catch (err) {
				if (controller.signal.aborted || version !== loadVersionRef.current) return;
				if (!auth) {
					setAuthError("Không thể xác minh phiên quản trị. Vui lòng thử lại.");
				} else {
					setLoadError(mapContentReviewError(err, "load"));
				}
			} finally {
				if (!controller.signal.aborted && version === loadVersionRef.current) {
					setLoading(false);
				}
			}
		},
		[auth, categories.length, category, loadCategories, page, preset, request, search],
	);

	useEffect(() => {
		void loadQueue();
		return () => {
			listAbortRef.current?.abort();
		};
	}, [loadQueue]);

	useEffect(() => {
		if (pendingConfirm) {
			confirmBtnRef.current?.focus();
		}
	}, [pendingConfirm]);

	useEffect(() => {
		if (editingId) {
			defInputRef.current?.focus();
		}
	}, [editingId]);

	const openEditor = useCallback((item: ContentReviewItem) => {
		setSelectedId(item.id);
		setEditingId(item.id);
		setDraft({
			definition: item.definition,
			usageExample: item.usageExample,
		});
		setFieldErrors({});
		setPendingConfirm(null);
		setRowErrors((prev) => {
			if (!prev[item.id]) return prev;
			const next = { ...prev };
			delete next[item.id];
			return next;
		});
	}, []);

	const closeEditor = useCallback(() => {
		setEditingId(null);
		setFieldErrors({});
		setPendingConfirm(null);
	}, []);

	const toggleVideo = useCallback((id: string) => {
		setSelectedId(id);
		setVideoOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
	}, []);

	const focusRow = useCallback((id: string) => {
		setSelectedId(id);
		const el = rowRefs.current.get(id);
		el?.focus({ preventScroll: false });
		el?.scrollIntoView({ block: "nearest" });
	}, []);

	const executeReviewSave = useCallback(
		async (
			item: ContentReviewItem,
			draftInput?: { definition: string; usageExample: string },
		) => {
			if (savingId) return;
			setSavingId(item.id);
			setPendingConfirm(null);
			setRowErrors((prev) => {
				if (!prev[item.id]) return prev;
				const next = { ...prev };
				delete next[item.id];
				return next;
			});

			const payload = buildReviewPatchBody(item, draftInput);
			const textChanged =
				draftInput !== undefined &&
				(draftInput.definition.trim() !== item.definition.trim() ||
					draftInput.usageExample.trim() !== item.usageExample.trim());

			try {
				const updated = await patchDictionaryContentReview(request, item.id, payload);
				const updatedDef =
					updated?.definition ?? draftInput?.definition.trim() ?? item.definition;
				const updatedEx =
					updated?.usageExample ?? draftInput?.usageExample.trim() ?? item.usageExample;
				const reviewedAt = updated?.reviewedAt ?? new Date().toISOString();

				if (item.needsReview) {
					setSessionApprovedCount((count) => count + 1);
				}

				setLastSaved({
					itemId: item.id,
					word: item.word,
					previousDefinition: item.definition,
					previousUsageExample: item.usageExample,
					textChanged,
				});

				setSummaryCounts((prev) => {
					const nextSource = { ...prev.byContentSource };
					if (item.contentSource !== "HUMAN") {
						nextSource[item.contentSource] = Math.max(
							0,
							nextSource[item.contentSource] - 1,
						);
						nextSource.HUMAN += 1;
					}
					const nextNeeds = { ...prev.byNeedsReview };
					if (item.needsReview) {
						nextNeeds.true = Math.max(0, nextNeeds.true - 1);
						nextNeeds.false += 1;
					}
					return { byContentSource: nextSource, byNeedsReview: nextNeeds };
				});

				const leavesFilteredQueue =
					preset === "needsReview" || preset === "aiDraft";
				const currentIndex = items.findIndex((entry) => entry.id === item.id);
				let nextFocusItem: ContentReviewItem | undefined;

				if (leavesFilteredQueue) {
					const remaining = items.filter((entry) => entry.id !== item.id);
					nextFocusItem = remaining[currentIndex] ?? remaining[currentIndex - 1];
					setListData((prev) => {
						if (!prev) return prev;
						const nextTotal = Math.max(0, prev.pagination.total - 1);
						return {
							...prev,
							items: remaining,
							pagination: {
								...prev.pagination,
								total: nextTotal,
								pages: Math.max(1, Math.ceil(nextTotal / prev.pagination.limit)),
							},
						};
					});
					if (remaining.length === 0 && listData && listData.pagination.total > 1) {
						const targetPage = page > 1 ? page - 1 : 1;
						setPage(targetPage);
						void loadQueue({ page: targetPage });
					}
				} else {
					nextFocusItem = items[currentIndex + 1] ?? item;
					setListData((prev) => {
						if (!prev) return prev;
						return {
							...prev,
							items: prev.items.map((entry) =>
								entry.id === item.id
									? {
											...entry,
											definition: updatedDef,
											usageExample: updatedEx,
											contentSource: "HUMAN",
											needsReview: false,
											reviewedAt,
										}
									: entry,
							),
						};
					});
				}

				setEditingId(null);
				setFieldErrors({});

				const message = nextFocusItem && nextFocusItem.id !== item.id
					? `Đã duyệt mục "${item.word}". Chuyển sang mục tiếp theo: "${nextFocusItem.word}".`
					: `Đã duyệt mục "${item.word}".`;
				setLiveAnnouncement(message);
				notify.success(`Đã duyệt "${item.word}".`);

				if (nextFocusItem) {
					const targetId = nextFocusItem.id;
					setSelectedId(targetId);
					window.requestAnimationFrame(() => {
						const el = rowRefs.current.get(targetId);
						el?.focus({ preventScroll: false });
					});
				} else {
					setSelectedId(null);
				}
			} catch (err) {
				const mapped = mapContentReviewError(err, "save");
				setRowErrors((prev) => ({ ...prev, [item.id]: mapped }));
				setLiveAnnouncement(mapped.message);
				notify.error(mapped.message);
				window.requestAnimationFrame(() => {
					errorSummaryRef.current?.focus();
				});
			} finally {
				setSavingId(null);
			}
		},
		[items, listData, loadQueue, page, preset, request, savingId],
	);

	const requestSaveEdited = useCallback(
		(item: ContentReviewItem) => {
			if (!auth || !canReviewEntry(auth, item)) {
				const forbidden = mapContentReviewError({ status: 403 }, "save");
				setRowErrors((prev) => ({ ...prev, [item.id]: forbidden }));
				return;
			}
			const check = validateReviewFields(draft);
			setFieldErrors(check.errors);
			if (!check.valid) {
				window.requestAnimationFrame(() => {
					errorSummaryRef.current?.focus();
				});
				return;
			}
			if (quickMode) {
				void executeReviewSave(item, check.trimmed);
			} else {
				setPendingConfirm({
					mode: "save",
					item,
					draft: check.trimmed,
				});
			}
		},
		[auth, draft, executeReviewSave, quickMode],
	);

	const requestApproveOnly = useCallback(
		(item: ContentReviewItem) => {
			if (!auth || !canReviewEntry(auth, item)) {
				const forbidden = mapContentReviewError({ status: 403 }, "save");
				setRowErrors((prev) => ({ ...prev, [item.id]: forbidden }));
				return;
			}
			setSelectedId(item.id);
			if (quickMode) {
				void executeReviewSave(item);
			} else {
				setPendingConfirm({ mode: "approve", item });
			}
		},
		[auth, executeReviewSave, quickMode],
	);

	const handleUndoText = useCallback(async () => {
		if (!lastSaved?.textChanged || undoing) return;
		setUndoing(true);
		try {
			await patchDictionaryContentReview(request, lastSaved.itemId, {
				definition: lastSaved.previousDefinition,
				usageExample: lastSaved.previousUsageExample,
				markReviewed: true,
			});
			setLiveAnnouncement(
				`Đã khôi phục nội dung văn bản cũ cho "${lastSaved.word}" (trạng thái vẫn là đã duyệt).`,
			);
			notify.success(`Đã khôi phục nội dung trước đó cho "${lastSaved.word}".`);
			setLastSaved(null);
			void loadQueue();
		} catch (err) {
			const mapped = mapContentReviewError(err, "save");
			notify.error(mapped.message);
			setLiveAnnouncement(mapped.message);
		} finally {
			setUndoing(false);
		}
	}, [lastSaved, loadQueue, request, undoing]);

	// Global keyboard shortcuts for bulk review navigation (J/K, E, V, Escape).
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.altKey || event.ctrlKey || event.metaKey) return;
			const target = event.target as HTMLElement | null;
			const inInput = Boolean(
				target &&
					(target.isContentEditable ||
						target.closest("input, textarea, select, [role='dialog']")),
			);
			if (event.key === "Escape") {
				if (pendingConfirm) {
					event.preventDefault();
					setPendingConfirm(null);
				} else if (editingId) {
					event.preventDefault();
					closeEditor();
				}
				return;
			}
			if (inInput || items.length === 0) return;

			const currentIdx = Math.max(
				0,
				items.findIndex((item) => item.id === selectedId),
			);
			const current = items[currentIdx];

			if (event.key === "j" || event.key === "J") {
				event.preventDefault();
				const next = items[Math.min(items.length - 1, currentIdx + 1)];
				if (next) focusRow(next.id);
			} else if (event.key === "k" || event.key === "K") {
				event.preventDefault();
				const prev = items[Math.max(0, currentIdx - 1)];
				if (prev) focusRow(prev.id);
			} else if ((event.key === "e" || event.key === "E") && current) {
				event.preventDefault();
				if (editingId === current.id) {
					closeEditor();
				} else if (auth && canReviewEntry(auth, current)) {
					openEditor(current);
				}
			} else if ((event.key === "v" || event.key === "V") && current?.videoUrl) {
				event.preventDefault();
				toggleVideo(current.id);
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		auth,
		closeEditor,
		editingId,
		focusRow,
		items,
		openEditor,
		pendingConfirm,
		selectedId,
		toggleVideo,
	]);

	function handleSearchSubmit(event: FormEvent) {
		event.preventDefault();
		const nextSearch = searchInput.trim();
		setSearch(nextSearch);
		setPage(1);
		setEditingId(null);
		setPendingConfirm(null);
	}

	function handleResetFilters() {
		setPreset("needsReview");
		setCategory("");
		setSearchInput("");
		setSearch("");
		setPage(1);
		setEditingId(null);
		setPendingConfirm(null);
	}

	const totalAll =
		summaryCounts.byContentSource.AI_DRAFT +
		summaryCounts.byContentSource.HUMAN +
		summaryCounts.byContentSource.UNKNOWN;
	const remainingPending = summaryCounts.byNeedsReview.true;
	const targetTotal = Math.max(
		initialPendingTarget ?? remainingPending,
		sessionApprovedCount + remainingPending,
	);
	const approvedDone = Math.max(
		sessionApprovedCount,
		Math.max(0, targetTotal - remainingPending),
	);
	const progressPercent =
		targetTotal > 0 ? Math.min(100, Math.round((approvedDone / targetTotal) * 100)) : 100;

	const paginationNumbers = useMemo(() => {
		const totalPages = listData?.pagination.pages ?? 1;
		const current = listData?.pagination.page ?? page;
		const set = new Set<number>([1, current, totalPages]);
		if (current > 2) set.add(current - 1);
		if (current < totalPages - 1) set.add(current + 1);
		return [...set].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
	}, [listData, page]);

	if (auth && (!auth.isStaff || !auth.can("dictionary:read"))) {
		return (
			<AdminAccessDenied
				testId="content-review-unauthorized"
				routeLabel="Duyệt nội dung"
				canBackOverview={auth.isStaff}
			/>
		);
	}

	const canWriteAny = Boolean(auth?.can("dictionary:write"));
	const hasActiveFilters =
		preset !== "needsReview" || category.length > 0 || search.length > 0;

	return (
		<div className="qt-page" data-testid="content-review-page">
			<div className="qt-page-header">
				<div className="qt-page-heading">
					<AdminBadge variant="blue">Biên tập từ điển</AdminBadge>
					<h1>Duyệt nội dung từ điển</h1>
					<p>
						Rà soát định nghĩa và câu ví dụ do AI soạn, đối chiếu video mẫu và xác
						nhận sang nguồn biên tập (HUMAN).
					</p>
				</div>
				<div className="qt-page-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={loading}
						onClick={() => void loadQueue()}
						data-testid="review-refresh-btn"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>Làm mới</span>
					</button>
				</div>
			</div>

			{authError && (
				<div className="qt-error-card" role="alert" data-testid="review-auth-error">
					<div className="qt-error-msg">
						<AlertTriangle size={18} aria-hidden="true" />
						<span>{authError}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void loadQueue()}
					>
						Thử lại
					</button>
				</div>
			)}

			{auth && !canWriteAny && (
				<div
					className="cr-readonly-banner"
					role="status"
					data-testid="review-readonly-banner"
				>
					<AlertTriangle size={18} aria-hidden="true" />
					<span>
						Tài khoản của bạn chỉ có quyền xem (dictionary:read). Liên hệ quản trị
						viên nếu cần quyền biên tập (dictionary:write).
					</span>
				</div>
			)}

			{/* Progress & bulk-review controls */}
			<section
				className="cr-progress-card"
				aria-label="Tiến độ duyệt nội dung"
				data-testid="review-progress-card"
			>
				<div className="cr-progress-top">
					<div className="cr-progress-title">
						<span>Tiến độ duyệt:</span>
						<span className="cr-progress-metric" data-testid="review-progress-text">
							{targetTotal > 0
								? `Đã duyệt ${approvedDone}/${targetTotal}`
								: "Đã duyệt hết mục cần duyệt"}
						</span>
						<AdminBadge variant={remainingPending === 0 ? "green" : "amber"}>
							{progressPercent}%
						</AdminBadge>
					</div>
					<div className="cr-progress-meta">
						<span data-testid="review-remaining-count">
							Còn {remainingPending} mục cần duyệt
						</span>
						<span aria-hidden="true">·</span>
						<span>Nháp AI: {summaryCounts.byContentSource.AI_DRAFT}</span>
						<span aria-hidden="true">·</span>
						<span>Đã biên tập: {summaryCounts.byContentSource.HUMAN}</span>
					</div>
				</div>
				<progress
					className="cr-progress-bar"
					value={targetTotal > 0 ? approvedDone : 1}
					max={targetTotal > 0 ? targetTotal : 1}
					aria-label="Tiến độ duyệt các mục cần xem xét"
				/>
				<div className="cr-shortcuts-bar">
					<div className="cr-shortcut-list">
						<span className="cr-shortcut-item">
							<kbd className="cr-kbd">J</kbd>/<kbd className="cr-kbd">K</kbd> chuyển
							mục
						</span>
						<span className="cr-shortcut-item">
							<kbd className="cr-kbd">E</kbd> sửa tại chỗ
						</span>
						<span className="cr-shortcut-item">
							<kbd className="cr-kbd">V</kbd> xem video
						</span>
						<span className="cr-shortcut-item">
							<kbd className="cr-kbd">Ctrl</kbd>+<kbd className="cr-kbd">Enter</kbd>{" "}
							lưu
						</span>
					</div>
					<label className="cr-quick-toggle">
						<input
							type="checkbox"
							checked={quickMode}
							onChange={(event) => setQuickMode(event.currentTarget.checked)}
							data-testid="review-quick-mode"
						/>
						<span>Xác nhận nhanh (bỏ hỏi lại trong phiên)</span>
					</label>
				</div>
			</section>

			{/* Filter bar */}
			<section
				className="cr-toolbar"
				aria-label="Bộ lọc danh sách duyệt nội dung"
				data-testid="review-filters"
			>
				<fieldset className="cr-preset-fieldset">
					<legend className="sr-only">Lọc theo trạng thái duyệt</legend>
					<div className="cr-preset-row">
						{(
							[
								{
									key: "needsReview",
									label: "Cần duyệt",
									count: summaryCounts.byNeedsReview.true,
								},
								{
									key: "aiDraft",
									label: "Nháp AI",
									count: summaryCounts.byContentSource.AI_DRAFT,
								},
								{
									key: "human",
									label: "Đã duyệt",
									count: summaryCounts.byContentSource.HUMAN,
								},
								{
									key: "all",
									label: "Tất cả",
									count: totalAll,
								},
							] as const
						).map((tab) => (
							<button
								key={tab.key}
								type="button"
								className="cr-preset-btn"
								aria-pressed={preset === tab.key}
								data-testid={`review-filter-${tab.key}`}
								onClick={() => {
									setPreset(tab.key);
									setPage(1);
									setEditingId(null);
									setPendingConfirm(null);
								}}
							>
								<span>{tab.label}</span>
								<span className="cr-preset-count" data-testid={`review-count-${tab.key}`}>
									{tab.count}
								</span>
							</button>
						))}
					</div>
				</fieldset>

				<form className="cr-filter-fields" onSubmit={handleSearchSubmit}>
					<div className="cr-filter-group">
						<label htmlFor={searchFieldId} className="cr-filter-label">
							Tìm theo từ vựng
						</label>
						<div className="cr-search-box">
							<Search size={17} className="shrink-0 text-muted-foreground" aria-hidden="true" />
							<input
								id={searchFieldId}
								type="search"
								className="cr-search-input"
								placeholder="Nhập từ cần tìm (ví dụ: xin chào)..."
								maxLength={100}
								value={searchInput}
								data-testid="review-search-input"
								onChange={(event) => setSearchInput(event.currentTarget.value)}
							/>
							{searchInput && (
								<button
									type="button"
									className="qt-icon-btn"
									aria-label="Xóa từ khóa tìm kiếm"
									onClick={() => {
										setSearchInput("");
										if (search) {
											setSearch("");
											setPage(1);
										}
									}}
								>
									<X size={16} aria-hidden="true" />
								</button>
							)}
							<button
								type="submit"
								className="qt-btn qt-btn-primary qt-btn-sm"
								data-testid="review-search-submit"
							>
								Tìm
							</button>
						</div>
					</div>

					<div className="cr-filter-group">
						<label htmlFor={categoryFieldId} className="cr-filter-label">
							Danh mục
						</label>
						<select
							id={categoryFieldId}
							className="cr-select"
							value={category}
							data-testid="review-category-select"
							onChange={(event) => {
								setCategory(event.currentTarget.value);
								setPage(1);
								setEditingId(null);
								setPendingConfirm(null);
							}}
						>
							<option value="">Tất cả danh mục</option>
							{categories.map((cat) => (
								<option key={cat.id} value={cat.id}>
									{cat.name}
								</option>
							))}
						</select>
					</div>

					{hasActiveFilters && (
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							onClick={handleResetFilters}
							data-testid="review-reset-filters"
						>
							<FilterX size={16} aria-hidden="true" />
							<span>Đặt lại</span>
						</button>
					)}
				</form>
			</section>

			{/* Live status & light text undo */}
			<div aria-live="polite" aria-atomic="true">
				{liveAnnouncement && (
					<div
						className="cr-live-banner"
						role="status"
						data-testid="review-live-status"
					>
						<div className="cr-live-banner-msg">
							<CheckCircle2 size={18} aria-hidden="true" />
							<span>{liveAnnouncement}</span>
						</div>
						{lastSaved?.textChanged && (
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								disabled={undoing}
								onClick={() => void handleUndoText()}
								data-testid="review-undo-text"
							>
								<RotateCcw size={15} aria-hidden="true" />
								<span>
									{undoing ? "Đang khôi phục..." : "Khôi phục nội dung cũ"}
								</span>
							</button>
						)}
					</div>
				)}
			</div>

			{loading && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label="Đang tải danh sách duyệt nội dung"
						data-testid="review-loading"
					/>
				</div>
			)}

			{loadError && (
				<div className="qt-error-card" role="alert" data-testid="review-load-error">
					<div className="qt-error-msg">
						<AlertTriangle size={18} aria-hidden="true" />
						<span>{loadError.message}</span>
					</div>
					{loadError.retryable && (
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={() => void loadQueue()}
						>
							Thử lại
						</button>
					)}
				</div>
			)}

			{loading && !listData ? (
				<ListSkeleton variant="rows" count={4} />
			) : !loading && items.length === 0 && !loadError ? (
				<section className="cr-empty" data-testid="review-empty">
					<CheckCircle2 size={40} aria-hidden="true" />
					<h2>Không có mục nào khớp bộ lọc</h2>
					<p>
						{preset === "needsReview" && !category && !search
							? "Tất cả mục gắn cờ cần duyệt đã được xử lý."
							: "Hãy thử đổi trạng thái duyệt, chọn danh mục khác hoặc xóa từ khóa tìm kiếm."}
					</p>
					{hasActiveFilters && (
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							onClick={handleResetFilters}
						>
							Xem mục cần duyệt
						</button>
					)}
				</section>
			) : (
				<div className="cr-list" data-testid="review-list">
					{items.map((item) => {
						const isSelected = selectedId === item.id;
						const isEditing = editingId === item.id;
						const isVideoOpen = Boolean(videoOpenIds[item.id]);
						const isSaving = savingId === item.id;
						const canEdit = Boolean(auth && canReviewEntry(auth, item));
						const sourceMeta = sourceBadgeMeta(item.contentSource);
						const rowError = rowErrors[item.id];
						const confirmingHere =
							pendingConfirm && pendingConfirm.item.id === item.id
								? pendingConfirm
								: null;
						const defId = `cr-def-${item.id}`;
						const defErrId = `cr-def-err-${item.id}`;
						const exId = `cr-ex-${item.id}`;
						const exErrId = `cr-ex-err-${item.id}`;
						const defLen = draft.definition.trim().length;
						const exLen = draft.usageExample.trim().length;
						const defCounterInvalid =
							defLen < DEFINITION_MIN || defLen > DEFINITION_MAX;
						const exCounterInvalid = exLen > USAGE_EXAMPLE_MAX;

						function onEditorKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
							if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
								event.preventDefault();
								requestSaveEdited(item);
							}
						}

						return (
							<article
								key={item.id}
								ref={(node) => {
									if (node) rowRefs.current.set(item.id, node);
									else rowRefs.current.delete(item.id);
								}}
								tabIndex={-1}
								className="cr-card"
								data-selected={isSelected ? "true" : "false"}
								data-testid={`review-row-${item.id}`}
								onFocusCapture={() => setSelectedId(item.id)}
							>
								<header className="cr-card-head">
									<div className="cr-card-title-wrap">
										<h2 className="cr-card-word">{item.word}</h2>
										<div className="cr-card-badges">
											<AdminBadge variant="neutral">{item.categoryName}</AdminBadge>
											{item.needsReview && (
												<AdminBadge variant="amber">Cần duyệt</AdminBadge>
											)}
											<AdminBadge variant={sourceMeta.variant}>
												{sourceMeta.label}
											</AdminBadge>
											<AdminBadge variant={adminStatusTone(item.status)}>
												{adminStatusLabels[item.status] ?? item.status}
											</AdminBadge>
										</div>
									</div>

									<div className="cr-card-actions">
										<button
											type="button"
											className="qt-btn qt-btn-outline qt-btn-sm"
											disabled={!item.videoUrl}
											aria-expanded={isVideoOpen}
											data-testid={`review-video-toggle-${item.id}`}
											onClick={(event) => {
												event.stopPropagation();
												toggleVideo(item.id);
											}}
										>
											<Film size={16} aria-hidden="true" />
											<span>
												{!item.videoUrl
													? "Chưa có video"
													: isVideoOpen
														? "Ẩn video"
														: "Xem video mẫu"}
											</span>
										</button>

										{canEdit && (
											<>
												<button
													type="button"
													className="qt-btn qt-btn-soft qt-btn-sm"
													disabled={Boolean(savingId)}
													aria-expanded={isEditing}
													data-testid={`review-edit-toggle-${item.id}`}
													onClick={(event) => {
														event.stopPropagation();
														if (isEditing) closeEditor();
														else openEditor(item);
													}}
												>
													<Edit3 size={16} aria-hidden="true" />
													<span>{isEditing ? "Đóng sửa" : "Sửa tại chỗ"}</span>
												</button>

												<button
													type="button"
													className="qt-btn qt-btn-teal qt-btn-sm"
													disabled={
														Boolean(savingId) ||
														(item.contentSource === "HUMAN" && !item.needsReview)
													}
													data-testid={`review-approve-btn-${item.id}`}
													onClick={(event) => {
														event.stopPropagation();
														requestApproveOnly(item);
													}}
												>
													<Check size={16} aria-hidden="true" />
													<span>
														{isSaving ? "Đang duyệt..." : "Đánh dấu đã duyệt"}
													</span>
												</button>
											</>
										)}
									</div>
								</header>

								{rowError && !isEditing && (
									<div
										ref={errorSummaryRef}
										tabIndex={-1}
										className="qt-error-card"
										role="alert"
										data-testid={`review-row-error-${item.id}`}
									>
										<div className="qt-error-msg">
											<AlertTriangle size={18} aria-hidden="true" />
											<span>{rowError.message}</span>
										</div>
										{rowError.conflict && (
											<button
												type="button"
												className="qt-btn qt-btn-outline qt-btn-sm"
												onClick={() => void loadQueue()}
											>
												Tải lại danh sách
											</button>
										)}
									</div>
								)}

								{confirmingHere && !isEditing && (
									<section
										className="cr-confirm-bar"
										aria-label="Xác nhận duyệt nội dung"
										data-testid="review-confirm-bar"
									>
										<span>
											Xác nhận đánh dấu "{item.word}" đã duyệt với nội dung hiện
											tại? Trạng thái duyệt chuyển sang HUMAN và không hoàn tác về
											Nháp AI.
										</span>
										<div className="cr-confirm-actions">
											<button
												ref={confirmBtnRef}
												type="button"
												className="qt-btn qt-btn-primary qt-btn-sm"
												disabled={isSaving}
												data-testid="review-confirm-submit"
												onClick={() => void executeReviewSave(item)}
											>
												{isSaving ? "Đang lưu..." : "Xác nhận duyệt"}
											</button>
											<button
												type="button"
												className="qt-btn qt-btn-outline qt-btn-sm"
												disabled={isSaving}
												data-testid="review-confirm-cancel"
												onClick={() => setPendingConfirm(null)}
											>
												Hủy
											</button>
										</div>
									</section>
								)}

								<div className={`cr-card-body${isVideoOpen && item.videoUrl ? " has-video" : ""}`}>
									<div className="cr-content-stack">
										{isEditing ? (
											<form
												className="cr-editor"
												data-testid={`review-editor-${item.id}`}
												onSubmit={(event) => {
													event.preventDefault();
													requestSaveEdited(item);
												}}
											>
												{(rowError ||
													fieldErrors.definition ||
													fieldErrors.usageExample) && (
													<div
														ref={errorSummaryRef}
														tabIndex={-1}
														className="qt-error-card"
														role="alert"
														data-testid={`review-editor-error-${item.id}`}
													>
														<div className="qt-error-msg">
															<AlertTriangle size={18} aria-hidden="true" />
															<span>
																{rowError?.message ??
																	"Vui lòng sửa các trường chưa hợp lệ bên dưới trước khi lưu."}
															</span>
														</div>
														{rowError?.conflict && (
															<button
																type="button"
																className="qt-btn qt-btn-outline qt-btn-sm"
																onClick={() => {
																	closeEditor();
																	void loadQueue();
																}}
															>
																Tải lại danh sách
															</button>
														)}
													</div>
												)}

												<div className="cr-field">
													<div className="cr-field-head">
														<label htmlFor={defId} className="cr-field-label">
															Định nghĩa ({DEFINITION_MIN}–{DEFINITION_MAX} ký tự)
														</label>
														<span
															className={`cr-char-count${defCounterInvalid ? " is-invalid" : ""}`}
															data-testid={`review-def-count-${item.id}`}
														>
															{defLen}/{DEFINITION_MAX}
														</span>
													</div>
													<textarea
														ref={defInputRef}
														id={defId}
														className="cr-textarea"
														rows={3}
														value={draft.definition}
														disabled={isSaving}
														aria-invalid={Boolean(fieldErrors.definition)}
														aria-describedby={
															fieldErrors.definition ? defErrId : undefined
														}
														data-testid={`review-def-input-${item.id}`}
														onKeyDown={onEditorKeyDown}
														onChange={(event) => {
															const value = event.currentTarget.value;
															setDraft((prev) => ({
																...prev,
																definition: value,
															}));
															const check = validateReviewFields({
																definition: value,
																usageExample: draft.usageExample,
															});
															setFieldErrors((prev) => ({
																...prev,
																definition: check.errors.definition,
															}));
														}}
														onBlur={() => {
															const check = validateReviewFields(draft);
															setFieldErrors(check.errors);
														}}
													/>
													<span className="cr-field-hint">
														Văn bản thuần, không chứa thẻ HTML hay đường dẫn web.
														Nhấn Ctrl+Enter để lưu nhanh.
													</span>
													{fieldErrors.definition && (
														<span
															id={defErrId}
															className="cr-field-error"
															role="alert"
															data-testid={`review-def-error-${item.id}`}
														>
															{fieldErrors.definition}
														</span>
													)}
												</div>

												<div className="cr-field">
													<div className="cr-field-head">
														<label htmlFor={exId} className="cr-field-label">
															Ví dụ sử dụng (0–{USAGE_EXAMPLE_MAX} ký tự)
														</label>
														<span
															className={`cr-char-count${exCounterInvalid ? " is-invalid" : ""}`}
															data-testid={`review-ex-count-${item.id}`}
														>
															{exLen}/{USAGE_EXAMPLE_MAX}
														</span>
													</div>
													<textarea
														id={exId}
														className="cr-textarea is-compact"
														rows={2}
														value={draft.usageExample}
														disabled={isSaving}
														aria-invalid={Boolean(fieldErrors.usageExample)}
														aria-describedby={
															fieldErrors.usageExample ? exErrId : undefined
														}
														data-testid={`review-ex-input-${item.id}`}
														onKeyDown={onEditorKeyDown}
														onChange={(event) => {
															const value = event.currentTarget.value;
															setDraft((prev) => ({
																...prev,
																usageExample: value,
															}));
															const check = validateReviewFields({
																definition: draft.definition,
																usageExample: value,
															});
															setFieldErrors((prev) => ({
																...prev,
																usageExample: check.errors.usageExample,
															}));
														}}
														onBlur={() => {
															const check = validateReviewFields(draft);
															setFieldErrors(check.errors);
														}}
													/>
													{fieldErrors.usageExample && (
														<span
															id={exErrId}
															className="cr-field-error"
															role="alert"
															data-testid={`review-ex-error-${item.id}`}
														>
															{fieldErrors.usageExample}
														</span>
													)}
												</div>

												{confirmingHere?.mode === "save" && (
													<section
														className="cr-confirm-bar"
														aria-label="Xác nhận lưu và đánh dấu đã duyệt"
														data-testid="review-confirm-bar"
													>
														<span>
															Xác nhận lưu nội dung mới và đánh dấu "{item.word}"
															đã duyệt (HUMAN)? Trạng thái duyệt không thể hoàn
															tác về Nháp AI.
														</span>
														<div className="cr-confirm-actions">
															<button
																ref={confirmBtnRef}
																type="button"
																className="qt-btn qt-btn-primary qt-btn-sm"
																disabled={isSaving}
																data-testid="review-confirm-submit"
																onClick={() =>
																	void executeReviewSave(
																		item,
																		confirmingHere.draft,
																	)
																}
															>
																{isSaving ? "Đang lưu..." : "Xác nhận lưu"}
															</button>
															<button
																type="button"
																className="qt-btn qt-btn-outline qt-btn-sm"
																disabled={isSaving}
																data-testid="review-confirm-cancel"
																onClick={() => setPendingConfirm(null)}
															>
																Hủy
															</button>
														</div>
													</section>
												)}

												<div className="cr-editor-actions">
													<button
														type="submit"
														className="qt-btn qt-btn-primary"
														disabled={isSaving}
														data-testid={`review-save-approve-${item.id}`}
													>
														<Save size={16} aria-hidden="true" />
														<span>
															{isSaving ? "Đang lưu..." : "Lưu và đã duyệt"}
														</span>
													</button>
													<button
														type="button"
														className="qt-btn qt-btn-text"
														disabled={isSaving}
														onClick={closeEditor}
														data-testid={`review-edit-cancel-${item.id}`}
													>
														Hủy
													</button>
												</div>
											</form>
										) : (
											<>
												<div className="cr-read-block">
													<span className="cr-read-label">Định nghĩa hiện tại</span>
													<p
														className={`cr-read-text${item.definition ? "" : " cr-read-empty"}`}
														data-testid={`review-def-text-${item.id}`}
													>
														{item.definition || "Chưa có định nghĩa."}
													</p>
												</div>
												<div className="cr-read-block">
													<span className="cr-read-label">Ví dụ hiện tại</span>
													<p
														className={`cr-read-text${item.usageExample ? "" : " cr-read-empty"}`}
														data-testid={`review-ex-text-${item.id}`}
													>
														{item.usageExample || "Chưa có ví dụ sử dụng."}
													</p>
												</div>
												{item.reviewedAt && (
													<p className="cr-meta-line">
														Đã duyệt lúc {formatModerationDate(item.reviewedAt)}
													</p>
												)}
											</>
										)}
									</div>

									{isVideoOpen && item.videoUrl && (
										<div
											className="cr-video-panel"
											data-testid={`review-video-panel-${item.id}`}
										>
											<div className="cr-video-panel-head">
												<span>Video mẫu đối chiếu (không che đáp án)</span>
												<button
													type="button"
													className="qt-icon-btn"
													aria-label={`Đóng video mẫu của ${item.word}`}
													onClick={() => toggleVideo(item.id)}
												>
													<X size={16} aria-hidden="true" />
												</button>
											</div>
											<SignVideo
												key={item.id}
												src={item.videoUrl}
												poster={item.thumbnailUrl || undefined}
												label={`Video mẫu ký hiệu ${item.word}`}
												maskAnswer={false}
											/>
										</div>
									)}
								</div>
							</article>
						);
					})}
				</div>
			)}

			{listData && listData.pagination.total > 0 && (
				<nav
					className="cr-pagination"
					aria-label="Phân trang danh sách duyệt nội dung"
					data-testid="review-pagination"
				>
					<span className="cr-pagination-info">
						Trang {listData.pagination.page} / {listData.pagination.pages} · Tổng{" "}
						{listData.pagination.total} mục
					</span>
					<div className="cr-pagination-controls">
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							disabled={listData.pagination.page <= 1 || loading}
							data-testid="review-page-prev"
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							<ChevronLeft size={16} aria-hidden="true" />
							<span>Trước</span>
						</button>
						{paginationNumbers.map((num) => (
							<button
								key={num}
								type="button"
								className={`qt-btn qt-btn-sm ${
									num === listData.pagination.page
										? "qt-btn-primary"
										: "qt-btn-outline"
								}`}
								aria-current={
									num === listData.pagination.page ? "page" : undefined
								}
								disabled={loading}
								data-testid={`review-page-${num}`}
								onClick={() => setPage(num)}
							>
								{num}
							</button>
						))}
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							disabled={
								listData.pagination.page >= listData.pagination.pages || loading
							}
							data-testid="review-page-next"
							onClick={() =>
								setPage((p) =>
									Math.min(listData.pagination.pages, p + 1),
								)
							}
						>
							<span>Sau</span>
							<ChevronRight size={16} aria-hidden="true" />
						</button>
					</div>
				</nav>
			)}
		</div>
	);
}
