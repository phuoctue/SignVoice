import assert from "node:assert/strict";
import { test } from "node:test";
import {
	appTitle,
	screenHref,
	staffContentPath,
	staffRoute,
	staffUsersPath,
} from "../lib/app-routes.ts";
import {
	buildAdminModules,
	buildDashboardStatCards,
	buildStaffListUrl,
	buildStaffQuickActions,
	canEditStaffContent,
	decodeAdminAuth,
	decodeAdminStats,
	decodeStaffContentDetail,
	decodeStaffPage,
	decodeStaffUserDetail,
	formatStaffStatus,
	validateRejectReason,
} from "./(app)/app/quan-tri/quan-tri-data.ts";

test("resolves staff and admin route titles and migrated href", () => {
	assert.equal(screenHref(staffRoute), "/app/quan-tri");
	assert.equal(appTitle("/app/quan-tri", true), "Quản trị");
	assert.equal(appTitle(staffContentPath, true), "Quản lý nội dung");
	assert.equal(
		appTitle(`${staffContentPath}/51a110ca1d1c700000000001`, false),
		"Quản lý nội dung",
	);
	assert.equal(appTitle(staffUsersPath, true), "Người dùng");
	assert.equal(
		appTitle(`${staffUsersPath}/51a110ca1d1c700000000001`, false),
		"Người dùng",
	);
});

test("decodes role and custom-role permissions accurately", () => {
	const userAuth = decodeAdminAuth({
		id: "51a110ca1d1c700000000001",
		role: "USER",
	});
	assert.equal(userAuth.isStaff, false);
	assert.equal(userAuth.isAdmin, false);
	assert.equal(userAuth.can("dictionary:read"), false);

	const staffAuth = decodeAdminAuth({
		user: {
			_id: "51a110ca1d1c700000000002",
			role: "STAFF",
			email: "staff@example.test",
		},
	});
	assert.equal(staffAuth.isStaff, true);
	assert.equal(staffAuth.isAdmin, false);
	assert.equal(staffAuth.can("dictionary:read"), true);
	assert.equal(staffAuth.can("content:publish"), true);
	assert.equal(staffAuth.can("users:read"), false);
	assert.equal(staffAuth.can("roles:read"), false);

	const adminAuth = decodeAdminAuth({
		id: "51a110ca1d1c700000000003",
		role: "ADMIN",
	});
	assert.equal(adminAuth.isStaff, true);
	assert.equal(adminAuth.isAdmin, true);
	assert.equal(adminAuth.can("users:read"), true);
	assert.equal(adminAuth.can("sessions:read"), true);

	const customAuth = decodeAdminAuth({
		id: "51a110ca1d1c700000000004",
		role: "STAFF",
		customRoleId: "51a110ca1d1c700000000099",
		customRoleName: "Reviewer",
		permissions: ["staff:access", "dictionary:read"],
	});
	assert.equal(customAuth.isStaff, true);
	assert.equal(customAuth.isAdmin, false);
	assert.equal(customAuth.can("dictionary:read"), true);
	assert.equal(customAuth.can("dictionary:write"), false);
	assert.equal(customAuth.can("categories:read"), false);
});

test("filters dashboard stat cards, modules, and quick actions by role", () => {
	const stats = decodeAdminStats({
		users: { total: 24 },
		content: { total: 3425, published: 3420, pending: 5 },
		sessions: { active: 20 },
	});
	const staffAuth = decodeAdminAuth({ role: "STAFF" });
	const adminAuth = decodeAdminAuth({ role: "ADMIN" });

	const staffStats = buildDashboardStatCards(staffAuth, stats);
	assert.deepEqual(
		staffStats.map((card) => [card.id, card.value]),
		[
			["dictionary", 3425],
			["published", 3420],
			["pending", 5],
		],
	);

	const adminStats = buildDashboardStatCards(adminAuth, stats);
	assert.deepEqual(
		adminStats.map((card) => [card.id, card.value]),
		[
			["users", 24],
			["dictionary", 3425],
			["published", 3420],
			["pending", 5],
			["sessions", 20],
		],
	);

	const staffModules = buildAdminModules(staffAuth);
	assert.deepEqual(
		staffModules.map((item) => item.key),
		["dictionary", "categories", "collections", "content"],
	);
	assert.equal(
		staffModules.find((item) => item.key === "dictionary")?.href,
		"/legacy-web#/admin/dictionary",
	);
	assert.equal(
		staffModules.find((item) => item.key === "content")?.href,
		"/app/quan-tri/noi-dung",
	);

	const adminModules = buildAdminModules(adminAuth);
	assert.deepEqual(
		adminModules.map((item) => item.key),
		[
			"users",
			"roles",
			"dictionary",
			"categories",
			"collections",
			"sessions",
			"content",
		],
	);

	assert.deepEqual(
		buildStaffQuickActions(staffAuth).map((item) => item.href),
		["/app/quan-tri/noi-dung?filter=pending", "/app/quan-tri/noi-dung"],
	);
	assert.deepEqual(
		buildStaffQuickActions(adminAuth).map((item) => item.href),
		[
			"/app/quan-tri/noi-dung?filter=pending",
			"/app/quan-tri/noi-dung",
			"/app/quan-tri/nguoi-dung",
		],
	);
});

