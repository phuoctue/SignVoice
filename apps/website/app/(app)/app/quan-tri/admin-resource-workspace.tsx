"use client";
import {EnglishMeaningFields} from "../../../../components/english-meaning-fields";
import {decodeMeaningEn} from "@signvoice/api-client/dictionary-meaning";

import {
	AlignLeft,
	ArrowDownWideNarrow,
	ArrowRight,
	BookOpen,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	Edit3,
	Eye,
	EyeOff,
	FileSpreadsheet,
	FilterX,
	Folder,
	FolderTree,
	Image,
	KeyRound,
	Laptop,
	Lock,
	LogOut,
	MonitorSmartphone,
	Plus,
	PlusCircle,
	RefreshCw,
	Save,
	Shapes,
	ShieldCheck,
	Trash2,
	User,
	UserCog,
	Users,
	Video,
} from "lucide-react";
import dynamic from "next/dynamic";
import { AppLink } from "../../../../components/app-link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useAppAccount } from "../../../../components/app-session-guard";
import { useDesktopLayout } from "../../../../components/app-shell";
import { ListSkeleton } from "../../../../components/ui-app/list-skeleton";
import { MaterialIcon } from "../../../../components/ui-app/material-icon";
import { notify } from "../../../../lib/notify";
import {
	AdminAccessDenied,
	AdminBadge,
	AdminPasswordDialog,
	AdminPermissionPicker,
	AdminSection,
	AdminSelectField,
	ModalDialog,
} from "./admin-ui";
import {
	DICTIONARY_DIFFICULTIES,
	dictionaryStatusesFor,
	resolveMediaUrlForApi,
} from "./dictionary-import-data";
import {
	type AdminAuth,
	type AdminEditorFields,
	type AdminPageData,
	adminPermissionLabels,
	type AdminRecord,
	adminResourceMeta,
	type AdminResourceType,
	adminStatusLabels,
	adminStatusTone,
	buildAdminListUrl,
	canDeleteAdminRecord,
	canResetAdminUserPassword,
	canShowAdminRowActions,
	decodeAdminAuth,
	decodeAdminPageData,
	decodeAdminRecordList,
	formatAdminRecordTitle,
	mapAdminApiError,
	recordId,
	resolveAdminUserRoleLabel,
	validateAdminEditorForm,
	validateAdminField,
} from "./quan-tri-data";
import "./quan-tri.css";

const DictionaryImportModal = dynamic(
	() =>
		import("./dictionary-import-modal").then(
			(mod) => mod.DictionaryImportModal,
		),
	{ ssr: false },
);

