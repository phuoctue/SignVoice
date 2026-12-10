"use client";

import {
	AlertCircle,
	Archive,
	Award,
	BarChart3,
	CheckCircle2,
	ChevronLeft,
	ChevronRight,
	Copy,
	Download,
	Edit3,
	Eye,
	FilterX,
	Flame,
	Gift,
	History,
	Info,
	LoaderCircle,
	Plus,
	RefreshCw,
	RotateCcw,
	Search,
	Sparkles,
	Trash2,
	X,
} from "lucide-react";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { record } from "../../../../lib/auth-session";
import { ApiError } from "../../../../lib/app-session";
import { useT } from "../../../../lib/i18n/client";
import { notify } from "../../../../lib/notify";
import { useLearningPage } from "../tu-dien/use-learning-page";
import { AdminAccessDenied, AdminBadge, AdminSection } from "./admin-ui";
import { decodeAdminAuth } from "./quan-tri-data";
import {
	buildDefinitionPayload,
	bulkGrantFeedback,
	countRewardsByKind,
	decodeBulkGrantResult,
	mergeManualSelection,
	pickerKindOptions,
	rewardToastOptions,
	createEmptyRewardDraft,
	decodeDefinitions,
	decodeGrants,
	decodeStats,
	filterDefinitions,
	formatRequirementMessage,
	formatRequirementText,
	GRANT_STATUS_META,
	longestStreakMilestone,
	REWARD_KIND_MESSAGE_KEYS,
	REWARD_KINDS,
	REWARD_TIER_MESSAGE_KEYS,
	REWARD_TIERS,
	type RewardDefinitionItem,
	type RewardKind,
	type RewardStudentItem,
	type RewardTier,
	resolveGrantActorDisplay,
	resolveGrantLearnerDisplay,
	resolveGrantReasonDisplay,
	rewardKindLabel,
	willArchiveOnDelete,
} from "./rewards-admin-data";
import {
	RewardCombobox,
	RewardEditorDrawer,
	RewardVisual,
	StudentSearchCombobox,
	TierBadge,
} from "./rewards-admin-visuals";
import "./rewards-admin.css";

const STREAK_BUCKET_LABELS: Record<string, string> = {
	"0": "0 ngày",
	"1": "1–6 ngày",
	"7": "7–13 ngày",
	"14": "14–20 ngày",
	"21": "21–29 ngày",
	"30+": "30+ ngày",
};

function formatDateTimeParts(iso: string): { date: string; time: string } {
	if (!iso) return { date: "—", time: "" };
	const parsed = new Date(iso);
	if (Number.isNaN(parsed.getTime())) return { date: "—", time: "" };
	return {
		date: parsed.toLocaleDateString("vi-VN"),
		time: parsed.toLocaleTimeString("vi-VN", {
			hour: "2-digit",
			minute: "2-digit",
		}),
	};
}

