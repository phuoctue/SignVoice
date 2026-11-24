"use client";

import {
	ArrowLeft,
	ArrowRight,
	Ban,
	Check,
	CheckCircle2,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronUp,
	ClipboardCheck,
	EyeOff,
	FolderHeart,
	RefreshCw,
	RotateCcw,
	ShieldAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { ApiError } from "../../../../lib/app-session";
import { notify } from "../../../../lib/notify";
import {
	AdminAccessDenied,
	AdminBadge,
	AdminSelectField,
	ModalDialog,
} from "./admin-ui";
import {
	type AdminAuth,
	type AdminRecord,
	adminStatusTone,
	buildCollectionModerationUrl,
	collectionAvatarInitial,
	decodeAdminAuth,
	avatarSizeAllowed,
	decodeCollectionAvatarDataUrl,
	formatModerationDate,
	formatModerationHistoryTitle,
	isSameOriginCollectionMedia,
	mapAdminApiError,
	moderationLabels,
	recordId,
	reportCategoryLabels,
	reportStatusLabels,
	validateModerationReason,
} from "./quan-tri-data";
import "./quan-tri.css";

function isValidHex24(value: string): boolean {
	return /^[a-fA-F0-9]{24}$/.test(value);
}

/**
 * Renders a collection avatar safely under CSP `img-src 'self'`.
 * Validated `data:image/*` rasters are decoded off-DOM onto `<canvas>`;
 * missing or broken images render an icon + initial placeholder instead of broken alt text.
 */
function CollectionModerationAvatar({
	src,
	name,
	size = "lg",
	decorative = false,
}: {
	src: unknown;
	name: string;
	size?: "sm" | "lg";
	decorative?: boolean;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const rawSrc = typeof src === "string" ? src : "";
	const hasDataUrl = decodeCollectionAvatarDataUrl(rawSrc) !== null;
	const sameOriginUrl =
		!hasDataUrl && isSameOriginCollectionMedia(src) ? src : "";
	const [paintedSrc, setPaintedSrc] = useState("");
	const [failedImgSrc, setFailedImgSrc] = useState("");

	useEffect(() => {
		const parsed = decodeCollectionAvatarDataUrl(rawSrc);
		if (!parsed) return;
		let active = true;
		try {
			const binary = atob(parsed.base64);
			const bytes = new Uint8Array(binary.length);
			for (let i = 0; i < binary.length; i++) {
				bytes[i] = binary.charCodeAt(i);
			}
			if (!avatarSizeAllowed(bytes)) return;
			void createImageBitmap(new Blob([bytes], { type: parsed.mime }))
				.then((image) => {
					const canvas = canvasRef.current;
					const ctx = canvas?.getContext("2d");
					try {
						if (!active || !canvas || !ctx) return;
						const dim = canvas.width;
						const scale = Math.max(dim / image.width, dim / image.height);
						const w = image.width * scale;
						const h = image.height * scale;
						ctx.clearRect(0, 0, dim, dim);
						ctx.drawImage(image, (dim - w) / 2, (dim - h) / 2, w, h);
						setPaintedSrc(rawSrc);
					} finally {
						image.close();
					}
				})
				.catch(() => {
					/* Invalid raster falls back to placeholder */
				});
		} catch {
			/* Malformed base64 falls back to placeholder */
		}
		return () => {
			active = false;
		};
	}, [rawSrc]);

	const showCanvas = Boolean(hasDataUrl && paintedSrc === rawSrc);
	const showImg = Boolean(sameOriginUrl && failedImgSrc !== sameOriginUrl);
	const initial = collectionAvatarInitial(name);
	const label = `Ảnh đại diện bộ ${name || "sưu tập"}`;

	return (
		<span
			className={
				size === "sm" ? "qt-mod-avatar qt-mod-avatar-sm" : "qt-mod-avatar"
			}
			role="img"
			aria-label={decorative ? undefined : label}
			aria-hidden={decorative ? true : undefined}
			data-testid={
				size === "sm"
					? "collection-list-avatar"
					: "collection-detail-avatar"
			}
		>
			{hasDataUrl && (
				<canvas
					ref={canvasRef}
					width={168}
					height={168}
					className="qt-mod-avatar-canvas"
					hidden={!showCanvas}
				/>
			)}
			{showImg && (
				// biome-ignore lint/performance/noImgElement: Same-origin media with fallback
				<img
					src={sameOriginUrl}
					alt=""
					onError={() => setFailedImgSrc(sameOriginUrl)}
				/>
			)}
			{!showCanvas && !showImg && (
				<span
					className="qt-mod-avatar-placeholder"
					aria-hidden="true"
					data-testid="collection-avatar-placeholder"
				>
					<FolderHeart size={size === "sm" ? 16 : 22} />
					<span className="qt-mod-avatar-initial">{initial}</span>
				</span>
			)}
		</span>
	);
}

export function CollectionModerationWorkspace({ id }: { id?: string }) {
	const { request } = useAppAccount();
	const detail = Boolean(id);
	const validId = !id || isValidHex24(id);

	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [input, setInput] = useState("");
	const [query, setQuery] = useState("");
	const [status, setStatus] = useState("ALL");
	const [reportStatus, setReportStatus] = useState("OPEN");
	const [panel, setPanel] = useState<0 | 1 | 2>(0);
	const [page, setPage] = useState(1);

	const [collection, setCollection] = useState<AdminRecord | null>(null);
	const [items, setItems] = useState<AdminRecord[]>([]);
	const [pages, setPages] = useState(1);
	const [total, setTotal] = useState(0);
	const [openedWords, setOpenedWords] = useState<Set<string>>(() => new Set());

	const [loading, setLoading] = useState(true);
	const [acting, setActing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [reasonModal, setReasonModal] = useState<{
		title: string;
		explanation: string;
		submitLabel: string;
		danger: boolean;
		onSave: (reason: string) => Promise<void>;
	} | null>(null);

	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);

	const isAuthorized = useCallback((currentAuth: AdminAuth) => {
		return currentAuth.isStaff && currentAuth.can("collections:read");
	}, []);

	const load = useCallback(
		async (
			targetPage = 1,
			targetQuery = "",
			targetStatus = "ALL",
			targetPanel: 0 | 1 | 2 = 0,
			targetReportStatus = "OPEN",
		) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			const version = ++versionRef.current;
			if (!validId) {
				setError("Không tìm thấy bản công khai của bộ.");
				setLoading(false);
				return;
			}
			setLoading(true);
			setError(null);
			try {
				const currentAuth = await request(
					"/api/v1/auth/me",
					(raw) => decodeAdminAuth(raw),
					{ signal: controller.signal },
				);
				if (controller.signal.aborted || version !== versionRef.current) return;
				setAuth(currentAuth);
				if (!isAuthorized(currentAuth)) {
					setItems([]);
					setCollection(null);
					return;
				}
				const suffix = !detail
					? ""
					: `/${id}${
							targetPanel === 1
								? "/reports"
								: targetPanel === 2
									? "/history"
									: ""
						}`;
				const url = buildCollectionModerationUrl(suffix, {
					page: targetPage,
					search: !detail ? targetQuery : "",
					status: !detail
						? targetStatus
						: targetPanel === 1
							? targetReportStatus
							: undefined,
				});
				const resData = await request(
					url,
					(raw) =>
						raw && typeof raw === "object" && !Array.isArray(raw)
							? (raw as AdminRecord)
							: undefined,
					{ signal: controller.signal },
				);
				if (controller.signal.aborted || version !== versionRef.current) return;

				if (
					resData.collection &&
					typeof resData.collection === "object" &&
					!Array.isArray(resData.collection)
				) {
					setCollection(resData.collection as AdminRecord);
				} else if (detail && targetPanel !== 0) {
					const colRes = await request(
						buildCollectionModerationUrl(`/${id}`, { page: 1 }),
						(raw) =>
							raw && typeof raw === "object" && !Array.isArray(raw)
								? (raw as AdminRecord)
								: undefined,
						{ signal: controller.signal },
					);
					if (
						!controller.signal.aborted &&
						version === versionRef.current &&
						colRes.collection &&
						typeof colRes.collection === "object"
					) {
						setCollection(colRes.collection as AdminRecord);
					}
				}

				const rawItems = Array.isArray(resData.items)
					? (resData.items as unknown[])
					: [];
				setItems(
					rawItems.filter(
						(entry): entry is AdminRecord =>
							entry !== null &&
							typeof entry === "object" &&
							!Array.isArray(entry),
					),
				);
				const pag =
					resData.pagination && typeof resData.pagination === "object"
						? (resData.pagination as Record<string, unknown>)
						: {};
				setPages(
					Math.max(
						1,
						typeof pag.pages === "number" ? Math.trunc(pag.pages) : 1,
					),
				);
				setTotal(
					typeof pag.total === "number" && pag.total >= 0
						? Math.trunc(pag.total)
						: 0,
				);
			} catch (err) {
				if (controller.signal.aborted || version !== versionRef.current) return;
				setError(
					mapAdminApiError(
						err,
						"Chưa thực hiện được. Hãy thử lại.",
						"moderation",
					),
				);
			} finally {
				if (!controller.signal.aborted && version === versionRef.current) {
					setLoading(false);
				}
			}
		},
		[request, isAuthorized, validId, detail, id],
	);

	useEffect(() => {
		void load(page, query, status, panel, reportStatus);
		return () => {
			abortRef.current?.abort();
		};
	}, [load, page, query, status, panel, reportStatus]);

	function handleOpenChangeState(targetState: "CLEAR" | "HIDDEN" | "BLOCKED") {
		if (acting || !collection || !id || !validId) return;
		const version =
			typeof collection.moderationVersion === "number"
				? Math.trunc(collection.moderationVersion)
				: 0;
		const title =
			targetState === "CLEAR"
				? "Khôi phục quyền chia sẻ?"
				: targetState === "HIDDEN"
					? "Ẩn khỏi khám phá?"
					: "Chặn chia sẻ bộ?";
		const explanation =
			targetState === "CLEAR"
				? "Khôi phục theo lựa chọn hiện tại của chủ bộ. Bộ đã rút về riêng tư sẽ không tự đăng lại."
				: targetState === "HIDDEN"
					? "Bộ sẽ không xuất hiện trong khám phá. Liên kết vẫn hoạt động; nếu bộ đang bị chặn, thao tác này sẽ mở lại liên kết. Dữ liệu gốc được giữ."
					: "Chặn khám phá, liên kết, QR và lưu bản sao mới. Chủ bộ vẫn giữ toàn bộ dữ liệu.";
		const submitLabel =
			targetState === "CLEAR"
				? "Khôi phục"
				: targetState === "HIDDEN"
					? "Ẩn bộ"
					: "Chặn chia sẻ";

		setActing(true);
		setReasonModal({
			title,
			explanation,
			submitLabel,
			danger: targetState !== "CLEAR",
			onSave: async (reason) => {
				await request(
					`/api/v1/admin/collections/${id}/moderation`,
					(raw) => (raw && typeof raw === "object" ? raw : {}),
					{
						method: "POST",
						body: {
							state: targetState,
							reason,
							version,
						},
					},
				);
				notify.success("Đã cập nhật trạng thái bộ.");
			},
		});
	}

	function handleOpenResolveReport(
		reportRow: AdminRecord,
		targetStatus: "RESOLVED" | "DISMISSED",
	) {
		if (acting || !id || !validId) return;
		const reportId = recordId(reportRow._id);
		if (!isValidHex24(reportId)) return;

		setActing(true);
		setReasonModal({
			title:
				targetStatus === "RESOLVED"
					? "Hoàn tất báo cáo?"
					: "Không ghi nhận vi phạm?",
			explanation:
				"Ghi rõ kết quả kiểm tra. Xử lý báo cáo không tự thay đổi trạng thái chia sẻ của bộ; bạn thực hiện việc ẩn/chặn riêng sau khi xem nội dung.",
			submitLabel: "Lưu kết quả",
			danger: false,
			onSave: async (reason) => {
				await request(
					`/api/v1/admin/collections/${id}/reports/${reportId}/resolve`,
					(raw) => (raw && typeof raw === "object" ? raw : {}),
					{
						method: "POST",
						body: {
							status: targetStatus,
							reason,
						},
					},
				);
				notify.success("Đã lưu kết quả xử lý báo cáo.");
			},
		});
	}

	async function handleCloseReasonModal() {
		setReasonModal(null);
		setActing(false);
		if (detail && id && validId && panel !== 0) {
			try {
				const colRes = await request(
					buildCollectionModerationUrl(`/${id}`, { page: 1 }),
					(raw) =>
						raw && typeof raw === "object" && !Array.isArray(raw)
							? (raw as AdminRecord)
							: undefined,
				);
				if (colRes.collection && typeof colRes.collection === "object") {
					setCollection(colRes.collection as AdminRecord);
				}
			} catch {
				/* ignore */
			}
		}
		await load(page, query, status, panel, reportStatus);
	}

	if (auth && !isAuthorized(auth)) {
		return (
			<AdminAccessDenied
				testId="collection-moderation-unauthorized"
				routeLabel="Bộ sưu tập công khai"
				canBackOverview={auth.isStaff}
			/>
		);
	}

	const canModerate = Boolean(auth?.can("collections:moderate"));
	const modState = String(collection?.moderationState ?? "CLEAR");

	return (
		<div
			className="qt-page"
			data-testid={
				detail ? "collection-moderation-detail" : "collection-moderation-list"
			}
		>
			<div className="qt-page-header">
				<div className="qt-page-heading">
					<h1>
						{detail ? "Kiểm duyệt bộ sưu tập" : "Bộ sưu tập công khai"}
					</h1>
					<p>
						{detail
							? "Xem nội dung đã chia sẻ, xử lý báo cáo cộng đồng và theo dõi lịch sử kiểm duyệt."
							: "Kiểm tra nội dung đã được chia sẻ công khai hoặc được báo cáo. Không truy cập từ riêng, ghi chú hay tiến độ cá nhân."}
					</p>
				</div>
				<div className="qt-page-actions">
					{detail && (
						<AppLink
							href="/app/quan-tri/bo-suu-tap"
							className="qt-btn qt-btn-outline"
						>
							<ArrowLeft size={16} aria-hidden="true" />
							<span>Quay lại danh sách</span>
						</AppLink>
					)}
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={loading || acting}
						onClick={() => void load(page, query, status, panel, reportStatus)}
						data-testid="collection-moderation-refresh"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>Làm mới kiểm duyệt</span>
					</button>
				</div>
			</div>

			{!detail && (
				<div className="qt-controls-bar">
					<search className="qt-controls-search">
						<form
							className="qt-search-form"
							onSubmit={(event) => {
								event.preventDefault();
								if (acting) return;
								const trimmed = input.trim();
								if (trimmed === query && page === 1) {
									void load(1, trimmed, status);
								} else {
									setQuery(trimmed);
									setPage(1);
								}
							}}
						>
							<MaterialIcon
								name="search"
								className="size-5 text-muted-foreground"
							/>
							<input
								type="search"
								className="qt-search-input"
								maxLength={80}
								value={input}
								placeholder="Tìm theo tên bộ sưu tập"
								aria-label="Tìm theo tên bộ"
								data-testid="collection-moderation-search"
								onChange={(event) => setInput(event.currentTarget.value)}
							/>
							<button
								type="submit"
								className="qt-search-btn"
								disabled={acting}
								aria-label="Tìm bộ công khai"
								title="Tìm bộ công khai"
								data-testid="collection-moderation-search-submit"
							>
								<ArrowRight size={18} aria-hidden="true" />
							</button>
						</form>
					</search>

					<div className="qt-controls-filter">
						<AdminSelectField
							label="Trạng thái kiểm duyệt"
							value={status}
							disabled={acting}
							testId="collection-moderation-status-filter"
							options={[
								{ value: "ALL", label: "Tất cả" },
								...Object.entries(moderationLabels).map(([val, label]) => ({
									value: val,
									label,
								})),
								{ value: "REPORTED", label: "Có báo cáo chưa xử lý" },
								{ value: "REVIEW_REQUESTED", label: "Chờ kiểm tra lại" },
							]}
							onChange={(val) => {
								setStatus(val);
								setPage(1);
							}}
						/>
					</div>
				</div>
			)}

			{detail && collection && (
				<>
					<div
						className="qt-mod-header-card"
						data-testid="collection-moderation-header"
					>
						<CollectionModerationAvatar
							src={collection.avatarImage}
							name={String(collection.name ?? "")}
							size="lg"
						/>

						<div className="qt-mod-info">
							<div className="qt-resource-title-row">
								<AdminBadge
									variant={adminStatusTone(modState)}
									className="mt-0.5"
								>
									<span data-testid="collection-moderation-state">
										{moderationLabels[modState] ?? moderationLabels.CLEAR}
									</span>
								</AdminBadge>
								{Number(collection.openReports ?? 0) > 0 && (
									<AdminBadge variant="red">
										{Number(collection.openReports)} báo cáo chưa xử lý
									</AdminBadge>
								)}
							</div>
							<h2>{String(collection.name ?? "")}</h2>
							{typeof collection.description === "string" &&
								collection.description.trim().length > 0 && (
									<p className="m-0 text-sm text-muted-foreground">
										{collection.description}
									</p>
								)}
							<p className="m-0 text-sm text-muted-foreground">
								Bản công khai · {formatModerationDate(collection.capturedAt)}
							</p>
							<p className="m-0 text-sm">
								{collection.discoveryRequested === true
									? "Chủ bộ đang yêu cầu xuất hiện trong khám phá."
									: "Chủ bộ đã rút khỏi khám phá. Khôi phục không tự đăng lại bộ."}
							</p>
							{typeof collection.moderationReason === "string" &&
								collection.moderationReason.trim().length > 0 && (
									<div
										className="qt-notice-box"
										data-testid="collection-moderation-reason-notice"
									>
										<MaterialIcon name="info_outline" className="size-5" />
										<span>
											Lý do xử lý: {collection.moderationReason.trim()}
										</span>
									</div>
								)}
							{collection.reviewRequestedAt != null && (
								<div className="qt-notice-box">
									<MaterialIcon name="info_outline" className="size-5" />
									<span>Chủ bộ đã gửi nội dung mới để kiểm tra.</span>
								</div>
							)}
						</div>

						{canModerate && (
							<div
								className="qt-mod-actions"
								data-testid="collection-moderation-actions"
							>
								<h3>Thao tác kiểm duyệt</h3>
								{modState !== "HIDDEN" && (
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-mod-action-btn"
										disabled={acting || loading}
										data-testid="collection-action-hide"
										onClick={() => handleOpenChangeState("HIDDEN")}
									>
										<EyeOff size={17} aria-hidden="true" />
										<span>Ẩn khỏi khám phá</span>
									</button>
								)}
								{modState !== "BLOCKED" && (
									<button
										type="button"
										className="qt-btn qt-btn-danger-outline qt-mod-action-btn"
										disabled={acting || loading}
										data-testid="collection-action-block"
										onClick={() => handleOpenChangeState("BLOCKED")}
									>
										<Ban size={17} aria-hidden="true" />
										<span>Chặn chia sẻ</span>
									</button>
								)}
								{modState !== "CLEAR" && (
									<button
										type="button"
										className="qt-btn qt-btn-teal qt-mod-action-btn"
										disabled={acting || loading}
										data-testid="collection-action-restore"
										onClick={() => handleOpenChangeState("CLEAR")}
									>
										<RotateCcw size={17} aria-hidden="true" />
										<span>Khôi phục quyền chia sẻ</span>
									</button>
								)}
							</div>
						)}
					</div>

					<fieldset
						className="qt-filters-row"
						aria-label="Chuyển mục kiểm duyệt"
					>
						{(["Nội dung", "Báo cáo", "Lịch sử"] as const).map((label, idx) => {
							const selected = panel === idx;
							return (
								<button
									key={label}
									type="button"
									className="qt-chip"
									aria-pressed={selected}
									disabled={acting}
									data-testid={`collection-panel-${idx}`}
									onClick={() => {
										if (acting || panel === idx) return;
										setPanel(idx as 0 | 1 | 2);
										setPage(1);
									}}
								>
									{selected && <Check size={15} aria-hidden="true" />}
									<span>{label}</span>
								</button>
							);
						})}
					</fieldset>

					{panel === 1 && (
						<div className="max-w-[280px]">
							<AdminSelectField
								label="Trạng thái báo cáo"
								value={reportStatus}
								disabled={acting}
								testId="collection-report-status-filter"
								options={[
									{ value: "ALL", label: "Tất cả" },
									...Object.entries(reportStatusLabels).map(([val, label]) => ({
										value: val,
										label,
									})),
								]}
								onChange={(val) => {
									setReportStatus(val);
									setPage(1);
								}}
							/>
						</div>
					)}
				</>
			)}

			{loading && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label="Đang tải dữ liệu kiểm duyệt"
						data-testid="collection-moderation-loading"
					/>
				</div>
			)}

			{loading && items.length === 0 && !detail && (
				<ListSkeleton variant="rows" count={4} />
			)}

			{error && (
				<div
					className="qt-error-card"
					data-testid="collection-moderation-error"
				>
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						disabled={acting}
						onClick={() => void load(page, query, status, panel, reportStatus)}
					>
						Thử tải lại
					</button>
				</div>
			)}

			{!loading && !error && items.length === 0 && (
				<div
					className="qt-empty-box"
					role="status"
					data-testid="collection-moderation-empty"
				>
					<ClipboardCheck
						size={48}
						className="qt-empty-icon"
						aria-hidden="true"
					/>
					<h3>
						{!detail
							? "Không có bộ phù hợp"
							: panel === 1
								? "Chưa có báo cáo phù hợp"
								: panel === 2
									? "Chưa có thao tác kiểm duyệt"
									: "Chưa có từ thư viện khả dụng"}
					</h3>
					<p>
						{!detail
							? "Thử đổi từ khóa hoặc trạng thái. Bộ riêng không được liệt kê ở đây."
							: panel === 0
								? "Từ có thể đã được gỡ khỏi thư viện."
								: "Dữ liệu sẽ xuất hiện khi có thao tác tương ứng."}
					</p>
				</div>
			)}

			{items.length > 0 && !detail && (
				<section
					className="qt-resource-list"
					aria-label="Danh sách bộ sưu tập công khai"
					data-testid="collection-moderation-items"
				>
					{items.map((row) => {
						const rowId = recordId(row._id);
						const rowState = String(row.moderationState ?? "CLEAR");
						const openReports = Number(row.openReports ?? 0);
						return (
							<AppLink
								key={rowId}
								href={`/app/quan-tri/bo-suu-tap/${rowId}`}
								className="qt-mod-list-card"
								data-testid={`collection-item-${rowId}`}
							>
								<div className="qt-mod-list-left">
									<CollectionModerationAvatar
										src={row.avatarImage}
										name={String(row.name ?? "")}
										size="sm"
										decorative
									/>
									<div className="qt-resource-body">
										<div className="qt-resource-title-row">
											<span className="qt-resource-title">
												{String(row.name ?? "")}
											</span>
											<AdminBadge variant={adminStatusTone(rowState)}>
												{moderationLabels[rowState] ?? moderationLabels.CLEAR}
											</AdminBadge>
											{openReports > 0 && (
												<AdminBadge variant="red">
													{openReports} báo cáo
												</AdminBadge>
											)}
										</div>
										<span className="qt-resource-meta">
											{Number(row.wordCount ?? 0)} từ thư viện · {openReports}{" "}
											báo cáo mở
										</span>
										{row.reviewRequestedAt != null && (
											<span className="text-xs font-semibold text-foreground">
												Có yêu cầu kiểm tra lại
											</span>
										)}
									</div>
								</div>
								<ChevronRight
									size={20}
									className="qt-module-chevron"
									aria-hidden="true"
								/>
							</AppLink>
						);
					})}
				</section>
			)}

			{items.length > 0 && detail && panel === 0 && (
				<section
					className="qt-resource-list"
					aria-label="Từ trong bộ sưu tập"
					data-testid="collection-words-list"
				>
					{items.map((row) => {
						const wordId = recordId(row._id);
						const isOpen = openedWords.has(wordId);
						return (
							<div
								key={wordId}
								className="qt-mod-word-card"
								data-testid={`collection-word-${wordId}`}
							>
								<button
									type="button"
									className="qt-mod-word-toggle"
									aria-expanded={isOpen}
									onClick={() => {
										setOpenedWords((prev) => {
											const next = new Set(prev);
											if (next.has(wordId)) next.delete(wordId);
											else next.add(wordId);
											return next;
										});
									}}
								>
									<span>{String(row.word ?? "")}</span>
									{isOpen ? (
										<ChevronUp size={20} aria-hidden="true" />
									) : (
										<ChevronDown size={20} aria-hidden="true" />
									)}
								</button>
								{isOpen && (
									<div className="qt-mod-word-body">
										<div>
											<h4 className="m-0 text-sm font-bold">Ý nghĩa</h4>
											<p className="mt-1 mb-0 text-sm text-muted-foreground">
												{String(row.definition ?? "")}
											</p>
										</div>
										{typeof row.usageExample === "string" &&
											row.usageExample.trim().length > 0 && (
												<div>
													<h4 className="m-0 text-sm font-bold">
														Ví dụ sử dụng
													</h4>
													<p className="mt-1 mb-0 text-sm text-muted-foreground">
														“{row.usageExample.trim()}”
													</p>
												</div>
											)}
									</div>
								)}
							</div>
						);
					})}
				</section>
			)}

			{items.length > 0 && detail && panel === 1 && (
				<section
					className="qt-resource-list"
					aria-label="Danh sách báo cáo"
					data-testid="collection-reports-list"
				>
					{items.map((row) => {
						const repId = recordId(row._id);
						const catKey = String(row.category ?? "");
						const repStatus = String(row.status ?? "");
						return (
							<article
								key={repId}
								className="qt-section-card"
								data-testid={`collection-report-${repId}`}
							>
								<div className="qt-resource-title-row">
									<h3 className="m-0 text-base font-bold">
										{reportCategoryLabels[catKey] ?? "Báo cáo nội dung"}
									</h3>
									<AdminBadge variant={adminStatusTone(repStatus)}>
										{reportStatusLabels[repStatus] ?? repStatus}
									</AdminBadge>
								</div>
								<p className="m-0 text-xs text-muted-foreground">
									{formatModerationDate(row.createdAt)}
								</p>
								{typeof row.details === "string" &&
									row.details.trim().length > 0 && (
										<p className="m-0 text-sm">{row.details.trim()}</p>
									)}
								{typeof row.resolution === "string" &&
									row.resolution.trim().length > 0 && (
										<p className="m-0 text-sm font-medium">
											Kết quả: {row.resolution.trim()}
										</p>
									)}
								{repStatus === "OPEN" && canModerate && (
									<div className="qt-report-actions">
										<button
											type="button"
											className="qt-btn qt-btn-primary qt-btn-sm"
											disabled={acting || loading}
											data-testid={`report-resolve-${repId}`}
											onClick={() => handleOpenResolveReport(row, "RESOLVED")}
										>
											<CheckCircle2 size={16} aria-hidden="true" />
											<span>Đánh dấu đã xử lý</span>
										</button>
										<button
											type="button"
											className="qt-btn qt-btn-outline qt-btn-sm"
											disabled={acting || loading}
											data-testid={`report-dismiss-${repId}`}
											onClick={() => handleOpenResolveReport(row, "DISMISSED")}
										>
											<ShieldAlert size={16} aria-hidden="true" />
											<span>Không ghi nhận vi phạm</span>
										</button>
									</div>
								)}
							</article>
						);
					})}
				</section>
			)}

			{items.length > 0 && detail && panel === 2 && (
				<section
					className="qt-resource-list"
					aria-label="Lịch sử kiểm duyệt"
					data-testid="collection-history-list"
				>
					{items.map((row) => {
						const histId = recordId(row._id);
						return (
							<article
								key={histId}
								className="qt-section-card"
								data-testid={`collection-history-${histId}`}
							>
								<h3 className="m-0 text-base font-bold">
									{formatModerationHistoryTitle(row)}
								</h3>
								<p className="m-0 text-xs text-muted-foreground">
									{String(row.actorName ?? "")} · {String(row.actorRole ?? "")}{" "}
									· {formatModerationDate(row.createdAt)}
								</p>
								{typeof row.reason === "string" &&
									row.reason.trim().length > 0 && (
										<p className="m-0 text-sm">{row.reason.trim()}</p>
									)}
							</article>
						);
					})}
				</section>
			)}

			{pages > 1 && (
				<nav
					className="qt-pager"
					aria-label="Phân trang kiểm duyệt"
					data-testid="collection-moderation-pager"
				>
					<span className="qt-pager-info">
						Trang {page} / {pages} ({total} mục)
					</span>
					<div className="qt-pager-btns">
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label="Trang trước"
							disabled={page <= 1 || loading || acting}
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							<ChevronLeft size={16} aria-hidden="true" />
							<span>Trước</span>
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label="Trang sau"
							disabled={page >= pages || loading || acting}
							onClick={() => setPage((p) => Math.min(pages, p + 1))}
						>
							<span>Sau</span>
							<ChevronRight size={16} aria-hidden="true" />
						</button>
					</div>
				</nav>
			)}

			{!loading && total > 0 && pages <= 1 && (
				<p
					className="m-0 text-center text-sm text-muted-foreground"
					data-testid="collection-moderation-footer"
				>
					{total} mục · Trang {page}/{pages}
				</p>
			)}

			{reasonModal && (
				<ModerationReasonDialog
					title={reasonModal.title}
					explanation={reasonModal.explanation}
					submitLabel={reasonModal.submitLabel}
					danger={reasonModal.danger}
					onSave={reasonModal.onSave}
					onClose={() => void handleCloseReasonModal()}
				/>
			)}
		</div>
	);
}

