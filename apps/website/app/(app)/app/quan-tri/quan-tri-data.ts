function record(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

const staffDefaultPermissions = new Set([
	"staff:access",
	"dictionary:read",
	"dictionary:write",
	"content:publish",
	"categories:read",
	"categories:write",
	"collections:read",
	"collections:moderate",
]);

export type AdminAuth = {
	id: string;
	email: string;
	displayName: string;
	role: string;
	customRoleId: string | null;
	customRoleName: string | null;
	permissions: string[];
	isAdmin: boolean;
	isStaff: boolean;
	can: (permission: string) => boolean;
};

export function hasAdminPermission(
	role: string,
	customRoleId: string | null,
	permissions: readonly string[],
	permission: string,
): boolean {
	if (customRoleId && customRoleId.trim().length > 0) {
		return permissions.includes(permission);
	}
	const normalized = role.trim().toUpperCase();
	if (normalized === "ADMIN") return true;
	if (normalized === "STAFF") return staffDefaultPermissions.has(permission);
	return false;
}

export function decodeAdminAuth(value: unknown): AdminAuth {
	const root = record(value);
	const user = record(root?.user) ?? root ?? {};
	const id =
		typeof user.id === "string"
			? user.id
			: typeof user._id === "string"
				? user._id
				: "";
	const email = typeof user.email === "string" ? user.email : "";
	const displayName =
		typeof user.displayName === "string" ? user.displayName : "";
	const role =
		typeof user.role === "string" ? user.role.trim().toUpperCase() : "USER";
	const customRoleId =
		typeof user.customRoleId === "string" && user.customRoleId.trim().length > 0
			? user.customRoleId.trim()
			: null;
	const customRoleName =
		typeof user.customRoleName === "string" &&
		user.customRoleName.trim().length > 0
			? user.customRoleName.trim()
			: null;
	const permissions = Array.isArray(user.permissions)
		? user.permissions.filter((item): item is string => typeof item === "string")
		: [];
	const can = (permission: string) =>
		hasAdminPermission(role, customRoleId, permissions, permission);
	const isAdmin = can("admin:access");
	const isStaff = can("staff:access") || isAdmin;
	return {
		id,
		email,
		displayName,
		role,
		customRoleId,
		customRoleName,
		permissions,
		isAdmin,
		isStaff,
		can,
	};
}

export type AdminStats = {
	usersTotal: number;
	contentTotal: number;
	contentPublished: number;
	contentPending: number;
	sessionsActive: number;
};

function safeCount(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.trunc(value)
		: 0;
}

export function decodeAdminStats(value: unknown): AdminStats {
	const root = record(value) ?? {};
	const users = record(root.users);
	const content = record(root.content);
	const sessions = record(root.sessions);
	return {
		usersTotal: safeCount(users?.total ?? root.totalUsers),
		contentTotal: safeCount(content?.total ?? root.totalSigns),
		contentPublished: safeCount(content?.published),
		contentPending: safeCount(content?.pending ?? root.pendingSigns),
		sessionsActive: safeCount(sessions?.active),
	};
}

export type DashboardStatCard = {
	id: "users" | "dictionary" | "published" | "pending" | "sessions";
	label: string;
	value: number;
};

export function buildDashboardStatCards(
	auth: AdminAuth,
	stats: AdminStats,
): DashboardStatCard[] {
	const cards: DashboardStatCard[] = [];
	if (auth.isAdmin && auth.can("users:read")) {
		cards.push({ id: "users", label: "Tài khoản", value: stats.usersTotal });
	}
	if (auth.can("dictionary:read")) {
		cards.push(
			{ id: "dictionary", label: "Mục từ điển", value: stats.contentTotal },
			{ id: "published", label: "Đã xuất bản", value: stats.contentPublished },
			{ id: "pending", label: "Bản nháp", value: stats.contentPending },
		);
	}
	if (auth.isAdmin && auth.can("sessions:read")) {
		cards.push({
			id: "sessions",
			label: "Phiên hoạt động",
			value: stats.sessionsActive,
		});
	}
	return cards;
}

export type AdminModuleCard = {
	key:
		| "users"
		| "roles"
		| "dictionary"
		| "categories"
		| "collections"
		| "sessions"
		| "content";
	title: string;
	subtitle: string;
	href: string;
	migrated: boolean;
};

export function buildAdminModules(auth: AdminAuth): AdminModuleCard[] {
	const modules: AdminModuleCard[] = [];
	if (auth.isAdmin && auth.can("users:read")) {
		modules.push({
			key: "users",
			title: "Tài khoản",
			subtitle: "Tạo tài khoản, gán role và khóa tài khoản",
			href: "/legacy-web#/admin/users",
			migrated: false,
		});
	}
	if (auth.isAdmin && auth.can("roles:read")) {
		modules.push({
			key: "roles",
			title: "Role & phân quyền",
			subtitle: "Tạo role tùy chỉnh và chọn bộ quyền",
			href: "/legacy-web#/admin/roles",
			migrated: false,
		});
	}
	if (auth.can("dictionary:read")) {
		modules.push({
			key: "dictionary",
			title: "Từ điển",
			subtitle: "Thêm, sửa, xóa và xuất bản mục từ",
			href: "/legacy-web#/admin/dictionary",
			migrated: false,
		});
	}
	if (auth.can("categories:read")) {
		modules.push({
			key: "categories",
			title: "Danh mục",
			subtitle: "Sắp xếp và quản lý chủ đề từ điển",
			href: "/legacy-web#/admin/categories",
			migrated: false,
		});
	}
	if (auth.can("collections:read")) {
		modules.push({
			key: "collections",
			title: "Bộ sưu tập công khai",
			subtitle: "Xem nội dung, xử lý báo cáo và kiểm duyệt chia sẻ",
			href: "/legacy-web#/admin/collections",
			migrated: false,
		});
	}
	if (auth.isAdmin && auth.can("sessions:read")) {
		modules.push({
			key: "sessions",
			title: "Phiên đăng nhập",
			subtitle: "Thu hồi refresh token và đăng xuất thiết bị",
			href: "/legacy-web#/admin/sessions",
			migrated: false,
		});
	}
	if (auth.can("dictionary:read")) {
		modules.push({
			key: "content",
			title: "Duyệt nội dung",
			subtitle: "Kiểm tra và xuất bản bản nháp",
			href: "/app/quan-tri/noi-dung",
			migrated: true,
		});
	}
	return modules;
}

export type StaffQuickAction = {
	key: "review-pending" | "manage-content" | "view-users";
	title: string;
	subtitle: string;
	href: string;
};

export function buildStaffQuickActions(auth: AdminAuth): StaffQuickAction[] {
	const actions: StaffQuickAction[] = [];
	if (auth.can("dictionary:read")) {
		actions.push(
			{
				key: "review-pending",
				title: "Xét duyệt nội dung",
				subtitle: "Xem danh sách chờ duyệt",
				href: "/app/quan-tri/noi-dung?filter=pending",
			},
			{
				key: "manage-content",
				title: "Quản lý nội dung",
				subtitle: "Xem, tạo và cập nhật mục từ điển",
				href: "/app/quan-tri/noi-dung",
			},
		);
	}
	if (auth.isAdmin && auth.can("users:read")) {
		actions.push({
			key: "view-users",
			title: "Xem người dùng",
			subtitle: "Tra cứu danh sách người dùng",
			href: "/app/quan-tri/nguoi-dung",
		});
	}
	return actions;
}

export type StaffResource = "content" | "users";

export const contentStatusFilters = [
	{ id: "", label: "Tất cả" },
	{ id: "DRAFT", label: "Bản nháp" },
	{ id: "PUBLISHED", label: "Đã xuất bản" },
	{ id: "ARCHIVED", label: "Lưu trữ" },
] as const;

export function formatStaffStatus(status: unknown): string {
	const raw = typeof status === "string" ? status.trim() : "";
	switch (raw.toUpperCase()) {
		case "DRAFT":
		case "PENDING":
			return "Bản nháp";
		case "PUBLISHED":
		case "APPROVED":
			return "Đã xuất bản";
		case "ARCHIVED":
			return "Lưu trữ";
		case "REJECTED":
			return "Đã từ chối";
		case "ACTIVE":
			return "Hoạt động";
		case "INACTIVE":
			return "Tạm ngưng";
		case "SUSPENDED":
		case "LOCKED":
			return "Đã khóa";
		case "":
			return "Không rõ";
		default:
			return raw;
	}
}

export function buildStaffListUrl({
	resource,
	page = 1,
	limit = 20,
	search = "",
	status = "",
}: {
	resource: StaffResource;
	page?: number;
	limit?: number;
	search?: string;
	status?: string;
}): `/api/v1/${string}` {
	const params = new URLSearchParams();
	params.set("page", String(Math.max(1, Math.trunc(page))));
	params.set("limit", String(Math.max(1, Math.trunc(limit))));
	const trimmedSearch = search.trim();
	if (trimmedSearch.length > 0) {
		params.set("search", trimmedSearch);
	}
	const trimmedStatus = status.trim();
	if (resource === "content" && trimmedStatus.length > 0) {
		params.set("status", trimmedStatus);
	}
	return `/api/v1/staff/${resource}?${params.toString()}`;
}

export type StaffListItem = {
	id: string;
	title: string;
	subtitle: string;
	status: string;
};

export type StaffListPage = {
	items: StaffListItem[];
	total: number;
	page: number;
	pages: number;
};

function nonEmptyString(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

export function decodeStaffListItem(
	value: unknown,
	resource: StaffResource,
): StaffListItem | undefined {
	const row = record(value);
	if (!row) return undefined;
	const id = nonEmptyString(row._id) ?? nonEmptyString(row.id);
	if (!id) return undefined;
	const title =
		nonEmptyString(row.word) ??
		nonEmptyString(row.displayName) ??
		nonEmptyString(row.title) ??
		nonEmptyString(row.name) ??
		nonEmptyString(row.email) ??
		"Không có tiêu đề";
	const status = nonEmptyString(row.status) ?? "";
	const subtitle =
		resource === "users"
			? (nonEmptyString(row.email) ??
				(row.isGuest === true
					? "Tài khoản khách"
					: formatStaffStatus(row.status)))
			: formatStaffStatus(row.status ?? row.role);
	return { id, title, subtitle, status };
}

export function decodeStaffPage(
	value: unknown,
	resource: StaffResource,
): StaffListPage {
	const root = record(value) ?? {};
	const rawItems = Array.isArray(root.items)
		? root.items
		: Array.isArray(root.users)
			? root.users
			: [];
	const items: StaffListItem[] = [];
	for (const raw of rawItems) {
		const decoded = decodeStaffListItem(raw, resource);
		if (decoded) items.push(decoded);
	}
	const pagination = record(root.pagination);
	const total = safeCount(pagination?.total ?? root.total ?? items.length);
	const page = Math.max(1, safeCount(pagination?.page ?? root.page) || 1);
	const pages = Math.max(
		1,
		safeCount(pagination?.pages ?? pagination?.totalPages ?? root.pages) || 1,
	);
	return { items, total, page, pages };
}

export type StaffContentDetail = {
	id: string;
	word: string;
	definition: string;
	status: string;
	statusLabel: string;
	examples: string;
	instructions: string;
	videoUrl: string;
	createdBy: string;
};

export function decodeStaffContentDetail(value: unknown): StaffContentDetail {
	const root = record(value);
	const item = record(root?.item) ?? root ?? {};
	const id = nonEmptyString(item._id) ?? nonEmptyString(item.id) ?? "";
	const word = nonEmptyString(item.word) ?? "Chưa có";
	const definition = nonEmptyString(item.definition) ?? "Chưa có";
	const status = nonEmptyString(item.status) ?? "";
	const statusLabel = formatStaffStatus(status);
	let examples = "Chưa có";
	if (Array.isArray(item.examples)) {
		const parts = item.examples
			.map((entry) => (typeof entry === "string" ? entry.trim() : ""))
			.filter((entry) => entry.length > 0);
		if (parts.length > 0) examples = parts.join("; ");
	} else if (nonEmptyString(item.examples)) {
		examples = nonEmptyString(item.examples) ?? "Chưa có";
	}
	const instructions = nonEmptyString(item.instructions) ?? "Chưa có";
	const videoUrl = nonEmptyString(item.videoUrl) ?? "Chưa có";
	const creator = item.createdBy;
	const creatorRecord = record(creator);
	const createdBy =
		nonEmptyString(creatorRecord?._id) ??
		nonEmptyString(creatorRecord?.id) ??
		nonEmptyString(creator) ??
		"";
	return {
		id,
		word,
		definition,
		status,
		statusLabel,
		examples,
		instructions,
		videoUrl,
		createdBy,
	};
}

export function canEditStaffContent(
	auth: AdminAuth,
	detail: StaffContentDetail,
): boolean {
	if (!auth.can("dictionary:write")) return false;
	if (auth.isAdmin) return true;
	return Boolean(auth.id && detail.createdBy && detail.createdBy === auth.id);
}

export type StaffUserDetail = {
	id: string;
	displayName: string;
	email: string;
	role: string;
	statusLabel: string;
};

export function decodeStaffUserDetail(value: unknown): StaffUserDetail {
	const root = record(value);
	const item = record(root?.item) ?? record(root?.user) ?? root ?? {};
	const id = nonEmptyString(item._id) ?? nonEmptyString(item.id) ?? "";
	const displayName = nonEmptyString(item.displayName) ?? "Chưa có";
	const email =
		nonEmptyString(item.email) ??
		(item.isGuest === true ? "Chưa đăng ký (Khách)" : "Chưa có");
	const role =
		nonEmptyString(item.customRoleName) ??
		nonEmptyString(item.role) ??
		"Chưa có";
	const statusLabel = formatStaffStatus(item.status);
	return {
		id,
		displayName,
		email,
		role,
		statusLabel,
	};
}

export function validateRejectReason(reason: string): string | null {
	const trimmed = reason.trim();
	if (trimmed.length === 0) return "Vui lòng nhập lý do.";
	if (trimmed.length > 1000) return "Lý do tối đa 1000 ký tự.";
	return null;
}
