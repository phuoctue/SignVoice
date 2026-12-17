import assert from "node:assert/strict";
import { test } from "node:test";
import {
	adminCategoriesPath,
	adminCollectionsPath,
	adminDictionaryPath,
	adminRolesPath,
	adminSessionsPath,
	adminUsersPath,
	appTitle,
	staffContentPath,
	staffRoute,
	staffUsersPath,
} from "../lib/app-routes.ts";
import {
	adminStatusTone,
	buildAdminListUrl,
	buildAdminModules,
	buildCollectionModerationUrl,
	buildDashboardStatCards,
	buildStaffListUrl,
	canDeleteAdminRecord,
	canEditStaffContent,
	canResetAdminUserPassword,
	canShowAdminRowActions,
	collectionAvatarInitial,
	decodeAdminAuth,
	decodeAdminPageData,
	decodeAdminStats,
	decodeCollectionAvatarDataUrl,
	decodeDashboardDrafts,
	decodeDashboardReportedCollections,
	decodeStaffContentDetail,
	decodeStaffPage,
	decodeStaffUserDetail,
	formatAdminRecordSubtitle,
	formatAdminRecordTitle,
	formatModerationHistoryTitle,
	formatStaffStatus,
	isSameOriginCollectionMedia,
	validateAdminEditorForm,
	validateAdminNewPassword,
	validateModerationReason,
	validateRejectReason,
} from "./(app)/app/quan-tri/quan-tri-data.ts";

