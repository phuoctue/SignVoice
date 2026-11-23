"use client";

import {
	AlignLeft,
	ArrowDownWideNarrow,
	ArrowRight,
	BookOpen,
	ChevronLeft,
	ChevronRight,
	Eye,
	EyeOff,
	FilterX,
	Folder,
	Image,
	Lock,
	MonitorSmartphone,
	MoreVertical,
	Plus,
	Save,
	Shapes,
	ShieldCheck,
	User,
	UserCog,
	Users,
} from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { AppHeaderContent } from "../../../../components/app-shell";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../../../../components/ui-app/dropdown-menu";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { notify } from "../../../../lib/notify";
import {
	AdminPasswordDialog,
	AdminPermissionPicker,
	AdminSection,
	AdminSelectField,
	ModalDialog,
} from "./admin-ui";
import {
	type AdminAuth,
	type AdminEditorFields,
	type AdminPageData,
	adminPermissionLabels,
	type AdminRecord,
	adminResourceMeta,
	type AdminResourceType,
	adminStatusLabels,
	buildAdminListUrl,
	canDeleteAdminRecord,
	canResetAdminUserPassword,
	canShowAdminRowActions,
	decodeAdminAuth,
	decodeAdminPageData,
	decodeAdminRecordList,
	formatAdminRecordSubtitle,
	formatAdminRecordTitle,
	mapAdminApiError,
	recordId,
	validateAdminEditorForm,
} from "./quan-tri-data";
import "./quan-tri.css";

function isValidHex24(value: string): boolean {
	return /^[a-fA-F0-9]{24}$/.test(value);
}

function renderEmptyIcon(resource: AdminResourceType) {
	switch (resource) {
		case "users":
			return <Users size={52} className="qt-empty-icon" aria-hidden="true" />;
		case "roles":
			return (
				<ShieldCheck size={52} className="qt-empty-icon" aria-hidden="true" />
			);
		case "dictionary":
			return (
				<BookOpen size={52} className="qt-empty-icon" aria-hidden="true" />
			);
		case "categories":
			return <Shapes size={52} className="qt-empty-icon" aria-hidden="true" />;
		case "sessions":
			return (
				<MonitorSmartphone
					size={52}
					className="qt-empty-icon"
					aria-hidden="true"
				/>
			);
	}
}

