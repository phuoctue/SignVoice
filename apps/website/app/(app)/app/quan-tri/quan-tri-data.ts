import {validateMeaningText, type MeaningEnSource, type MeaningEnStatus} from "@signvoice/api-client/dictionary-meaning";

function record(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

const staffDefaultPermissions = new Set([
	"rewards:read",
	"rewards:write",
	"teachers:review",
	"staff:access",
	"dictionary:read",
	"dictionary:write",
	"content:publish",
	"categories:read",
	"categories:write",
	"collections:read",
	"collections:moderate",
	"learning:read",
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
	const isStaff =
		can("staff:access") ||
		isAdmin ||
		can("dictionary:read") ||
		can("categories:read") ||
		can("learning:read") ||
		can("themes:read");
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
  unavailableGroups?: string[];
  contentPendingReview?: number;
  learning?: {activeLearners7Days: number; rememberedWords: number; cameraAttempts7Days: number};
  reports?: {open:number;inReview:number;resolved:number;rejected:number};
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
  const learning = record(record(value)?.learning);
	const root = record(value) ?? {};
	const users = record(root.users);
	const content = record(root.content);
	const sessions = record(root.sessions);
	const reports = record(root.reports);
	return {
		...(reports ? {reports:{open:safeCount(reports.open),inReview:safeCount(reports.inReview),resolved:safeCount(reports.resolved),rejected:safeCount(reports.rejected)}} : {}),
		usersTotal: safeCount(users?.total ?? root.totalUsers),
		contentTotal: safeCount(content?.total ?? root.totalSigns),
		contentPublished: safeCount(content?.published),
		contentPending: safeCount(content?.pending ?? root.pendingSigns),
    contentPendingReview: safeCount(content?.pendingReview ?? content?.pending),
    learning: {activeLearners7Days: safeCount(learning?.activeLearners7Days), rememberedWords: safeCount(learning?.rememberedWords), cameraAttempts7Days: safeCount(learning?.cameraAttempts7Days)},
		sessionsActive: safeCount(sessions?.active),
    ...(Array.isArray(root.unavailableGroups) ? {unavailableGroups: root.unavailableGroups.filter((group): group is string => typeof group === "string" && ["sessions", "reports", "learning"].includes(group))} : {}),
	};
}

export type DashboardStatCard = {
	id: "users" | "dictionary" | "published" | "sessions";
	label: string;
	hint: string;
	href: `/app/quan-tri${string}`;
	value: number;
};

export function buildDashboardStatCards(
	auth: AdminAuth,
	stats: AdminStats,
): DashboardStatCard[] {
	const cards: DashboardStatCard[] = [];
	if (auth.isAdmin && auth.can("users:read")) {
		cards.push({
			id: "users",
			label: "Số tài khoản",
			hint: "Xem danh sách tài khoản",
			href: "/app/quan-tri/tai-khoan",
			value: stats.usersTotal,
		});
	}
	if (auth.can("dictionary:read")) {
		cards.push(
			{
				id: "dictionary",
				label: "Tổng mục từ điển",
				hint: "Quản lý mục từ & media",
				href: "/app/quan-tri/tu-dien",
				value: stats.contentTotal,
			},
			{
				id: "published",
				label: "Số mục đã xuất bản",
				hint: "Xem mục từ đã xuất bản",
				href: "/app/quan-tri/tu-dien?status=PUBLISHED",
				value: stats.contentPublished,
			},
		);
	}
	if (auth.isAdmin && auth.can("sessions:read")) {
		cards.push({
			id: "sessions",
			label: "Phiên đăng nhập hoạt động",
			hint: "Kiểm tra & thu hồi phiên",
			href: "/app/quan-tri/phien-dang-nhap",
			value: stats.sessionsActive,
		});
	}
	return cards;
}

export type DashboardDraftItem = {
	id: string;
	word: string;
	category: string;
	author: string;
};

export function decodeDashboardDrafts(value: unknown): {
	items: DashboardDraftItem[];
	total: number;
} {
	const root = record(value) ?? {};
	const rawItems = Array.isArray(root.items) ? root.items : [];
	const items: DashboardDraftItem[] = [];
	for (const entry of rawItems) {
		const row = record(entry);
		if (!row) continue;
		const id = recordId(row._id) || recordId(row.id);
		if (!id) continue;
		const word =
			typeof row.word === "string" && row.word.trim()
				? row.word.trim()
				: "Bản nháp chưa đặt tên";
		const cat = record(row.categoryId);
		const category =
			cat && typeof cat.name === "string" && cat.name.trim()
				? cat.name.trim()
				: "Từ điển";
		const creator = record(row.createdBy);
		const author =
			creator && typeof creator.displayName === "string" && creator.displayName.trim()
				? creator.displayName.trim()
				: creator && typeof creator.email === "string" && creator.email.trim()
					? creator.email.trim()
					: "";
		items.push({ id, word, category, author });
	}
	const pagination = record(root.pagination);
	const total = safeCount(pagination?.total ?? root.total ?? items.length);
	return { items, total };
}

export type DashboardReportedCollection = {
	id: string;
	name: string;
	subtitle: string;
	openReports: number;
};

export function decodeDashboardReportedCollections(value: unknown): {
	items: DashboardReportedCollection[];
	total: number;
} {
	const root = record(value) ?? {};
	const rawItems = Array.isArray(root.items) ? root.items : [];
	const items: DashboardReportedCollection[] = [];
	for (const entry of rawItems) {
		const row = record(entry);
		if (!row) continue;
		const id = recordId(row._id) || recordId(row.id);
		if (!id) continue;
		const name =
			typeof row.name === "string" && row.name.trim()
				? row.name.trim()
				: "Bộ sưu tập công khai";
		items.push({
			id,
			name,
			subtitle: `${safeCount(row.wordCount)} từ thư viện`,
			openReports: safeCount(row.openReports),
		});
	}
	const pagination = record(root.pagination);
	const total = safeCount(pagination?.total ?? root.total ?? items.length);
	return { items, total };
}

export type AdminBadgeVariant =
	| "blue"
	| "teal"
	| "green"
	| "amber"
	| "red"
	| "neutral";

export function adminStatusTone(status: unknown): AdminBadgeVariant {
	const upper = typeof status === "string" ? status.trim().toUpperCase() : "";
	switch (upper) {
		case "ACTIVE":
		case "PUBLISHED":
		case "APPROVED":
		case "CLEAR":
		case "RESOLVED":
			return "green";
		case "DRAFT":
		case "PENDING":
		case "HIDDEN":
		case "OPEN":
			return "amber";
		case "SUSPENDED":
		case "LOCKED":
		case "BLOCKED":
		case "REJECTED":
		case "DELETED":
			return "red";
		case "ADMIN":
			return "blue";
		case "STAFF":
			return "teal";
		default:
			return "neutral";
	}
}

export const adminStatusLabels: Record<string, string> = {
	ACTIVE: "Hoạt động",
	SUSPENDED: "Đã khóa",
	DELETED: "Đã xóa",
	DRAFT: "Chưa xuất bản",
	PUBLISHED: "Đã xuất bản",
	ARCHIVED: "Lưu trữ",
	BEGINNER: "Cơ bản",
	INTERMEDIATE: "Trung bình",
	ADVANCED: "Nâng cao",
};

export const adminPermissionLabels: Record<string, string> = {
  "demo:record": "Quay demo",
  "themes:read": "themesPermRead",
  "themes:write": "themesPermWrite",
  "teachers:review": "Duyệt giáo viên",
  "rewards:read": "Xem phần thưởng, lượt cấp và thống kê",
  "rewards:write": "Quản lý phần thưởng, kho mã và cấp/thu hồi",
	"learning:read": "Xem quản trị học tập",
	"learning:write": "Sửa chủ đề học tập (tên, mô tả, ẩn/hiện, thứ tự)",
	"admin:access": "Quản trị tài khoản, vai trò và phiên đăng nhập (ADMIN)",
	"staff:access": "Truy cập tab Quản trị nội dung (STAFF)",
	"users:read": "Xem tài khoản",
	"users:write": "Thêm, sửa, xóa tài khoản và gán vai trò",
	"roles:read": "Xem vai trò",
	"roles:write": "Thêm, sửa, xóa vai trò",
	"dictionary:read": "Xem toàn bộ từ điển",
	"dictionary:write": "Thêm, sửa, xóa mục từ điển",
	"content:publish": "Xuất bản và quản lý nội dung công khai",
	"categories:read": "Xem danh mục",
	"categories:write": "Thêm, sửa, xóa danh mục",
	"sessions:read": "Xem phiên đăng nhập",
	"sessions:write": "Thu hồi phiên đăng nhập",
	"collections:read": "Xem bộ công khai, báo cáo và lịch sử kiểm duyệt",
	"collections:moderate": "Ẩn, chặn, khôi phục bộ và xử lý báo cáo",
};

export const adminPermissionGroups: ReadonlyArray<{
	title: string;
	permissions: readonly string[];
}> = [
  {title: "Quay demo", permissions: ["demo:record"]},
  {title: "themesNav", permissions: ["themes:read", "themes:write"]},
  {title: "Duyệt giáo viên", permissions: ["teachers:review"]},
  {title: "Phần thưởng", permissions: ["rewards:read", "rewards:write"]},
	{
		title: "Khu vực truy cập",
		permissions: ["admin:access", "staff:access"],
	},
	{
		title: "Tài khoản và phiên đăng nhập",
		permissions: [
			"users:read",
			"users:write",
			"sessions:read",
			"sessions:write",
		],
	},
	{
		title: "Vai trò và phân quyền",
		permissions: ["roles:read", "roles:write"],
	},
	{
		title: "Từ điển và xuất bản",
		permissions: ["dictionary:read", "dictionary:write", "content:publish"],
	},
	{
		title: "Danh mục",
		permissions: ["categories:read", "categories:write"],
	},
	{
		title: "Bộ sưu tập công khai",
		permissions: ["collections:read", "collections:moderate"],
	},
	{
		title: "Quản trị học tập",
		permissions: ["learning:read", "learning:write"],
	},
];

export type AdminResourceType =
	| "users"
	| "roles"
	| "dictionary"
	| "categories"
	| "sessions";

export const adminResourceMeta: Record<
	AdminResourceType,
	{
		title: string;
		description: string;
		adminOnly: boolean;
	}
> = {
	users: {
		title: "Tài khoản",
		description: "Tạo tài khoản, gán vai trò và khóa tài khoản",
		adminOnly: true,
	},
	roles: {
		title: "Vai trò & phân quyền",
		description: "Tạo vai trò tùy chỉnh và chọn bộ quyền",
		adminOnly: true,
	},
	dictionary: {
		title: "Từ điển",
		description: "Thêm, sửa, xóa và xuất bản mục từ",
		adminOnly: false,
	},
	categories: {
		title: "Danh mục",
		description: "Sắp xếp và quản lý chủ đề từ điển",
		adminOnly: false,
	},
	sessions: {
		title: "Phiên đăng nhập",
		description: "Xem thiết bị và thu hồi phiên",
		adminOnly: true,
	},
};

export type AdminModuleCard = {
	key:
		| "teachers"
		| "users"
		| "roles"
		| "dictionary"
		| "contentReview"
		| "categories"
		| "collections"
		| "learning"
    | "rewards"
		| "themes"
		| "sessions"
		| "content";
	title: string;
	href: string;
};

export function buildAdminModules(auth: AdminAuth): AdminModuleCard[] {
	const modules: AdminModuleCard[] = [];
  if (auth.can('teachers:review')) modules.push({key: 'teachers', title: 'Duyệt giáo viên', href: '/app/quan-tri/giao-vien'});
  if (auth.can("rewards:read")) modules.push({key: "rewards", title: "Phần thưởng", href: "/app/quan-tri/phan-thuong"});
  if (auth.can("themes:read")) modules.push({key: "themes", title: "themesNav", href: "/app/quan-tri/giao-dien"});
	if (auth.isAdmin && auth.can("users:read")) {
		modules.push({
			key: "users",
			title: "Tài khoản",
			href: "/app/quan-tri/tai-khoan",
		});
	}
	if (auth.isAdmin && auth.can("roles:read")) {
		modules.push({
			key: "roles",
			title: "Vai trò & Phân quyền",
			href: "/app/quan-tri/vai-tro",
		});
	}
	if (auth.can("dictionary:read")) {
		modules.push(
			{
				key: "dictionary",
				title: "Từ điển",
				href: "/app/quan-tri/tu-dien",
			},
			{
				key: "contentReview",
				title: "Duyệt nội dung",
				href: "/app/quan-tri/duyet-noi-dung",
			},
		);
	}
	if (auth.can("categories:read")) {
		modules.push({
			key: "categories",
			title: "Danh mục",
			href: "/app/quan-tri/danh-muc",
		});
	}
	if (auth.can("collections:read")) {
		modules.push({
			key: "collections",
			title: "Bộ sưu tập công khai",
			href: "/app/quan-tri/bo-suu-tap",
		});
	}
	if (auth.can("learning:read")) {
		modules.push({
			key: "learning",
			title: "Học tập",
			href: "/app/quan-tri/hoc-tap",
		});
	}
	if (auth.isAdmin && auth.can("sessions:read")) {
		modules.push({
			key: "sessions",
			title: "Phiên đăng nhập",
			href: "/app/quan-tri/phien-dang-nhap",
		});
	}
	return modules;
}

export type StaffResource = "content" | "users";

export const contentStatusFilters = [
	{ id: "", label: "Tất cả" },
	{ id: "PUBLISHED", label: "Đã xuất bản" },
	{ id: "ARCHIVED", label: "Lưu trữ" },
] as const;

export function formatStaffStatus(status: unknown): string {
	const raw = typeof status === "string" ? status.trim() : "";
	switch (raw.toUpperCase()) {
		case "DRAFT":
		case "PENDING":
			return "Chưa xuất bản";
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
	creatorName: string;
	createdAt: string;
	id: string;
	word: string;
	definition: string;
	status: string;
	statusLabel: string;
	examples: string;
	instructions: string;
	videoUrl: string;
	createdBy: string;
	rawRecord: AdminRecord;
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
	const usageExample = nonEmptyString(item.usageExample);
	if (usageExample) {
		examples = usageExample;
	} else if (Array.isArray(item.examples)) {
		const parts = item.examples
			.map((entry) => (typeof entry === "string" ? entry.trim() : ""))
			.filter((entry) => entry.length > 0);
		if (parts.length > 0) examples = parts.join("; ");
	} else if (nonEmptyString(item.examples)) {
		examples = nonEmptyString(item.examples) ?? "Chưa có";
	}
	const instructions =
		nonEmptyString(item.instructionText) ?? nonEmptyString(item.notes) ?? nonEmptyString(item.instructions) ?? "Chưa có";
	const videoUrl = nonEmptyString(item.videoUrl) ?? "Chưa có";
	const creator = item.createdBy;
	const creatorRecord = record(creator);
	const createdBy =
		nonEmptyString(creatorRecord?._id) ??
		nonEmptyString(creatorRecord?.id) ??
		nonEmptyString(creator) ??
		"";
	return {
		creatorName: nonEmptyString(creatorRecord?.displayName) ?? 'Chưa rõ',
		createdAt: nonEmptyString(item.createdAt) ?? '',
		id,
		word,
		definition,
		status,
		statusLabel,
		examples,
		instructions,
		videoUrl,
		createdBy,
		rawRecord: item,
	};
}

export function canEditStaffContent(
	auth: AdminAuth,
	detail: StaffContentDetail,
): boolean {
	if (!auth.can("dictionary:write")) return false;
	if (
		detail.status.toUpperCase() === "PUBLISHED" &&
		!auth.can("content:publish")
	) {
		return false;
	}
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
	if (trimmed.length > 500) return "Lý do tối đa 500 ký tự.";
	return null;
}

export type AdminRecord = Record<string, unknown>;

export type AdminPageData = {
	items: AdminRecord[];
	page: number;
	pages: number;
	total: number;
};

export function recordId(value: unknown): string {
	const map = record(value);
	if (map && typeof map._id === "string") return map._id.trim();
	if (map && typeof map.id === "string") return map.id.trim();
	if (typeof value === "string") return value.trim();
	return "";
}

export function buildAdminListUrl(
	resource: AdminResourceType,
	{
		page = 1,
		limit = 20,
		search = "",
		status = "",
		role = "",
	}: {
		page?: number;
		limit?: number;
		search?: string;
		status?: string;
		role?: string;
	} = {},
): `/api/v1/${string}` {
	const params = new URLSearchParams();
	params.set("page", String(Math.max(1, Math.trunc(page))));
	params.set("limit", String(Math.max(1, Math.trunc(limit))));
	const trimmedSearch = search.trim();
	if (trimmedSearch.length > 0) {
		params.set("search", trimmedSearch);
	}
	const trimmedStatus = status.trim();
	if (resource === "users" && role) params.set(role.startsWith("custom:") ? "customRoleId" : "role", role.replace(/^custom:/, ""));
	if (trimmedStatus.length > 0) {
		params.set("status", trimmedStatus);
	}
	return `/api/v1/admin/${resource}?${params.toString()}`;
}

export function decodeAdminPageData(
	value: unknown,
	resource: AdminResourceType,
): AdminPageData {
	if (Array.isArray(value)) {
		const items = value
			.map((entry) => record(entry))
			.filter((entry): entry is AdminRecord => entry !== undefined);
		return {
			items,
			page: 1,
			pages: 1,
			total: items.length,
		};
	}
	const root = record(value) ?? {};
	const key =
		resource === "users"
			? "users"
			: resource === "sessions"
				? "sessions"
				: "items";
	const rawList = Array.isArray(root[key])
		? (root[key] as unknown[])
		: Array.isArray(root.items)
			? (root.items as unknown[])
			: [];
	const items = rawList
		.map((entry) => record(entry))
		.filter((entry): entry is AdminRecord => entry !== undefined);
	const pagination = record(root.pagination);
	const total = safeCount(pagination?.total ?? root.total ?? items.length);
	const page = Math.max(1, safeCount(pagination?.page ?? root.page) || 1);
	const pages = Math.max(
		1,
		safeCount(pagination?.pages ?? pagination?.totalPages ?? root.pages) || 1,
	);
	return {
		items,
		page,
		pages,
		total,
	};
}

export function decodeAdminRecordList(value: unknown): AdminRecord[] {
	if (!Array.isArray(value)) return [];
	return value
		.map((entry) => record(entry))
		.filter((entry): entry is AdminRecord => entry !== undefined);
}

export function formatAdminRecordTitle(
	resource: AdminResourceType,
	row: AdminRecord,
): string {
	switch (resource) {
		case "users":
			return typeof row.displayName === "string" && row.displayName.trim()
				? row.displayName.trim()
				: "Tài khoản";
		case "dictionary":
			return typeof row.word === "string" && row.word.trim()
				? row.word.trim()
				: "Mục từ";
		case "sessions": {
			const user = record(row.userId);
			if (user && typeof user.displayName === "string" && user.displayName.trim()) {
				return user.displayName.trim();
			}
			return "Phiên đăng nhập";
		}
		case "roles":
		case "categories":
			return typeof row.name === "string" && row.name.trim()
				? row.name.trim()
				: "Chưa đặt tên";
	}
}

export function resolveAdminUserRoleLabel(
	row: AdminRecord,
	roles: readonly AdminRecord[],
  label: (value: string) => string = value => value,
): string {
	const customId = recordId(row.customRoleId);
	for (const role of roles) {
		if (recordId(role._id) === customId && typeof role.name === "string") {
			return role.name;
		}
	}
	if (customId.length > 0) return label("Role tùy chỉnh");
	return typeof row.role === "string" ? row.role : "USER";
}

export function formatAdminRecordSubtitle(
	resource: AdminResourceType,
	row: AdminRecord,
	roles: readonly AdminRecord[] = [],
): string {
	const statusRaw = typeof row.status === "string" ? row.status : "";
	const statusText = adminStatusLabels[statusRaw] ?? statusRaw;
	switch (resource) {
		case "users": {
			const emailText =
				typeof row.email === "string" && row.email.trim().length > 0
					? row.email.trim()
					: "Tài khoản dùng thử";
			return `${emailText}\n${resolveAdminUserRoleLabel(row, roles)} · ${statusText}`;
		}
		case "roles": {
			const key = typeof row.key === "string" ? row.key : "";
			const permsCount = Array.isArray(row.permissions)
				? row.permissions.length
				: 0;
			const sys = row.system === true ? " · Hệ thống" : "";
			const desc = typeof row.description === "string" ? row.description : "";
			return `${key} · ${permsCount} quyền${sys}\n${desc}`;
		}
		case "dictionary": {
			const cat = record(row.categoryId);
			const catName =
				cat && typeof cat.name === "string" && cat.name.trim()
					? cat.name.trim()
					: "Danh mục";
			const def = typeof row.definition === "string" ? row.definition : "";
			return `${catName} · ${statusText}\n${def}`;
		}
		case "categories": {
			const slug = typeof row.slug === "string" ? row.slug : "";
			const wordCount = safeCount(row.wordCount);
			return `${slug} · ${statusText}\n${wordCount} mục đã xuất bản`;
		}
		case "sessions": {
			const user = record(row.userId);
			const email =
				user && typeof user.email === "string" ? user.email.trim() : "";
			const sessionType =
				typeof row.sessionType === "string" ? row.sessionType : "";
			const device =
				typeof row.deviceInfo === "string" && row.deviceInfo.trim()
					? row.deviceInfo.trim()
					: "Thiết bị";
			return `${email}\n${sessionType} · ${device}`;
		}
	}
}

export function canShowAdminRowActions(
	resource: AdminResourceType,
	row: AdminRecord,
	auth: AdminAuth,
): boolean {
	if (!auth.can(`${resource}:write`)) return false;
	if (row.system === true) return false;
	if (
		resource === "dictionary" &&
		row.status === "PUBLISHED" &&
		!auth.can("content:publish")
	) {
		return false;
	}
	return true;
}

export function canResetAdminUserPassword(
	row: AdminRecord,
	auth: AdminAuth,
): boolean {
	return (
		row.accountType === "LOCAL" &&
		row.isGuest !== true &&
		row.status !== "DELETED" &&
		recordId(row._id) !== auth.id
	);
}

export function canDeleteAdminRecord(
	resource: AdminResourceType,
	row: AdminRecord,
	auth: AdminAuth,
): boolean {
	if (resource === "users" && recordId(row._id) === auth.id) {
		return false;
	}
	return true;
}

export function validateAdminNewPassword(
	password: string,
	repeat: string,
): { password?: string; repeat?: string } | null {
	const errors: { password?: string; repeat?: string } = {};
	if (password.length < 8) {
		errors.password = "Mật khẩu cần ít nhất 8 ký tự.";
	} else if (password.length > 128) {
		errors.password = "Mật khẩu tối đa 128 ký tự.";
	} else if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
		errors.password = "Mật khẩu cần có chữ cái và chữ số.";
	}
	if (!repeat) {
		errors.repeat = "Vui lòng nhập lại mật khẩu mới.";
	} else if (repeat !== password) {
		errors.repeat = "Mật khẩu nhập lại chưa khớp.";
	}
	return Object.keys(errors).length > 0 ? errors : null;
}

export type AdminEditorFields = {
  meaningEnText?: string;
  meaningEnSource?: MeaningEnSource;
  meaningEnStatus?: MeaningEnStatus;
  instructionText?: string;
  learningGoal?: string;
  socialUse?: string;
  parentId?: string;
	name: string;
	key: string;
	description: string;
	email: string;
	displayName: string;
	password: string;
	word: string;
	definition: string;
	videoUrl: string;
	thumbnailUrl: string;
	usageExample: string;
	tags: string;
	slug: string;
	sortOrder: string;
	status: string;
	difficulty: string;
	role: string;
	category: string;
	permissions: string[];
};

export function validateAdminField(
	key: string,
	rawValue: string,
	{
		min = 0,
		max = 500,
		email = false,
		url = false,
		allowSignMedia = false,
		password = false,
	}: {
		min?: number;
		max?: number;
		email?: boolean;
		url?: boolean;
		allowSignMedia?: boolean;
		password?: boolean;
	} = {},
): string | null {
	const input = rawValue.trim();
	if (input.length < min) return `Cần ít nhất ${min} ký tự.`;
	if (input.length > max) return `Tối đa ${max} ký tự.`;
	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) {
		return "Email không hợp lệ.";
	}
	if (url && input.length > 0) {
		const isSignMedia =
			allowSignMedia &&
			/^\/sign-media\/(?!.*(?:\.\.|%2e|%2f|%5c))[^\s"'<>\\]+$/i.test(input);
		if (!isSignMedia) {
			try {
				const parsed = new URL(input);
				if (
					(parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
					!parsed.hostname
				) {
					return allowSignMedia
						? "Nhập /sign-media/... hoặc URL https hợp lệ."
						: "Nhập URL http hoặc https hợp lệ.";
				}
			} catch {
				return allowSignMedia
					? "Nhập /sign-media/... hoặc URL https hợp lệ."
					: "Nhập URL http hoặc https hợp lệ.";
			}
		}
	}
	if (password && (!/[a-zA-Z]/.test(input) || !/[0-9]/.test(input))) {
		return "Mật khẩu cần có chữ và số.";
	}
	if (key === "key") {
		const upper = input.toUpperCase();
		if (
			!/^[A-Z][A-Z0-9_]{1,39}$/.test(upper) ||
			["USER", "STAFF", "ADMIN"].includes(upper)
		) {
			return "Mã role gồm chữ, số, dấu _; không dùng USER/STAFF/ADMIN.";
		}
	}
	if (key === "slug" && !/^[a-z0-9-]+$/.test(input)) {
		return "Dùng chữ thường, số và dấu -.";
	}
	if (key === "sortOrder") {
		const num = Number(input);
		if (!Number.isInteger(num) || num < 0 || num > 10000 || !/^\d+$/.test(input)) {
			return "Nhập số nguyên từ 0 đến 10000.";
		}
	}
	return null;
}

export function validateAdminEditorForm(
	resource: Exclude<AdminResourceType, "sessions">,
	fields: AdminEditorFields,
	{
		editing,
		isGuest = false,
		ownAccount = false,
		initialFields,
	}: {
		editing: boolean;
		isGuest?: boolean;
		ownAccount?: boolean;
    initialFields?: AdminEditorFields;
	},
): { errors: Record<string, string>; body?: AdminRecord } {
	const errors: Record<string, string> = {};
	function check(
		key: keyof AdminEditorFields,
		opts?: {
			min?: number;
			max?: number;
			email?: boolean;
			url?: boolean;
			allowSignMedia?: boolean;
			password?: boolean;
		},
	) {
		const val = String(fields[key] ?? "");
		const err = validateAdminField(key, val, opts);
		if (err) errors[key] = err;
	}

	switch (resource) {
		case "roles": {
			check("name", { min: 2, max: 50 });
			check("key", { min: 2, max: 40 });
			check("description", { min: 0, max: 500 });
			if (Object.keys(errors).length > 0) return { errors };
			return {
				errors,
				body: {
					name: fields.name.trim(),
					key: fields.key.trim().toUpperCase(),
					description: fields.description.trim(),
					permissions: [...new Set(fields.permissions)],
				},
			};
		}
		case "users": {
			check("displayName", { min: 2, max: 50 });
			if (!isGuest) {
				check("email", { min: 1, max: 254, email: true });
			}
			if (!editing) {
				check("password", { min: 8, max: 128, password: true });
			}
			if (!fields.role.trim()) {
				errors.role = "Vui lòng chọn Role.";
			}
			if (Object.keys(errors).length > 0) return { errors };
			const body: AdminRecord = {
				...(isGuest ? {} : { email: fields.email.trim().toLowerCase() }),
				displayName: fields.displayName.trim(),
				...(editing ? {} : { password: fields.password }),
				...(editing && !ownAccount ? { status: fields.status } : {}),
			};
			return { errors, body };
		}
		case "dictionary": {
			check("word", { min: 1, max: 200 });
      if (fields.meaningEnText) {
        const error = validateMeaningText(fields.meaningEnText);
        if (error) errors.meaningEnText = error;
      }
			check("definition", { min: 5, max: 2000 });
			check("videoUrl", { min: 1, max: 2000, url: true, allowSignMedia: true });
			check("thumbnailUrl", {
				min: 0,
				max: 2000,
				url: true,
				allowSignMedia: true,
			});
			check("tags", { min: 0, max: 1000 });
			check("usageExample", { min: 0, max: 1000 });
      for (const key of ["instructionText", "learningGoal", "socialUse"] as const) {
        if ((fields[key]?.trim().length ?? 0) > 2000) errors[key] = "Tối đa 2000 ký tự.";
      }
			const parsedTags = fields.tags
				.trim()
				.split(",")
				.map((tag) => tag.trim())
				.filter((tag) => tag.length > 0);
			if (!errors.tags) {
				if (parsedTags.length > 20) {
					errors.tags = "Tối đa 20 từ khóa.";
				} else if (parsedTags.some((tag) => tag.length > 50)) {
					errors.tags = "Mỗi từ khóa tối đa 50 ký tự.";
				}
			}
			if (!fields.category.trim()) {
				errors.category = "Vui lòng chọn Danh mục.";
			}
			if (Object.keys(errors).length > 0) return { errors };
      const meaningKeys: (keyof AdminEditorFields)[] = ["meaningEnText", "meaningEnSource", "meaningEnStatus"];
      if (editing && initialFields && fields.meaningEnText?.trim() &&
        meaningKeys.some(key => fields[key] !== initialFields[key]) &&
        (Object.keys(fields) as (keyof AdminEditorFields)[]).every(key => meaningKeys.includes(key) ||
          JSON.stringify(fields[key]) === JSON.stringify(initialFields[key]))) {
        return {errors, body: {meaningEn: {text: fields.meaningEnText.trim(), source: fields.meaningEnSource ?? "EDITOR", status: fields.meaningEnStatus ?? "DRAFT"}}};
      }
			return {
				errors,
				body: {
					word: fields.word.trim(),
					definition: fields.definition.trim(),
          ...(fields.meaningEnText?.trim() ? {meaningEn: {text: fields.meaningEnText.trim(), source: fields.meaningEnSource ?? "EDITOR", status: fields.meaningEnStatus ?? "DRAFT"}} : {}),
					videoUrl: fields.videoUrl.trim(),
					thumbnailUrl: fields.thumbnailUrl.trim(),
					categoryId: fields.category.trim(),
					difficulty: fields.difficulty,
					status: fields.status,
					tags: parsedTags,
					usageExample: fields.usageExample.trim(),
          ...Object.fromEntries((["instructionText", "learningGoal", "socialUse"] as const).filter(key => fields[key] !== undefined).map(key => [key, fields[key]!.trim()])),
				},
			};
		}
		case "categories": {
			if (fields.parentId && !/^[a-f0-9]{24}$/i.test(fields.parentId)) errors.parentId = "Danh mục cha không hợp lệ.";
			check("name", { min: 2, max: 50 });
			check("slug", { min: 1, max: 80 });
			check("description", { min: 0, max: 500 });
			check("sortOrder", { min: 1, max: 5 });
			if (Object.keys(errors).length > 0) return { errors };
			return {
				errors,
				body: {
					name: fields.name.trim(),
					slug: fields.slug.trim(),
					description: fields.description.trim(),
					sortOrder: Number.parseInt(fields.sortOrder.trim(), 10),
					parentId: fields.parentId || null,
					status: fields.status,
				},
			};
		}
	}
}

export const moderationLabels: Record<string, string> = {
	CLEAR: "Cho phép chia sẻ",
	HIDDEN: "Ẩn khỏi khám phá",
	BLOCKED: "Chặn chia sẻ",
};

export const reportStatusLabels: Record<string, string> = {
	OPEN: "Chưa xử lý",
	RESOLVED: "Đã xử lý",
	DISMISSED: "Không ghi nhận vi phạm",
};

export const reportCategoryLabels: Record<string, string> = {
	INAPPROPRIATE: "Nội dung không phù hợp",
	MISLEADING: "Nội dung sai hoặc gây hiểu nhầm",
	SPAM: "Quảng cáo, spam",
	COPYRIGHT: "Vi phạm bản quyền",
	OTHER: "Vấn đề khác",
};

export function formatModerationDate(value: unknown): string {
	if (typeof value !== "string" || !value.trim()) return "";
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	const day = date.getDate();
	const month = date.getMonth() + 1;
	const year = date.getFullYear();
	const hours = String(date.getHours()).padStart(2, "0");
	const minutes = String(date.getMinutes()).padStart(2, "0");
	return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function buildCollectionModerationUrl(
	suffix = "",
	{
		page = 1,
		search = "",
		status,
	}: {
		page?: number;
		search?: string;
		status?: string;
	} = {},
): `/api/v1/${string}` {
	const params = new URLSearchParams();
	params.set("page", String(Math.max(1, Math.trunc(page))));
	const trimmedSearch = search.trim();
	if (trimmedSearch.length > 0) {
		params.set("search", trimmedSearch);
	}
	if (status && status.trim().length > 0) {
		params.set("status", status.trim());
	}
	return `/api/v1/admin/collections${suffix}?${params.toString()}`;
}

export function validateModerationReason(reason: string): string | null {
	const trimmed = reason.trim();
	if (trimmed.length < 5) {
		return "Nhập lý do rõ ràng, ít nhất 5 ký tự.";
	}
	if (trimmed.length > 1000) {
		return "Lý do tối đa 1000 ký tự.";
	}
	return null;
}

export function formatModerationHistoryTitle(row: AdminRecord): string {
	const action = typeof row.action === "string" ? row.action : "";
	if (action === "COLLECTION_MODERATION") {
		const fromLabel =
			moderationLabels[String(row.from ?? "")] ?? String(row.from ?? "");
		const toLabel =
			moderationLabels[String(row.to ?? "")] ?? String(row.to ?? "");
		return `${fromLabel} → ${toLabel}`;
	}
	if (action === "COLLECTION_REPORT_RESOLVE") {
		const toLabel =
			reportStatusLabels[String(row.to ?? "")] ?? String(row.to ?? "");
		return `Xử lý báo cáo: ${toLabel}`;
	}
	return "Chủ bộ gửi lại để kiểm tra";
}

const avatarDataUrlPattern =
	/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

export function decodeCollectionAvatarDataUrl(
	value: unknown,
): { mime: string; base64: string } | null {
	if (typeof value !== "string" || value.length > 100_000) return null;
	const match = avatarDataUrlPattern.exec(value);
	if (!match || match[2].length < 16 || match[2].length % 4 !== 0) return null;
	return { mime: `image/${match[1]}`, base64: match[2] };
}

export function isSameOriginCollectionMedia(value: unknown): value is string {
	return (
		typeof value === "string" &&
		/^\/(?:sign-media|user-media)\/(?!.*(?:\.\.|%2e|%2f|%5c))[^\s"'<>\\]+$/i.test(value)
	);
}

export function collectionAvatarInitial(name: unknown): string {
	if (typeof name === "string") {
		const match = name.trim().match(/[\p{L}\p{N}]/u);
		if (match) return match[0].toLocaleUpperCase("vi-VN");
	}
	return "B";
}

export type AdminErrorContext =
	| "load"
	| "save"
	| "delete"
	| "password"
	| "moderation"
	| "staff";

export function mapAdminApiError(
	error: unknown,
	fallback: string,
	context: AdminErrorContext = "save",
): string {
	const err = record(error);
	const code =
		typeof err?.code === "string" ? err.code.trim().toUpperCase() : "";
	const status = typeof err?.status === "number" ? err.status : 0;
  if (context === "staff" && (status === 409 || code === "CONTENT_DECISION_CONFLICT")) return "Nội dung đã được xử lý bởi người khác, tải lại";

	switch (code) {
		case "AUTH_EMAIL_ALREADY_EXISTS":
			return "Email đã được sử dụng.";
		case "LAST_ADMIN_REQUIRED":
			return "Không thể xóa, khóa hoặc hạ quyền quản trị viên hoạt động cuối cùng.";
		case "ADMIN_PASSWORD_SELF_RESET":
			return "Hãy dùng Đổi mật khẩu cá nhân và xác nhận mật khẩu hiện tại.";
		case "AUTH_PASSWORD_NOT_SUPPORTED":
			return "Chỉ tài khoản email có mật khẩu trong hệ thống mới đặt lại được tại đây.";
		case "AUTH_PASSWORD_INCORRECT":
			return "Mật khẩu không chính xác.";
		case "VALIDATION_PASSWORD_TOO_SHORT":
			return "Mật khẩu cần ít nhất 8 ký tự.";
		case "AUTH_SESSION_INVALID":
			return "Phiên quản trị đã thay đổi. Vui lòng đăng nhập lại.";
		case "AUTH_FORBIDDEN":
		case "FORBIDDEN":
		case "RBAC_INSUFFICIENT_PERMISSIONS":
		case "RBAC_FORBIDDEN_ACTION":
			if (context === "password") {
				return "Bạn không còn quyền đặt lại mật khẩu tài khoản.";
			}
			if (context === "delete") {
				return "Bạn không có quyền xóa dữ liệu này.";
			}
			return "Bạn không có quyền thực hiện thao tác này.";
		case "CATEGORY_NOT_FOUND":
			return "Cần chọn danh mục đang hoạt động.";
		case "CATEGORY_SLUG_EXISTS":
			return "Slug danh mục đã tồn tại.";
		case "CATEGORY_IN_USE":
			return "Danh mục đang được sử dụng.";
		case "COLLECTION_PUBLIC_NOT_FOUND":
			return "Không tìm thấy bản công khai của bộ.";
		case "COLLECTION_MODERATION_CONFLICT":
			return "Bộ đã thay đổi. Hãy đóng để tải lại và kiểm tra trước khi xử lý.";
		case "COLLECTION_REVIEW_STALE":
			return "Chủ bộ đã chỉnh sửa sau bản đang kiểm tra. Chủ bộ cần gửi lại trước khi khôi phục.";
		case "COLLECTION_REPORT_CONFLICT":
			return "Báo cáo đã được xử lý hoặc không còn khả dụng. Hãy tải lại.";
		case "DICT_ENTRY_NOT_FOUND":
			return "Không tìm thấy nội dung.";
		case "USER_NOT_FOUND":
			return "Tài khoản không tồn tại.";
		case "NOT_FOUND":
			return context === "password"
				? "Tài khoản không tồn tại."
				: "Không tìm thấy dữ liệu.";
		case "CONFLICT":
			if (context === "moderation") {
				return "Bộ hoặc báo cáo đã thay đổi. Hãy đóng để tải lại bản mới nhất.";
			}
			if (context === "delete") {
				return "Dữ liệu đang được sử dụng, không thể xóa.";
			}
			return "Dữ liệu đã tồn tại hoặc vừa bị thay đổi. Hãy kiểm tra lại.";
		case "VALIDATION_ERROR":
		case "BAD_REQUEST":
			return "Dữ liệu không hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.";
		default:
			break;
	}

	if (status === 409) {
		if (context === "moderation") {
			return "Bộ hoặc báo cáo đã thay đổi. Hãy đóng để tải lại bản mới nhất.";
		}
		return context === "delete"
			? "Dữ liệu đang được sử dụng, không thể xóa."
			: "Dữ liệu đã tồn tại hoặc vừa bị thay đổi. Hãy kiểm tra lại.";
	}
	if (status === 403) {
		return context === "password"
			? "Bạn không còn quyền đặt lại mật khẩu tài khoản."
			: "Bạn không có quyền thực hiện thao tác này.";
	}
	if (status === 404) {
		return context === "password"
			? "Tài khoản không tồn tại."
			: "Không tìm thấy dữ liệu.";
	}
	if (status === 400 || status === 422) {
		return "Dữ liệu không hợp lệ. Vui lòng kiểm tra lại các trường đã nhập.";
	}
	return fallback;
}

export const maxAvatarSidePx = 4096;

/** Reads pixel size from the file header so a tiny file that expands to a huge bitmap is never decoded. */
export function readAvatarDimensions(bytes: Uint8Array): { width: number; height: number } | null {
	const u16 = (i: number) => (bytes[i] << 8) | bytes[i + 1];
	const u32 = (i: number) => ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
	if (bytes.length > 24 && u32(0) === 0x89504e47 && u32(12) === 0x49484452) {
		return { width: u32(16), height: u32(20) };
	}
	if (bytes.length > 30 && u32(0) === 0x52494646 && u32(8) === 0x57454250) {
		const kind = u32(12);
		if (kind === 0x56503858) {
			return { width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)), height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) };
		}
		if (kind === 0x56503820) {
			return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
		}
		if (kind === 0x5650384c && bytes[20] === 0x2f) {
			const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
			return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
		}
		return null;
	}
	if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
		let i = 2;
		while (i + 9 < bytes.length) {
			if (bytes[i] !== 0xff) return null;
			const marker = bytes[i + 1];
			if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
				return { height: u16(i + 5), width: u16(i + 7) };
			}
			i += 2 + u16(i + 2);
		}
	}
	return null;
}

export function avatarSizeAllowed(bytes: Uint8Array): boolean {
	const size = readAvatarDimensions(bytes);
	return size !== null && size.width > 0 && size.height > 0 && size.width <= maxAvatarSidePx && size.height <= maxAvatarSidePx;
}