test("resolves staff and admin route titles and migrated href", () => {
	assert.equal(staffRoute.next, "/app/quan-tri");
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
	assert.equal(appTitle(adminUsersPath, true), "Tài khoản");
	assert.equal(appTitle(adminRolesPath, true), "Role & phân quyền");
	assert.equal(appTitle(adminDictionaryPath, true), "Từ điển");
	assert.equal(appTitle(adminCategoriesPath, true), "Danh mục");
	assert.equal(appTitle(adminSessionsPath, true), "Phiên đăng nhập");
	assert.equal(appTitle(adminCollectionsPath, true), "Bộ sưu tập công khai");
	assert.equal(
		appTitle(`${adminCollectionsPath}/51a110ca1d1c700000000001`, false),
		"Kiểm duyệt bộ",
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
		],
	);

	const adminStats = buildDashboardStatCards(adminAuth, stats);
	assert.deepEqual(
		adminStats.map((card) => [card.id, card.value]),
		[
			["users", 24],
			["dictionary", 3425],
			["published", 3420],
			["sessions", 20],
		],
	);

	const staffModules = buildAdminModules(staffAuth);
	assert.deepEqual(
		staffModules.map((item) => item.key),
		["teachers", "rewards", "dictionary", "contentReview", "categories", "collections", "learning"],
	);
	assert.equal(
		staffModules.find((item) => item.key === "dictionary")?.href,
		"/app/quan-tri/tu-dien",
	);
	assert.equal(
		staffModules.find((item) => item.key === "contentReview")?.href,
		"/app/quan-tri/duyet-noi-dung",
	);
	assert.equal(
		staffModules.find((item) => item.key === "categories")?.href,
		"/app/quan-tri/danh-muc",
	);
	assert.equal(
		staffModules.find((item) => item.key === "collections")?.href,
		"/app/quan-tri/bo-suu-tap",
	);

	const adminModules = buildAdminModules(adminAuth);
	assert.deepEqual(
		adminModules.map((item) => [item.key, item.href]),
		[
      ['teachers', '/app/quan-tri/giao-vien'],
      ["rewards", "/app/quan-tri/phan-thuong"],
      ["themes", "/app/quan-tri/giao-dien"],
			["users", "/app/quan-tri/tai-khoan"],
			["roles", "/app/quan-tri/vai-tro"],
			["dictionary", "/app/quan-tri/tu-dien"],
			["contentReview", "/app/quan-tri/duyet-noi-dung"],
			["categories", "/app/quan-tri/danh-muc"],
			["collections", "/app/quan-tri/bo-suu-tap"],
			["learning", "/app/quan-tri/hoc-tap"],
			["sessions", "/app/quan-tri/phien-dang-nhap"],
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
	assert.equal(detail.statusLabel, "Chưa xuất bản");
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
	const staffNoPublish = decodeAdminAuth({
		id: "51a110ca1d1c700000000002",
		role: "STAFF",
		customRoleId: "51a110ca1d1c700000000099",
		permissions: ["staff:access", "dictionary:read", "dictionary:write"],
	});
	assert.equal(
		canEditStaffContent(staffNoPublish, { ...detail, status: "PUBLISHED" }),
		false,
	);
	const backendDetail = decodeStaffContentDetail({
		_id: "51a110ca1d1c700000000010",
		word: "đại sứ",
		definition: "Đại diện ngoại giao",
		status: "DRAFT",
		usageExample: "Đại sứ thiện chí.",
		notes: "Giữ bàn tay thẳng.",
		videoUrl: "https://example.invalid/dai-su.mp4",
		categoryId: { _id: "51a110ca1d1c700000000021", name: "Từ điển ký hiệu" },
		createdBy: { _id: "51a110ca1d1c700000000002" },
	});
	assert.equal(backendDetail.examples, "Đại sứ thiện chí.");
	assert.equal(backendDetail.instructions, "Giữ bàn tay thẳng.");
	assert.equal(backendDetail.rawRecord.word, "đại sứ");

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

test("formats, validates, and guards Stage 2 admin resources and permissions", () => {
	assert.equal(
		buildAdminListUrl("dictionary", {
			page: 3,
			limit: 25,
			search: " cảm ơn ",
			status: "PUBLISHED",
		}),
		"/api/v1/admin/dictionary?page=3&limit=25&search=c%E1%BA%A3m+%C6%A1n&status=PUBLISHED",
	);
	assert.equal(
		buildAdminListUrl("roles", {
			page: 1,
			search: "biên tập",
		}),
		"/api/v1/admin/roles?page=1&limit=20&search=bi%C3%AAn+t%E1%BA%ADp",
	);

	const pageData = decodeAdminPageData(
		{
			items: [{ _id: "51a110ca1d1c700000000001", word: "xin chào" }],
			pagination: { total: 3425, page: 2, pages: 137 },
		},
		"dictionary",
	);
	assert.equal(pageData.total, 3425);
	assert.equal(pageData.page, 2);
	assert.equal(pageData.pages, 137);
	assert.equal(pageData.items.length, 1);

	const customRoleList = [
		{ _id: "51a110ca1d1c700000000022", name: "Biên tập viên" },
	];
	const userItem = {
		_id: "51a110ca1d1c700000000001",
		displayName: "QA ADMIN",
		email: "qa-admin@signvoice.test",
		role: "STAFF",
		customRoleId: "51a110ca1d1c700000000022",
		status: "ACTIVE",
		accountType: "LOCAL",
		isGuest: false,
	};
	assert.equal(formatAdminRecordTitle("users", userItem), "QA ADMIN");
	assert.equal(
		formatAdminRecordSubtitle("users", userItem, customRoleList),
		"qa-admin@signvoice.test\nBiên tập viên · Hoạt động",
	);

	const roleItem = {
		_id: "51a110ca1d1c700000000021",
		name: "Quản trị viên",
		key: "ADMIN",
		description: "Toàn quyền hệ thống",
		system: true,
		permissions: ["admin:access", "users:read"],
	};
	assert.equal(formatAdminRecordTitle("roles", roleItem), "Quản trị viên");
	assert.equal(
		formatAdminRecordSubtitle("roles", roleItem),
		"ADMIN · 2 quyền · Hệ thống\nToàn quyền hệ thống",
	);

	const dictItem = {
		_id: "51a110ca1d1c700000000031",
		word: "a dua",
		definition: "Bắt chước theo người khác",
		status: "PUBLISHED",
		categoryId: { name: "Từ điển ký hiệu" },
	};
	assert.equal(formatAdminRecordTitle("dictionary", dictItem), "a dua");
	assert.equal(
		formatAdminRecordSubtitle("dictionary", dictItem),
		"Từ điển ký hiệu · Đã xuất bản\nBắt chước theo người khác",
	);

	const sessionItem = {
		_id: "51a110ca1d1c700000000051",
		userId: { displayName: "QA USER", email: "qa-user@signvoice.test" },
		sessionType: "REGISTERED",
		deviceInfo: "Chrome Desktop",
	};
	assert.equal(formatAdminRecordTitle("sessions", sessionItem), "QA USER");
	assert.equal(
		formatAdminRecordSubtitle("sessions", sessionItem),
		"qa-user@signvoice.test\nREGISTERED · Chrome Desktop",
	);

	const adminAuth = decodeAdminAuth({
		id: "51a110ca1d1c700000000090",
		role: "ADMIN",
	});
	const staffNoPublish = decodeAdminAuth({
		id: "51a110ca1d1c700000000091",
		role: "STAFF",
		customRoleId: "51a110ca1d1c700000000099",
		permissions: ["staff:access", "dictionary:read", "dictionary:write"],
	});
	assert.equal(canShowAdminRowActions("roles", roleItem, adminAuth), false);
	assert.equal(
		canShowAdminRowActions("dictionary", dictItem, staffNoPublish),
		false,
	);
	assert.equal(
		canShowAdminRowActions(
			"dictionary",
			{ ...dictItem, status: "DRAFT" },
			staffNoPublish,
		),
		true,
	);
	assert.equal(canResetAdminUserPassword(userItem, adminAuth), true);
	assert.equal(
		canResetAdminUserPassword({ ...userItem, isGuest: true }, adminAuth),
		false,
	);
	assert.equal(
		canDeleteAdminRecord(
			"users",
			{ ...userItem, _id: "51a110ca1d1c700000000090" },
			adminAuth,
		),
		false,
	);
	assert.equal(canDeleteAdminRecord("users", userItem, adminAuth), true);

	assert.deepEqual(validateAdminNewPassword("short", ""), {
		password: "Mật khẩu cần ít nhất 8 ký tự.",
		repeat: "Vui lòng nhập lại mật khẩu mới.",
	});
	assert.deepEqual(validateAdminNewPassword("allletters", "allletters"), {
		password: "Mật khẩu cần có chữ cái và chữ số.",
	});
	assert.deepEqual(validateAdminNewPassword("ValidPass123", "Mismatch123"), {
		repeat: "Mật khẩu nhập lại chưa khớp.",
	});
	assert.equal(validateAdminNewPassword("ValidPass123", "ValidPass123"), null);

	const emptyFields = {
		name: "",
		key: "",
		description: "",
		email: "",
		displayName: "",
		password: "",
		word: "",
		definition: "",
		videoUrl: "",
		thumbnailUrl: "",
		usageExample: "",
		tags: "",
		slug: "",
		sortOrder: "0",
		status: "ACTIVE",
		difficulty: "BEGINNER",
		role: "USER",
		category: "",
		permissions: [] as string[],
	};
	const childFields = {...emptyFields, name: "Danh mục con", slug: "danh-muc-con", parentId: "a".repeat(24)};
  const initialFields = {...emptyFields, word: "Xin chào", definition: "Lời chào thân thiện", videoUrl: "https://example.test/sign.mp4", category: "a".repeat(24), status: "PUBLISHED"};
  const englishFields = {...initialFields, meaningEnText: "Hello"};
  assert.deepEqual(validateAdminEditorForm("dictionary", englishFields, {editing: true, initialFields}).body,
    {meaningEn: {text: "Hello", source: "EDITOR", status: "DRAFT"}});
  assert.equal(validateAdminEditorForm("dictionary", {...englishFields, definition: "Đổi nghĩa tiếng Việt"}, {editing: true, initialFields}).body?.definition, "Đổi nghĩa tiếng Việt");
	assert.equal(validateAdminEditorForm("categories", childFields, {editing: false}).body?.parentId, childFields.parentId);
	assert.equal(validateAdminEditorForm("categories", {...childFields, parentId: ""}, {editing: true}).body?.parentId, null);
	assert.ok(validateAdminEditorForm("categories", {...childFields, parentId: "invalid"}, {editing: true}).errors.parentId);
	assert.equal(
		validateAdminEditorForm(
			"users",
			{
				...emptyFields,
				displayName: "Test User",
				email: "invalid",
				password: "ValidPass123",
			},
			{ editing: false },
		).errors.email,
		"Email không hợp lệ.",
	);
	assert.equal(
		validateAdminEditorForm(
			"roles",
			{
				...emptyFields,
				name: "Reviewer",
				key: "ADMIN",
			},
			{ editing: false },
		).errors.key,
		"Mã role gồm chữ, số, dấu _; không dùng USER/STAFF/ADMIN.",
	);
	assert.equal(
		validateAdminEditorForm(
			"dictionary",
			{
				...emptyFields,
				word: "xin chào",
				definition: "Lời chào thân thiện",
				videoUrl: "https://example.com/sign.mp4",
				category: "",
			},
			{ editing: false },
		).errors.category,
		"Vui lòng chọn Danh mục.",
	);
	assert.equal(
		validateAdminEditorForm(
			"categories",
			{
				...emptyFields,
				name: "Chào hỏi",
				slug: "chao-hoi",
				sortOrder: "abc",
			},
			{ editing: false },
		).errors.sortOrder,
		"Nhập số nguyên từ 0 đến 10000.",
	);
});

test("builds and validates public collection moderation helpers", () => {
	assert.equal(
		buildCollectionModerationUrl("", {
			page: 1,
			search: " y tế ",
			status: "HIDDEN",
		}),
		"/api/v1/admin/collections?page=1&search=y+t%E1%BA%BF&status=HIDDEN",
	);
	assert.equal(
		validateModerationReason("ngắn"),
		"Nhập lý do rõ ràng, ít nhất 5 ký tự.",
	);
	assert.equal(
		validateModerationReason("Nội dung chứa từ ngữ chưa phù hợp"),
		null,
	);
	assert.equal(
		formatModerationHistoryTitle({
			action: "COLLECTION_MODERATION",
			from: "CLEAR",
			to: "HIDDEN",
		}),
		"Cho phép chia sẻ → Ẩn khỏi khám phá",
	);
	assert.equal(
		formatModerationHistoryTitle({
			action: "COLLECTION_REPORT_RESOLVE",
			to: "DISMISSED",
		}),
		"Xử lý báo cáo: Không ghi nhận vi phạm",
	);
});

test("decodes overview drafts, reported collections, clickable KPI links, and badge tones", () => {
	const adminAuth = decodeAdminAuth({ role: "ADMIN" });
	const stats = decodeAdminStats({
		users: { total: 6 },
		content: { total: 4, published: 1, pending: 2 },
		sessions: { active: 3 },
	});
	assert.deepEqual(
		buildDashboardStatCards(adminAuth, stats).map((c) => [c.id, c.href]),
		[
			["users", "/app/quan-tri/tai-khoan"],
			["dictionary", "/app/quan-tri/tu-dien"],
			["published", "/app/quan-tri/tu-dien?status=PUBLISHED"],
			["sessions", "/app/quan-tri/phien-dang-nhap"],
		],
	);

	const drafts = decodeDashboardDrafts({
		items: [
			{
				_id: "51a110ca1d1c700000000010",
				word: "Cấp cứu y tế",
				categoryId: { name: "Khẩn cấp" },
				createdBy: { displayName: "Trần Quốc Bảo" },
			},
		],
		pagination: { total: 2 },
	});
	assert.equal(drafts.total, 2);
	assert.deepEqual(drafts.items[0], {
		id: "51a110ca1d1c700000000010",
		word: "Cấp cứu y tế",
		category: "Khẩn cấp",
		author: "Trần Quốc Bảo",
	});

	const reported = decodeDashboardReportedCollections({
		items: [
			{
				_id: "51a110ca1d1c700000000051",
				name: "Bộ giao tiếp công cộng",
				wordCount: 12,
				openReports: 2,
			},
		],
		pagination: { total: 1 },
	});
	assert.equal(reported.total, 1);
	assert.deepEqual(reported.items[0], {
		id: "51a110ca1d1c700000000051",
		name: "Bộ giao tiếp công cộng",
		subtitle: "12 từ thư viện",
		openReports: 2,
	});

	assert.equal(adminStatusTone("ACTIVE"), "green");
	assert.equal(adminStatusTone("DRAFT"), "amber");
	assert.equal(adminStatusTone("SUSPENDED"), "red");
	assert.equal(adminStatusTone("ADMIN"), "blue");
	assert.equal(adminStatusTone("STAFF"), "teal");
	assert.equal(adminStatusTone("ARCHIVED"), "neutral");
});

test("validates collection moderation avatars and computes fallback initials safely", () => {
	const validPng =
		"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
	assert.deepEqual(decodeCollectionAvatarDataUrl(validPng), {
		mime: "image/png",
		base64:
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
	});
	assert.equal(decodeCollectionAvatarDataUrl("data:image/svg+xml;base64,PHN2Zz4="), null);
	assert.equal(decodeCollectionAvatarDataUrl("data:image/png;base64,AAAA"), null);
	assert.equal(decodeCollectionAvatarDataUrl("https://evil.invalid/a.png"), null);

	assert.equal(isSameOriginCollectionMedia("/user-media/avatars/abc/def.png"), true);
	assert.equal(isSameOriginCollectionMedia("/sign-media/abc.jpg"), true);
	assert.equal(isSameOriginCollectionMedia("https://evil.invalid/a.png"), false);
	assert.equal(isSameOriginCollectionMedia("/other/path.png"), false);

	assert.equal(collectionAvatarInitial("giao tiep co ban"), "G");
	assert.equal(collectionAvatarInitial("  đời sống "), "Đ");
	assert.equal(collectionAvatarInitial("   "), "B");
});

