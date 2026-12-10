"use client";

import { AdminWordMeaning } from "../../../../lib/i18n/admin-word-meaning";
import { StudyVslNote } from "../../../../components/study-word-meaning";
import { decodeMeaningEn } from "@signvoice/api-client/dictionary-meaning";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";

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
	const { t: adminT } = useAdminCopy();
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
	const label = adminT("collectionAvatarValue", { v0: String(name || "sưu tập") });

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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
				setError(adminT("couldnTFindThePublicVersionOfThis"));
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
						adminT("couldnTCompleteTheActionTryAgain"),
						"moderation",
					),
				);
			} finally {
				if (!controller.signal.aborted && version === versionRef.current) {
					setLoading(false);
				}
			}
		},
		[request, isAuthorized, validId, detail, id, adminT],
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
				? adminT("restoreSharing")
				: targetState === "HIDDEN"
					? adminT("hideFromDiscovery")
					: adminT("blockCollectionSharing");
		const explanation =
			targetState === "CLEAR"
				? adminT("restoreSharingBasedOnTheOwnerSCurrent")
				: targetState === "HIDDEN"
					? adminT("theCollectionWillLeaveDiscoveryItsLinkWill")
					: adminT("blockDiscoveryLinksQrCodesAndNewCopies");
		const submitLabel =
			targetState === "CLEAR"
				? adminT("restore")
				: targetState === "HIDDEN"
					? adminT("hideCollection")
					: adminT("blockSharing");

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
				notify.success(adminT("collectionStatusUpdated"));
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
				adminT("describeYourFindingsResolvingAReportDoesnT"),
			submitLabel: adminT("saveResult"),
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
				notify.success(adminT("reportResolutionSaved"));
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
				routeLabel={adminT("publicCollections")}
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
						{detail ? adminT("collectionModeration") : adminT("publicCollections")}
					</h1>
					<p>
						{detail
							? adminT("reviewSharedContentHandleCommunityReportsAndTrack")
							: adminT("reviewPubliclySharedOrReportedContentPrivateWords")}
					</p>
				</div>
				<div className="qt-page-actions">
					{detail && (
						<AppLink
							href="/app/quan-tri/bo-suu-tap"
							className="qt-btn qt-btn-outline"
						>
							<ArrowLeft size={16} aria-hidden="true" />
							<span>{adminT("backToList")}</span>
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
						<span>{adminT("refreshModeration")}</span>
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
								placeholder={adminT("searchByCollectionName")}
								aria-label={adminT("searchByName")}
								data-testid="collection-moderation-search"
								onChange={(event) => setInput(event.currentTarget.value)}
							/>
							<button
								type="submit"
								className="qt-search-btn"
								disabled={acting}
								aria-label={adminT("searchPublicCollections")}
								title={adminT("searchPublicCollections")}
								data-testid="collection-moderation-search-submit"
							>
								<ArrowRight size={18} aria-hidden="true" />
							</button>
						</form>
					</search>

					<div className="qt-controls-filter">
						<AdminSelectField
							label={adminT("moderationStatus")}
							value={status}
							disabled={acting}
							testId="collection-moderation-status-filter"
							options={[
								{ value: "ALL", label: adminT("all") },
								...Object.entries(moderationLabels).map(([val, label]) => ({
									value: val,
									label: adminLabel(label),
								})),
								{ value: "REPORTED", label: adminT("hasUnresolvedReports") },
								{ value: "REVIEW_REQUESTED", label: adminT("awaitingRecheck") },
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
										{adminLabel(moderationLabels[modState] ?? moderationLabels.CLEAR)}
									</span>
								</AdminBadge>
								{Number(collection.openReports ?? 0) > 0 && (
									<AdminBadge variant="red">
										{Number(collection.openReports)} {" "}{adminT("unresolvedReports")}</AdminBadge>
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
								{adminT("publicVersion")}{" "}{formatModerationDate(collection.capturedAt)}
							</p>
							<p className="m-0 text-sm">
								{collection.discoveryRequested === true
									? adminT("theOwnerWantsThisCollectionToAppearIn")
									: adminT("theOwnerRemovedThisCollectionFromDiscoveryRestoring")}
							</p>
							{typeof collection.moderationReason === "string" &&
								collection.moderationReason.trim().length > 0 && (
									<div
										className="qt-notice-box"
										data-testid="collection-moderation-reason-notice"
									>
										<MaterialIcon name="info_outline" className="size-5" />
										<span>
											{adminT("moderationReason")}{" "}{collection.moderationReason.trim()}
										</span>
									</div>
								)}
							{collection.reviewRequestedAt != null && (
								<div className="qt-notice-box">
									<MaterialIcon name="info_outline" className="size-5" />
									<span>{adminT("theOwnerSubmittedNewContentForReview")}</span>
								</div>
							)}
						</div>

						{canModerate && (
							<div
								className="qt-mod-actions"
								data-testid="collection-moderation-actions"
							>
								<h3>{adminT("moderationActions")}</h3>
								{modState !== "HIDDEN" && (
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-mod-action-btn"
										disabled={acting || loading}
										data-testid="collection-action-hide"
										onClick={() => handleOpenChangeState("HIDDEN")}
									>
										<EyeOff size={17} aria-hidden="true" />
										<span>{adminT("hideFromDiscovery228")}</span>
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
										<span>{adminT("blockSharing")}</span>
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
										<span>{adminT("restoreSharing229")}</span>
									</button>
								)}
							</div>
						)}
					</div>

					<fieldset
						className="qt-filters-row"
						aria-label={adminT("switchModerationSection")}
					>
						{([adminT("content"), adminT("reports"), adminT("history")] as const).map((label, idx) => {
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
									<span>{adminLabel(label)}</span>
								</button>
							);
						})}
					</fieldset>

					{panel === 1 && (
						<div className="max-w-[280px]">
							<AdminSelectField
								label={adminT("reportStatus")}
								value={reportStatus}
								disabled={acting}
								testId="collection-report-status-filter"
								options={[
									{ value: "ALL", label: adminT("all") },
									...Object.entries(reportStatusLabels).map(([val, label]) => ({
										value: val,
										label: adminLabel(label),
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
						aria-label={adminT("loadingModerationData")}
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
						<span>{adminLabel(error)}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						disabled={acting}
						onClick={() => void load(page, query, status, panel, reportStatus)}
					>
						{adminT("retryLoading")}</button>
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
							? adminT("noMatchingCollections")
							: panel === 1
								? adminT("noMatchingReports")
								: panel === 2
									? adminT("noModerationActionsYet")
									: adminT("noLibraryWordsAvailable")}
					</h3>
					<p>
						{!detail
							? adminT("tryAnotherSearchOrStatusPrivateCollectionsAren")
							: panel === 0
								? adminT("theWordMayHaveBeenRemovedFromThe")
								: adminT("dataWillAppearWhenARelevantActionOccurs")}
					</p>
				</div>
			)}

			{detail && <StudyVslNote />}

      {items.length > 0 && !detail && (
				<section
					className="qt-resource-list"
					aria-label={adminT("publicCollections244")}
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
												{adminLabel(moderationLabels[rowState] ?? moderationLabels.CLEAR)}
											</AdminBadge>
											{openReports > 0 && (
												<AdminBadge variant="red">
													{openReports} {" "}{adminT("reports245")}</AdminBadge>
											)}
										</div>
										<span className="qt-resource-meta">
											{Number(row.wordCount ?? 0)} {" "}{adminT("libraryWords")}{" "}{openReports}{" "}
											{adminT("openReports")}</span>
										{row.reviewRequestedAt != null && (
											<span className="text-xs font-semibold text-foreground">
												{adminT("recheckRequested")}</span>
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
					aria-label={adminT("wordsInThisCollection")}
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
									<span lang="vi">{String(row.word ?? "")}</span>
									{isOpen ? (
										<ChevronUp size={20} aria-hidden="true" />
									) : (
										<ChevronDown size={20} aria-hidden="true" />
									)}
								</button>
								{isOpen && (
									<div className="qt-mod-word-body">
										<div>
											<h4 className="m-0 text-sm font-bold">{adminT("meaning")}</h4>
											<p className="mt-1 mb-0 text-sm text-muted-foreground">
												<AdminWordMeaning meaning={decodeMeaningEn(row.meaningEn)} definition={String(row.definition ?? "")} />
											</p>
										</div>
										{typeof row.usageExample === "string" &&
											row.usageExample.trim().length > 0 && (
												<div>
													<h4 className="m-0 text-sm font-bold">
														{adminT("usageExample")}</h4>
													<p className="mt-1 mb-0 text-sm text-muted-foreground">
														<span lang="vi">“{row.usageExample.trim()}”</span>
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
					aria-label={adminT("reports252")}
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
										{adminLabel(reportCategoryLabels[catKey] ?? "Báo cáo nội dung")}
									</h3>
									<AdminBadge variant={adminStatusTone(repStatus)}>
										{adminLabel(reportStatusLabels[repStatus] ?? repStatus)}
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
											{adminT("result")}{" "}{row.resolution.trim()}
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
											<span>{adminT("markAsResolved")}</span>
										</button>
										<button
											type="button"
											className="qt-btn qt-btn-outline qt-btn-sm"
											disabled={acting || loading}
											data-testid={`report-dismiss-${repId}`}
											onClick={() => handleOpenResolveReport(row, "DISMISSED")}
										>
											<ShieldAlert size={16} aria-hidden="true" />
											<span>{adminT("noViolationFound256")}</span>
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
					aria-label={adminT("moderationHistory")}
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
					aria-label={adminT("moderationPagination")}
					data-testid="collection-moderation-pager"
				>
					<span className="qt-pager-info">
						{adminT("pageLabel")}{page} / {pages} ({total} {" "}{adminT("items259")}</span>
					<div className="qt-pager-btns">
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label={adminT("previousPage")}
							disabled={page <= 1 || loading || acting}
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							<ChevronLeft size={16} aria-hidden="true" />
							<span>{adminT("previous")}</span>
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label="Trang sau"
							disabled={page >= pages || loading || acting}
							onClick={() => setPage((p) => Math.min(pages, p + 1))}
						>
							<span>{adminT("nextLabel")}</span>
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
					{total} {" "}{adminT("itemsPage")}{" "}{page}/{pages}
				</p>
			)}

			{reasonModal && (
				<ModerationReasonDialog
					title={adminLabel(reasonModal.title)}
					explanation={adminLabel(reasonModal.explanation)}
					submitLabel={adminLabel(reasonModal.submitLabel)}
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
					adminT("couldnTCompleteTheActionTryAgain"),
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
			ariaLabel={adminLabel(title)}
			testId="moderation-reason-dialog"
			panelClassName="qt-dialog"
		>
			<h2>{adminLabel(title)}</h2>
			<p>{explanation}</p>

			<form
				className="mt-4 flex flex-col gap-3"
				onSubmit={(e) => void handleSubmit(e)}
			>
				<div className="qt-field">
					<label htmlFor="moderation-reason-input" className="qt-field-label">
						{adminT("reasonResolution")}</label>
					<textarea
						id="moderation-reason-input"
						className="qt-dialog-textarea"
						rows={4}
						maxLength={1000}
						readOnly={busy}
						placeholder={adminT("enterAtLeast5Characters")}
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
						{adminLabel(error)}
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
					{busy ? adminT("saving") : submitLabel}
				</button>

				<div className="qt-dialog-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						data-testid="moderation-reason-cancel"
						onClick={onClose}
					>
						{stale ? adminT("closeToReload") : adminT("cancel")}
					</button>
				</div>
			</form>
		</ModalDialog>
	);
}