test("builds staff workspace URLs and decodes pages and details", () => {
	assert.equal(
		buildStaffListUrl({
			resource: "content",
			page: 2,
			limit: 20,
			search: " xin chào ",
			status: "DRAFT",
		}),
		"/api/v1/staff/content?page=2&limit=20&search=xin+ch%C3%A0o&status=DRAFT",
	);
	assert.equal(
		buildStaffListUrl({
			resource: "users",
			page: 1,
			search: "",
			status: "DRAFT",
		}),
		"/api/v1/staff/users?page=1&limit=20",
	);

	const contentPage = decodeStaffPage(
		{
			items: [
				{
					_id: "51a110ca1d1c700000000010",
					word: "xin chào",
					status: "PUBLISHED",
				},
			],
			pagination: { total: 45, page: 2, pages: 3 },
		},
		"content",
	);
	assert.equal(contentPage.total, 45);
	assert.equal(contentPage.page, 2);
	assert.equal(contentPage.pages, 3);
	assert.deepEqual(contentPage.items[0], {
		id: "51a110ca1d1c700000000010",
		title: "xin chào",
		subtitle: "Đã xuất bản",
		status: "PUBLISHED",
	});

	const userPage = decodeStaffPage(
		{
			users: [
				{
					_id: "51a110ca1d1c700000000011",
					displayName: "Guest_1",
					isGuest: true,
					status: "ACTIVE",
				},
			],
			pagination: { total: 1, page: 1, pages: 1 },
		},
		"users",
	);
	assert.equal(userPage.items[0]?.subtitle, "Tài khoản khách");

	const detail = decodeStaffContentDetail({
		item: {
			_id: "51a110ca1d1c700000000010",
			word: "cảm ơn",
			definition: "Lời cảm ơn",
			status: "DRAFT",
			examples: ["Cảm ơn bạn", "Xin cảm ơn"],
			instructions: "Đưa tay lên ngực",
			videoUrl: "/sign-media/test.mp4",
			createdBy: { _id: "51a110ca1d1c700000000002" },
		},
	});
	assert.equal(detail.word, "cảm ơn");
	assert.equal(detail.statusLabel, "Bản nháp");
	assert.equal(detail.examples, "Cảm ơn bạn; Xin cảm ơn");

	const ownerStaff = decodeAdminAuth({
		id: "51a110ca1d1c700000000002",
		role: "STAFF",
	});
	const otherStaff = decodeAdminAuth({
		id: "51a110ca1d1c700000000099",
		role: "STAFF",
	});
	const adminAuth = decodeAdminAuth({
		id: "51a110ca1d1c700000000003",
		role: "ADMIN",
	});
	assert.equal(canEditStaffContent(ownerStaff, detail), true);
	assert.equal(canEditStaffContent(otherStaff, detail), false);
	assert.equal(canEditStaffContent(adminAuth, detail), true);

	const userDetail = decodeStaffUserDetail({
		item: {
			_id: "51a110ca1d1c700000000003",
			displayName: "QA ADMIN",
			email: "qa-admin@signvoice.test",
			role: "ADMIN",
			status: "ACTIVE",
		},
	});
	assert.equal(userDetail.displayName, "QA ADMIN");
	assert.equal(userDetail.statusLabel, "Hoạt động");
	assert.equal(formatStaffStatus("ARCHIVED"), "Lưu trữ");
	assert.equal(validateRejectReason("   "), "Vui lòng nhập lý do.");
	assert.equal(validateRejectReason("Thiếu video minh họa"), null);
});