export function AdminResourceWorkspace({
	resource,
	review = false,
}: {
	resource: AdminResourceType;
	review?: boolean;
}) {
	const { request } = useAppAccount();
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [data, setData] = useState<AdminPageData | null>(null);
	const [roles, setRoles] = useState<AdminRecord[]>([]);
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const [status, setStatus] = useState<string>(review ? "DRAFT" : "");
	const [page, setPage] = useState(1);
	const [loading, setLoading] = useState(true);
	const [mutating, setMutating] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [editingRecord, setEditingRecord] = useState<
		AdminRecord | null | undefined
	>(undefined);
	const [rolePreviewRecord, setRolePreviewRecord] =
		useState<AdminRecord | null>(null);
	const [passwordTarget, setPasswordTarget] = useState<AdminRecord | null>(
		null,
	);
	const [deleteTarget, setDeleteTarget] = useState<AdminRecord | null>(null);

	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);
	const meta = adminResourceMeta[resource];

	const isAuthorized = useCallback(
		(currentAuth: AdminAuth) => {
			if (!currentAuth.isStaff) return false;
			if (meta.adminOnly && !currentAuth.isAdmin) return false;
			return currentAuth.can(`${resource}:read`);
		},
		[meta.adminOnly, resource],
	);

	const load = useCallback(
		async (
			targetPage = 1,
			targetSearch = "",
			targetStatus = review ? "DRAFT" : "",
		) => {
			abortRef.current?.abort();
			const controller = new AbortController();
			abortRef.current = controller;
			const version = ++versionRef.current;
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
					setData(null);
					return;
				}
				if (resource === "users" && currentAuth.can("roles:read")) {
					void request(
						"/api/v1/admin/roles",
						(raw) => decodeAdminPageData(raw, "roles").items,
						{ signal: controller.signal },
					)
						.then((roleList) => {
							if (
								!controller.signal.aborted &&
								version === versionRef.current
							) {
								setRoles(roleList);
							}
						})
						.catch(() => {
							/* Auxiliary role labels can arrive later */
						});
				}
				const url = buildAdminListUrl(resource, {
					page: targetPage,
					limit: 20,
					search: targetSearch,
					status: targetStatus,
				});
				const pageResult = await request(
					url,
					(raw) => decodeAdminPageData(raw, resource),
					{ signal: controller.signal },
				);
				if (controller.signal.aborted || version !== versionRef.current) return;
				setData(pageResult);
			} catch (err) {
				if (controller.signal.aborted || version !== versionRef.current) return;
				setError(
					mapAdminApiError(
						err,
						"Không thể kết nối máy chủ. Hãy thử lại.",
						"load",
					),
				);
			} finally {
				if (!controller.signal.aborted && version === versionRef.current) {
					setLoading(false);
				}
			}
		},
		[request, isAuthorized, resource, review],
	);

	useEffect(() => {
		void load(page, search, status);
		return () => {
			abortRef.current?.abort();
		};
	}, [load, page, search, status]);

	async function handleDeleteConfirm() {
		if (!deleteTarget || mutating) return;
		const id = recordId(deleteTarget._id);
		if (!isValidHex24(id)) {
			notify.error("Mã bản ghi không hợp lệ.");
			setDeleteTarget(null);
			return;
		}
		setMutating(true);
		try {
			await request(
				`/api/v1/admin/${resource}/${id}`,
				(raw) => (raw && typeof raw === "object" ? raw : {}),
				{ method: "DELETE" },
			);
			setDeleteTarget(null);
			setPage(1);
			await load(1, search, status);
		} catch (err) {
			notify.error(
				mapAdminApiError(
					err,
					"Không thể xóa dữ liệu đã chọn. Hãy thử lại.",
					"delete",
				),
			);
		} finally {
			setMutating(false);
		}
	}

	async function handleResetUserPassword(userId: string, newPassword: string) {
		if (!isValidHex24(userId)) {
			throw new Error("Mã tài khoản không hợp lệ.");
		}
		await request(
			`/api/v1/admin/users/${userId}/password`,
			(raw) => (raw && typeof raw === "object" ? raw : {}),
			{
				method: "POST",
				body: { newPassword },
			},
		);
		notify.success("Đã đặt lại mật khẩu. Người dùng cần đăng nhập lại.");
	}

	if (auth && !isAuthorized(auth)) {
		return (
			<div className="qt-page" data-testid="admin-resource-unauthorized">
				<AppHeaderContent title="Quyền truy cập" />
				<div className="qt-unauthorized" role="status">
					Bạn không có quyền truy cập trang này.
				</div>
			</div>
		);
	}

	if (editingRecord !== undefined && resource !== "sessions" && auth) {
		return (
			<AdminResourceEditor
				resource={resource}
				record={editingRecord}
				auth={auth}
				onCancel={() => setEditingRecord(undefined)}
				onSaved={async () => {
					setEditingRecord(undefined);
					setPage(1);
					await load(1, search, status);
				}}
			/>
		);
	}

	const canWrite = Boolean(auth?.can(`${resource}:write`));
	const filters =
		resource === "dictionary"
			? ["DRAFT", "PUBLISHED", "ARCHIVED"]
			: resource === "users"
				? ["ACTIVE", "SUSPENDED", "DELETED"]
				: [];
	const pageTitle = review ? "Duyệt nội dung" : meta.title;
	const hasActiveFilters = Boolean(status || search.trim());

	return (
		<div className="qt-page qt-page-wide" data-testid={`admin-resource-${resource}`}>
			<AppHeaderContent
				title={pageTitle}
				actions={
					<button
						type="button"
						className="app-header-action hub-refresh-mobile"
						title="Làm mới"
						aria-label="Làm mới"
						disabled={loading || mutating}
						onClick={() => void load(page, search, status)}
					>
						<MaterialIcon name="refresh" className="size-6" />
					</button>
				}
			/>

			<div className="qt-toolbar">
				<button
					type="button"
					className="qt-refresh-btn"
					disabled={loading || mutating}
					onClick={() => void load(page, search, status)}
					data-testid="admin-resource-refresh"
				>
					<MaterialIcon name="refresh" className="size-[18px]" />
					<span>Làm mới</span>
				</button>
			</div>

			<div className="qt-heading">
				<p>{meta.description}</p>
			</div>

			<div className="qt-resource-header">
				<p className="qt-count" data-testid="admin-resource-count">
					{data === null && loading
						? "Đang tải…"
						: `${data?.total ?? 0} ${resource === "sessions" ? "phiên" : "mục"}`}
				</p>
				{canWrite && resource !== "sessions" && (
					<button
						type="button"
						className="qt-btn qt-btn-primary qt-btn-add"
						disabled={mutating}
						data-testid="admin-resource-add"
						onClick={() => setEditingRecord(null)}
					>
						<Plus size={18} aria-hidden="true" />
						<span>Thêm mới</span>
					</button>
				)}
			</div>

			{(resource === "users" || resource === "dictionary") && (
				<search>
					<form
						className="qt-search-form"
						onSubmit={(event) => {
							event.preventDefault();
							if (mutating) return;
							const trimmed = input.trim();
							if (trimmed === search && page === 1) {
								void load(1, trimmed, status);
							} else {
								setSearch(trimmed);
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
							maxLength={100}
							value={input}
							placeholder={
								resource === "users"
									? "Tìm tên hoặc email"
									: "Tìm trong từ điển"
							}
							aria-label={
								resource === "users"
									? "Tìm tên hoặc email"
									: "Tìm trong từ điển"
							}
							data-testid="admin-resource-search"
							onChange={(event) => setInput(event.currentTarget.value)}
						/>
						<button
							type="submit"
							className="qt-search-btn"
							disabled={mutating}
							aria-label="Tìm kiếm"
							title="Tìm kiếm"
							data-testid="admin-resource-search-submit"
						>
							<ArrowRight size={18} aria-hidden="true" />
						</button>
					</form>
				</search>
			)}

			{filters.length > 0 && (
				<AdminSelectField
					label="Trạng thái"
					value={status}
					disabled={mutating}
					testId="admin-resource-status-filter"
					options={[
						{ value: "", label: "Tất cả" },
						...filters.map((val) => ({
							value: val,
							label: adminStatusLabels[val] ?? val,
						})),
					]}
					onChange={(val) => {
						setStatus(val);
						setPage(1);
					}}
				/>
			)}

			{(loading || mutating) && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label="Đang tải dữ liệu quản trị"
						data-testid="admin-resource-loading"
					/>
				</div>
			)}

			{loading && !data && <ListSkeleton variant="rows" count={5} />}

			{error && (
				<div className="qt-error-card" data-testid="admin-resource-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{error}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-text"
						onClick={() => void load(page, search, status)}
					>
						Thử lại
					</button>
				</div>
			)}

			{!loading && !error && data && data.items.length === 0 && (
				<div
					className="qt-empty-box"
					role="status"
					data-testid="admin-resource-empty"
				>
					{renderEmptyIcon(resource)}
					<h3>
						{hasActiveFilters
							? "Không tìm thấy kết quả"
							: "Chưa có dữ liệu."}
					</h3>
					<p>
						{hasActiveFilters
							? "Thử đổi từ khóa hoặc trạng thái đã chọn."
							: "Các mục sẽ xuất hiện ở đây khi được tạo."}
					</p>
					{hasActiveFilters && (
						<button
							type="button"
							className="qt-btn qt-btn-outline mt-2"
							data-testid="admin-resource-clear-filter"
							onClick={() => {
								setInput("");
								setSearch("");
								setStatus("");
								setPage(1);
							}}
						>
							<FilterX size={16} aria-hidden="true" />
							<span>Xóa bộ lọc</span>
						</button>
					)}
				</div>
			)}

			{data && data.items.length > 0 && (
				<>
					<div className="qt-table-head" aria-hidden="true">
						<span>Tên / nội dung</span>
						<span>Thông tin &amp; trạng thái</span>
					</div>

					<section
						className="qt-resource-list"
						aria-label={`Danh sách ${pageTitle}`}
						data-testid="admin-resource-items"
					>
						{data.items.map((record) => {
							const id = recordId(record._id);
							const title = formatAdminRecordTitle(resource, record);
							const subtitle = formatAdminRecordSubtitle(
								resource,
								record,
								roles,
							);
							const showActions =
								auth && canShowAdminRowActions(resource, record, auth);
							const showResetPwd =
								resource === "users" &&
								auth &&
								canResetAdminUserPassword(record, auth);
							const showEdit = resource !== "sessions";
							const showDelete =
								auth && canDeleteAdminRecord(resource, record, auth);

							return (
								<article
									key={id || title}
									className={
										resource === "roles"
											? "qt-resource-card qt-resource-card-clickable"
											: "qt-resource-card"
									}
									data-testid={`admin-item-${id}`}
									onClick={
										resource === "roles"
											? () => setRolePreviewRecord(record)
											: undefined
									}
									onKeyDown={
										resource === "roles"
											? (event) => {
													if (event.key === "Enter" || event.key === " ") {
														event.preventDefault();
														setRolePreviewRecord(record);
													}
												}
											: undefined
									}
									tabIndex={resource === "roles" ? 0 : undefined}
								>
									<div className="qt-resource-main">
										<p className="qt-resource-title">{title}</p>
										<p className="qt-resource-subtitle">{subtitle}</p>
									</div>

									{showActions && (
										// biome-ignore lint/a11y/useKeyWithClickEvents: Menu trigger handles keyboard events directly; stopPropagation prevents parent role card click.
										// biome-ignore lint/a11y/noStaticElementInteractions: Wrapper isolates click propagation from role card.
										<div onClick={(e) => e.stopPropagation()}>
											<DropdownMenu>
												<DropdownMenuTrigger asChild>
													<button
														type="button"
														className="qt-icon-btn"
														disabled={mutating}
														aria-label={`Thao tác ${title}`}
														title="Thao tác"
														data-testid={`admin-actions-${id}`}
													>
														<MoreVertical size={20} aria-hidden="true" />
													</button>
												</DropdownMenuTrigger>
												<DropdownMenuContent
													align="end"
													className="min-w-[180px]"
												>
													{showResetPwd && (
														<DropdownMenuItem
															data-testid={`admin-action-password-${id}`}
															onSelect={() => setPasswordTarget(record)}
														>
															Đặt lại mật khẩu
														</DropdownMenuItem>
													)}
													{showEdit && (
														<DropdownMenuItem
															data-testid={`admin-action-edit-${id}`}
															onSelect={() => setEditingRecord(record)}
														>
															Chỉnh sửa
														</DropdownMenuItem>
													)}
													{showDelete && (
														<DropdownMenuItem
															data-testid={`admin-action-delete-${id}`}
															className="text-[var(--ui-destructive-text)] focus:text-[var(--ui-destructive-text)]"
															onSelect={() => setDeleteTarget(record)}
														>
															{resource === "sessions"
																? "Thu hồi phiên"
																: "Xóa"}
														</DropdownMenuItem>
													)}
												</DropdownMenuContent>
											</DropdownMenu>
										</div>
									)}
								</article>
							);
						})}
					</section>

					{data.pages > 1 && (
						<nav
							className="qt-pager"
							aria-label="Phân trang danh sách"
							data-testid="admin-resource-pager"
						>
							<button
								type="button"
								className="qt-icon-btn"
								aria-label="Trang trước"
								title="Trang trước"
								disabled={page <= 1 || loading || mutating}
								data-testid="admin-page-prev"
								onClick={() => setPage((p) => Math.max(1, p - 1))}
							>
								<ChevronLeft size={20} aria-hidden="true" />
							</button>
							<span className="qt-pager-info">
								{page} / {data.pages}
							</span>
							<button
								type="button"
								className="qt-icon-btn"
								aria-label="Trang sau"
								title="Trang sau"
								disabled={page >= data.pages || loading || mutating}
								data-testid="admin-page-next"
								onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
							>
								<ChevronRight size={20} aria-hidden="true" />
							</button>
						</nav>
					)}
				</>
			)}

			{rolePreviewRecord && (
				<ModalDialog
					open
					onClose={() => setRolePreviewRecord(null)}
					ariaLabel={formatAdminRecordTitle("roles", rolePreviewRecord)}
					testId="admin-role-preview-dialog"
					panelClassName="qt-dialog"
				>
					<h2>{formatAdminRecordTitle("roles", rolePreviewRecord)}</h2>
					<div className="mt-4 max-h-[60dvh] overflow-y-auto pr-1">
						<AdminPermissionPicker
							selected={
								new Set(
									Array.isArray(rolePreviewRecord.permissions)
										? (rolePreviewRecord.permissions as string[])
										: [],
								)
							}
							allowed={new Set()}
							onChange={null}
						/>
					</div>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-text"
							onClick={() => setRolePreviewRecord(null)}
						>
							Đóng
						</button>
					</div>
				</ModalDialog>
			)}

			<AdminPasswordDialog
				open={passwordTarget !== null}
				userId={passwordTarget ? recordId(passwordTarget._id) : ""}
				name={
					passwordTarget
						? String(
								passwordTarget.email ||
									passwordTarget.displayName ||
									"Tài khoản",
							)
						: ""
				}
				onClose={() => setPasswordTarget(null)}
				onResetPassword={handleResetUserPassword}
			/>

			{deleteTarget && (
				<ModalDialog
					open
					onClose={() => {
						if (!mutating) setDeleteTarget(null);
					}}
					canClose={!mutating}
					ariaLabel={
						resource === "sessions"
							? "Thu hồi phiên?"
							: `Xóa ${formatAdminRecordTitle(resource, deleteTarget)}?`
					}
					testId="admin-delete-dialog"
					panelClassName="qt-dialog"
				>
					<h2>
						{resource === "sessions"
							? "Thu hồi phiên?"
							: `Xóa ${formatAdminRecordTitle(resource, deleteTarget)}?`}
					</h2>
					<p>
						{resource === "users"
							? "Tài khoản sẽ bị vô hiệu hóa và các phiên đăng nhập bị thu hồi."
							: resource === "sessions"
								? "Thiết bị sẽ phải đăng nhập lại."
								: "Thao tác này sẽ xóa dữ liệu đã chọn."}
					</p>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-text"
							disabled={mutating}
							onClick={() => setDeleteTarget(null)}
						>
							Hủy
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={mutating}
							data-testid="admin-delete-confirm"
							onClick={() => void handleDeleteConfirm()}
						>
							{resource === "sessions" ? "Thu hồi" : "Xóa"}
						</button>
					</div>
				</ModalDialog>
			)}
		</div>
	);
}

export function AdminResourceEditor({
	resource,
	record,
	auth,
	saveEndpoint,
	backLabel = "Quay lại danh sách",
	confirmOnSave = false,
	onCancel,
	onSaved,
}: {
	resource: Exclude<AdminResourceType, "sessions">;
	record: AdminRecord | null;
	auth: AdminAuth;
	saveEndpoint?: `/api/v1/${string}`;
	backLabel?: string;
	confirmOnSave?: boolean;
	onCancel: () => void;
	onSaved: () => Promise<void>;
}) {
	const { request } = useAppAccount();
	const editing = record !== null;
	const existing = record ?? {};
	const ownAccount =
		resource === "users" && editing && recordId(existing._id) === auth.id;
	const isGuest = existing.isGuest === true;

	const [fields, setFields] = useState<AdminEditorFields>(() => ({
		name: String(existing.name ?? ""),
		key: String(existing.key ?? ""),
		description: String(existing.description ?? ""),
		email: String(existing.email ?? ""),
		displayName: String(existing.displayName ?? ""),
		password: "",
		word: String(existing.word ?? ""),
		definition: String(existing.definition ?? ""),
		videoUrl: String(existing.videoUrl ?? ""),
		thumbnailUrl: String(existing.thumbnailUrl ?? ""),
		usageExample: String(existing.usageExample ?? ""),
		tags: Array.isArray(existing.tags)
			? (existing.tags as string[]).join(", ")
			: "",
		slug: String(existing.slug ?? ""),
		sortOrder: String(existing.sortOrder ?? 0),
		status: String(
			existing.status ?? (resource === "dictionary" ? "DRAFT" : "ACTIVE"),
		),
		difficulty: String(existing.difficulty ?? "BEGINNER"),
		role: recordId(existing.customRoleId)
			? recordId(existing.customRoleId)
			: String(existing.role ?? "USER"),
		category: recordId(existing.categoryId),
		permissions: Array.isArray(existing.permissions)
			? (existing.permissions as string[])
			: [],
	}));

	const [options, setOptions] = useState<AdminRecord[]>([]);
	const [optionsReady, setOptionsReady] = useState(
		resource !== "users" && resource !== "dictionary",
	);
	const [loadingOptions, setLoadingOptions] = useState(
		resource === "users" || resource === "dictionary",
	);
	const [saving, setSaving] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
	const [pendingConfirm, setPendingConfirm] = useState<{
		targetId: string | null;
		body: AdminRecord;
	} | null>(null);
	const formIdPrefix = useId();

	const loadOptions = useCallback(async () => {
		if (resource !== "users" && resource !== "dictionary") return;
		setLoadingOptions(true);
		setOptionsReady(false);
		setError(null);
		try {
			const endpoint =
				resource === "users"
					? "/api/v1/admin/users/role-options"
					: "/api/v1/categories";
			const list = await request(endpoint, (raw) => decodeAdminRecordList(raw));
			const nextOptions = [...list];
			const currentId =
				resource === "users"
					? recordId(existing.customRoleId) || String(existing.role ?? "USER")
					: recordId(existing.categoryId);

			if (
				currentId &&
				!nextOptions.some((opt) => recordId(opt._id) === currentId)
			) {
				const catObj =
					typeof existing.categoryId === "object" &&
					existing.categoryId !== null
						? (existing.categoryId as Record<string, unknown>)
						: null;
				nextOptions.push({
					_id: currentId,
					name:
						resource === "users"
							? "Role hiện tại"
							: typeof catObj?.name === "string"
								? catObj.name
								: "Danh mục hiện tại",
				});
			}
			setOptions(nextOptions);
			setOptionsReady(true);
			if (
				resource === "dictionary" &&
				!currentId &&
				nextOptions.length > 0
			) {
				setFields((prev) => ({
					...prev,
					category: prev.category || recordId(nextOptions[0]._id),
				}));
			}
		} catch (err) {
			setError(
				mapAdminApiError(
					err,
					"Không thể kết nối máy chủ. Hãy thử lại.",
					"load",
				),
			);
		} finally {
			setLoadingOptions(false);
		}
	}, [request, resource, existing.customRoleId, existing.role, existing.categoryId]);

	useEffect(() => {
		if (resource === "users" || resource === "dictionary") {
			void loadOptions();
		}
	}, [resource, loadOptions]);

	function updateField<K extends keyof AdminEditorFields>(
		key: K,
		value: AdminEditorFields[K],
	) {
		setFields((prev) => ({ ...prev, [key]: value }));
		if (fieldErrors[key]) {
			setFieldErrors((prev) => {
				const next = { ...prev };
				delete next[key];
				return next;
			});
		}
	}

	async function submitPayload(targetId: string | null, body: AdminRecord) {
		setSaving(true);
		setError(null);
		try {
			const url: `/api/v1/${string}` =
				saveEndpoint ??
				(targetId
					? `/api/v1/admin/${resource}/${targetId}`
					: `/api/v1/admin/${resource}`);
			await request(
				url,
				(raw) => (raw && typeof raw === "object" ? raw : {}),
				{
					method: targetId ? "PATCH" : "POST",
					body,
				},
			);
			setPendingConfirm(null);
			updateField("password", "");
			await onSaved();
		} catch (err) {
			setPendingConfirm(null);
			setError(
				mapAdminApiError(
					err,
					"Không thể lưu dữ liệu. Vui lòng kiểm tra và thử lại.",
					"save",
				),
			);
		} finally {
			setSaving(false);
		}
	}

	async function handleSave(event: React.FormEvent) {
		event.preventDefault();
		if (saving || !optionsReady || !auth.can(`${resource}:write`)) return;
		const validated = validateAdminEditorForm(resource, fields, {
			editing,
			isGuest,
			ownAccount,
		});
		if (Object.keys(validated.errors).length > 0 || !validated.body) {
			setFieldErrors(validated.errors);
			return;
		}
		const body: AdminRecord = { ...validated.body };
		if (resource === "users") {
			const oldRole = recordId(existing.customRoleId)
				? recordId(existing.customRoleId)
				: String(existing.role ?? "");
			if (!ownAccount && (!editing || fields.role !== oldRole)) {
				if (["USER", "STAFF", "ADMIN"].includes(fields.role)) {
					body.role = fields.role;
				} else {
					body.customRoleId = fields.role;
				}
			}
		}
		const targetId = editing ? recordId(existing._id) : null;
		if (editing && (!targetId || !isValidHex24(targetId))) {
			setError("Mã bản ghi không hợp lệ.");
			return;
		}
		const riskyUserChange =
			resource === "users" &&
			editing &&
			(body.status === "SUSPENDED" ||
				body.status === "DELETED" ||
				body.role !== undefined ||
				body.customRoleId !== undefined);
		if (confirmOnSave || riskyUserChange) {
			setPendingConfirm({ targetId, body });
			return;
		}
		await submitPayload(targetId, body);
	}

	function renderField(
		key: keyof AdminEditorFields,
		label: string,
		{
			max = 500,
			lines = 1,
			type = "text",
			password = false,
			hint,
		}: {
			max?: number;
			lines?: number;
			type?: "text" | "email" | "url" | "number";
			password?: boolean;
			hint?: string;
		} = {},
	) {
		const id = `${formIdPrefix}-${key}`;
		const val = String(fields[key] ?? "");
		const err = fieldErrors[key];

		return (
			<div className="qt-field">
				<label htmlFor={id} className="qt-field-label">
					{label}
				</label>
				{lines > 1 ? (
					<textarea
						id={id}
						className="qt-field-textarea"
						rows={lines}
						maxLength={max}
						placeholder={hint}
						disabled={saving}
						value={val}
						data-testid={`admin-field-${key}`}
						onChange={(e) => updateField(key, e.currentTarget.value)}
					/>
				) : (
					<div className="qt-field-box">
						<input
							id={id}
							type={password ? (showPassword ? "text" : "password") : type}
							className="qt-field-input"
							maxLength={max}
							placeholder={hint}
							disabled={saving}
							value={val}
							data-testid={`admin-field-${key}`}
							onChange={(e) => updateField(key, e.currentTarget.value)}
						/>
						{password && (
							<button
								type="button"
								className="qt-icon-btn"
								disabled={saving}
								aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
								title={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
								onClick={() => setShowPassword((p) => !p)}
							>
								{showPassword ? (
									<EyeOff size={18} aria-hidden="true" />
								) : (
									<Eye size={18} aria-hidden="true" />
								)}
							</button>
						)}
					</div>
				)}
				{err && (
					<span
						className="qt-field-error"
						role="alert"
						data-testid={`admin-error-${key}`}
					>
						{err}
					</span>
				)}
			</div>
		);
	}

	const title = `${editing ? "Chỉnh sửa" : "Thêm"} ${adminResourceMeta[resource].title.toLowerCase()}`;
	const canSave = !saving && optionsReady && auth.can(`${resource}:write`);
	const splitLayout = resource === "users" || resource === "categories";

	return (
		<div className="qt-page qt-editor-page" data-testid={`admin-editor-${resource}`}>
			<AppHeaderContent title={title} />

			<div className="qt-toolbar">
				<button
					type="button"
					className="qt-btn qt-btn-outline"
					disabled={saving}
					data-testid="admin-editor-back"
					onClick={onCancel}
				>
					<ChevronLeft size={18} aria-hidden="true" />
					<span>{backLabel}</span>
				</button>
			</div>

			{loadingOptions && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label="Đang tải lựa chọn"
					/>
				</div>
			)}

			{error && (
				<div className="qt-error-card" data-testid="admin-editor-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{error}</span>
					</div>
					{!optionsReady && (
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={loadingOptions}
							onClick={() => void loadOptions()}
						>
							Tải lại lựa chọn
						</button>
					)}
				</div>
			)}

			<form onSubmit={(e) => void handleSave(e)} noValidate>
				{resource === "roles" && (
					<div className="qt-editor-grid">
						<AdminSection
							title="Thông tin vai trò"
							icon={<ShieldCheck size={20} aria-hidden="true" />}
						>
							{renderField("name", "Tên role", { max: 50 })}
							{renderField("key", "Mã role", {
								max: 40,
								hint: "VD: CONTENT_EDITOR",
							})}
							{renderField("description", "Mô tả", { lines: 3, max: 500 })}
						</AdminSection>

						<AdminPermissionPicker
							selected={new Set(fields.permissions)}
							allowed={
								new Set(
									Object.keys(adminPermissionLabels).filter((p) =>
										auth.can(p),
									),
								)
							}
							onChange={
								saving
									? null
									: (next) => updateField("permissions", [...next])
							}
						/>
					</div>
				)}

				{resource === "users" && (
					<div
						className={
							splitLayout
								? "qt-editor-grid qt-editor-grid-split"
								: "qt-editor-grid"
						}
					>
						<div className="qt-editor-col">
							<AdminSection
								title="Thông tin tài khoản"
								icon={<User size={20} aria-hidden="true" />}
							>
								{renderField("displayName", "Tên hiển thị", { max: 50 })}
								{!isGuest &&
									renderField("email", "Email", { max: 254, type: "email" })}
							</AdminSection>
						</div>

						<div className="qt-editor-col">
							{!editing && (
								<AdminSection
									title="Mật khẩu"
									description="Dùng 8–128 ký tự, gồm chữ cái và số."
									icon={<Lock size={20} aria-hidden="true" />}
								>
									{renderField("password", "Mật khẩu ban đầu", {
										max: 128,
										password: true,
									})}
								</AdminSection>
							)}

							<AdminSection
								title="Vai trò và trạng thái"
								icon={<UserCog size={20} aria-hidden="true" />}
							>
								<AdminSelectField
									label="Role"
									value={fields.role}
									disabled={saving || !optionsReady || ownAccount || isGuest}
									error={fieldErrors.role}
									testId="admin-field-role"
									options={options.map((opt) => ({
										value: recordId(opt._id),
										label: String(opt.name ?? recordId(opt._id)),
									}))}
									onChange={(val) => updateField("role", val)}
								/>

								{editing && (
									<AdminSelectField
										label="Trạng thái"
										value={fields.status}
										disabled={saving || ownAccount}
										testId="admin-field-status"
										options={["ACTIVE", "SUSPENDED", "DELETED"].map((st) => ({
											value: st,
											label: adminStatusLabels[st] ?? st,
										}))}
										onChange={(val) => updateField("status", val)}
									/>
								)}

								{ownAccount && (
									<p className="m-0 text-sm text-muted-foreground">
										Tài khoản đang dùng giữ nguyên role và trạng thái.
									</p>
								)}
							</AdminSection>
						</div>
					</div>
				)}

				{resource === "dictionary" && (
					<div className="qt-editor-grid">
						<AdminSection
							title="Nội dung ký hiệu"
							icon={<BookOpen size={20} aria-hidden="true" />}
						>
							{renderField("word", "Từ / cụm từ", { max: 200 })}
							{renderField("definition", "Định nghĩa", {
								lines: 4,
								max: 2000,
							})}
						</AdminSection>

						<AdminSection
							title="Ảnh và video"
							icon={<Image size={20} aria-hidden="true" />}
						>
							{renderField("videoUrl", "URL video ký hiệu", {
								max: 2000,
								type: "url",
							})}
							{renderField("thumbnailUrl", "URL ảnh minh họa", {
								max: 2000,
								type: "url",
								hint: "Không bắt buộc",
							})}
						</AdminSection>

						<AdminSection
							title="Phân loại và hiển thị"
							icon={<Shapes size={20} aria-hidden="true" />}
						>
							{optionsReady && options.length === 0 && (
								<p className="m-0 text-sm text-muted-foreground">
									Hãy tạo danh mục đang hoạt động trước khi thêm mục từ.
								</p>
							)}
							<AdminSelectField
								label="Danh mục"
								value={fields.category}
								searchable
								disabled={saving || !optionsReady}
								error={fieldErrors.category}
								testId="admin-field-category"
								options={options.map((opt) => ({
									value: recordId(opt._id),
									label: String(opt.name ?? recordId(opt._id)),
								}))}
								onChange={(val) => updateField("category", val)}
							/>
							<AdminSelectField
								label="Độ khó"
								value={fields.difficulty}
								disabled={saving}
								testId="admin-field-difficulty"
								options={["BEGINNER", "INTERMEDIATE", "ADVANCED"].map((d) => ({
									value: d,
									label: adminStatusLabels[d] ?? d,
								}))}
								onChange={(val) => updateField("difficulty", val)}
							/>
							<AdminSelectField
								label="Trạng thái"
								value={fields.status}
								disabled={saving}
								testId="admin-field-status"
								options={[
									"DRAFT",
									...(auth.can("content:publish") ? ["PUBLISHED"] : []),
									"ARCHIVED",
								].map((st) => ({
									value: st,
									label: adminStatusLabels[st] ?? st,
								}))}
								onChange={(val) => updateField("status", val)}
							/>
							<p className="m-0 text-sm text-muted-foreground">
								Bản nháp chưa xuất hiện trong từ điển công khai.
							</p>
						</AdminSection>

						<AdminSection
							title="Thông tin bổ sung"
							icon={<AlignLeft size={20} aria-hidden="true" />}
						>
							{renderField("tags", "Từ khóa", {
								max: 1000,
								hint: "Cách nhau bằng dấu phẩy",
							})}
							{renderField("usageExample", "Ví dụ sử dụng", {
								lines: 3,
								max: 1000,
							})}
						</AdminSection>
					</div>
				)}

				{resource === "categories" && (
					<div
						className={
							splitLayout
								? "qt-editor-grid qt-editor-grid-split"
								: "qt-editor-grid"
						}
					>
						<div className="qt-editor-col">
							<AdminSection
								title="Thông tin danh mục"
								icon={<Folder size={20} aria-hidden="true" />}
							>
								{renderField("name", "Tên danh mục", { max: 50 })}
								{renderField("slug", "Slug", {
									max: 80,
									hint: "VD: giao-tiep",
								})}
								{renderField("description", "Mô tả", { lines: 3, max: 500 })}
							</AdminSection>
						</div>

						<div className="qt-editor-col">
							<AdminSection
								title="Sắp xếp và hiển thị"
								icon={<ArrowDownWideNarrow size={20} aria-hidden="true" />}
							>
								{renderField("sortOrder", "Thứ tự hiển thị", {
									max: 5,
									type: "number",
								})}
								<AdminSelectField
									label="Trạng thái"
									value={fields.status}
									disabled={saving}
									testId="admin-field-status"
									options={["ACTIVE", "ARCHIVED"].map((st) => ({
										value: st,
										label: adminStatusLabels[st] ?? st,
									}))}
									onChange={(val) => updateField("status", val)}
								/>
							</AdminSection>
						</div>
					</div>
				)}

				<div className="qt-editor-actions">
					<button
						type="button"
						className="qt-btn qt-btn-text"
						disabled={saving}
						onClick={onCancel}
					>
						Hủy
					</button>
					<button
						type="submit"
						className="qt-btn qt-btn-primary qt-btn-add"
						disabled={!canSave}
						data-testid="admin-editor-submit"
					>
						<Save size={18} aria-hidden="true" />
						<span>
							{saving
								? "Đang lưu..."
								: editing
									? "Lưu thay đổi"
									: "Tạo mới"}
						</span>
					</button>
				</div>
			</form>

			{pendingConfirm && (
				<ModalDialog
					open
					onClose={() => {
						if (!saving) setPendingConfirm(null);
					}}
					canClose={!saving}
					ariaLabel="Xác nhận lưu thay đổi?"
					testId="admin-editor-confirm-dialog"
					panelClassName="qt-dialog"
				>
					<h2>Xác nhận lưu thay đổi?</h2>
					<p>{resource === "users" ? "Thay đổi vai trò hoặc trạng thái tài khoản có hiệu lực ngay và có thể ảnh hưởng quyền truy cập của người dùng." : "Các chỉnh sửa sẽ được cập nhật vào mục từ điển."}</p>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-text"
							disabled={saving}
							onClick={() => setPendingConfirm(null)}
						>
							Hủy
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={saving}
							data-testid="admin-editor-confirm-save"
							onClick={() =>
								void submitPayload(pendingConfirm.targetId, pendingConfirm.body)
							}
						>
							{saving ? "Đang lưu..." : "Xác nhận lưu"}
						</button>
					</div>
				</ModalDialog>
			)}
		</div>
	);
}