function getSafePreviewMediaUrl(raw: string): string | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	if (/^\/sign-media\/(?!.*(?:\.\.|%2e|%2f|%5c))[^\s"'<>\\]+$/i.test(trimmed)) {
		return trimmed;
	}
	try {
		const parsed = new URL(trimmed);
		if (
			(parsed.protocol === "https:" || parsed.protocol === "http:") &&
			parsed.hostname.length > 0 &&
			!/[\s"'<>\\]/.test(trimmed)
		) {
			return trimmed;
		}
	} catch {
		return null;
	}
	return null;
}

function isValidHex24(value: string): boolean {
	return /^[a-fA-F0-9]{24}$/.test(value);
}

function renderEmptyIcon(resource: AdminResourceType) {
	switch (resource) {
		case "users":
			return <Users size={48} className="qt-empty-icon" aria-hidden="true" />;
		case "roles":
			return (
				<ShieldCheck size={48} className="qt-empty-icon" aria-hidden="true" />
			);
		case "dictionary":
			return (
				<BookOpen size={48} className="qt-empty-icon" aria-hidden="true" />
			);
		case "categories":
			return <Shapes size={48} className="qt-empty-icon" aria-hidden="true" />;
		case "sessions":
			return (
				<MonitorSmartphone
					size={48}
					className="qt-empty-icon"
					aria-hidden="true"
				/>
			);
	}
}

function getResourceHeading(
	resource: AdminResourceType,
	review: boolean,
): { title: string; addLabel: string } {
	if (review) return { title: "Duyệt nội dung", addLabel: "Thêm mới" };
	switch (resource) {
		case "users":
			return { title: "Quản lý tài khoản", addLabel: "Tạo tài khoản" };
		case "roles":
			return { title: "Vai trò & Phân quyền", addLabel: "Tạo vai trò" };
		case "dictionary":
			return { title: "Quản lý từ điển", addLabel: "Thêm mục từ" };
		case "categories":
			return { title: "Quản lý danh mục", addLabel: "Thêm danh mục" };
		case "sessions":
			return { title: "Phiên đăng nhập", addLabel: "" };
	}
}

export function AdminResourceWorkspace({
	resource,
	review = false,
	initialStatus,
}: {
	resource: AdminResourceType;
	review?: boolean;
	initialStatus?: string;
}) {
	const { request } = useAppAccount();
	const desktop = useDesktopLayout();
	const defaultStatus = initialStatus ?? (review ? "DRAFT" : "");
	const [auth, setAuth] = useState<AdminAuth | null>(null);
	const [data, setData] = useState<AdminPageData | null>(null);
	const [roles, setRoles] = useState<AdminRecord[]>([]);
	const [input, setInput] = useState("");
	const [search, setSearch] = useState("");
	const [status, setStatus] = useState<string>(defaultStatus);
  const [roleFilter, setRoleFilter] = useState("");
	const [page, setPage] = useState(1);
	const [loading, setLoading] = useState(true);
	const [mutating, setMutating] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [editingRecord, setEditingRecord] = useState<
		AdminRecord | null | undefined
	>(undefined);
	const [openRoleId, setOpenRoleId] = useState<string>();
	const [passwordTarget, setPasswordTarget] = useState<AdminRecord | null>(
		null,
	);
	const [deleteTarget, setDeleteTarget] = useState<AdminRecord | null>(null);
	const [importModalOpen, setImportModalOpen] = useState(false);

	const abortRef = useRef<AbortController | null>(null);
	const versionRef = useRef(0);
	const editorSavedAnyRef = useRef(false);
	const meta = adminResourceMeta[resource];
	const heading = getResourceHeading(resource, review);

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
			targetStatus = defaultStatus,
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
          role: roleFilter,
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
		[request, isAuthorized, resource, defaultStatus, roleFilter],
	);

	useEffect(() => {
		void load(page, search, status);
		return () => {
			abortRef.current?.abort();
		};
	}, [load, page, search, status]);
  useEffect(() => {
    if (resource !== "dictionary" && resource !== "users") return;
    const timer = setTimeout(() => {setSearch(input.trim()); setPage(1);}, 300);
    return () => clearTimeout(timer);
  }, [input, resource]);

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
			<AdminAccessDenied
				testId="admin-resource-unauthorized"
				routeLabel={heading.title}
				canBackOverview={auth.isStaff}
			/>
		);
	}

	if (editingRecord !== undefined && resource !== "sessions" && auth) {
		return (
			<AdminResourceEditor
				resource={resource}
				record={editingRecord}
				auth={auth}
				onCancel={() => {
					const shouldReload = editorSavedAnyRef.current;
					editorSavedAnyRef.current = false;
					setEditingRecord(undefined);
					if (shouldReload) {
						setPage(1);
						void load(1, search, status);
					}
				}}
				onSavedAndContinue={() => {
					editorSavedAnyRef.current = true;
				}}
				onSaved={async () => {
					editorSavedAnyRef.current = false;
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
	const hasSearch = resource === "users" || resource === "dictionary" || resource === "sessions";
	const hasActiveFilters = Boolean(status || search.trim());
	const unitLabel = resource === "sessions" ? "phiên" : "mục";

	function renderRowActions(record: AdminRecord, id: string, title: string) {
		if (!auth || !canShowAdminRowActions(resource, record, auth)) return null;
		const showResetPwd =
			resource === "users" && canResetAdminUserPassword(record, auth);
		const showEdit = resource !== "sessions";
		const showDelete = canDeleteAdminRecord(resource, record, auth);

		return (
			<div className="qt-row-actions" data-testid={`admin-actions-${id}`}>
				{showEdit && (
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						disabled={mutating}
						aria-label={`Sửa ${title}`}
						data-testid={`admin-action-edit-${id}`}
						onClick={() => setEditingRecord(record)}
					>
						<Edit3 size={14} aria-hidden="true" />
						<span>Sửa</span>
					</button>
				)}
				{showResetPwd && (
					<button
						type="button"
						className="qt-btn qt-btn-soft qt-btn-sm"
						disabled={mutating}
						aria-label={`Đặt lại mật khẩu ${title}`}
						data-testid={`admin-action-password-${id}`}
						onClick={() => setPasswordTarget(record)}
					>
						<KeyRound size={14} aria-hidden="true" />
						<span>Đặt lại mật khẩu</span>
					</button>
				)}
				{showDelete && (
					<button
						type="button"
						className="qt-btn qt-btn-danger-soft qt-btn-sm"
						disabled={mutating}
						aria-label={`${resource === "sessions" ? "Thu hồi phiên" : "Xóa"} ${title}`}
						data-testid={`admin-action-delete-${id}`}
						onClick={() => setDeleteTarget(record)}
					>
						{resource === "sessions" ? (
							<LogOut size={14} aria-hidden="true" />
						) : (
							<Trash2 size={14} aria-hidden="true" />
						)}
						<span>{resource === "sessions" ? "Thu hồi phiên" : "Xóa"}</span>
					</button>
				)}
			</div>
		);
	}

	function renderRoleDetail(role: AdminRecord) {
		const id = recordId(role._id);
		const title = formatAdminRecordTitle("roles", role);
		return (
			<section
				id="qt-role-detail"
				className="qt-section-card"
				aria-label={title}
				data-testid="admin-role-detail"
			>
				<div className="qt-panel-head">
					<h2>{title}</h2>
					{renderRowActions(role, id, title)}
				</div>
				<AdminPermissionPicker
					selected={
						new Set(
							Array.isArray(role.permissions)
								? (role.permissions as string[])
								: [],
						)
					}
					allowed={new Set()}
					onChange={null}
				/>
			</section>
		);
	}

	function renderItems() {
		if (!data || data.items.length === 0) return null;

		if (resource === "users") {
			if (desktop) {
				return (
					<div className="qt-table-card" data-testid="admin-resource-items">
						<div className="qt-table-scroll">
							<table className="qt-table" aria-label="Danh sách tài khoản">
								<thead>
									<tr>
										<th>Tên</th>
										<th>Email</th>
										<th>Vai trò</th>
										<th>Trạng thái</th>
										<th className="qt-col-right">Thao tác</th>
									</tr>
								</thead>
								<tbody>
									{data.items.map((row) => {
										const id = recordId(row._id);
										const title = formatAdminRecordTitle("users", row);
										const emailText =
											typeof row.email === "string" && row.email.trim()
												? row.email.trim()
												: "Tài khoản dùng thử";
										const roleLabel = resolveAdminUserRoleLabel(row, roles);
										const statusRaw =
											typeof row.status === "string" ? row.status : "";
										const statusText =
											adminStatusLabels[statusRaw] ?? statusRaw;
										const roleRaw =
											typeof row.role === "string" ? row.role : "USER";
										return (
											<tr key={id || title} data-testid={`admin-item-${id}`}>
												<td>
													<div className="qt-cell-name">{title}</div>
												</td>
												<td>
													<span className="qt-cell-muted">{emailText}</span>
												</td>
												<td>
													<AdminBadge
														variant={
															roleRaw === "ADMIN"
																? "blue"
																: roleRaw === "STAFF"
																	? "teal"
																	: "neutral"
														}
													>
														{roleLabel}
													</AdminBadge>
												</td>
												<td>
													<AdminBadge variant={adminStatusTone(statusRaw)}>
														{statusText}
													</AdminBadge>
												</td>
												<td className="qt-col-right">
													{renderRowActions(row, id, title)}
												</td>
											</tr>
										);
									})}
								</tbody>
							</table>
						</div>
					</div>
				);
			}

			return (
				<section
					className="qt-resource-list"
					aria-label="Danh sách tài khoản"
					data-testid="admin-resource-items"
				>
					{data.items.map((row) => {
						const id = recordId(row._id);
						const title = formatAdminRecordTitle("users", row);
						const emailText =
							typeof row.email === "string" && row.email.trim()
								? row.email.trim()
								: "Tài khoản dùng thử";
						const roleLabel = resolveAdminUserRoleLabel(row, roles);
						const statusRaw = typeof row.status === "string" ? row.status : "";
						const statusText = adminStatusLabels[statusRaw] ?? statusRaw;
						const roleRaw = typeof row.role === "string" ? row.role : "USER";
						return (
							<article
								key={id || title}
								className="qt-resource-card"
								data-testid={`admin-item-${id}`}
							>
								<div className="qt-resource-body">
									<div className="qt-resource-title-row">
										<p className="qt-resource-title">{title}</p>
										<AdminBadge variant={adminStatusTone(statusRaw)}>
											{statusText}
										</AdminBadge>
									</div>
									<p className="qt-resource-meta">{emailText}</p>
									<div>
										<AdminBadge
											variant={
												roleRaw === "ADMIN"
													? "blue"
													: roleRaw === "STAFF"
														? "teal"
														: "neutral"
											}
										>
											{roleLabel}
										</AdminBadge>
									</div>
								</div>
								{renderRowActions(row, id, title)}
							</article>
						);
					})}
				</section>
			);
		}

		if (resource === "dictionary") {
			return (
				<section
					className="qt-card-grid-2"
					aria-label="Danh sách mục từ điển"
					data-testid="admin-resource-items"
				>
					{data.items.map((row) => {
						const id = recordId(row._id);
						const title = formatAdminRecordTitle("dictionary", row);
						const statusRaw = typeof row.status === "string" ? row.status : "";
						const statusText = adminStatusLabels[statusRaw] ?? statusRaw;
						const cat =
							row.categoryId &&
							typeof row.categoryId === "object" &&
							!Array.isArray(row.categoryId)
								? (row.categoryId as Record<string, unknown>)
								: null;
						const catName =
							typeof cat?.name === "string" && cat.name.trim()
								? cat.name.trim()
								: "Từ điển";
						const def =
							typeof row.definition === "string" ? row.definition.trim() : "";
						const hasVideo =
							typeof row.videoUrl === "string" &&
							row.videoUrl.trim().length > 0;
						return (
							<article
								key={id || title}
								className="qt-resource-card"
								data-testid={`admin-item-${id}`}
							>
								<div className="qt-resource-body">
									<div className="qt-resource-title-row">
										<p className="qt-resource-title">{title}</p>
										<AdminBadge variant={adminStatusTone(statusRaw)}>
											{statusText}
										</AdminBadge>
									</div>
									<p className="qt-resource-meta">
										{catName} • {hasVideo ? "Có video" : "Chưa có video"}
									</p>
									{def && <p className="qt-resource-desc">{def}</p>}
                  <AppLink href={`/app/quan-tri/noi-dung/${id}`} className="qt-btn qt-btn-outline qt-btn-sm">Xem chi tiết & kiểm duyệt</AppLink>
								</div>
								{renderRowActions(row, id, title)}
							</article>
						);
					})}
				</section>
			);
		}

		if (resource === "categories") {
			return (
				<section
					className="qt-divided-card"
					aria-label="Danh sách danh mục"
					data-testid="admin-resource-items"
				>
					{data.items.map((row) => {
						const id = recordId(row._id);
						const title = formatAdminRecordTitle("categories", row);
						const slug = typeof row.slug === "string" ? row.slug : "";
						const wordCount =
							typeof row.wordCount === "number" && Number.isFinite(row.wordCount)
								? Math.trunc(row.wordCount)
								: 0;
						const statusRaw = typeof row.status === "string" ? row.status : "";
						const statusText = adminStatusLabels[statusRaw] ?? statusRaw;
						return (
							<article
								key={id || title}
								className="qt-divided-row"
								data-testid={`admin-item-${id}`}
							>
								<div className="flex min-w-0 flex-1 items-center gap-3.5">
									<span
										className="qt-resource-leading qt-resource-leading-teal"
										aria-hidden="true"
									>
										<FolderTree size={19} />
									</span>
									<div className="qt-resource-body">
										<div className="qt-resource-title-row">
											<p className="qt-resource-title">{title}</p>
											<AdminBadge variant={adminStatusTone(statusRaw)}>
												{statusText}
											</AdminBadge>
										</div>
										<p className="qt-resource-meta">
											/{slug} • {wordCount} ký hiệu đã xuất bản
											{recordId(row.parentId) && ` · Thuộc ${String(data.items.find(parent => recordId(parent._id) === recordId(row.parentId))?.name ?? "danh mục cha")}`}
										</p>
									</div>
								</div>
								{renderRowActions(row, id, title)}
							</article>
						);
					})}
				</section>
			);
		}

		if (resource === "roles") {
			const open =
				data.items.find((row) => recordId(row._id) === openRoleId) ??
				(desktop && openRoleId === undefined ? data.items[0] : undefined);
			return (
				<div className="qt-roles">
					<section
						className="qt-resource-list"
						aria-label="Danh sách vai trò"
						data-testid="admin-resource-items"
					>
						{data.items.map((row) => {
							const id = recordId(row._id);
							const isOpen = row === open;
							const desc =
								typeof row.description === "string"
									? row.description.trim()
									: "";
							const count = Array.isArray(row.permissions)
								? row.permissions.length
								: 0;
							return (
								<div key={id} className="qt-resource-list">
									<button
										type="button"
										className="qt-role-card"
										aria-expanded={isOpen}
										aria-controls={isOpen ? "qt-role-detail" : undefined}
										data-testid={`admin-item-${id}`}
										onClick={() =>
											setOpenRoleId(isOpen && !desktop ? "" : id)
										}
									>
										<span className="qt-resource-body">
											<span className="qt-resource-title-row">
												<span className="qt-resource-title">
													{formatAdminRecordTitle("roles", row)}
												</span>
												<AdminBadge
													variant={row.system === true ? "blue" : "amber"}
												>
													{row.system === true ? "Mặc định" : "Tùy chỉnh"}
												</AdminBadge>
											</span>
											{desc && <span className="qt-resource-meta">{desc}</span>}
											<span className="qt-resource-meta">
												{typeof row.key === "string" ? row.key : ""} • {count}{" "}
												quyền
											</span>
										</span>
										{desktop ? (
											<ChevronRight size={18} aria-hidden="true" />
										) : (
											<ChevronDown size={18} aria-hidden="true" />
										)}
									</button>
									{!desktop && isOpen && renderRoleDetail(row)}
								</div>
							);
						})}
					</section>
					{desktop && open && renderRoleDetail(open)}
				</div>
			);
		}

		// Sessions
		return (
			<section
				className="qt-card-grid-2"
				aria-label="Danh sách phiên đăng nhập"
				data-testid="admin-resource-items"
			>
				{data.items.map((row) => {
					const id = recordId(row._id);
					const title = formatAdminRecordTitle("sessions", row);
					const user =
						row.userId &&
						typeof row.userId === "object" &&
						!Array.isArray(row.userId)
							? (row.userId as Record<string, unknown>)
							: null;
					const email =
						typeof user?.email === "string" ? user.email.trim() : "";
					const sessionType =
						typeof row.sessionType === "string" ? row.sessionType : "";
					const device =
						typeof row.deviceInfo === "string" && row.deviceInfo.trim()
							? row.deviceInfo.trim()
							: "Thiết bị";
					return (
						<article
							key={id || title}
							className="qt-resource-card"
							data-testid={`admin-item-${id}`}
						>
							<div className="flex min-w-0 flex-1 items-start gap-3.5">
								<span
									className="qt-resource-leading qt-resource-leading-blue"
									aria-hidden="true"
								>
									<Laptop size={20} />
								</span>
								<div className="qt-resource-body">
									<div className="qt-resource-title-row">
										<p className="qt-resource-title">{title}</p>
										<AdminBadge variant="green">Đang hoạt động</AdminBadge>
									</div>
									{email && <p className="qt-resource-meta">{email}</p>}
									<p className="qt-resource-meta">
										{device}
										{sessionType ? ` • ${sessionType}` : ""}
									</p>
								</div>
							</div>
							{renderRowActions(row, id, title)}
						</article>
					);
				})}
			</section>
		);
	}

	return (
		<div
			className="qt-page qt-page-wide"
			data-testid={`admin-resource-${resource}`}
		>
			<div className="qt-page-header">
				<div className="qt-page-heading">
					<h1>{heading.title}</h1>
					<p>{meta.description}</p>
					<div className="qt-count-row">
						<p className="qt-count" data-testid="admin-resource-count">
							{data === null && loading
								? "Đang tải…"
								: `${data?.total ?? 0} ${unitLabel}`}
						</p>
					</div>
				</div>
				<div className="qt-page-actions">
					<button
						type="button"
						className="qt-btn qt-btn-outline"
						disabled={loading || mutating}
						onClick={() => void load(page, search, status)}
						data-testid="admin-resource-refresh"
					>
						<RefreshCw size={16} aria-hidden="true" />
						<span>Làm mới</span>
					</button>
					{canWrite && resource === "dictionary" && (
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={mutating}
							data-testid="admin-dictionary-import"
							onClick={() => setImportModalOpen(true)}
						>
							<FileSpreadsheet size={17} aria-hidden="true" />
							<span>Nhập từ file</span>
						</button>
					)}
					{canWrite && resource !== "sessions" && (
						<button
							type="button"
							className="qt-btn qt-btn-primary qt-btn-add"
							disabled={mutating}
							data-testid="admin-resource-add"
							onClick={() => setEditingRecord(null)}
						>
							<Plus size={18} aria-hidden="true" />
							<span>{heading.addLabel}</span>
						</button>
					)}
				</div>
			</div>

			{(hasSearch || filters.length > 0) && (
				<div className="qt-controls-bar">
          {resource === "users" && <AdminSelectField label="Vai trò" value={roleFilter} disabled={mutating} testId="admin-resource-role-filter"
            options={[{value:"",label:"Tất cả vai trò"}, ...["USER","STAFF","ADMIN"].map(value=>({value,label:value})), ...roles.filter(row=>!row.system).map(row=>({value:`custom:${recordId(row._id)}`,label:String(row.name)}))]}
            onChange={value=>{setRoleFilter(value);setPage(1);}} />}
					{hasSearch && (
						<search className="qt-controls-search">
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
										resource === "sessions" ? "Email chính xác hoặc ID tài khoản" : resource === "users"
											? "Tìm theo tên hoặc email"
											: "Tìm mục từ"
									}
									aria-label={
										resource === "sessions" ? "Email chính xác hoặc ID tài khoản" : resource === "users"
											? "Tìm theo tên hoặc email"
											: "Tìm mục từ"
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
						<div className="qt-controls-filter">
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
						</div>
					)}
				</div>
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
						className="qt-btn qt-btn-outline qt-btn-sm"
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
						{hasActiveFilters ? "Không tìm thấy kết quả" : "Chưa có dữ liệu."}
					</h3>
					<p>
						{hasActiveFilters
							? "Thử đổi từ khóa hoặc đặt lại bộ lọc trạng thái."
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
							<span>Đặt lại bộ lọc</span>
						</button>
					)}
				</div>
			)}

			{renderItems()}

			{data && data.pages > 1 && (
				<nav
					className="qt-pager"
					aria-label="Phân trang danh sách"
					data-testid="admin-resource-pager"
				>
					<span className="qt-pager-info">
						Trang {page} / {data.pages} ({data.total} {unitLabel})
					</span>
					<div className="qt-pager-btns">
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label="Trang trước"
							disabled={page <= 1 || loading || mutating}
							data-testid="admin-page-prev"
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							<ChevronLeft size={16} aria-hidden="true" />
							<span>Trước</span>
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label="Trang sau"
							disabled={page >= data.pages || loading || mutating}
							data-testid="admin-page-next"
							onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
						>
							<span>Sau</span>
							<ChevronRight size={16} aria-hidden="true" />
						</button>
					</div>
				</nav>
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
							? "Xác nhận thu hồi phiên?"
							: `Xóa ${formatAdminRecordTitle(resource, deleteTarget)}?`}
					</h2>
					<p>
						{resource === "users"
							? "Bạn có chắc muốn xóa vĩnh viễn tài khoản này?"
							: resource === "sessions"
								? "Bạn có chắc muốn thu hồi phiên đăng nhập của thiết bị này?"
								: "Thao tác này sẽ xóa dữ liệu đã chọn khỏi hệ thống."}
					</p>
					<div className="qt-dialog-warning">
						<strong>Hệ quả:</strong>{" "}
						{resource === "users"
							? "Tài khoản và toàn bộ dữ liệu của nó bị xóa hẳn khỏi cơ sở dữ liệu và không còn hiện trong danh sách. Không thể khôi phục."
							: resource === "sessions"
								? "Thiết bị sẽ bị đăng xuất ngay lập tức và phải đăng nhập lại."
								: "Dữ liệu đã xóa không thể tự khôi phục từ giao diện."}
					</div>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={mutating}
							onClick={() => setDeleteTarget(null)}
						>
							Hủy
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-danger"
							disabled={mutating}
							data-testid="admin-delete-confirm"
							onClick={() => void handleDeleteConfirm()}
						>
							{resource === "sessions" ? "Thu hồi phiên" : "Xóa"}
						</button>
					</div>
				</ModalDialog>
			)}

			{resource === "dictionary" && canWrite && auth && importModalOpen && (
				<DictionaryImportModal
					open={importModalOpen}
					auth={auth}
					loadedItems={data?.items ?? []}
					onClose={() => setImportModalOpen(false)}
					onImported={async () => {
						setPage(1);
						await load(1, search, status);
					}}
				/>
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
	onSavedAndContinue,
}: {
	resource: Exclude<AdminResourceType, "sessions">;
	record: AdminRecord | null;
	auth: AdminAuth;
	saveEndpoint?: `/api/v1/${string}`;
	backLabel?: string;
	confirmOnSave?: boolean;
	onCancel: () => void;
	onSaved: () => Promise<void>;
	onSavedAndContinue?: () => void;
}) {
	const { request } = useAppAccount();
	const editing = record !== null;
	const existing = record ?? {};
	const ownAccount =
		resource === "users" && editing && recordId(existing._id) === auth.id;
	const isGuest = existing.isGuest === true;
	const wordInputRef = useRef<HTMLInputElement>(null);
	const [videoPreviewFailed, setVideoPreviewFailed] = useState(false);
	const [thumbPreviewFailed, setThumbPreviewFailed] = useState(false);
	const [savingMode, setSavingMode] = useState<"default" | "continue">(
		"default",
	);

	const [fields, setFields] = useState<AdminEditorFields>(() => ({
		parentId: recordId(existing.parentId),
		name: String(existing.name ?? ""),
		key: String(existing.key ?? ""),
		description: String(existing.description ?? ""),
		email: String(existing.email ?? ""),
		displayName: String(existing.displayName ?? ""),
		password: "",
		word: String(existing.word ?? ""),
		definition: String(existing.definition ?? ""),
    meaningEnText: decodeMeaningEn(existing.meaningEn)?.text ?? "",
    meaningEnSource: decodeMeaningEn(existing.meaningEn)?.source ?? "EDITOR",
    meaningEnStatus: decodeMeaningEn(existing.meaningEn)?.status ?? "DRAFT",
		videoUrl: String(existing.videoUrl ?? ""),
		thumbnailUrl: String(existing.thumbnailUrl ?? ""),
		usageExample: String(existing.usageExample ?? ""),
    instructionText: String(existing.instructionText ?? ""),
    learningGoal: String(existing.learningGoal ?? ""),
    socialUse: String(existing.socialUse ?? ""),
		tags: Array.isArray(existing.tags)
			? (existing.tags as string[]).join(", ")
			: "",
		slug: String(existing.slug ?? ""),
		sortOrder: String(existing.sortOrder ?? 0),
		status: String(
			existing.status ??
				(resource === "dictionary"
					? auth.can("content:publish")
						? "PUBLISHED"
						: "DRAFT"
					: "ACTIVE"),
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

  const initialEditorFields = useRef(fields);
	const [options, setOptions] = useState<AdminRecord[]>([]);
	const [optionsReady, setOptionsReady] = useState(
		!["users", "dictionary", "categories"].includes(resource),
	);
	const [loadingOptions, setLoadingOptions] = useState(
		["users", "dictionary", "categories"].includes(resource),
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
		if (!["users", "dictionary", "categories"].includes(resource)) return;
		setLoadingOptions(true);
		setOptionsReady(false);
		setError(null);
		try {
			const endpoint =
				resource === "users"
					? "/api/v1/admin/users/role-options"
					: resource === "categories" ? "/api/v1/admin/categories" : "/api/v1/categories";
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
							? "Vai trò hiện tại"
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
	}, [
		request,
		resource,
		existing.customRoleId,
		existing.role,
		existing.categoryId,
	]);

	useEffect(() => {
		if (["users", "dictionary", "categories"].includes(resource)) {
			void loadOptions();
		}
	}, [resource, loadOptions]);

	function updateField<K extends keyof AdminEditorFields>(
		key: K,
		value: AdminEditorFields[K],
	) {
		setFields((prev) => ({ ...prev, [key]: value }));
		if (key === "videoUrl") setVideoPreviewFailed(false);
		if (key === "thumbnailUrl") setThumbPreviewFailed(false);
		if (fieldErrors[key]) {
			setFieldErrors((prev) => {
				const next = { ...prev };
				delete next[key];
				return next;
			});
		}
	}

	function validateDictionaryFieldInline(
		key: keyof AdminEditorFields,
		rawValue: string,
	) {
		if (resource !== "dictionary") return;
		let err: string | null = null;
		if (key === "word") {
			err = validateAdminField("word", rawValue, { min: 1, max: 200 });
		} else if (key === "definition") {
			err = validateAdminField("definition", rawValue, { min: 5, max: 2000 });
		} else if (key === "videoUrl") {
			err = validateAdminField("videoUrl", rawValue, {
				min: 1,
				max: 2000,
				url: true,
				allowSignMedia: true,
			});
		} else if (key === "thumbnailUrl") {
			err = validateAdminField("thumbnailUrl", rawValue, {
				min: 0,
				max: 2000,
				url: true,
				allowSignMedia: true,
			});
		} else if (key === "usageExample") {
			err = validateAdminField("usageExample", rawValue, { min: 0, max: 1000 });
		} else if (key === "tags") {
			err = validateAdminField("tags", rawValue, { min: 0, max: 1000 });
			if (!err) {
				const parsed = rawValue
					.trim()
					.split(",")
					.map((t) => t.trim())
					.filter((t) => t.length > 0);
				if (parsed.length > 20) err = "Tối đa 20 từ khóa.";
				else if (parsed.some((t) => t.length > 50))
					err = "Mỗi từ khóa tối đa 50 ký tự.";
			}
		}
		setFieldErrors((prev) => {
			if (!err) {
				if (!prev[key]) return prev;
				const next = { ...prev };
				delete next[key];
				return next;
			}
			return { ...prev, [key]: err };
		});
	}

	async function submitPayload(
		targetId: string | null,
		body: AdminRecord,
		saveAndAddMore = false,
	) {
		setSaving(true);
		setSavingMode(saveAndAddMore ? "continue" : "default");
		setError(null);
		try {
			const finalBody: AdminRecord = { ...body };
			if (resource === "dictionary") {
				const origin =
					typeof window !== "undefined"
						? window.location.origin
						: "https://signvoice.local";
				if (typeof finalBody.videoUrl === "string") {
					finalBody.videoUrl = resolveMediaUrlForApi(
						finalBody.videoUrl,
						origin,
					);
				}
				if (typeof finalBody.thumbnailUrl === "string") {
					finalBody.thumbnailUrl = resolveMediaUrlForApi(
						finalBody.thumbnailUrl,
						origin,
					);
				}
			}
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
					body: finalBody,
				},
			);
			setPendingConfirm(null);
			if (saveAndAddMore && resource === "dictionary" && !editing) {
				setFields((prev) => ({
					...prev,
					word: "",
					definition: "",
          meaningEnText: "", meaningEnSource: "EDITOR", meaningEnStatus: "DRAFT",
					videoUrl: "",
					thumbnailUrl: "",
					usageExample: "", instructionText: "", learningGoal: "", socialUse: "",
					tags: "",
				}));
				setFieldErrors({});
				setVideoPreviewFailed(false);
				setThumbPreviewFailed(false);
				notify.success("Đã lưu mục từ mới. Tiếp tục nhập từ tiếp theo.");
				onSavedAndContinue?.();
				requestAnimationFrame(() => {
					wordInputRef.current?.focus();
				});
			} else {
				updateField("password", "");
				await onSaved();
			}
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
			setSavingMode("default");
		}
	}

	async function runSave(saveAndAddMore = false) {
		if (resource === "dictionary" && videoPreviewFailed) return;
		if (saving || !optionsReady || !auth.can(`${resource}:write`)) return;
		const validated = validateAdminEditorForm(resource, fields, {
			editing,
			isGuest,
			ownAccount,
      initialFields: initialEditorFields.current,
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
		await submitPayload(targetId, body, saveAndAddMore);
	}

	async function handleSave(event: React.FormEvent) {
		event.preventDefault();
		await runSave(false);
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
			required = false,
			inputRef,
		}: {
			max?: number;
			lines?: number;
			type?: "text" | "email" | "url" | "number";
			password?: boolean;
			hint?: string;
			required?: boolean;
			inputRef?: React.RefObject<HTMLInputElement | null>;
		} = {},
	) {
		const id = `${formIdPrefix}-${key}`;
		const errId = `${id}-err`;
		const val = String(fields[key] ?? "");
		const err = fieldErrors[key];

		return (
			<div className="qt-field">
				<label htmlFor={id} className="qt-field-label">
					{label}
					{required && (
						<span className="qt-field-req" aria-hidden="true">
							{" "}
							*
						</span>
					)}
				</label>
				{lines > 1 ? (
					<textarea
						id={id}
						className={`qt-field-textarea${err ? " qt-field-invalid" : ""}`}
						rows={lines}
						maxLength={max}
						placeholder={hint}
						disabled={saving}
						value={val}
						aria-invalid={err ? true : undefined}
						aria-describedby={err ? errId : undefined}
						data-testid={`admin-field-${key}`}
						onChange={(e) => updateField(key, e.currentTarget.value)}
						onBlur={(e) =>
							validateDictionaryFieldInline(key, e.currentTarget.value)
						}
					/>
				) : (
					<div className={`qt-field-box${err ? " qt-field-invalid" : ""}`}>
						<input
							ref={inputRef}
							id={id}
							type={password ? (showPassword ? "text" : "password") : type}
							className="qt-field-input"
							maxLength={max}
							placeholder={hint}
							disabled={saving}
							value={val}
							aria-invalid={err ? true : undefined}
							aria-describedby={err ? errId : undefined}
							data-testid={`admin-field-${key}`}
							onChange={(e) => updateField(key, e.currentTarget.value)}
							onBlur={(e) =>
								validateDictionaryFieldInline(key, e.currentTarget.value)
							}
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
						id={errId}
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
	const canSave = !saving && optionsReady && auth.can(`${resource}:write`) && !(resource === "dictionary" && videoPreviewFailed);
	const splitLayout = resource === "users" || resource === "categories";
	const isDictEditor = resource === "dictionary";
	const previewVideoUrl = isDictEditor
		? getSafePreviewMediaUrl(fields.videoUrl)
		: null;
	const previewThumbUrl = isDictEditor
		? getSafePreviewMediaUrl(fields.thumbnailUrl)
		: null;

	return (
		<div
			className={
				isDictEditor
					? "qt-page qt-editor-page qt-editor-page-dict"
					: "qt-page qt-editor-page"
			}
			data-testid={`admin-editor-${resource}`}
		>
			<div className="qt-page-header">
				<div className="qt-page-heading">
					<h1>{title}</h1>
					<p>{adminResourceMeta[resource].description}</p>
				</div>
				<div className="qt-page-actions">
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
							className="qt-btn qt-btn-outline qt-btn-sm"
							disabled={loadingOptions}
							onClick={() => void loadOptions()}
						>
							Tải lại lựa chọn
						</button>
					)}
				</div>
			)}

			<form
				onSubmit={(e) => void handleSave(e)}
				onKeyDown={(e) => {
					if (isDictEditor && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
						e.preventDefault();
						void runSave(false);
					}
				}}
				noValidate
			>
				{resource === "roles" && (
					<div className="qt-editor-grid">
						<AdminSection
							title="Thông tin vai trò"
							icon={<ShieldCheck size={20} aria-hidden="true" />}
						>
							{renderField("name", "Tên vai trò", { max: 50 })}
							{renderField("key", "Mã vai trò", {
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
									label="Vai trò"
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
										Tài khoản đang dùng giữ nguyên vai trò và trạng thái.
									</p>
								)}
							</AdminSection>
						</div>
					</div>
				)}

				{resource === "dictionary" && (
					<div
						className="qt-dict-editor-grid"
						data-testid="admin-dict-editor-grid"
					>
						<div className="qt-editor-col">
							<AdminSection
								title="Nội dung ký hiệu"
								icon={<BookOpen size={19} aria-hidden="true" />}
							>
								{renderField("word", "Từ / cụm từ", {
									max: 200,
									required: true,
									hint: "VD: xin chào",
									inputRef: wordInputRef,
								})}
								{renderField("definition", "Định nghĩa", {
									lines: 4,
									max: 2000,
									required: true,
									hint: "Giải thích rõ nghĩa của ký hiệu (tối thiểu 5 ký tự)",
								})}
                <EnglishMeaningFields value={{text: fields.meaningEnText ?? "", source: fields.meaningEnSource ?? "EDITOR", status: fields.meaningEnStatus ?? "DRAFT"}}
                  disabled={saving} onChange={value => setFields(prev => ({...prev, meaningEnText: value.text, meaningEnSource: value.source, meaningEnStatus: value.status}))} />
							</AdminSection>

							<AdminSection
								title="Ví dụ & Từ khóa"
								icon={<AlignLeft size={19} aria-hidden="true" />}
							>
								{renderField("instructionText", "Hướng dẫn thực hiện", {lines: 4, max: 2000, hint: "Không bắt buộc"})}
                {renderField("learningGoal", "Mục tiêu học tập", {lines: 3, max: 2000, hint: "Không bắt buộc"})}
                {renderField("socialUse", "Tình huống sử dụng xã hội", {lines: 3, max: 2000, hint: "Không bắt buộc"})}
                {renderField("usageExample", "Ví dụ", {
									lines: 3,
									max: 1000,
									hint: "VD: Xin chào, rất vui được gặp bạn.",
								})}
								{renderField("tags", "Từ khóa", {
									max: 1000,
									hint: "Cách nhau bằng dấu phẩy (VD: chào hỏi, giao tiếp)",
								})}
							</AdminSection>
						</div>

						<div className="qt-editor-col">
							<AdminSection
								title="Video & Ảnh minh họa"
								icon={<Image size={19} aria-hidden="true" />}
							>
								<div
									className="qt-dict-preview-box"
									data-testid="admin-dict-media-preview"
								>
									{previewVideoUrl ? (
										// biome-ignore lint/a11y/useMediaCaption: Sign language reference videos have no spoken audio track.
										<video
											key={previewVideoUrl}
											src={previewVideoUrl}
											poster={
												previewThumbUrl && !thumbPreviewFailed
													? previewThumbUrl
													: undefined
											}
											controls
											playsInline
											preload="metadata"
											onLoadedMetadata={() => setVideoPreviewFailed(false)}
											onError={() => setVideoPreviewFailed(true)}
										/>
									) : previewThumbUrl && !thumbPreviewFailed ? (
										// biome-ignore lint/performance/noImgElement: Admin preview renders validated external/same-origin URLs dynamically.
										<img
											src={previewThumbUrl}
											alt="Xem trước ảnh minh họa"
											onError={() => setThumbPreviewFailed(true)}
										/>
									) : (
										<div className="qt-dict-preview-empty">
											<Video size={26} aria-hidden="true" />
											<span>Nhập URL video hợp lệ để xem trước</span>
										</div>
									)}
								</div>
								{previewVideoUrl && videoPreviewFailed && (
									<p className="qt-field-hint m-0" role="status">
										Video không tải được, kiểm tra lại đường dẫn
									</p>
								)}
								{renderField("videoUrl", "URL video", {
									max: 2000,
									type: "url",
									required: true,
									hint: "/sign-media/ten-tu.mp4 hoặc https://...",
								})}
								{renderField("thumbnailUrl", "URL ảnh", {
									max: 2000,
									type: "url",
									hint: "Không bắt buộc",
								})}
							</AdminSection>

							<AdminSection
								title="Phân loại & Trạng thái"
								icon={<Shapes size={19} aria-hidden="true" />}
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
								<div className="qt-dict-meta-row">
									<AdminSelectField
										label="Độ khó"
										value={fields.difficulty}
										disabled={saving}
										testId="admin-field-difficulty"
										options={DICTIONARY_DIFFICULTIES.map((d) => ({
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
										options={dictionaryStatusesFor(auth.can("content:publish"))
											.filter(
												(st) =>
												!editing && !auth.can("content:publish") ? st === "DRAFT" :
												st !== "DRAFT" || !auth.can("content:publish") || (editing && existing.status === "DRAFT"),
											)
											.map((st) => ({
												value: st,
												label: adminStatusLabels[st] ?? st,
											}))}
										onChange={(val) => updateField("status", val)}
									/>
								</div>
								<p className="m-0 text-xs text-muted-foreground">
									{auth.can("content:publish")
										? "Mục Đã xuất bản sẽ hiển thị ngay trong từ điển công khai."
										: "Bạn chỉ có quyền lưu bản nháp. Nội dung cần người có quyền kiểm duyệt duyệt trước khi xuất bản."}
								</p>
							</AdminSection>
						</div>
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
								<AdminSelectField label="Danh mục cha" value={fields.parentId || ""} disabled={saving || !optionsReady}
									options={[{value: "", label: "Không có danh mục cha"}, ...options.filter(option => recordId(option._id) !== recordId(existing._id)).map(option => ({value: recordId(option._id), label: String(option.name)}))]}
									onChange={value => updateField("parentId", value)} />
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

				<div
					className={
						isDictEditor
							? "qt-editor-actions qt-editor-sticky-bar"
							: "qt-editor-actions"
					}
					data-testid={isDictEditor ? "admin-editor-sticky-bar" : undefined}
				>
					{isDictEditor && (
						<span className="qt-kbd-hint">
							Phím tắt: <kbd>Ctrl</kbd> + <kbd>Enter</kbd> để lưu
						</span>
					)}
					<div className="qt-editor-action-btns">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={saving}
							onClick={onCancel}
						>
							Hủy
						</button>
						{isDictEditor && !editing && (
							<button
								type="button"
								className="qt-btn qt-btn-soft"
								disabled={!canSave}
								data-testid="admin-editor-save-and-new"
								onClick={() => void runSave(true)}
							>
								<PlusCircle size={17} aria-hidden="true" />
								<span>
									{saving && savingMode === "continue"
										? "Đang lưu..."
										: "Lưu và thêm từ khác"}
								</span>
							</button>
						)}
						<button
							type="submit"
							className="qt-btn qt-btn-primary qt-btn-add"
							disabled={!canSave}
							data-testid="admin-editor-submit"
						>
							<Save size={18} aria-hidden="true" />
							<span>
								{saving && savingMode === "default"
									? "Đang lưu..."
									: editing
										? "Lưu thay đổi"
										: "Tạo mới"}
							</span>
						</button>
					</div>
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
					<p>
						{resource === "users"
							? "Thay đổi vai trò hoặc trạng thái tài khoản có hiệu lực ngay và có thể ảnh hưởng quyền truy cập của người dùng."
							: "Các chỉnh sửa sẽ được cập nhật vào mục từ điển."}
					</p>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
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
