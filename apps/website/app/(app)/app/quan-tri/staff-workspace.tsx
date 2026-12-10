"use client";

import { AdminWordMeaning } from "../../../../lib/i18n/admin-word-meaning";
import { StudyVslNote } from "../../../../components/study-word-meaning";
import { decodeMeaningEn } from "@signvoice/api-client/dictionary-meaning";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";

import {
	ArrowLeft,
	Check,
	ChevronLeft,
	ChevronRight,
	Edit3,
	Hand,
	ImageOff,
	RefreshCw,
	Send,
	User,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { notify } from "../../../../lib/notify";
import { AdminResourceEditor } from "./admin-resource-workspace";
import { AdminAccessDenied, AdminBadge, ModalDialog } from "./admin-ui";
import {
	type AdminAuth,
	adminStatusTone,
	buildStaffListUrl,
	canEditStaffContent,
	contentStatusFilters,
	decodeAdminAuth,
	decodeStaffContentDetail,
	decodeStaffPage,
	decodeStaffUserDetail,
	mapAdminApiError,
	type StaffContentDetail,
	type StaffListPage,
	type StaffResource,
	type StaffUserDetail,
	validateRejectReason,
} from "./quan-tri-data";
import "./quan-tri.css";

function isPlayableVideoUrl(url: string): boolean {
	const trimmed = url.trim();
	return (
		trimmed.startsWith("https://") ||
		trimmed.startsWith("http://") ||
		trimmed.startsWith("/")
	);
}

export function StaffWorkspace({
	resource,
	id,
	initialStatus = "",
}: {
	resource: StaffResource;
	id?: string;
	initialStatus?: string;
}) {
	const { t: adminT, label: adminLabel } = useAdminCopy();
	const { request } = useAppAccount();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState(initialStatus);
	const [page, setPage] = useState(1);
	const [listPage, setListPage] = useState<StaffListPage | null>(null);
	const [contentDetail, setContentDetail] =
		useState<StaffContentDetail | null>(null);
	const [userDetail, setUserDetail] = useState<StaffUserDetail | null>(null);
	const [busy, setBusy] = useState(true);
	const [error, setError] = useState<string | undefined>();
	const [confirmApprove, setConfirmApprove] = useState(false);
	const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
	const [rejectReason, setRejectReason] = useState("");
	const [rejectError, setRejectError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);
	const [editingContent, setEditingContent] = useState(false);

	const validId = !id || /^[a-fA-F\d]{24}$/.test(id);
	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);

	const isAuthorized = useCallback(
		(currentAuth: AdminAuth) => {
			if (!currentAuth.isStaff) return false;
			if (resource === "users") {
				return currentAuth.isAdmin && currentAuth.can("users:read");
			}
			return currentAuth.can("dictionary:read");
		},
		[resource],
	);

	const load = useCallback(
		async (
			targetPage = page,
			targetSearch = search,
			targetStatus = statusFilter,
		) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			const version = ++versionRef.current;
			if (!validId) {
				setError(adminT("recordNotFound"));
				setBusy(false);
				return;
			}
			setBusy(true);
			setError(undefined);
			try {
				const currentAuth = await request(
					"/api/v1/auth/me",
					(raw) => decodeAdminAuth(raw),
					{ signal: controller.signal },
				);
				if (controller.signal.aborted || version !== versionRef.current) return;
				setAuth(currentAuth);
				if (!isAuthorized(currentAuth)) {
					setListPage(null);
					setContentDetail(null);
					setUserDetail(null);
					return;
				}
				if (id) {
					if (resource === "content") {
						const detail = await request(
							`/api/v1/staff/content/${id}`,
							(raw) => decodeStaffContentDetail(raw),
							{ signal: controller.signal },
						);
						if (controller.signal.aborted || version !== versionRef.current)
							return;
						setContentDetail(detail);
					} else {
						const detail = await request(
							`/api/v1/staff/users/${id}`,
							(raw) => decodeStaffUserDetail(raw),
							{ signal: controller.signal },
						);
						if (controller.signal.aborted || version !== versionRef.current)
							return;
						setUserDetail(detail);
					}
				} else {
					const url = buildStaffListUrl({
						resource,
						page: targetPage,
						limit: 20,
						search: targetSearch,
						status: targetStatus,
					});
					const result = await request(
						url,
						(raw) => decodeStaffPage(raw, resource),
						{ signal: controller.signal },
					);
					if (controller.signal.aborted || version !== versionRef.current)
						return;
					setListPage(result);
				}
			} catch (err) {
				if (controller.signal.aborted || version !== versionRef.current) return;
				setError(
					mapAdminApiError(
						err,
						adminT("couldnTLoadStaffData"),
						"staff",
					),
				);
			} finally {
				if (!controller.signal.aborted && version === versionRef.current) {
					setBusy(false);
				}
			}
		},
		[request, isAuthorized, id, validId, resource, page, search, statusFilter, adminT],
	);

	useEffect(() => {
		void load();
		return () => {
			abortRef.current?.abort();
		};
	}, [load]);

	async function handleApprove() {
		if (!id || !validId || submitting) return;
		setSubmitting(true);
		try {
			await request(
				`/api/v1/staff/content/${id}/approve`,
				(raw) => (raw && typeof raw === "object" ? raw : undefined),
				{ method: "POST" },
			);
			setConfirmApprove(false);
			notify.success(adminT("contentPublished"));
			await load();
		} catch (err) {
			notify.error(mapAdminApiError(err, adminT("actionFailed"), "staff"));
		} finally {
			setSubmitting(false);
		}
	}

	async function handleReject() {
		if (!id || !validId || submitting) return;
		const validationError = validateRejectReason(rejectReason);
		if (validationError) {
			setRejectError(validationError);
			return;
		}
		setSubmitting(true);
		setRejectError(null);
		try {
			await request(
				contentDetail?.status === "PUBLISHED" ? `/api/v1/staff/content/${id}` : `/api/v1/staff/content/${id}/reject`,
				(raw) => (raw && typeof raw === "object" ? raw : undefined),
				{
					method: contentDetail?.status === "PUBLISHED" ? "PATCH" : "POST",
					body: contentDetail?.status === "PUBLISHED" ? {status: "ARCHIVED", rejectionReason: rejectReason.trim()} : { reason: rejectReason.trim() },
				},
			);
			setRejectDialogOpen(false);
			setRejectReason("");
			notify.success(adminT("entryChangedToUnpublished"));
			await load();
		} catch (err) {
			setRejectError(mapAdminApiError(err, adminT("actionFailed"), "staff"));
		} finally {
			setSubmitting(false);
		}
	}

	if (auth && !isAuthorized(auth)) {
		return (
			<AdminAccessDenied
				testId="staff-workspace-unauthorized"
				routeLabel={resource === "users" ? adminT("users") : adminT("contentReview")}
				canBackOverview={auth.isStaff}
			/>
		);
	}

	const title =
		resource === "users"
			? id
				? adminT("userDetails")
				: adminT("userLookup")
			: id
				? adminT("dictionaryEntryDetails")
				: adminT("dictionaryContentManagement");
	const subtitle =
		resource === "users"
			? adminT("lookUpUserAccountDetailsForSupport")
			: adminT("previewSignsEditEntriesOrChangePublicationStatus");
	const canPublish = Boolean(auth?.can("content:publish"));

	const statusUpper = contentDetail?.status.toUpperCase() ?? "";
  const review = contentDetail?.rawRecord.contentReview as Record<string, unknown> | undefined;
  const handler = (contentDetail?.rawRecord.moderationDecision ? review?.reviewedBy : undefined) as Record<string, unknown> | undefined;
  const handledAt = contentDetail?.rawRecord.moderationDecision ? review?.reviewedAt : undefined;
	const showPublishAction =
		canPublish && statusUpper === "DRAFT" && contentDetail?.rawRecord.moderationDecision !== "REJECTED";
	const showRejectAction =
		canPublish &&
		((statusUpper === "DRAFT" && contentDetail?.rawRecord.moderationDecision !== "REJECTED") ||
			(canPublish && statusUpper === "PUBLISHED"));
	const showEditAction = Boolean(
		auth && contentDetail && canEditStaffContent(auth, contentDetail),
	);

	if (
		editingContent &&
		id &&
		validId &&
		resource === "content" &&
		auth &&
		contentDetail &&
		showEditAction
	) {
		return (
			<AdminResourceEditor
				resource="dictionary"
				record={contentDetail.rawRecord}
				auth={auth}
				saveEndpoint={`/api/v1/staff/content/${id}`}
				backLabel={adminT("backToDetails")}
				confirmOnSave
				onCancel={() => setEditingContent(false)}
				onSaved={async () => {
					setEditingContent(false);
					notify.success(adminT("contentChangesSaved"));
					await load();
				}}
			/>
		);
	}

	return (
		<div
			className="qt-page"
			data-testid={`staff-workspace-${resource}${id ? "-detail" : "-list"}`}
		>
			<div className="qt-page-header">
				<div className="qt-page-heading">
            {resource === "content" && <StudyVslNote />}
					<h1>{adminLabel(title)}</h1>
					<p>{adminLabel(subtitle)}</p>
				</div>
				<div className="qt-page-actions">
					{id && (
						<AppLink
							href={
								resource === "users"
									? "/app/quan-tri/nguoi-dung"
									: "/app/quan-tri/tu-dien"
							}
							className="qt-btn qt-btn-outline"
						>
							<ArrowLeft size={16} aria-hidden="true" />
							<span>
								{resource === "users" ? adminT("backToList") : adminT("backToDictionary")}
							</span>
						</AppLink>
					)}
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={busy}
						onClick={() => void load()}
						data-testid="staff-workspace-refresh"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>{adminT("refresh")}</span>
					</button>
				</div>
			</div>

			{busy && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label={adminT("loadingStaffData")}
						data-testid="staff-workspace-loading"
					/>
				</div>
			)}

			{error && (
				<div className="qt-error-card" data-testid="staff-workspace-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{adminLabel(error)}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void load()}
					>
						{adminT("tryAgain")}</button>
				</div>
			)}

			{!id && (
				<>
					<search>
						<form
							className="qt-search-form"
							onSubmit={(event) => {
								event.preventDefault();
								if (search === input && page === 1) {
									void load(1, input, statusFilter);
								} else {
									setSearch(input);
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
								value={input}
								placeholder={
									resource === "users"
										? adminT("searchByNameOrEmail")
										: adminT("searchEntries1241")
								}
								aria-label={adminT("search")}
								data-testid="staff-workspace-search"
								onChange={(event) => setInput(event.currentTarget.value)}
							/>
							<button
								type="submit"
								className="qt-search-btn"
								aria-label={adminT("runSearch")}
								data-testid="staff-workspace-search-submit"
							>
								<MaterialIcon name="search" className="size-5" />
							</button>
						</form>
					</search>

					{resource === "content" && (
						<fieldset
							className="qt-filters-row"
							aria-label={adminT("filterContentStatus")}
						>
							{contentStatusFilters.map((filter) => {
								const selected = statusFilter === filter.id;
								return (
									<button
										key={filter.id || "ALL"}
										type="button"
										className="qt-chip"
										aria-pressed={selected}
										data-testid={`staff-filter-${filter.id || "ALL"}`}
										onClick={() => {
											setStatusFilter(filter.id);
											setPage(1);
										}}
									>
										{selected && <Check size={15} aria-hidden="true" />}
										<span>{adminLabel(filter.label)}</span>
									</button>
								);
							})}
						</fieldset>
					)}

					{busy && !listPage && <ListSkeleton variant="rows" count={5} />}

					{!busy && !error && listPage && listPage.items.length === 0 && (
						<div
							className="qt-empty-box"
							role="status"
							data-testid="staff-workspace-empty"
						>
							<Hand size={44} className="qt-empty-icon" aria-hidden="true" />
							<h2>{adminT("noMatchingData")}</h2>
							<p>
								{adminT("noEntriesMatchYourSearchOrSelectedStatus")}</p>
						</div>
					)}

					{listPage && listPage.items.length > 0 && (
						<>
							<section
								className="qt-list"
								aria-label={
									resource === "users"
										? adminT("users1246")
										: adminT("contentList")
								}
								data-testid="staff-workspace-items"
							>
								{listPage.items.map((item) => {
									const detailHref =
										resource === "users"
											? `/app/quan-tri/nguoi-dung/${item.id}`
											: `/app/quan-tri/noi-dung/${item.id}`;
									return (
										<AppLink
											key={item.id}
											href={detailHref}
											className="qt-list-card"
											data-testid={`staff-item-${item.id}`}
										>
											<span className="qt-list-left">
												<span
													className="qt-resource-leading qt-resource-leading-blue"
													aria-hidden="true"
												>
													{resource === "users" ? (
														<User size={20} />
													) : (
														<Hand size={20} />
													)}
												</span>
												<span className="min-w-0">
													<span className="qt-resource-title-row">
														<span className="qt-list-title">{item.title}</span>
														{item.status && (
															<AdminBadge
																variant={adminStatusTone(item.status)}
															>
																{adminLabel(resource === "content"
																	? item.subtitle
																	: item.status === "ACTIVE"
																		? "Hoạt động"
																		: item.status)}
															</AdminBadge>
														)}
													</span>
													{resource === "users" && (
														<span className="qt-list-subtitle">
															{adminLabel(item.subtitle)}
														</span>
													)}
												</span>
											</span>
											<span className="qt-list-cta">
												<span>
													{resource === "users"
														? adminT("viewDetails")
														: adminT("previewReview")}
												</span>
												<ChevronRight size={16} aria-hidden="true" />
											</span>
										</AppLink>
									);
								})}
							</section>

							<nav
								className="qt-pager"
								aria-label={adminT("listPagination")}
								data-testid="staff-workspace-pager"
							>
								<span className="qt-pager-info">
									{adminT("pageLabel")}{page} / {listPage.pages} ({listPage.total} {" "}{adminT("items259")}</span>
								<div className="qt-pager-btns">
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										disabled={busy || page <= 1}
										data-testid="staff-page-prev"
										onClick={() => setPage((p) => Math.max(1, p - 1))}
									>
										<ChevronLeft size={16} aria-hidden="true" />
										<span>{adminT("previous")}</span>
									</button>
									<button
										type="button"
										className="qt-btn qt-btn-outline qt-btn-sm"
										disabled={busy || page >= listPage.pages}
										data-testid="staff-page-next"
										onClick={() =>
											setPage((p) => Math.min(listPage.pages, p + 1))
										}
									>
										<span>{adminT("nextLabel")}</span>
										<ChevronRight size={16} aria-hidden="true" />
									</button>
								</div>
							</nav>
						</>
					)}
				</>
			)}

			{id && resource === "content" && contentDetail && (
				<section
					className="qt-detail-grid"
					aria-label={adminT("contentDetails")}
					data-testid="staff-content-detail"
				>
					<div className="qt-detail-media-card">
						<div className="qt-detail-media-box">
							{isPlayableVideoUrl(contentDetail.videoUrl) ? (
								// biome-ignore lint/a11y/useMediaCaption: Sign language reference videos have no spoken audio track.
								<video src={contentDetail.videoUrl} controls preload="metadata" />
							) : (
								<>
									<ImageOff size={28} aria-hidden="true" />
									<span className="text-sm font-bold">
										{adminT("noPreviewVideoYet")}</span>
								</>
							)}
						</div>
						<div className="qt-detail-media-foot">
							<span>{adminT("currentStatus")}</span>
							<AdminBadge variant={adminStatusTone(contentDetail.status)}>
								{adminLabel(contentDetail.statusLabel)}
							</AdminBadge>
						</div>
					</div>

					<div className="qt-detail-card">
						<p className="qt-detail-row font-bold text-lg">
							{adminT("wordPhrase1251")}{" "}<span lang="vi">{contentDetail.word}</span>
						</p>
						<p className="qt-detail-row">
							{adminT("definition1252")}{" "}<AdminWordMeaning meaning={decodeMeaningEn(contentDetail.rawRecord.meaningEn)} definition={contentDetail.definition} />
						</p>
						<p className="qt-detail-row">
							{adminT("status1253")}{" "}{adminLabel(contentDetail.statusLabel)}
						</p>
						<div className="qt-detail-example">
							{adminT("usageExample1254")}{" "}<span lang="vi">{contentDetail.examples}</span>
						</div>
						<p className="qt-detail-row">
							{adminT("instructions")}{" "}<span lang="vi">{contentDetail.instructions}</span>
						</p>
						<p className="qt-detail-row text-sm text-muted-foreground">
							{adminT("signVideo")}{" "}{contentDetail.videoUrl}
						</p>

						<p className="qt-detail-row">{adminT("createdBy")}{" "}{contentDetail.creatorName} {" "}{adminT("createdOn")}{" "}{contentDetail.createdAt ? new Date(contentDetail.createdAt).toLocaleString('vi-VN') : adminT("unknown")}</p>
						<p className="qt-detail-row">{adminT("handledBy")}{" "}{handler ? adminT("valueValue", { v0: String(String(handler.displayName ?? 'Chưa rõ')), v1: String(String(handledAt ?? '')) }) : adminT("noDecisionYet")}</p>
            {typeof contentDetail.rawRecord.rejectionReason === "string" && (contentDetail.rawRecord.moderationDecision === "REJECTED" || statusUpper === "ARCHIVED") && <p className="qt-detail-row">{adminT("reason1260")}{" "}{contentDetail.rawRecord.rejectionReason}</p>}
            {!canPublish && auth?.can("dictionary:write") && <p role="status">{adminT("aReviewerMustApproveThisContentBeforePublication")}</p>}
            <div className="qt-detail-actions">
							{showEditAction && (
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={submitting}
									data-testid="staff-content-edit"
									onClick={() => setEditingContent(true)}
								>
									<Edit3 size={16} aria-hidden="true" />
									<span>{adminT("edit87")}</span>
								</button>
							)}
							{showPublishAction && (
								<button
									type="button"
									className="qt-btn qt-btn-primary"
									disabled={submitting}
									data-testid="staff-content-approve"
									onClick={() => setConfirmApprove(true)}
								>
									<Send size={16} aria-hidden="true" />
									<span>{adminT("approve")}</span>
								</button>
							)}
							{showRejectAction && (
								<button
									type="button"
									className="qt-btn qt-btn-danger-outline"
									disabled={submitting}
									data-testid="staff-content-reject"
									onClick={() => {
										setRejectError(null);
										setRejectDialogOpen(true);
									}}
								>
									{statusUpper === "PUBLISHED" ? adminT("hideEntry") : adminT("reject")}
								</button>
							)}
						</div>
					</div>
				</section>
			)}

			{id && resource === "users" && userDetail && (
				<section
					className="qt-detail-card"
					aria-label={adminT("userDetails")}
					data-testid="staff-user-detail"
				>
					<p className="qt-detail-row font-bold text-lg">
						{adminT("fullName")}{" "}{userDetail.displayName}
					</p>
					<p className="qt-detail-row">Email: {userDetail.email}</p>
					<p className="qt-detail-row">{adminT("role1265")}{" "}{userDetail.role}</p>
					<p className="qt-detail-row">{adminT("status1253")}{" "}{adminLabel(userDetail.statusLabel)}</p>
				</section>
			)}

			{confirmApprove && (
				<ModalDialog
					open
					onClose={() => {
						if (!submitting) setConfirmApprove(false);
					}}
					canClose={!submitting}
					ariaLabel={adminT("publishContent")}
					testId="staff-approve-dialog"
					panelClassName="qt-dialog"
				>
					<h2>{adminT("publishContent")}</h2>
					<p>{adminT("thisEntryWillAppearInThePublicDictionary")}</p>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={submitting}
							onClick={() => setConfirmApprove(false)}
						>
							{adminT("cancel")}</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={submitting}
							data-testid="staff-approve-confirm"
							onClick={() => void handleApprove()}
						>
							{adminT("publish")}</button>
					</div>
				</ModalDialog>
			)}

			{rejectDialogOpen && (
				<ModalDialog
					open
					onClose={() => {
						if (!submitting) setRejectDialogOpen(false);
					}}
					canClose={!submitting}
					ariaLabel={adminT("rejectionReason")}
					testId="staff-reject-dialog"
					panelClassName="qt-dialog"
				>
					<h2>{adminT("rejectionReason")}</h2>
					<div className="qt-field">
						<textarea
							className="qt-dialog-textarea"
							rows={3}
							required aria-required="true"
							maxLength={500}
							value={rejectReason}
							placeholder={adminT("enterAReasonForTheModerationHistory")}
							aria-label={adminT("rejectionReason")}
							data-testid="staff-reject-reason"
							onChange={(event) => {
								setRejectReason(event.currentTarget.value);
								if (rejectError) setRejectError(null);
							}}
						/>
						<span className="qt-dialog-counter" aria-hidden="true">
							{rejectReason.length}/500
						</span>
					</div>
					{rejectError && (
						<div
							className="qt-dialog-error"
							role="alert"
							data-testid="staff-reject-error"
						>
							{adminLabel(rejectError)}
						</div>
					)}
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={submitting}
							onClick={() => setRejectDialogOpen(false)}
						>
							{adminT("cancel")}</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={submitting}
							data-testid="staff-reject-confirm"
							onClick={() => void handleReject()}
						>
							{submitting ? adminT("sending") : adminT("confirm")}
						</button>
					</div>
				</ModalDialog>
			)}
		</div>
	);
}
