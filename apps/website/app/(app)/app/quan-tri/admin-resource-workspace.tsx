"use client";

import { AdminWordMeaning } from "../../../../lib/i18n/admin-word-meaning";
import { StudyVslNote } from "../../../../components/study-word-meaning";

import { useAdminCopy } from "../../../../lib/i18n/admin-client";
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
						adminT("couldnTConnectToTheServerTryAgain"),
						"load",
					),
				);
			} finally {
				if (!controller.signal.aborted && version === versionRef.current) {
					setLoading(false);
				}
			}
		},
		[request, isAuthorized, resource, defaultStatus, roleFilter, adminT],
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
			notify.error(adminT("invalidRecordId"));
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
					adminT("couldnTDeleteTheSelectedDataTryAgain"),
					"delete",
				),
			);
		} finally {
			setMutating(false);
		}
	}

	async function handleResetUserPassword(userId: string, newPassword: string) {
		if (!isValidHex24(userId)) {
			throw new Error(adminT("invalidAccountId"));
		}
		await request(
			`/api/v1/admin/users/${userId}/password`,
			(raw) => (raw && typeof raw === "object" ? raw : {}),
			{
				method: "POST",
				body: { newPassword },
			},
		);
		notify.success(adminT("passwordResetTheUserNeedsToSignIn"));
	}

	if (auth && !isAuthorized(auth)) {
		return (
			<AdminAccessDenied
				testId="admin-resource-unauthorized"
				routeLabel={adminLabel(heading.title)}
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
	const unitLabel = resource === "sessions" ? adminT("sessions") : adminT("items");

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
						aria-label={adminT("editValue", { v0: String(title) })}
						data-testid={`admin-action-edit-${id}`}
						onClick={() => setEditingRecord(record)}
					>
						<Edit3 size={14} aria-hidden="true" />
						<span>{adminT("edit")}</span>
					</button>
				)}
				{showResetPwd && (
					<button
						type="button"
						className="qt-btn qt-btn-soft qt-btn-sm"
						disabled={mutating}
						aria-label={adminT("resetPasswordForValue", { v0: String(title) })}
						data-testid={`admin-action-password-${id}`}
						onClick={() => setPasswordTarget(record)}
					>
						<KeyRound size={14} aria-hidden="true" />
						<span>{adminT("resetPassword")}</span>
					</button>
				)}
				{showDelete && (
					<button
						type="button"
						className="qt-btn qt-btn-danger-soft qt-btn-sm"
						disabled={mutating}
						aria-label={`${resource === "sessions" ? adminT("revokeSession") : adminT("delete")} ${title}`}
						data-testid={`admin-action-delete-${id}`}
						onClick={() => setDeleteTarget(record)}
					>
						{resource === "sessions" ? (
							<LogOut size={14} aria-hidden="true" />
						) : (
							<Trash2 size={14} aria-hidden="true" />
						)}
						<span>{resource === "sessions" ? adminT("revokeSession") : adminT("delete")}</span>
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
							<table className="qt-table" aria-label={adminT("accounts")}>
								<thead>
									<tr>
										<th>{adminT("name")}</th>
										<th>Email</th>
										<th>{adminT("role")}</th>
										<th>{adminT("status")}</th>
										<th className="qt-col-right">{adminT("actions")}</th>
									</tr>
								</thead>
								<tbody>
									{data.items.map((row) => {
										const id = recordId(row._id);
										const title = formatAdminRecordTitle("users", row);
										const emailText =
											typeof row.email === "string" && row.email.trim()
												? row.email.trim()
												: adminT("trialAccount");
										const roleLabel = resolveAdminUserRoleLabel(row, roles, adminLabel);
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
														{adminLabel(statusText)}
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
					aria-label={adminT("accounts")}
					data-testid="admin-resource-items"
				>
					{data.items.map((row) => {
						const id = recordId(row._id);
						const title = formatAdminRecordTitle("users", row);
						const emailText =
							typeof row.email === "string" && row.email.trim()
								? row.email.trim()
								: adminT("trialAccount");
						const roleLabel = resolveAdminUserRoleLabel(row, roles, adminLabel);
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
											{adminLabel(statusText)}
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
					aria-label={adminT("dictionaryEntries")}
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
								: adminT("dictionary");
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
										<p className="qt-resource-title" lang="vi">{title}</p>
										<AdminBadge variant={adminStatusTone(statusRaw)}>
											{adminLabel(statusText)}
										</AdminBadge>
									</div>
									<p className="qt-resource-meta">
										{catName} • {hasVideo ? adminT("hasVideo") : adminT("noVideoYet")}
									</p>
									{def && <p className="qt-resource-desc"><AdminWordMeaning meaning={decodeMeaningEn(row.meaningEn)} definition={def} /></p>}
                  <AppLink href={`/app/quan-tri/noi-dung/${id}`} className="qt-btn qt-btn-outline qt-btn-sm">{adminT("viewDetailsReview")}</AppLink>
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
					aria-label={adminT("categories")}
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
												{adminLabel(statusText)}
											</AdminBadge>
										</div>
										<p className="qt-resource-meta">
											/{slug} • {wordCount} {" "}{adminT("publishedSigns")}{recordId(row.parentId) && adminT("inValue", { v0: String(String(data.items.find(parent => recordId(parent._id) === recordId(row.parentId))?.name ?? "danh mục cha")) })}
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
						aria-label={adminT("roles")}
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
													{row.system === true ? adminT("default") : adminT("custom")}
												</AdminBadge>
											</span>
											{desc && <span className="qt-resource-meta">{desc}</span>}
											<span className="qt-resource-meta">
												{typeof row.key === "string" ? row.key : ""} • {count}{" "}
												{adminT("permissions")}</span>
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
				aria-label={adminT("signInSessions43")}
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
							: adminT("device");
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
										<AdminBadge variant="green">{adminT("active")}</AdminBadge>
									</div>
									{email && <p className="qt-resource-meta">{email}</p>}
									<p className="qt-resource-meta">
										{device}
										{sessionType ? adminT("value", { v0: String(sessionType) }) : ""}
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
      {resource === "dictionary" && <StudyVslNote />}
			<div className="qt-page-header">
				<div className="qt-page-heading">
					<h1>{adminLabel(heading.title)}</h1>
					<p>{adminLabel(meta.description)}</p>
					<div className="qt-count-row">
						<p className="qt-count" data-testid="admin-resource-count">
							{data === null && loading
								? adminT("loading")
								: `${data?.total ?? 0} ${adminLabel(unitLabel)}`}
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
						<span>{adminT("refresh")}</span>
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
							<span>{adminT("importFromFile")}</span>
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
							<span>{adminLabel(heading.addLabel)}</span>
						</button>
					)}
				</div>
			</div>

			{(hasSearch || filters.length > 0) && (
				<div className="qt-controls-bar">
          {resource === "users" && <AdminSelectField label={adminT("role")} value={roleFilter} disabled={mutating} testId="admin-resource-role-filter"
            options={[{value:"",label:adminT("allRoles")}, ...["USER","STAFF","ADMIN"].map(value=>({value,label:value})), ...roles.filter(row=>!row.system).map(row=>({value:`custom:${recordId(row._id)}`,label:String(row.name)}))]}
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
										resource === "sessions" ? adminT("exactEmailOrAccountId") : resource === "users"
											? adminT("searchByNameOrEmail")
											: adminT("searchEntries")
									}
									aria-label={
										resource === "sessions" ? adminT("exactEmailOrAccountId") : resource === "users"
											? adminT("searchByNameOrEmail")
											: adminT("searchEntries")
									}
									data-testid="admin-resource-search"
									onChange={(event) => setInput(event.currentTarget.value)}
								/>
								<button
									type="submit"
									className="qt-search-btn"
									disabled={mutating}
									aria-label={adminT("search")}
									title={adminT("search")}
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
								label={adminT("status")}
								value={status}
								disabled={mutating}
								testId="admin-resource-status-filter"
								options={[
									{ value: "", label: adminT("all") },
									...filters.map((val) => ({
										value: val,
										label: adminLabel(adminStatusLabels[val] ?? val),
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
						aria-label={adminT("loadingAdminData")}
						data-testid="admin-resource-loading"
					/>
				</div>
			)}

			{loading && !data && <ListSkeleton variant="rows" count={5} />}

			{error && (
				<div className="qt-error-card" data-testid="admin-resource-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{adminLabel(error)}</span>
					</div>
					<button
						type="button"
						className="qt-btn qt-btn-outline qt-btn-sm"
						onClick={() => void load(page, search, status)}
					>
						{adminT("tryAgain")}</button>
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
						{hasActiveFilters ? adminT("noResultsFound") : adminT("noDataYet")}
					</h3>
					<p>
						{hasActiveFilters
							? adminT("tryAnotherSearchOrResetTheStatusFilter")
							: adminT("itemsWillAppearHereWhenCreated")}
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
							<span>{adminT("resetFilters")}</span>
						</button>
					)}
				</div>
			)}

			{renderItems()}

			{data && data.pages > 1 && (
				<nav
					className="qt-pager"
					aria-label={adminT("listPagination")}
					data-testid="admin-resource-pager"
				>
					<span className="qt-pager-info">
						{adminT("pageLabel")}{page} / {data.pages} ({data.total} {adminLabel(unitLabel)})
					</span>
					<div className="qt-pager-btns">
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label={adminT("previousPage")}
							disabled={page <= 1 || loading || mutating}
							data-testid="admin-page-prev"
							onClick={() => setPage((p) => Math.max(1, p - 1))}
						>
							<ChevronLeft size={16} aria-hidden="true" />
							<span>{adminT("previous")}</span>
						</button>
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							aria-label="Trang sau"
							disabled={page >= data.pages || loading || mutating}
							data-testid="admin-page-next"
							onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
						>
							<span>{adminT("nextLabel")}</span>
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
									adminT("accounts66"),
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
							? adminT("revokeSession67")
							: adminT("deleteValue", { v0: String(formatAdminRecordTitle(resource, deleteTarget)) })
					}
					testId="admin-delete-dialog"
					panelClassName="qt-dialog"
				>
					<h2>
						{resource === "sessions"
							? adminT("confirmSessionRevocation")
							: adminT("deleteValue", { v0: String(formatAdminRecordTitle(resource, deleteTarget)) })}
					</h2>
					<p>
						{resource === "users"
							? adminT("permanentlyDeleteThisAccount")
							: resource === "sessions"
								? adminT("revokeTheSignInSessionOnThisDevice")
								: adminT("thisWillDeleteTheSelectedDataFromThe")}
					</p>
					<div className="qt-dialog-warning">
						<strong>{adminT("whatHappens")}</strong>{" "}
						{resource === "users"
							? adminT("theAccountAndAllItsDataWillBe")
							: resource === "sessions"
								? adminT("theDeviceWillBeSignedOutImmediatelyAnd")
								: adminT("deletedDataCannotBeRestoredThroughThisInterface")}
					</div>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={mutating}
							onClick={() => setDeleteTarget(null)}
						>
							{adminT("cancel")}</button>
						<button
							type="button"
							className="qt-btn qt-btn-danger"
							disabled={mutating}
							data-testid="admin-delete-confirm"
							onClick={() => void handleDeleteConfirm()}
						>
							{resource === "sessions" ? adminT("revokeSession") : adminT("delete")}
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
	const { t: adminT, label: adminLabel } = useAdminCopy();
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
							? adminT("currentRole")
							: typeof catObj?.name === "string"
								? catObj.name
								: adminT("currentCategory"),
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
					adminT("couldnTConnectToTheServerTryAgain"),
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
	adminT]);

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
				if (parsed.length > 20) err = adminT("upTo20Keywords");
				else if (parsed.some((t) => t.length > 50))
					err = adminT("eachKeywordCanHaveUpTo50Characters");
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
				notify.success(adminT("newEntrySavedYouCanAddTheNext"));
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
					adminT("couldnTSaveCheckTheDataAndTry"),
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
			setError(adminT("invalidRecordId"));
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
					{adminLabel(label)}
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
						placeholder={adminLabel(hint)}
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
							placeholder={adminLabel(hint)}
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
								aria-label={showPassword ? adminT("hidePassword") : adminT("showPassword")}
								title={showPassword ? adminT("hidePassword") : adminT("showPassword")}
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
						{adminLabel(err)}
					</span>
				)}
			</div>
		);
	}

	const title = `${editing ? adminT("edit87") : adminT("add")} ${adminLabel(adminResourceMeta[resource].title).toLowerCase()}`;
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
					<p>{adminLabel(adminResourceMeta[resource].description)}</p>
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
						<span>{adminLabel(backLabel)}</span>
					</button>
				</div>
			</div>

			{loadingOptions && (
				<div className="qt-progress-slot">
					<div
						className="qt-progress"
						role="progressbar"
						aria-label={adminT("loadingOptions")}
					/>
				</div>
			)}

			{error && (
				<div className="qt-error-card" data-testid="admin-editor-error">
					<div className="qt-error-msg" role="alert">
						<MaterialIcon name="info_outline" className="size-5" />
						<span>{adminLabel(error)}</span>
					</div>
					{!optionsReady && (
						<button
							type="button"
							className="qt-btn qt-btn-outline qt-btn-sm"
							disabled={loadingOptions}
							onClick={() => void loadOptions()}
						>
							{adminT("reloadOptions")}</button>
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
							title={adminT("roleDetails")}
							icon={<ShieldCheck size={20} aria-hidden="true" />}
						>
							{renderField("name", adminT("roleName"), { max: 50 })}
							{renderField("key", adminT("roleCode"), {
								max: 40,
								hint: "VD: CONTENT_EDITOR",
							})}
							{renderField("description", adminT("description"), { lines: 3, max: 500 })}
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
								title={adminT("accountDetails")}
								icon={<User size={20} aria-hidden="true" />}
							>
								{renderField("displayName", adminT("displayName"), { max: 50 })}
								{!isGuest &&
									renderField("email", "Email", { max: 254, type: "email" })}
							</AdminSection>
						</div>

						<div className="qt-editor-col">
							{!editing && (
								<AdminSection
									title={adminT("password")}
									description={adminT("use8128CharactersIncludingLettersAndNumbers")}
									icon={<Lock size={20} aria-hidden="true" />}
								>
									{renderField("password", adminT("initialPassword"), {
										max: 128,
										password: true,
									})}
								</AdminSection>
							)}

							<AdminSection
								title={adminT("roleAndStatus")}
								icon={<UserCog size={20} aria-hidden="true" />}
							>
								<AdminSelectField
									label={adminT("role")}
									value={fields.role}
									disabled={saving || !optionsReady || ownAccount || isGuest}
									error={adminLabel(fieldErrors.role)}
									testId="admin-field-role"
									options={options.map((opt) => ({
										value: recordId(opt._id),
										label: String(opt.name ?? recordId(opt._id)),
									}))}
									onChange={(val) => updateField("role", val)}
								/>

								{editing && (
									<AdminSelectField
										label={adminT("status")}
										value={fields.status}
										disabled={saving || ownAccount}
										testId="admin-field-status"
										options={["ACTIVE", "SUSPENDED", "DELETED"].map((st) => ({
											value: st,
											label: adminLabel(adminStatusLabels[st] ?? st),
										}))}
										onChange={(val) => updateField("status", val)}
									/>
								)}

								{ownAccount && (
									<p className="m-0 text-sm text-muted-foreground">
										{adminT("theCurrentAccountSRoleAndStatusStay")}</p>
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
								title={adminT("signContent")}
								icon={<BookOpen size={19} aria-hidden="true" />}
							>
								{renderField("word", adminT("wordPhrase"), {
									max: 200,
									required: true,
									hint: adminT("eGXinChO"),
									inputRef: wordInputRef,
								})}
								{renderField("definition", adminT("definition"), {
									lines: 4,
									max: 2000,
									required: true,
									hint: adminT("explainTheSignSMeaningClearlyAtLeast"),
								})}
                <EnglishMeaningFields value={{text: fields.meaningEnText ?? "", source: fields.meaningEnSource ?? "EDITOR", status: fields.meaningEnStatus ?? "DRAFT"}}
                  disabled={saving} onChange={value => setFields(prev => ({...prev, meaningEnText: value.text, meaningEnSource: value.source, meaningEnStatus: value.status}))} />
							</AdminSection>

							<AdminSection
								title={adminT("examplesKeywords")}
								icon={<AlignLeft size={19} aria-hidden="true" />}
							>
								{renderField("instructionText", adminT("signingInstructions"), {lines: 4, max: 2000, hint: adminT("optional")})}
                {renderField("learningGoal", adminT("learningObjectives"), {lines: 3, max: 2000, hint: adminT("optional")})}
                {renderField("socialUse", adminT("socialUsageContext"), {lines: 3, max: 2000, hint: adminT("optional")})}
                {renderField("usageExample", adminT("example"), {
									lines: 3,
									max: 1000,
									hint: adminT("eGXinChORTVui"),
								})}
								{renderField("tags", adminT("keywords"), {
									max: 1000,
									hint: adminT("separateWithCommasEGChOH"),
								})}
							</AdminSection>
						</div>

						<div className="qt-editor-col">
							<AdminSection
								title={adminT("videoIllustration")}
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
											alt={adminT("previewIllustration")}
											onError={() => setThumbPreviewFailed(true)}
										/>
									) : (
										<div className="qt-dict-preview-empty">
											<Video size={26} aria-hidden="true" />
											<span>{adminT("enterAValidVideoUrlToPreview")}</span>
										</div>
									)}
								</div>
								{previewVideoUrl && videoPreviewFailed && (
									<p className="qt-field-hint m-0" role="status">
										{adminT("videoCouldnTLoadCheckTheUrl")}</p>
								)}
								{renderField("videoUrl", "URL video", {
									max: 2000,
									type: "url",
									required: true,
									hint: adminT("signMediaTenTuMp4OrHttps"),
								})}
								{renderField("thumbnailUrl", adminT("imageUrl"), {
									max: 2000,
									type: "url",
									hint: adminT("optional"),
								})}
							</AdminSection>

							<AdminSection
								title={adminT("categoryStatus")}
								icon={<Shapes size={19} aria-hidden="true" />}
							>
								{optionsReady && options.length === 0 && (
									<p className="m-0 text-sm text-muted-foreground">
										{adminT("createAnActiveCategoryBeforeAddingAnEntry")}</p>
								)}
								<AdminSelectField
									label={adminT("category")}
									value={fields.category}
									searchable
									disabled={saving || !optionsReady}
									error={adminLabel(fieldErrors.category)}
									testId="admin-field-category"
									options={options.map((opt) => ({
										value: recordId(opt._id),
										label: String(opt.name ?? recordId(opt._id)),
									}))}
									onChange={(val) => updateField("category", val)}
								/>
								<div className="qt-dict-meta-row">
									<AdminSelectField
										label={adminT("difficulty")}
										value={fields.difficulty}
										disabled={saving}
										testId="admin-field-difficulty"
										options={DICTIONARY_DIFFICULTIES.map((d) => ({
											value: d,
											label: adminLabel(adminStatusLabels[d] ?? d),
										}))}
										onChange={(val) => updateField("difficulty", val)}
									/>
									<AdminSelectField
										label={adminT("status")}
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
												label: adminLabel(adminStatusLabels[st] ?? st),
											}))}
										onChange={(val) => updateField("status", val)}
									/>
								</div>
								<p className="m-0 text-xs text-muted-foreground">
									{auth.can("content:publish")
										? adminT("publishedEntriesAppearInThePublicDictionaryImmediately")
										: adminT("youCanOnlySaveDraftsAReviewerMust")}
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
								title={adminT("categoryDetails")}
								icon={<Folder size={20} aria-hidden="true" />}
							>
								{renderField("name", adminT("categoryName"), { max: 50 })}
								{renderField("slug", "Slug", {
									max: 80,
									hint: "VD: giao-tiep",
								})}
								{renderField("description", adminT("description"), { lines: 3, max: 500 })}
								<AdminSelectField label={adminT("parentCategory130")} value={fields.parentId || ""} disabled={saving || !optionsReady}
									options={[{value: "", label: adminT("noParentCategory")}, ...options.filter(option => recordId(option._id) !== recordId(existing._id)).map(option => ({value: recordId(option._id), label: String(option.name)}))]}
									onChange={value => updateField("parentId", value)} />
							</AdminSection>
						</div>

						<div className="qt-editor-col">
							<AdminSection
								title={adminT("orderAndVisibility")}
								icon={<ArrowDownWideNarrow size={20} aria-hidden="true" />}
							>
								{renderField("sortOrder", adminT("displayOrder"), {
									max: 5,
									type: "number",
								})}
								<AdminSelectField
									label={adminT("status")}
									value={fields.status}
									disabled={saving}
									testId="admin-field-status"
									options={["ACTIVE", "ARCHIVED"].map((st) => ({
										value: st,
										label: adminLabel(adminStatusLabels[st] ?? st),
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
							{adminT("shortcut")}{" "}<kbd>Ctrl</kbd> + <kbd>Enter</kbd> {" "}{adminT("toSave")}</span>
					)}
					<div className="qt-editor-action-btns">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={saving}
							onClick={onCancel}
						>
							{adminT("cancel")}</button>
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
										? adminT("saving")
										: adminT("saveAndAddAnotherWord")}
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
									? adminT("saving")
									: editing
										? adminT("saveChanges")
										: adminT("create")}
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
					ariaLabel={adminT("saveChanges140")}
					testId="admin-editor-confirm-dialog"
					panelClassName="qt-dialog"
				>
					<h2>{adminT("saveChanges140")}</h2>
					<p>
						{resource === "users"
							? adminT("changesToAnAccountSRoleOrStatus")
							: adminT("yourEditsWillBeSavedToTheDictionary")}
					</p>
					<div className="qt-dialog-actions">
						<button
							type="button"
							className="qt-btn qt-btn-outline"
							disabled={saving}
							onClick={() => setPendingConfirm(null)}
						>
							{adminT("cancel")}</button>
						<button
							type="button"
							className="qt-btn qt-btn-primary"
							disabled={saving}
							data-testid="admin-editor-confirm-save"
							onClick={() =>
								void submitPayload(pendingConfirm.targetId, pendingConfirm.body)
							}
						>
							{saving ? adminT("saving") : adminT("confirmSave")}
						</button>
					</div>
				</ModalDialog>
			)}
		</div>
	);
}
