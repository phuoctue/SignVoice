"use client";

import { Check, ChevronRight, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppLink } from "../../../../components/app-link";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { notify } from "../../../../lib/notify";
import { AdminResourceEditor } from "./admin-resource-workspace";
import {
	type AdminAuth,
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

const ModalDialog = dynamic(() =>
	import("../tu-dien/library-controls").then((module) => module.ModalDialog),
);

export function StaffWorkspace({
	resource,
	id,
	initialFilterPending = false,
}: {
	resource: StaffResource;
	id?: string;
	initialFilterPending?: boolean;
}) {
	const { request } = useAppAccount();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState<string>(
		resource === "content" && initialFilterPending ? "DRAFT" : "",
	);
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
				setError("Không tìm thấy bản ghi.");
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
						"Không thể tải dữ liệu nhân viên.",
						"staff",
					),
				);
			} finally {
				if (!controller.signal.aborted && version === versionRef.current) {
					setBusy(false);
				}
			}
		},
		[request, isAuthorized, id, validId, resource, page, search, statusFilter],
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
			notify.success("Đã xuất bản nội dung.");
			await load();
		} catch (err) {
			notify.error(mapAdminApiError(err, "Thao tác thất bại.", "staff"));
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
				`/api/v1/staff/content/${id}/reject`,
				(raw) => (raw && typeof raw === "object" ? raw : undefined),
				{
					method: "POST",
					body: { reason: rejectReason.trim() },
				},
			);
			setRejectDialogOpen(false);
			setRejectReason("");
			notify.success("Đã chuyển mục từ về bản nháp.");
			await load();
		} catch (err) {
			setRejectError(mapAdminApiError(err, "Thao tác thất bại.", "staff"));
		} finally {
			setSubmitting(false);
		}
	}

	if (auth && !isAuthorized(auth)) {
		return (
			<div className="qt-page" data-testid="staff-workspace-unauthorized">
				<AppHeaderContent title="Quyền truy cập" />
				<div className="qt-unauthorized" role="status">
					Bạn không có quyền truy cập trang này.
				</div>
			</div>
		);
	}

	const title = resource === "users" ? "Người dùng" : "Quản lý nội dung";
	const canViewUsers = Boolean(auth?.isAdmin && auth.can("users:read"));
	const canPublish = Boolean(auth?.can("content:publish"));
	const canCreateContent = Boolean(auth?.can("dictionary:write"));
	const statusUpper = contentDetail?.status.toUpperCase() ?? "";
	const showPublishAction =
		canPublish && (statusUpper === "DRAFT" || statusUpper === "PENDING");
	const showRejectAction =
		canCreateContent &&
		(statusUpper === "DRAFT" ||
			statusUpper === "PENDING" ||
			statusUpper === "PUBLISHED" ||
			statusUpper === "APPROVED");
	const showEditAction =
		Boolean(auth && contentDetail && canEditStaffContent(auth, contentDetail));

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
				backLabel="Quay lại chi tiết"
				confirmOnSave
				onCancel={() => setEditingContent(false)}
				onSaved={async () => {
					setEditingContent(false);
					notify.success("Đã lưu thay đổi nội dung.");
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
			<AppHeaderContent
				title={title}
				actions={
					<button
						type="button"
						className="app-header-action hub-refresh-mobile"
						title="Làm mới"
						aria-label="Làm mới"
						disabled={busy}
						onClick={() => void load()}
					>
						<MaterialIcon name="refresh" className="size-6" />
					</button>
				}
			/>

			<div className="qt-toolbar">
				<button
					type="button"
					className="qt-refresh-btn"
					disabled={busy}
					onClick={() => void load()}
					data-testid="staff-workspace-refresh"
				>
					<MaterialIcon name="refresh" className="size-[18px]" />
					<span>Làm mới</span>
				</button>
			</div>

			<nav className="qt-switcher" aria-label="Chuyển phân hệ nhân viên">
				<AppLink
					href="/app/quan-tri/noi-dung"
					className="qt-tab-link"
					aria-current={resource === "content" ? "page" : undefined}
					data-testid="staff-tab-content"
				>
					Nội dung
				</AppLink>
				{canViewUsers && (
					<AppLink
						href="/app/quan-tri/nguoi-dung"
						className="qt-tab-link"
						aria-current={resource === "users" ? "page" : undefined}
						data-testid="staff-tab-users"
					>
						Người dùng
					</AppLink>
				)}
			</nav>

			{busy && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label="Đang tải dữ liệu nhân viên"
						data-testid="staff-workspace-loading"
					/>
				</div>
			)}

			{error && (
				<div className="qt-error-card" data-testid="staff-workspace-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-text"
						onClick={() => void load()}
					>
						Thử lại
					</button>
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
							<input
								type="search"
								className="qt-search-input"
								value={input}
								placeholder="Tìm kiếm"
								aria-label="Tìm kiếm"
								data-testid="staff-workspace-search"
								onChange={(event) => setInput(event.currentTarget.value)}
							/>
							<button
								type="submit"
								className="qt-search-btn"
								aria-label="Thực hiện tìm kiếm"
								data-testid="staff-workspace-search-submit"
							>
								<MaterialIcon name="search" className="size-5" />
							</button>
						</form>
					</search>

					{resource === "content" && (
						<fieldset
							className="qt-filters-row"
							aria-label="Lọc trạng thái nội dung"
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
										{selected && <Check size={16} aria-hidden="true" />}
										<span>{filter.label}</span>
									</button>
								);
							})}
							{canCreateContent && (
								<AppLink
									href="/app/quan-tri/tu-dien"
									className="qt-btn qt-btn-primary"
									data-testid="staff-add-draft"
								>
									<Plus size={18} aria-hidden="true" />
									<span>Thêm bản nháp</span>
								</AppLink>
							)}
						</fieldset>
					)}

					{busy && !listPage && <ListSkeleton variant="rows" count={5} />}

					{!busy && !error && listPage && listPage.items.length === 0 && (
						<div
							className="qt-empty"
							role="status"
							data-testid="staff-workspace-empty"
						>
							Chưa có dữ liệu phù hợp.
						</div>
					)}

					{listPage && listPage.items.length > 0 && (
						<>
							<section
								className="qt-list"
								aria-label={
									resource === "users"
										? "Danh sách người dùng"
										: "Danh sách nội dung"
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
											<span>
												<span className="qt-list-title">{item.title}</span>
												<span className="qt-list-subtitle">
													{item.subtitle}
												</span>
											</span>
											<ChevronRight
												size={20}
												className="qt-module-chevron"
												aria-hidden="true"
											/>
										</AppLink>
									);
								})}
							</section>

							<nav
								className="qt-pager"
								aria-label="Phân trang danh sách"
								data-testid="staff-workspace-pager"
							>
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={busy || page <= 1}
									data-testid="staff-page-prev"
									onClick={() => setPage((p) => Math.max(1, p - 1))}
								>
									Trước
								</button>
								<span className="qt-pager-info">
									Trang {page} / {listPage.pages}
								</span>
								<button
									type="button"
									className="qt-btn qt-btn-outline"
									disabled={busy || page >= listPage.pages}
									data-testid="staff-page-next"
									onClick={() =>
										setPage((p) => Math.min(listPage.pages, p + 1))
									}
								>
									Sau
								</button>
							</nav>
						</>
					)}
				</>
			)}

			{id && resource === "content" && contentDetail && (
				<section
					className="qt-detail-list"
					aria-label="Chi tiết nội dung"
					data-testid="staff-content-detail"
				>
					<p className="qt-detail-row">Từ / cụm từ: {contentDetail.word}</p>
					<p className="qt-detail-row">
						Định nghĩa: {contentDetail.definition}
					</p>
					<p className="qt-detail-row">
						Trạng thái: {contentDetail.statusLabel}
					</p>
					<p className="qt-detail-row">
						Ví dụ sử dụng: {contentDetail.examples}
					</p>
					<p className="qt-detail-row">
						Hướng dẫn: {contentDetail.instructions}
					</p>
					<p className="qt-detail-row">
						Video ký hiệu: {contentDetail.videoUrl}
					</p>

					<div className="qt-detail-actions">
						{showEditAction && (
							<button
								type="button"
								className="qt-btn qt-btn-primary"
								disabled={submitting}
								data-testid="staff-content-edit"
								onClick={() => setEditingContent(true)}
							>
								Chỉnh sửa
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
								Xuất bản
							</button>
						)}
						{showRejectAction && (
							<button
								type="button"
								className="qt-btn qt-btn-outline"
								disabled={submitting}
								data-testid="staff-content-reject"
								onClick={() => {
									setRejectError(null);
									setRejectDialogOpen(true);
								}}
							>
								Từ chối / trả về bản nháp
							</button>
						)}
					</div>
				</section>
			)}

			{id && resource === "users" && userDetail && (
				<section
					className="qt-detail-list"
					aria-label="Chi tiết người dùng"
					data-testid="staff-user-detail"
				>
					<p className="qt-detail-row">Họ và tên: {userDetail.displayName}</p>
					<p className="qt-detail-row">Email: {userDetail.email}</p>
					<p className="qt-detail-row">Vai trò: {userDetail.role}</p>
					<p className="qt-detail-row">Trạng thái: {userDetail.statusLabel}</p>
				</section>
			)}

			{confirmApprove && (
				<ModalDialog
					open
					onClose={() => {
						if (!submitting) setConfirmApprove(false);
					}}
					canClose={!submitting}
					ariaLabel="Xuất bản nội dung?"
					testId="staff-approve-dialog"
					panelClassName="qt-dialog"
				>
					<h2>Xuất bản nội dung?</h2>
					<p>Mục từ này sẽ xuất hiện trong từ điển công khai.</p>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-text"
							disabled={submitting}
							onClick={() => setConfirmApprove(false)}
						>
							Hủy
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={submitting}
							data-testid="staff-approve-confirm"
							onClick={() => void handleApprove()}
						>
							Xuất bản
						</button>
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
					ariaLabel="Lý do từ chối"
					testId="staff-reject-dialog"
					panelClassName="qt-dialog"
				>
					<h2>Lý do từ chối</h2>
					<div className="qt-field">
						<textarea
							className="qt-dialog-textarea"
							rows={3}
							maxLength={1000}
							value={rejectReason}
							placeholder="Nhập lý do để lưu lịch sử kiểm duyệt"
							aria-label="Lý do từ chối"
							data-testid="staff-reject-reason"
							onChange={(event) => {
								setRejectReason(event.currentTarget.value);
								if (rejectError) setRejectError(null);
							}}
						/>
						<span className="qt-dialog-counter" aria-hidden="true">
							{rejectReason.length}/1000
						</span>
					</div>
					{rejectError && (
						<div
							className="qt-dialog-error"
							role="alert"
							data-testid="staff-reject-error"
						>
							{rejectError}
						</div>
					)}
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-text"
							disabled={submitting}
							onClick={() => setRejectDialogOpen(false)}
						>
							Hủy
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={submitting}
							data-testid="staff-reject-confirm"
							onClick={() => void handleReject()}
						>
							{submitting ? "Đang gửi..." : "Xác nhận"}
						</button>
					</div>
				</ModalDialog>
			)}
		</div>
	);
}