function ModerationReasonDialog({
	title,
	explanation,
	submitLabel,
	danger,
	onSave,
	onClose,
}: {
	title: string;
	explanation: string;
	submitLabel: string;
	danger: boolean;
	onSave: (reason: string) => Promise<void>;
	onClose: () => void;
}) {
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const [stale, setStale] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		if (busy || stale) return;
		const validationError = validateModerationReason(reason);
		if (validationError) {
			setError(validationError);
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await onSave(reason.trim());
			onClose();
		} catch (err) {
			const isConflict = err instanceof ApiError && err.status === 409;
			setStale(isConflict);
			setError(
				mapAdminApiError(
					err,
					"Chưa thực hiện được. Hãy thử lại.",
					"moderation",
				),
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<ModalDialog
			open
			onClose={() => {
				if (!busy) onClose();
			}}
			canClose={!busy}
			dismissOnBackdrop={false}
			ariaLabel={title}
			testId="moderation-reason-dialog"
			panelClassName="qt-dialog"
		>
			<h2>{title}</h2>
			<p>{explanation}</p>

			<form
				className="mt-4 flex flex-col gap-3"
				onSubmit={(e) => void handleSubmit(e)}
			>
				<div className="qt-field">
					<label htmlFor="moderation-reason-input" className="qt-field-label">
						Lý do / kết quả xử lý
					</label>
					<textarea
						id="moderation-reason-input"
						className="qt-dialog-textarea"
						rows={4}
						maxLength={1000}
						readOnly={busy}
						placeholder="Nhập ít nhất 5 ký tự"
						value={reason}
						data-testid="moderation-reason-input"
						onChange={(e) => {
							setReason(e.currentTarget.value);
							if (error && !stale) setError(null);
						}}
					/>
					<span className="qt-dialog-counter" aria-hidden="true">
						{reason.length}/1000
					</span>
				</div>

				{error && (
					<div
						className="qt-dialog-error"
						role="alert"
						data-testid="moderation-reason-error"
					>
						{error}
					</div>
				)}

				<button
					type="submit"
					className={
						danger
							? "qt-btn qt-btn-danger qt-dialog-submit-full"
							: "qt-btn qt-btn-primary qt-dialog-submit-full"
					}
					disabled={busy || stale}
					data-testid="moderation-reason-submit"
				>
					{busy ? "Đang lưu..." : submitLabel}
				</button>

				<div className="qt-dialog-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						data-testid="moderation-reason-cancel"
						onClick={onClose}
					>
						{stale ? "Đóng để tải lại" : "Hủy"}
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