function RewardsWorkspace({ canWrite }: { canWrite: boolean }) {
	const { request } = useAppAccount();
	const t = useT("admin");
	const definitions = useLearningPage("/api/v1/admin/rewards", decodeDefinitions);
	const stats = useLearningPage("/api/v1/admin/rewards/stats", decodeStats);

	// Catalogue filters
	const [kindFilter, setKindFilter] = useState<string>("");
	const [searchText, setSearchText] = useState("");
	const [tierFilter, setTierFilter] = useState("");
	const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive">("");

	// Editor drawer state
	const [openId, setOpenId] = useState<string | null>(null);
	const [draft, setDraft] = useState<RewardDefinitionItem>(() =>
		createEmptyRewardDraft(),
	);
	const triggerRef = useRef<HTMLButtonElement | null>(null);
	const [codes, setCodes] = useState("");
	const [pool, setPool] = useState<number>();
	const [preview, setPreview] = useState<{
		count: number;
		sampled: number;
		exact: boolean;
	}>();

	// Delete / Archive confirmation
	const [deleteTarget, setDeleteTarget] =
		useState<RewardDefinitionItem | null>(null);

	// Manual grant / revoke state
	const [manualRewardIds, setManualRewardIds] = useState<string[]>([]);
	const [manualRewardSearch, setManualRewardSearch] = useState("");
	const [manualRewardKind, setManualRewardKind] = useState<"" | RewardKind>("");
	const [manualStudentIds, setManualStudentIds] = useState<string[]>([]);
	const [studentSearchKey, setStudentSearchKey] = useState(0);
	const studentPickerRef = useRef<HTMLFieldSetElement>(null);
	const [selectionMessage, setSelectionMessage] = useState("");
	const reasonPresets = useMemo(
		() => [
			{ id: "bonus", label: t("manualReasonPresetBonus") },
			{ id: "systemFix", label: t("manualReasonPresetSystemFix") },
			{ id: "event", label: t("manualReasonPresetEvent") },
		] as const,
		[t],
	);
	const [reasonSegment, setReasonSegment] = useState<
		"bonus" | "systemFix" | "event" | "other"
	>("bonus");
	const [reason, setReason] = useState<string>(() =>
		t("manualReasonPresetBonus"),
	);
	const reasonInputRef = useRef<HTMLInputElement>(null);
	const [revokeModalOpen, setRevokeModalOpen] = useState(false);
	const [revokeId, setRevokeId] = useState("");

	// History filters & pagination
	const [historyStudent, setHistoryStudent] =
		useState<RewardStudentItem | null>(null);
	const [filter, setFilter] = useState({
		reward: "",
		user: "",
		status: "",
		from: "",
		to: "",
	});
	const [query, setQuery] = useState("");
	const [page, setPage] = useState(1);

	// Known students cache (maps userId -> name/email so history never exposes raw IDs when known)
	const [knownStudents, setKnownStudents] = useState<
		Map<string, RewardStudentItem>
	>(() => new Map());
	const user = manualStudentIds.length === 1 ? manualStudentIds[0] : "";
	const student = knownStudents.get(user);

	// Global feedback
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const [messageTone, setMessageTone] = useState<"info" | "success" | "error">(
		"info",
	);
	const [copiedId, setCopiedId] = useState<string | null>(null);
	const submittingRef = useRef(false);

	useEffect(() => {
		if (studentSearchKey)
			studentPickerRef.current?.querySelector("input")?.focus();
	}, [studentSearchKey]);

	useEffect(() => {
		if (!message) return;
		const { role, ...options } = rewardToastOptions(messageTone);
		notify(messageTone, "", {
			...options,
			description: <span role={role}>{message}</span>,
		});
	}, [message, messageTone]);

	const studentGrants = useLearningPage(
		`/api/v1/admin/rewards/grants?user=${user || "000000000000000000000000"}`,
		decodeGrants,
	);
	const grants = useLearningPage(
		`/api/v1/admin/rewards/grants?page=${page}${query}`,
		decodeGrants,
	);

	const rememberStudents = useCallback((rows: RewardStudentItem[]) => {
		if (!rows.length) return;
		setKnownStudents((prev) => {
			const next = new Map(prev);
			for (const row of rows) {
				next.set(row._id, row);
			}
			return next;
		});
	}, []);

	const allDefinitions = definitions.data?.items ?? [];
	const activeDefinitions = useMemo(
		() => allDefinitions.filter((item) => item.active),
		[allDefinitions],
	);
	const definitionById = useMemo(
		() => new Map(allDefinitions.map((item) => [item._id, item])),
		[allDefinitions],
	);

	const localizedKindLabel = useCallback(
		(kind?: RewardKind | string): string => {
			if (kind && kind in REWARD_KIND_MESSAGE_KEYS) {
				return t(REWARD_KIND_MESSAGE_KEYS[kind as RewardKind]);
			}
			return t("rewardKindFallback");
		},
		[t],
	);

	const localizedTierLabel = useCallback(
		(tier: RewardTier): string => t(REWARD_TIER_MESSAGE_KEYS[tier]),
		[t],
	);

	const manualExtraSearchText = useCallback(
		(item: RewardDefinitionItem) =>
			`${localizedKindLabel(item.kind)} ${localizedTierLabel(item.tier)} ${formatRequirementMessage(item.criteria, t, item.description)}`,
		[localizedKindLabel, localizedTierLabel, t],
	);

	const manualPickerKinds = useMemo(
		() => pickerKindOptions(activeDefinitions),
		[activeDefinitions],
	);

	const manualSearchMatches = useMemo(
		() =>
			filterDefinitions(
				activeDefinitions,
				{
					kind: "",
					search: manualRewardSearch,
					tier: "",
					status: "active",
				},
				manualExtraSearchText,
			),
		[activeDefinitions, manualRewardSearch, manualExtraSearchText],
	);

	const manualKindCounts = useMemo(
		() => countRewardsByKind(manualSearchMatches),
		[manualSearchMatches],
	);

	const filteredManualRewards = useMemo(
		() =>
			manualRewardKind
				? manualSearchMatches.filter((item) => item.kind === manualRewardKind)
				: manualSearchMatches,
		[manualSearchMatches, manualRewardKind],
	);

	function selectManualRewards(ids: string[]) {
		const next = mergeManualSelection(manualRewardIds, ids, 20);
		setManualRewardIds(next.ids);
		setSelectionMessage(
			next.limited ? t("manualRewardLimitReached", { max: 20 }) : "",
		);
	}

	function selectManualStudent(value: RewardStudentItem | null) {
		if (!value || submittingRef.current) return;
		rememberStudents([value]);
		const next = mergeManualSelection(manualStudentIds, [value._id], 50);
		setManualStudentIds(next.ids);
		setSelectionMessage(
			next.limited ? t("manualStudentLimitReached", { max: 50 }) : "",
		);
		setStudentSearchKey((key) => key + 1);
		setRevokeId("");
	}

	const kindCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const item of allDefinitions) {
			counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
		}
		return counts;
	}, [allDefinitions]);

	const filteredDefinitions = useMemo(
		() =>
			filterDefinitions(allDefinitions, {
				kind: kindFilter,
				search: searchText,
				tier: tierFilter,
				status: statusFilter,
			}),
		[allDefinitions, kindFilter, searchText, tierFilter, statusFilter],
	);

	const hasCatalogueFilters = Boolean(
		kindFilter || searchText.trim() || tierFilter || statusFilter,
	);

	const visibleHistoryRows = useMemo(() => {
		const rows = grants.data?.items ?? [];
		if (!filter.status) return rows;
		return rows.filter((row) => row.status === filter.status);
	}, [grants.data?.items, filter.status]);

	const totalGrantPages = Math.max(
		1,
		Math.ceil((grants.data?.total ?? 0) / 50),
	);

	const revocableGrants = useMemo(
		() =>
			(studentGrants.data?.items ?? []).filter(
				(item) => item.status !== "REVOKED",
			),
		[studentGrants.data?.items],
	);

	const updateDraft = <K extends keyof RewardDefinitionItem>(
		key: K,
		value: RewardDefinitionItem[K],
	) => setDraft((previous) => ({ ...previous, [key]: value }));

	function closeEditor() {
		setOpenId(null);
		requestAnimationFrame(() => triggerRef.current?.focus());
	}

	function openEditor(item: RewardDefinitionItem, trigger: HTMLButtonElement) {
		triggerRef.current = trigger;
		setDraft({ ...item, criteria: { ...item.criteria } });
		setOpenId(item._id || "new");
		setPool(undefined);
		setPreview(undefined);
		setCodes("");
	}

	function reloadAll() {
		definitions.reload();
		grants.reload();
		stats.reload();
		if (user) studentGrants.reload();
	}

	async function act(
		action: () => Promise<void>,
		fallbackError = "Chưa thực hiện được. Kiểm tra dữ liệu, quyền hoặc kho phần thưởng.",
	) {
		if (submittingRef.current) return;
		submittingRef.current = true;
		setBusy(true);
		setMessage("");
		try {
			await action();
			reloadAll();
		} catch (error) {
			setMessageTone("error");
			setMessage(
				error instanceof ApiError && error.serverMessage
					? error.serverMessage
					: fallbackError,
			);
		} finally {
			submittingRef.current = false;
			setBusy(false);
		}
	}

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		if (draft.validFrom && draft.validTo && draft.validFrom > draft.validTo) {
			return;
		}
		await act(async () => {
			const id = draft._id;
			const body = buildDefinitionPayload(draft);
			const saved = await request(
				`/api/v1/admin/rewards${id ? `/${id}` : ""}`,
				(value) => record(value),
				{ method: id ? "PATCH" : "POST", body },
			);
			if (typeof saved._id !== "string") throw new Error("Invalid reward");
			closeEditor();
			setMessageTone("success");
			setMessage("Đã lưu phần thưởng.");
			setPreview(undefined);
		});
	}

	async function handleToggleActive(item: RewardDefinitionItem) {
		await act(async () => {
			await request(
				`/api/v1/admin/rewards/${item._id}`,
				(value) => record(value),
				{ method: "PATCH", body: { active: !item.active } },
			);
			if (openId === item._id) {
				updateDraft("active", !item.active);
			}
			setMessageTone("success");
			setMessage(
				!item.active
					? `Đã bật phần thưởng "${item.name}".`
					: `Đã tắt phần thưởng "${item.name}".`,
			);
		});
	}

	async function handleConfirmDelete() {
		if (!deleteTarget) return;
		const target = deleteTarget;
		await act(async () => {
			const result = await request(
				`/api/v1/admin/rewards/${target._id}`,
				(value) => record(value),
				{ method: "DELETE" },
			);
			setDeleteTarget(null);
			if (openId === target._id) setOpenId(null);
			setMessageTone("success");
			setMessage(
				result.deleted === true
					? `Đã xóa vĩnh viễn "${target.name}".`
					: `Đã lưu trữ "${target.name}" (lượt cấp cũ của học viên vẫn được giữ nguyên).`,
			);
		});
	}

	function handleSelectReasonSegment(
		segment: "bonus" | "systemFix" | "event" | "other",
	) {
		setReasonSegment(segment);
		if (segment === "other") {
			if (reasonPresets.some((preset) => preset.label === reason.trim())) {
				setReason("");
			}
			requestAnimationFrame(() => reasonInputRef.current?.focus());
		} else {
			const match = reasonPresets.find((preset) => preset.id === segment);
			if (match) setReason(match.label);
		}
	}

	async function handleManualGrant() {
		if (
			!manualRewardIds.length ||
			!manualStudentIds.length ||
			reason.trim().length < 3
		)
			return;
		await act(async () => {
			const result = await request(
				"/api/v1/admin/rewards/grant-bulk",
				decodeBulkGrantResult,
				{
					method: "POST",
					timeoutMs: 60_000,
					body: {
						rewardIds: manualRewardIds,
						userIds: manualStudentIds,
						reason: reason.trim(),
					},
				},
			);
			const feedback = bulkGrantFeedback(result, manualStudentIds.length);
			setMessageTone(feedback.tone);
			setMessage(feedback.message);
			if (!result.failed.length) {
				setManualRewardIds([]);
				setManualStudentIds([]);
				setManualRewardSearch("");
				setManualRewardKind("");
				setSelectionMessage("");
				setStudentSearchKey((key) => key + 1);
			}
		});
	}

	async function handleConfirmRevoke() {
		if (!revokeId || reason.trim().length < 3) return;
		await act(async () => {
			await request(
				`/api/v1/admin/rewards/grants/${revokeId}/revoke`,
				(value) => record(value),
				{ method: "POST", body: { reason: reason.trim() } },
			);
			setRevokeId("");
			setRevokeModalOpen(false);
			setMessageTone("success");
			setMessage("Đã thu hồi phần thưởng.");
		});
	}

	function applyHistoryFilter(event: FormEvent) {
		event.preventDefault();
		const params = new URLSearchParams();
		if (filter.reward) params.set("reward", filter.reward);
		if (filter.user) params.set("user", filter.user);
		if (filter.from) {
			params.set("from", new Date(`${filter.from}T00:00:00`).toISOString());
		}
		if (filter.to) {
			params.set("to", new Date(`${filter.to}T23:59:59.999`).toISOString());
		}
		setQuery(params.size ? `&${params}` : "");
		setPage(1);
	}

	function resetHistoryFilter() {
		setFilter({ reward: "", user: "", status: "", from: "", to: "" });
		setHistoryStudent(null);
		setQuery("");
		setPage(1);
	}

	async function handleExportCsv() {
		await act(async () => {
			const result = await request(
				`/api/v1/admin/rewards/grants?export=csv${query}`,
				(value) => record(value),
			);
			if (typeof result.csv !== "string") throw new Error("CSV");
			const url = URL.createObjectURL(
				new Blob(["\uFEFF", result.csv], { type: "text/csv;charset=utf-8" }),
			);
			const link = document.createElement("a");
			link.href = url;
			link.download = "phan-thuong.csv";
			link.click();
			URL.revokeObjectURL(url);
			setMessageTone("success");
			setMessage(
				result.truncated
					? "Đã xuất 5.000 dòng đầu. Lọc ngày để xuất phần còn lại."
					: "Đã xuất CSV lịch sử cấp thưởng.",
			);
		});
	}

	function copyRawId(idValue: string) {
		if (!idValue) return;
		void navigator.clipboard?.writeText(idValue).then(() => {
			setCopiedId(idValue);
			setTimeout(() => {
				setCopiedId((prev) => (prev === idValue ? null : prev));
			}, 1800);
		});
	}

	useEffect(() => {
		if (!deleteTarget && !revokeModalOpen) return;
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape" && !busy) {
				setDeleteTarget(null);
				setRevokeModalOpen(false);
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [deleteTarget, revokeModalOpen, busy]);

	const activeCount = useMemo(
		() => allDefinitions.filter((item) => item.active).length,
		[allDefinitions],
	);
	const maxDistributionCount = useMemo(
		() =>
			Math.max(
				1,
				...(stats.data?.distribution.map((row) => row.count) ?? [1]),
			),
		[stats.data?.distribution],
	);
	const maxByRewardCount = useMemo(
		() =>
			Math.max(
				1,
				...(stats.data?.byReward.map((row) => row.count) ?? [1]),
			),
		[stats.data?.byReward],
	);

	const hasHistoryFilters = Boolean(
		filter.reward || filter.user || filter.status || filter.from || filter.to,
	);

	return (
		<div className="qt-page rewards-admin" data-testid="rewards-admin-page">
			{/* 1. Header + Primary CTA */}
			<header className="qt-page-header">
				<div className="qt-page-heading">
					<h1>Phần thưởng học tập</h1>
					<p>
						Quản lý danh mục phần thưởng, cấp phát thủ công và theo dõi lịch sử
						nhận thưởng.
					</p>
				</div>
				<div className="qt-page-actions ra-header-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						onClick={reloadAll}
					>
						<RefreshCw size={16} aria-hidden="true" />
						Làm mới
					</button>
					{canWrite && (
						<button
							type="button"
							className="qt-btn qt-btn-primary qt-btn-add"
							data-testid="rewards-add-btn"
							disabled={busy}
							aria-expanded={openId === "new"}
							aria-controls="reward-editor"
							onClick={(event) =>
								openEditor(
									createEmptyRewardDraft(
										(kindFilter as RewardKind) || "BADGE",
									),
									event.currentTarget,
								)
							}
						>
							<Plus size={18} aria-hidden="true" />
							Thêm phần thưởng
						</button>
					)}
				</div>
			</header>

			{/* Notices / Alerts */}
			{definitions.data?.enabled === false && (
				<div className="qt-notice-box" role="status">
					<Info size={18} aria-hidden="true" />
					<span>
						Cấp thưởng tự động đang tắt. Các phần thưởng vẫn có thể chỉnh sửa và
						cấp thủ công.
					</span>
				</div>
			)}

			{message && (
				<div
					className={`ra-toast-banner ra-toast-${messageTone}`}
					role="status"
					aria-live="polite"
				>
					<span>{message}</span>
					<button
						type="button"
						className="ra-toast-close"
						aria-label="Ẩn thông báo"
						onClick={() => setMessage("")}
					>
						<X size={16} aria-hidden="true" />
					</button>
				</div>
			)}

			{(definitions.failed || grants.failed || stats.failed) && (
				<div className="qt-error-card" role="alert">
					<span className="qt-error-msg">
						<AlertCircle size={18} aria-hidden="true" />
						Chưa tải đủ dữ liệu phần thưởng.
					</span>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={reloadAll}
					>
						Thử lại
					</button>
				</div>
			)}

			{/* 4 Stat Cards */}
			{definitions.busy && !definitions.data && stats.busy && !stats.data ? (
				<ListSkeleton variant="stats" count={4} label="Đang tải tổng quan…" />
			) : (
				<section
					className="ra-stats-grid"
					aria-label="Tổng quan phần thưởng"
					data-testid="rewards-stat-cards"
				>
					<article className="ra-stat-card">
						<div className="ra-stat-top">
							<span className="qt-kpi-icon qt-kpi-icon-users" aria-hidden="true">
								<Award size={20} />
							</span>
							<span className="ra-stat-label">Phần thưởng</span>
						</div>
						<strong className="ra-stat-value">
							{definitions.data ? allDefinitions.length : "—"}
						</strong>
						<span className="ra-stat-hint">Danh mục đang quản lý</span>
					</article>

					<article className="ra-stat-card">
						<div className="ra-stat-top">
							<span
								className="qt-kpi-icon qt-kpi-icon-published"
								aria-hidden="true"
							>
								<CheckCircle2 size={20} />
							</span>
							<span className="ra-stat-label">Đang bật</span>
						</div>
						<strong className="ra-stat-value">
							{definitions.data ? activeCount : "—"}
						</strong>
						<span className="ra-stat-hint">Hiển thị &amp; xét thưởng</span>
					</article>

					<article className="ra-stat-card">
						<div className="ra-stat-top">
							<span
								className="qt-kpi-icon qt-kpi-icon-sessions"
								aria-hidden="true"
							>
								<Sparkles size={20} />
							</span>
							<span className="ra-stat-label">Lượt cấp 7 ngày</span>
						</div>
						<strong className="ra-stat-value">
							{stats.data ? stats.data.grantedThisWeek : "—"}
						</strong>
						<span className="ra-stat-hint">Trong 7 ngày gần nhất</span>
					</article>

					<article className="ra-stat-card">
						<div className="ra-stat-top">
							<span
								className="qt-kpi-icon qt-kpi-icon-pending"
								aria-hidden="true"
							>
								<Flame size={20} />
							</span>
							<span className="ra-stat-label">Mốc dài nhất</span>
						</div>
						<strong className="ra-stat-value">
							{definitions.data ? longestStreakMilestone(allDefinitions) : "—"}
						</strong>
						<span className="ra-stat-hint">Chuỗi ngày liên tiếp cao nhất</span>
					</article>
				</section>
			)}

			{/* 2. Catalogue Section */}
			<AdminSection
				title="Danh mục phần thưởng"
				description="Phân loại theo huy hiệu, danh hiệu, khung avatar, ảnh đại diện và mã ưu đãi."
				icon={<Award size={20} aria-hidden="true" />}
			>
				<div className="ra-catalog-controls">
					<fieldset
						className="ra-kind-tabs"
						data-testid="rewards-kind-tabs"
					>
						<legend className="sr-only">Lọc theo loại phần thưởng</legend>
						<button
							type="button"
							className={`ra-kind-tab${kindFilter === "" ? " is-active" : ""}`}
							aria-pressed={kindFilter === ""}
							disabled={busy}
							onClick={() => setKindFilter("")}
						>
							<span>Tất cả</span>
							<span className="ra-tab-count">{allDefinitions.length}</span>
						</button>
						{REWARD_KINDS.map((kind) => (
							<button
								key={kind.value}
								type="button"
								className={`ra-kind-tab${kindFilter === kind.value ? " is-active" : ""}`}
								aria-pressed={kindFilter === kind.value}
								disabled={busy}
								onClick={() => setKindFilter(kind.value)}
							>
								<span>{kind.label}</span>
								<span className="ra-tab-count">
									{kindCounts.get(kind.value) ?? 0}
								</span>
							</button>
						))}
					</fieldset>

					<div className="ra-filter-bar">
						<div className="ra-input-wrap ra-filter-search">
							<Search size={16} className="ra-input-icon" aria-hidden="true" />
							<input
								type="search"
								className="ra-input ra-input-with-icon"
								placeholder="Tìm theo tên, mô tả hoặc điều kiện…"
								aria-label="Tìm kiếm phần thưởng"
								value={searchText}
								onChange={(event) => setSearchText(event.target.value)}
							/>
						</div>

						<select
							className="ra-input ra-filter-select"
							aria-label="Lọc theo hạng"
							value={tierFilter}
							onChange={(event) => setTierFilter(event.target.value)}
						>
							<option value="">Tất cả hạng</option>
							{REWARD_TIERS.map((tier) => (
								<option key={tier.value} value={tier.value}>
									{tier.label}
								</option>
							))}
						</select>

						<select
							className="ra-input ra-filter-select"
							aria-label="Lọc theo trạng thái"
							value={statusFilter}
							onChange={(event) =>
								setStatusFilter(
									event.target.value as "" | "active" | "inactive",
								)
							}
						>
							<option value="">Tất cả trạng thái</option>
							<option value="active">Đang bật</option>
							<option value="inactive">Đã tắt</option>
						</select>

						{hasCatalogueFilters && (
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								onClick={() => {
									setKindFilter("");
									setSearchText("");
									setTierFilter("");
									setStatusFilter("");
								}}
							>
								<FilterX size={15} aria-hidden="true" />
								Xóa lọc
							</button>
						)}
					</div>
				</div>

				{definitions.busy && !definitions.data ? (
					<ListSkeleton
						variant="cards"
						count={6}
						label="Đang tải danh mục phần thưởng…"
					/>
				) : definitions.failed ? (
					<div className="ra-empty-state">
						<AlertCircle size={32} aria-hidden="true" />
						<p>Chưa tải được danh sách phần thưởng.</p>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={definitions.reload}
						>
							Thử lại
						</button>
					</div>
				) : allDefinitions.length === 0 ? (
					<div className="ra-empty-state">
						<Award size={36} aria-hidden="true" />
						<strong>Chưa có phần thưởng.</strong>
						<p>Thêm phần thưởng đầu tiên để ghi nhận tiến độ học tập.</p>
					</div>
				) : filteredDefinitions.length === 0 ? (
					<div className="ra-empty-state">
						<Search size={32} aria-hidden="true" />
						<strong>Không tìm thấy phần thưởng phù hợp.</strong>
						<p>Thử đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc.</p>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={() => {
								setKindFilter("");
								setSearchText("");
								setTierFilter("");
								setStatusFilter("");
							}}
						>
							Xóa bộ lọc
						</button>
					</div>
				) : (
					<ul
						className="ra-catalog-grid"
						data-testid="rewards-catalog-grid"
					>
						{filteredDefinitions.map((item) => {
							const willArchive = willArchiveOnDelete(item);
							return (
								<li
									key={item._id}
									className={`ra-reward-card${item.active ? "" : " is-inactive"}`}
								>
									<div className="ra-card-head">
										<RewardVisual
											kind={item.kind}
											icon={item.icon}
											frameStyle={item.frameStyle}
											avatarKey={item.avatarKey}
											tier={item.tier}
											size="md"
										/>
										<div className="ra-card-title-wrap">
											<div className="ra-card-badges">
												<TierBadge tier={item.tier} />
												<span className="ra-kind-pill">
													{rewardKindLabel(item.kind)}
												</span>
											</div>
											<h3 className="ra-card-title">{item.name}</h3>
										</div>
									</div>

									<div className="ra-card-meta">
										<span className="ra-req-chip">
											{formatRequirementText(item.criteria, item.description)}
										</span>
										<span className="ra-grant-count">
											Đã cấp <strong>{item.grantedCount}</strong>
											{item.maxGrants !== null ? ` / ${item.maxGrants}` : ""}
										</span>
									</div>

									{item.description && (
										<p className="ra-card-desc">{item.description}</p>
									)}

									<div className="ra-card-footer">
										<button
											type="button"
											role="switch"
											aria-checked={item.active}
											aria-label={`Bật ${item.name}`}
											disabled={!canWrite || busy}
											className={`ra-switch${item.active ? " is-on" : ""}`}
											onClick={() => void handleToggleActive(item)}
										>
											<span className="ra-switch-track" aria-hidden="true">
												<span className="ra-switch-thumb" />
											</span>
											<span className="ra-switch-text">
												{item.active ? "Đang bật" : "Đã tắt"}
											</span>
										</button>

										<div className="ra-card-actions">
											<button
												type="button"
												className="qt-btn qt-btn-outline qt-btn-sm"
												disabled={busy}
												aria-expanded={openId === item._id}
												aria-controls="reward-editor"
												onClick={(event) =>
													openEditor(item, event.currentTarget)
												}
											>
												{canWrite ? (
													<>
														<Edit3 size={15} aria-hidden="true" />
														Chỉnh sửa
													</>
												) : (
													<>
														<Eye size={15} aria-hidden="true" />
														Xem
													</>
												)}
											</button>
											{canWrite && (
												<button
													type="button"
													className="qt-btn qt-btn-danger-outline qt-btn-sm ra-delete-btn"
													disabled={busy}
													aria-label={`${willArchive ? "Lưu trữ" : "Xóa"} ${item.name}`}
													title={
														willArchive
															? "Lưu trữ phần thưởng"
															: "Xóa vĩnh viễn phần thưởng"
													}
													onClick={() => setDeleteTarget(item)}
												>
													{willArchive ? (
														<Archive size={15} aria-hidden="true" />
													) : (
														<Trash2 size={15} aria-hidden="true" />
													)}
												</button>
											)}
										</div>
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</AdminSection>

			{/* 4. Manual Grant / Revoke Card */}
			{canWrite && (
				<section
					className="qt-section-card reward-manual"
					aria-labelledby="ra-manual-title"
					data-testid="rewards-manual-card"
				>
					<div className="qt-section-head">
						<span className="text-primary" aria-hidden="true">
							<Gift size={20} />
						</span>
						<h2 id="ra-manual-title">{t("manualGrantTitle")}</h2>
					</div>
					<p className="qt-section-desc">{t("manualGrantDesc")}</p>

					<div className="ra-manual-grid">
						<fieldset className="ra-multi-rewards" disabled={busy}>
							<legend className="ra-field-label">
								{t("manualStep1Legend", {
									selected: manualRewardIds.length,
									max: 20,
								})}
							</legend>
							<label className="ra-field">
								<span className="sr-only">
									{t("manualRewardSearchLabel")}
								</span>
								<div className="ra-input-wrap">
									<Search
										size={16}
										className="ra-input-icon"
										aria-hidden="true"
									/>
									<input
										type="search"
										className="ra-input ra-input-with-icon"
										value={manualRewardSearch}
										onChange={(event) =>
											setManualRewardSearch(event.target.value)
										}
										placeholder={t("manualRewardSearchPlaceholder")}
									/>
									{manualRewardSearch && (
										<button
											type="button"
											className="ra-input-clear"
											aria-label={t("manualRewardSearchClear")}
											onClick={() => setManualRewardSearch("")}
										>
											<X size={15} aria-hidden="true" />
										</button>
									)}
								</div>
							</label>
							<fieldset
								className="ra-picker-kind-chips"
								data-testid="manual-reward-kind-filters"
							>
								<legend className="sr-only">
									{t("manualRewardKindFilterLegend")}
								</legend>
								<button
									type="button"
									className={`ra-picker-kind-chip${manualRewardKind === "" ? " is-active" : ""}`}
									aria-pressed={manualRewardKind === ""}
									data-kind="ALL"
									disabled={busy}
									onClick={() => setManualRewardKind("")}
								>
									<span>{t("rewardKindAll")}</span>
									<span className="ra-tab-count">
										{manualSearchMatches.length}
									</span>
								</button>
								{manualPickerKinds.map((kind) => (
									<button
										key={kind}
										type="button"
										className={`ra-picker-kind-chip${manualRewardKind === kind ? " is-active" : ""}`}
										aria-pressed={manualRewardKind === kind}
										data-kind={kind}
										disabled={busy}
										onClick={() => setManualRewardKind(kind)}
									>
										<span>{localizedKindLabel(kind)}</span>
										<span className="ra-tab-count">
											{manualKindCounts.get(kind) ?? 0}
										</span>
									</button>
								))}
							</fieldset>
							<div className="ra-multi-tools">
								<div className="ra-multi-tools-actions">
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										disabled={busy || filteredManualRewards.length === 0}
										onClick={() =>
											selectManualRewards(
												filteredManualRewards.map((item) => item._id),
											)
										}
									>
										{t("manualSelectAllFiltered")}
									</button>
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										disabled={busy || manualRewardIds.length === 0}
										onClick={() => {
											setManualRewardIds([]);
											setSelectionMessage("");
										}}
									>
										{t("manualClearSelection")}
									</button>
								</div>
								<span className="ra-picker-count">
									{t("manualFilteredCount", {
										count: filteredManualRewards.length,
									})}
								</span>
							</div>
							<div
								className="ra-reward-checklist"
								data-testid="manual-reward-checklist"
							>
								{filteredManualRewards.map((item) => {
									const isChecked = manualRewardIds.includes(item._id);
									const milestone = formatRequirementMessage(
										item.criteria,
										t,
										item.description,
									);
									const kindLabel = localizedKindLabel(item.kind);
									const tierLabel = localizedTierLabel(item.tier);
									return (
										<label
											key={item._id}
											className={`ra-reward-check-row${isChecked ? " is-checked" : ""}`}
											data-kind={item.kind}
										>
											<input
												type="checkbox"
												checked={isChecked}
												onChange={(event) => {
													if (event.target.checked)
														selectManualRewards([item._id]);
													else {
														setManualRewardIds((ids) =>
															ids.filter((id) => id !== item._id),
														);
														setSelectionMessage("");
													}
												}}
											/>
											<RewardVisual
												kind={item.kind}
												icon={item.icon}
												frameStyle={item.frameStyle}
												avatarKey={item.avatarKey}
												tier={item.tier}
												size="sm"
											/>
											<span className="ra-reward-check-copy">
												<span className="ra-reward-check-top">
													<span className="ra-reward-check-name">
														{item.name}
													</span>
													<TierBadge tier={item.tier} label={tierLabel} />
												</span>
												<span className="ra-reward-check-caption">
													<span className="ra-reward-check-kind">
														{kindLabel}
													</span>
													<span
														className="ra-reward-check-sep"
														aria-hidden="true"
													>
														·
													</span>
													<span className="ra-reward-check-milestone">
														{milestone}
													</span>
												</span>
											</span>
										</label>
									);
								})}
								{!filteredManualRewards.length && (
									<div className="ra-picker-empty">
										<p>{t("manualNoMatchingRewards")}</p>
										{(manualRewardKind || manualRewardSearch.trim()) && (
											<button
												type="button"
												className="qt-btn qt-btn-outline qt-btn-sm"
												onClick={() => {
													setManualRewardKind("");
													setManualRewardSearch("");
												}}
											>
												<FilterX size={15} aria-hidden="true" />
												{t("manualResetRewardFilters")}
											</button>
										)}
									</div>
								)}
							</div>
							<ul
								className="ra-selection-chips"
								aria-label={t("manualSelectedRewardsLabel")}
							>
								{manualRewardIds.map((id) => {
									const item = definitionById.get(id);
									return (
										<li key={id}>
											<span>{item?.name || t("rewardKindFallback")}</span>
											<button
												type="button"
												aria-label={t("manualRemoveRewardAria", {
													name:
														item?.name || t("manualSelectedFallbackName"),
												})}
												onClick={() => {
													setManualRewardIds((ids) =>
														ids.filter((value) => value !== id),
													);
													setSelectionMessage("");
												}}
											>
												<X size={16} aria-hidden="true" />
											</button>
										</li>
									);
								})}
							</ul>
						</fieldset>
						<fieldset
							ref={studentPickerRef}
							className="ra-manual-student-col ra-multi-rewards"
							disabled={busy}
						>
							<legend className="ra-field-label">
								{t("manualStep2Legend", {
									selected: manualStudentIds.length,
									max: 50,
								})}
							</legend>
							<StudentSearchCombobox
								key={studentSearchKey}
								label={t("manualStudentSearchLabel")}
								placeholder={t("manualStudentSearchPlaceholder")}
								onSelect={selectManualStudent}
								onResults={rememberStudents}
							/>
							<ul
								className="ra-selection-chips"
								aria-label={t("manualSelectedStudentsLabel")}
							>
								{manualStudentIds.map((id) => {
									const selected = knownStudents.get(id);
									return (
										<li key={id}>
											<span>
												{selected?.displayName}
												<small>{selected?.email}</small>
											</span>
											<button
												type="button"
												aria-label={t("manualRemoveStudentAria", {
													name:
														selected?.displayName ||
														t("manualSelectedFallbackName"),
												})}
												onClick={() => {
													setManualStudentIds((ids) =>
														ids.filter((value) => value !== id),
													);
													setRevokeId("");
													setSelectionMessage("");
												}}
											>
												<X size={16} aria-hidden="true" />
											</button>
										</li>
									);
								})}
							</ul>
							<p className="qt-section-desc">{t("manualStudentLimitHint")}</p>
						</fieldset>
					</div>
					<p role="status" className="ra-selection-summary">
						{t("manualSelectionSummary", {
							rewards: manualRewardIds.length,
							students: manualStudentIds.length,
							total: manualRewardIds.length * manualStudentIds.length,
						})}
					</p>
					{selectionMessage && (
						<p role="status" className="ra-selection-limit">
							{selectionMessage}
						</p>
					)}

					<div className="ra-reason-block">
						<span className="ra-field-label">{t("manualStep3Legend")}</span>
						<fieldset className="ra-segmented">
							<legend className="sr-only">{t("manualReasonLegend")}</legend>
							{reasonPresets.map((preset) => (
								<button
									key={preset.id}
									type="button"
									className={`ra-segment-btn${reasonSegment === preset.id ? " is-active" : ""}`}
									aria-pressed={reasonSegment === preset.id}
									disabled={busy}
									onClick={() => handleSelectReasonSegment(preset.id)}
								>
									{preset.label}
								</button>
							))}
							<button
								type="button"
								className={`ra-segment-btn${reasonSegment === "other" ? " is-active" : ""}`}
								aria-pressed={reasonSegment === "other"}
								disabled={busy}
								onClick={() => handleSelectReasonSegment("other")}
							>
								{t("manualReasonPresetOther")}
							</button>
						</fieldset>
						<label className="ra-field">
							<span className="sr-only">{t("manualReasonDetailLabel")}</span>
							<input
								ref={reasonInputRef}
								className="ra-input"
								maxLength={500}
								value={reason}
								onChange={(event) => {
									const next = event.target.value;
									setReason(next);
									const matchedPreset = reasonPresets.find(
										(preset) => preset.label === next.trim(),
									);
									setReasonSegment(matchedPreset ? matchedPreset.id : "other");
								}}
								placeholder={t("manualReasonDetailPlaceholder")}
							/>
						</label>
					</div>

					<div className="ra-manual-actions">
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={
								busy ||
								!manualRewardIds.length ||
								!manualStudentIds.length ||
								reason.trim().length < 3
							}
							onClick={() => void handleManualGrant()}
						>
							{busy ? (
								<LoaderCircle
									size={16}
									className="ra-grant-spinner"
									aria-hidden="true"
								/>
							) : (
								<Gift size={16} aria-hidden="true" />
							)}
							{busy ? t("manualGrantSubmitting") : t("manualGrantSubmit")}
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-danger-outline"
							disabled={!user || busy}
							onClick={() => {
								setRevokeId("");
								setRevokeModalOpen(true);
							}}
						>
							<RotateCcw size={16} aria-hidden="true" />
							{t("manualRevokeAction")}
						</button>
					</div>
				</section>
			)}

			{/* 5. Grant History Table */}
			<section
				className="qt-section-card"
				aria-labelledby="ra-history-title"
				data-testid="rewards-history-section"
			>
				<div className="ra-section-head-row">
					<div className="qt-section-head">
						<span className="text-primary" aria-hidden="true">
							<History size={20} />
						</span>
						<h2 id="ra-history-title">Lịch sử cấp thưởng</h2>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						disabled={busy}
						onClick={() => void handleExportCsv()}
					>
						<Download size={16} aria-hidden="true" />
						Xuất CSV
					</button>
				</div>

				<form className="ra-history-toolbar" onSubmit={applyHistoryFilter}>
					<label className="ra-field">
						<span className="ra-field-label">Phần thưởng</span>
						<select
							className="ra-input"
							value={filter.reward}
							onChange={(event) =>
								setFilter((prev) => ({ ...prev, reward: event.target.value }))
							}
						>
							<option value="">Tất cả phần thưởng</option>
							{allDefinitions.map((item) => (
								<option key={item._id} value={item._id}>
									{item.name}
								</option>
							))}
						</select>
					</label>

					<StudentSearchCombobox
						label="Học viên"
						placeholder="Tên hoặc email…"
						selectedStudent={historyStudent}
						onSelect={(value) => {
							setHistoryStudent(value);
							setFilter((prev) => ({ ...prev, user: value?._id || "" }));
							if (value) rememberStudents([value]);
						}}
						onResults={rememberStudents}
					/>

					<label className="ra-field">
						<span className="ra-field-label">Trạng thái</span>
						<select
							className="ra-input"
							value={filter.status}
							onChange={(event) =>
								setFilter((prev) => ({ ...prev, status: event.target.value }))
							}
						>
							<option value="">Tất cả</option>
							<option value="GRANTED">Đã cấp</option>
							<option value="CLAIMED">Đã mở mã</option>
							<option value="REVOKED">Đã thu hồi</option>
						</select>
					</label>

					<label className="ra-field">
						<span className="ra-field-label">Từ ngày</span>
						<input
							type="date"
							className="ra-input"
							value={filter.from}
							onChange={(event) =>
								setFilter((prev) => ({ ...prev, from: event.target.value }))
							}
						/>
					</label>

					<label className="ra-field">
						<span className="ra-field-label">Đến ngày</span>
						<input
							type="date"
							className="ra-input"
							value={filter.to}
							onChange={(event) =>
								setFilter((prev) => ({ ...prev, to: event.target.value }))
							}
						/>
					</label>

					<div className="ra-history-filter-btns">
						<button type="submit" className="qt-btn qt-btn-primary qt-btn-sm">
							Lọc
						</button>
						{hasHistoryFilters && (
							<button
								type="button"
								className="qt-btn qt-btn-outline qt-btn-sm"
								onClick={resetHistoryFilter}
							>
								<FilterX size={15} aria-hidden="true" />
							</button>
						)}
					</div>
				</form>

				{grants.busy && !grants.data ? (
					<ListSkeleton
						variant="rows"
						count={4}
						label="Đang tải lịch sử cấp thưởng…"
					/>
				) : grants.failed ? (
					<div className="ra-empty-state">
						<AlertCircle size={28} aria-hidden="true" />
						<p>Chưa tải được lịch sử cấp thưởng.</p>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							onClick={grants.reload}
						>
							Thử lại
						</button>
					</div>
				) : visibleHistoryRows.length === 0 ? (
					<div className="ra-empty-state">
						<History size={32} aria-hidden="true" />
						<strong>
							{grants.data?.total === 0
								? "Chưa có lượt cấp thưởng nào."
								: "Không có lượt cấp khớp trạng thái đang chọn."}
						</strong>
						<p>{grants.data?.total ?? 0} lượt cấp</p>
					</div>
				) : (
					<div className="ra-table-wrap">
						<table className="qt-table ra-history-table">
							<thead>
								<tr>
									<th>Thời gian</th>
									<th>Học viên</th>
									<th>Phần thưởng</th>
									<th>Lý do</th>
									<th>Trạng thái</th>
									<th>Người cấp</th>
								</tr>
							</thead>
							<tbody>
								{visibleHistoryRows.map((grant) => {
									const def = definitionById.get(grant.definitionId);
									const learner = resolveGrantLearnerDisplay(
										grant,
										knownStudents,
									);
									const actor = resolveGrantActorDisplay(grant);
									const reasonText = resolveGrantReasonDisplay(grant);
									const statusMeta = GRANT_STATUS_META[grant.status] ?? {
										label: grant.status,
										variant: "neutral" as const,
									};
									const dt = formatDateTimeParts(grant.grantedAt);

									return (
										<tr key={grant._id}>
											<td data-label="Thời gian" className="ra-cell-time">
												<div className="ra-time-stack">
													<strong>{dt.date}</strong>
													<span>{dt.time}</span>
												</div>
											</td>
											<td data-label="Học viên">
												<div className="ra-cell-learner">
													<span
														className="ra-student-avatar ra-student-avatar-sm"
														aria-hidden="true"
													>
														{learner.avatarUrl?.startsWith(
															"/user-media/avatars/",
														) ? (
															// biome-ignore lint/performance/noImgElement: Account-scoped avatar served by SignVoice.
															<img
																src={learner.avatarUrl}
																alt=""
																width={30}
																height={30}
															/>
														) : (
															(learner.name.trim()[0] || "H").toLocaleUpperCase(
																"vi",
															)
														)}
													</span>
													<div className="ra-cell-learner-copy">
														<strong>{learner.name}</strong>
														<small>{learner.email}</small>
													</div>
													{learner.rawId && (
														<button
															type="button"
															className="ra-copy-id-btn"
															title={
																copiedId === learner.rawId
																	? "Đã sao chép mã tham chiếu"
																	: `Sao chép mã học viên (${learner.rawId})`
															}
															aria-label="Sao chép mã học viên"
															onClick={() => copyRawId(learner.rawId)}
														>
															<Copy size={13} aria-hidden="true" />
														</button>
													)}
												</div>
											</td>
											<td data-label="Phần thưởng">
												<div className="ra-cell-reward">
													<RewardVisual
														kind={grant.kind || def?.kind}
														icon={grant.icon || def?.icon}
														frameStyle={grant.frameStyle || def?.frameStyle}
														avatarKey={grant.avatarKey || def?.avatarKey}
														tier={grant.tier || def?.tier}
														size="sm"
													/>
													<div className="ra-cell-reward-copy">
														<strong>{grant.name}</strong>
														<small>
															{rewardKindLabel(grant.kind || def?.kind)}
														</small>
													</div>
												</div>
											</td>
											<td data-label="Lý do" className="ra-cell-reason">
												{reasonText}
											</td>
											<td data-label="Trạng thái">
												<AdminBadge variant={statusMeta.variant}>
													{statusMeta.label}
												</AdminBadge>
											</td>
											<td data-label="Người cấp" className="ra-cell-actor">
												{actor}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				)}

				<div className="ra-pagination-bar">
					<span className="ra-pagination-total">
						{grants.data ? `${grants.data.total} lượt cấp` : "—"}
					</span>
					<div className="ra-pagination-controls">
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							disabled={page <= 1 || grants.busy}
							onClick={() => setPage((prev) => Math.max(1, prev - 1))}
						>
							<ChevronLeft size={16} aria-hidden="true" />
							Trước
						</button>
						<span className="ra-page-indicator">
							Trang {page} / {totalGrantPages}
						</span>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							disabled={
								page * 50 >= (grants.data?.total ?? 0) || grants.busy
							}
							onClick={() => setPage((prev) => prev + 1)}
						>
							Sau
							<ChevronRight size={16} aria-hidden="true" />
						</button>
					</div>
				</div>
			</section>

			{/* Compact Statistics */}
			<AdminSection
				title="Thống kê chuỗi học tập"
				description={
					!stats.busy && !stats.failed && stats.data
						? `Chuỗi gần nhất của ${stats.data.evaluated} học viên đã được kiểm tra; cập nhật khi học và qua tác vụ mỗi ngày.`
						: undefined
				}
				icon={<BarChart3 size={20} aria-hidden="true" />}
			>
				{stats.busy && !stats.data ? (
					<ListSkeleton variant="rows" count={3} label="Đang tải thống kê…" />
				) : stats.failed ? (
					<p className="ra-muted-copy">Chưa tải được thống kê phần thưởng.</p>
				) : (
					<div className="ra-stats-panels">
						<div className="ra-stats-subcard">
							<h3>Lượt cấp theo phần thưởng</h3>
							{stats.data?.byReward.length ? (
								<ul className="ra-bar-list">
									{stats.data.byReward.map((row) => {
										const def = definitionById.get(row._id.definitionId);
										const statusLabel =
											GRANT_STATUS_META[row._id.status]?.label ??
											row._id.status;
										const pct = Math.max(
											6,
											Math.round((row.count / maxByRewardCount) * 100),
										);
										return (
											<li key={`${row._id.definitionId}:${row._id.status}`}>
												<div className="ra-bar-row-head">
													<span>
														{def?.name || "Phần thưởng"} · {statusLabel}
													</span>
													<strong>{row.count}</strong>
												</div>
												<div className="ra-bar-track" aria-hidden="true">
													<span style={{ width: `${pct}%` }} />
												</div>
											</li>
										);
									})}
								</ul>
							) : (
								<p className="ra-muted-copy">Chưa có dữ liệu lượt cấp.</p>
							)}
						</div>

						<div className="ra-stats-subcard">
							<h3>Phân bố chuỗi hiện tại</h3>
							{stats.data?.distribution.length ? (
								<ul className="ra-bar-list">
									{stats.data.distribution.map((row) => {
										const pct = Math.max(
											6,
											Math.round((row.count / maxDistributionCount) * 100),
										);
										return (
											<li key={String(row._id)}>
												<div className="ra-bar-row-head">
													<span>
														{STREAK_BUCKET_LABELS[String(row._id)] ??
															`${row._id} ngày`}
													</span>
													<strong>{row.count}</strong>
												</div>
												<div className="ra-bar-track" aria-hidden="true">
													<span style={{ width: `${pct}%` }} />
												</div>
											</li>
										);
									})}
								</ul>
							) : (
								<p className="ra-muted-copy">Chưa có dữ liệu phân bố chuỗi.</p>
							)}
						</div>
					</div>
				)}
			</AdminSection>

			{/* 3. Create / Edit Right-Side Drawer */}
			<RewardEditorDrawer
				open={openId !== null}
				draft={draft}
				canWrite={canWrite}
				busy={busy}
				preview={preview}
				pool={pool}
				codes={codes}
				onCodesChange={setCodes}
				onChange={updateDraft}
				onClose={closeEditor}
				onSave={handleSave}
				onPreview={() =>
					void act(async () => {
						const result = await request(
							`/api/v1/admin/rewards/${draft._id}/preview`,
							(value) => record(value),
							{ method: "POST", body: {} },
						);
						setPreview({
							count: Number(result.wouldReceive),
							sampled: Number(result.sampled),
							exact:
								result.totalIsExact === true &&
								result.partial !== true &&
								!result.nextCursor,
						});
					})
				}
				onCheckPool={() =>
					void act(async () => {
						const result = await request(
							`/api/v1/admin/rewards/${draft._id}/vouchers`,
							(value) => record(value),
						);
						setPool(Number(result.available));
					})
				}
				onImportCodes={() =>
					void act(async () => {
						const result = await request(
							`/api/v1/admin/rewards/${draft._id}/vouchers`,
							(value) => record(value),
							{
								method: "POST",
								body: {
									codes: codes
										.split(/\r?\n/)
										.map((code) => code.trim())
										.filter(Boolean),
								},
							},
						);
						setCodes("");
						setMessageTone("success");
						setMessage(
							`Đã thêm ${result.added} mã, bỏ qua ${result.duplicates} mã trùng.`,
						);
					})
				}
			/>

			{/* Delete / Archive Confirm Modal */}
			{deleteTarget && (
				<div className="ra-modal-backdrop">
					<button
						type="button"
						className="ra-backdrop-dismiss"
						tabIndex={-1}
						aria-label="Đóng hộp thoại"
						disabled={busy}
						onClick={() => setDeleteTarget(null)}
					/>
					<div
						className="ra-confirm-modal"
						role="alertdialog"
						aria-modal="true"
						aria-labelledby="ra-delete-title"
					>
						<div className="ra-confirm-head">
							<h3 id="ra-delete-title">
								{willArchiveOnDelete(deleteTarget)
									? "Lưu trữ phần thưởng?"
									: "Xóa vĩnh viễn phần thưởng?"}
							</h3>
							<button
								type="button"
								className="qt-icon-btn"
								aria-label="Đóng hộp thoại"
								disabled={busy}
								onClick={() => setDeleteTarget(null)}
							>
								<X size={18} aria-hidden="true" />
							</button>
						</div>
						<div className="ra-confirm-preview">
							<RewardVisual
								kind={deleteTarget.kind}
								icon={deleteTarget.icon}
								frameStyle={deleteTarget.frameStyle}
								avatarKey={deleteTarget.avatarKey}
								tier={deleteTarget.tier}
								size="sm"
							/>
							<div>
								<strong>{deleteTarget.name}</strong>
								<small>
									{rewardKindLabel(deleteTarget.kind)} · Đã cấp{" "}
									{deleteTarget.grantedCount} lượt
								</small>
							</div>
						</div>
						<p className="ra-confirm-copy">
							{willArchiveOnDelete(deleteTarget)
								? "Phần thưởng này đã từng được cấp hoặc thuộc danh mục hệ thống nên sẽ được tắt và lưu trữ thay vì xóa hẳn. Lượt cấp cũ của học viên vẫn được giữ nguyên."
								: "Phần thưởng chưa từng được cấp nên sẽ bị xóa hẳn khỏi hệ thống cùng kho mã chưa dùng (nếu có). Hành động này không thể hoàn tác."}
						</p>
						<div className="ra-confirm-actions">
							<button
								type="button"
								className="qt-btn qt-btn-outline"
								disabled={busy}
								onClick={() => setDeleteTarget(null)}
							>
								Hủy
							</button>
							<button
								type="button"
								className="qt-btn qt-btn-danger"
								disabled={busy}
								onClick={() => void handleConfirmDelete()}
							>
								{willArchiveOnDelete(deleteTarget) ? "Lưu trữ" : "Xóa vĩnh viễn"}
							</button>
						</div>
					</div>
				</div>
			)}

			{/* Revoke Confirm Modal */}
			{revokeModalOpen && student && (
				<div className="ra-modal-backdrop">
					<button
						type="button"
						className="ra-backdrop-dismiss"
						tabIndex={-1}
						aria-label="Đóng hộp thoại thu hồi"
						disabled={busy}
						onClick={() => setRevokeModalOpen(false)}
					/>
					<div
						className="ra-confirm-modal"
						role="alertdialog"
						aria-modal="true"
						aria-labelledby="ra-revoke-title"
					>
						<div className="ra-confirm-head">
							<h3 id="ra-revoke-title">
								Thu hồi phần thưởng của {student.displayName}
							</h3>
							<button
								type="button"
								className="qt-icon-btn"
								aria-label="Đóng hộp thoại thu hồi"
								disabled={busy}
								onClick={() => setRevokeModalOpen(false)}
							>
								<X size={18} aria-hidden="true" />
							</button>
						</div>
						<p className="ra-confirm-copy">
							Thu hồi không hoàn lại kho mã hoặc lượt cấp. Lý do thu hồi sẽ được
							lưu vào nhật ký quản trị.
						</p>

						<label className="ra-field">
							<span className="ra-field-label">
								Chọn lượt cấp cần thu hồi
							</span>
							<select
								className="ra-input"
								value={revokeId}
								onChange={(event) => setRevokeId(event.target.value)}
							>
								<option value="">
									{studentGrants.busy
										? "Đang tải lượt cấp…"
										: revocableGrants.length === 0
											? "Học viên chưa có lượt cấp nào có thể thu hồi"
											: "Chọn lượt cấp cần thu hồi…"}
								</option>
								{revocableGrants.map((grant) => (
									<option key={grant._id} value={grant._id}>
										{grant.name} ·{" "}
										{new Date(grant.grantedAt).toLocaleDateString("vi-VN")}
									</option>
								))}
							</select>
						</label>

						<label className="ra-field">
							<span className="ra-field-label">Lý do thu hồi</span>
							<input
								className="ra-input"
								maxLength={500}
								value={reason}
								onChange={(event) => setReason(event.target.value)}
								placeholder="Nhập lý do thu hồi (tối thiểu 3 ký tự)…"
							/>
						</label>

						<div className="ra-confirm-actions">
							<button
								type="button"
								className="qt-btn qt-btn-outline"
								disabled={busy}
								onClick={() => setRevokeModalOpen(false)}
							>
								Hủy
							</button>
							<button
								type="button"
								className="qt-btn qt-btn-danger"
								disabled={busy || !revokeId || reason.trim().length < 3}
								onClick={() => void handleConfirmRevoke()}
							>
								Xác nhận thu hồi
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

export function RewardsAdmin() {
	const auth = useLearningPage("/api/v1/auth/me", decodeAdminAuth);
	if (auth.failed) {
		return (
			<div className="qt-page">
				<div className="qt-error-card" role="alert">
					<span className="qt-error-msg">Chưa xác minh được quyền.</span>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={auth.reload}
					>
						Thử lại
					</button>
				</div>
			</div>
		);
	}
	if (!auth.data) {
		return (
			<div className="qt-page">
				<ListSkeleton variant="stats" count={4} label="Đang xác minh quyền…" />
			</div>
		);
	}
	if (!(auth.data.isAdmin || auth.data.isStaff) || !auth.data.can("rewards:read")) {
		return (
			<AdminAccessDenied
				testId="rewards-access-denied"
				routeLabel="Phần thưởng"
				canBackOverview
			/>
		);
	}
	return <RewardsWorkspace canWrite={auth.data.can("rewards:write")} />;
}
