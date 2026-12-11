import assert from "node:assert/strict";
import { test } from "node:test";
import {
	createDefaultLearningFixtures,
	createFixtureLearningAdminClient,
	createLiveLearningAdminClient,
} from "./(app)/app/quan-tri/hoc-tap/learning-admin-api.ts";
import {
	applyOptimisticTopicPatch,
	buildLearningLearnerDetailUrl,
	buildLearningLearnersUrl,
	buildLearningOverviewUrl,
	buildLearningTopicPatchUrl,
	buildLearningTopicsUrl,
	buildTopicEditPatch,
	canReadLearning,
	canWriteLearning,
	computeTopicSwap,
	decodeLearningAdminLearner,
	decodeLearningLearnerDetail,
	decodeLearningLearnerListPage,
	decodeLearningOverview,
	decodeLearningTopicListPage,
	formatNumber,
	formatPercent,
	formatTopicStatusLabel,
	formatVietnameseDateTime,
	learnerAvatarInitial,
	mapLearningAdminError,
	toPercentValue,
	validateTopicEdit,
} from "./(app)/app/quan-tri/hoc-tap/learning-admin-data.ts";
import {
	adminPermissionGroups,
	adminPermissionLabels,
	buildAdminModules,
	decodeAdminAuth,
} from "./(app)/app/quan-tri/quan-tri-data.ts";

test("permission gating distinguishes ADMIN, default STAFF, custom roles, and USER", () => {
	const admin = decodeAdminAuth({
		id: "u1",
		role: "ADMIN",
		displayName: "Admin",
		permissions: [],
	});
	assert.equal(canReadLearning(admin), true);
	assert.equal(canWriteLearning(admin), true);

	const staffWithQ2Perm = decodeAdminAuth({
		id: "u2",
		role: "STAFF",
		displayName: "Nhân viên",
		permissions: ["staff:access", "learning:read"],
	});
	assert.equal(canReadLearning(staffWithQ2Perm), true);
	assert.equal(canWriteLearning(staffWithQ2Perm), false);

	const customEditor = decodeAdminAuth({
		id: "u3",
		role: "STAFF",
		customRoleId: "role-1",
		customRoleName: "Biên tập học tập",
		permissions: ["staff:access", "learning:read", "learning:write"],
	});
	assert.equal(canReadLearning(customEditor), true);
	assert.equal(canWriteLearning(customEditor), true);

	const customNoLearning = decodeAdminAuth({
		id: "u4",
		role: "STAFF",
		customRoleId: "role-2",
		customRoleName: "Chỉ duyệt từ điển",
		permissions: ["staff:access", "dictionary:read"],
	});
	assert.equal(canReadLearning(customNoLearning), false);
	assert.equal(canWriteLearning(customNoLearning), false);

	const learner = decodeAdminAuth({
		id: "u5",
		role: "USER",
		displayName: "Học viên",
		permissions: [],
	});
	assert.equal(canReadLearning(learner), false);
	assert.equal(canWriteLearning(learner), false);

	const learningOnlyCustom = decodeAdminAuth({
		id: "u6",
		role: "USER",
		customRoleId: "role-3",
		customRoleName: "Theo dõi học tập",
		permissions: ["learning:read"],
	});
	assert.equal(learningOnlyCustom.isStaff, true);
	assert.equal(canReadLearning(learningOnlyCustom), true);
	assert.equal(canWriteLearning(learningOnlyCustom), false);
	assert.ok(buildAdminModules(learningOnlyCustom).some((m) => m.key === "learning"));

	assert.equal(adminPermissionLabels["learning:read"], "Xem quản trị học tập");
	assert.ok(adminPermissionLabels["learning:write"]?.includes("chủ đề"));
	assert.ok(
		adminPermissionGroups.some(
			(g) =>
				g.title === "Quản trị học tập" &&
				g.permissions.includes("learning:read") &&
				g.permissions.includes("learning:write"),
		),
	);
});

test("builds Q2 admin learning URLs with bounded limit and sanitized query params", () => {
	assert.equal(buildLearningOverviewUrl(), "/api/v1/admin/learning/overview");
	assert.equal(
		buildLearningTopicsUrl({ search: "  Gia đình ", status: "PUBLISHED", page: 2, limit: 100 }),
		"/api/v1/admin/learning/topics?page=2&limit=50&search=Gia+%C4%91%C3%ACnh&status=PUBLISHED",
	);
	assert.equal(
		buildLearningTopicPatchUrl("665000000000000000000101"),
		"/api/v1/admin/learning/topics/665000000000000000000101",
	);
	assert.equal(
		buildLearningLearnersUrl({ search: "minh", page: 0, limit: 0 }),
		"/api/v1/admin/learning/learners?page=1&limit=1&search=minh",
	);
	assert.equal(
		buildLearningLearnerDetailUrl("665000000000000000000201"),
		"/api/v1/admin/learning/learners/665000000000000000000201",
	);
});

test("decoders normalize overview, topics, learners and strip sensitive fields (tokens/hashes)", () => {
	const overview = decodeLearningOverview({
		learners: 120,
		activeLast7Days: 45,
		wordsRemembered: 900,
		cameraPassRate: 0.786,
		cameraAttempted: 200,
		cameraPassed: 157,
		topTopics: [
			{ topicId: "t1", title: "Chào hỏi", learners: 80, completionRate: 0.75 },
		],
	});
	assert.equal(overview.learners, 120);
	assert.equal(overview.cameraPassRate, 0.786);
	assert.equal(overview.topTopics.length, 1);

	const leakedLearner = decodeLearningAdminLearner({
		userId: "665000000000000000000201",
		displayName: "Nguyễn Minh Anh",
		email: "minhanh@example.com",
		wordsRemembered: 42,
		streak: 5,
		lastActiveAt: "2026-12-07T10:00:00.000Z",
		topicsCompleted: 2,
		passwordHash: "$2b$10$secret_hash",
		refreshToken: "eyJhbGciOiJIUzI1NiJ9.secret",
		accessToken: "bearer-secret",
	});
	assert.ok(leakedLearner);
	assert.deepEqual(Object.keys(leakedLearner).sort(), [
		"displayName",
		"email",
		"emailMasked",
		"lastActiveAt",
		"streak",
		"topicsCompleted",
		"userId",
		"wordsRemembered",
	]);
	assert.equal("passwordHash" in leakedLearner, false);
	assert.equal("refreshToken" in leakedLearner, false);

	const detail = decodeLearningLearnerDetail({
		learner: {
			userId: "u1",
			displayName: "Trần Bảo",
			email: null,
			wordsRemembered: 12,
			streak: 2,
			lastActiveAt: null,
			topicsCompleted: 1,
			passwordHash: "secret",
		},
		topics: [
			{
				topicId: "t1",
				title: "Chào hỏi",
				status: "PUBLISHED",
				wordCount: 10,
				learning: 2,
				remembered: 8,
				review: 0,
				cameraPassed: 6,
				progress: 0.8,
				completed: false,
				enrolledAt: "2026-12-01T00:00:00.000Z",
			},
		],
	});
	assert.ok(detail);
	assert.equal(detail.topics[0].progress, 0.8);
	assert.equal("passwordHash" in detail.learner, false);

	const page = decodeLearningTopicListPage({
		items: [
			{
				id: "t1",
				title: "Chào hỏi",
				description: "Cơ bản",
				wordCount: 12,
				learners: 40,
				completionRate: 0.5,
				status: "HIDDEN",
				order: 3,
			},
		],
		total: 15,
		page: 1,
		limit: 10,
	});
	assert.equal(page.pages, 2);
	assert.equal(page.items[0].status, "HIDDEN");

	const learnerPage = decodeLearningLearnerListPage({
		items: [{ userId: "u1", displayName: "An", email: "a@b.c", wordsRemembered: 1, streak: 1, lastActiveAt: null, topicsCompleted: 0 }],
		total: 1,
		page: 1,
		limit: 10,
	});
	assert.equal(learnerPage.items.length, 1);
});

test("learner DTO preserves the server mask flag and masked email", () => {
	const learner = decodeLearningAdminLearner({userId: "u1", email: "a***@example.test", emailMasked: true});
	assert.equal(learner?.email, "a***@example.test");
	assert.equal(learner?.emailMasked, true);
});

test("email reveal uses only an explicit POST, decodes the envelope and passes cancellation", async () => {
	const calls: {url: string; options: unknown}[] = [];
	const client = createLiveLearningAdminClient(async (url, decode, options) => {
		calls.push({url, options});
		return decode({success: true, data: {email: "alice@example.test"}}) as never;
	});
	assert.equal(calls.length, 0);
	const controller = new AbortController();
	assert.equal(await client.revealLearnerEmail("u1", controller.signal), "alice@example.test");
	assert.deepEqual(calls, [{url: "/api/v1/admin/learning/learners/u1/reveal-email", options: {method: "POST", signal: controller.signal}}]);
});

test("validates topic edits, builds minimal patches, and handles optimistic updates & reorder swaps", () => {
	assert.ok(validateTopicEdit({ title: "A", description: "" })?.title);
	assert.ok(validateTopicEdit({ title: "x".repeat(51), description: "" })?.title);
	assert.ok(validateTopicEdit({ title: "Hợp lệ", description: "x".repeat(501) })?.description);
	assert.equal(validateTopicEdit({ title: "Chào hỏi", description: "Mô tả hợp lệ" }), null);

	const original = { title: "Chào hỏi", description: "Cơ bản" };
	assert.equal(buildTopicEditPatch(original, { title: " Chào hỏi ", description: " Cơ bản " }), null);
	assert.deepEqual(
		buildTopicEditPatch(original, { title: "Chào hỏi mới", description: "Cơ bản" }),
		{ title: "Chào hỏi mới" },
	);

	const seed = createDefaultLearningFixtures().topics.slice(0, 3);
	const patched = applyOptimisticTopicPatch(seed, seed[0].id, { status: "HIDDEN" });
	assert.equal(patched[0].status, "HIDDEN");
	assert.equal(seed[0].status, "PUBLISHED");

	// Reorder down swaps orders and positions
	const swapDown = computeTopicSwap(seed, seed[0].id, "down");
	assert.ok(swapDown);
	assert.equal(swapDown.nextItems[0].id, seed[1].id);
	assert.equal(swapDown.nextItems[1].id, seed[0].id);
	assert.equal(swapDown.nextItems[0].order, 1);
	assert.equal(swapDown.nextItems[1].order, 2);
	assert.equal(swapDown.updates.length, 2);

	// Boundary checks
	assert.equal(computeTopicSwap(seed, seed[0].id, "up"), null);
	assert.equal(computeTopicSwap(seed, seed[2].id, "down"), null);

	// Equal order fallback still swaps deterministically
	const equalOrder = [
		{ ...seed[0], order: 0 },
		{ ...seed[1], order: 0 },
	];
	const equalSwap = computeTopicSwap(equalOrder, equalOrder[1].id, "up");
	assert.ok(equalSwap);
	assert.equal(equalSwap.nextItems[0].id, equalOrder[1].id);
	assert.equal(equalSwap.nextItems[0].order, 0);
	assert.equal(equalSwap.nextItems[1].order, 1);
});

test("formats percentages, numbers, avatar initials, dates, and friendly Vietnamese errors", () => {
	assert.equal(toPercentValue(0), 0);
	assert.equal(toPercentValue(0.786), 79);
	assert.equal(toPercentValue(1), 100);
	assert.equal(toPercentValue(1.5), 2);
	assert.equal(formatPercent(0.5), "50%");
	assert.equal(formatNumber(1250), "1.250");
	assert.equal(learnerAvatarInitial("Nguyễn Minh Anh"), "A");
	assert.equal(learnerAvatarInitial("  "), "H");
	assert.equal(formatTopicStatusLabel("PUBLISHED"), "Hiển thị");
	assert.equal(formatTopicStatusLabel("HIDDEN"), "Đã ẩn");

	const now = new Date("2026-12-07T15:00:00.000Z");
	assert.equal(formatVietnameseDateTime(null, now), "Chưa có hoạt động");
	assert.equal(formatVietnameseDateTime("2026-12-07T14:59:30.000Z", now), "Vừa xong");
	assert.equal(formatVietnameseDateTime("2026-12-07T14:40:00.000Z", now), "20 phút trước");

	assert.match(mapLearningAdminError({ status: 403 }), /không có quyền/i);
	assert.match(mapLearningAdminError({ status: 404 }), /Không tìm thấy/i);
	assert.match(mapLearningAdminError({ status: 503 }), /Máy chủ đang bận/i);
});

test("fixture client supports overview, search, filter, pagination, patch, and learner detail", async () => {
	const client = createFixtureLearningAdminClient();

	const overview = await client.getOverview();
	assert.ok(overview.learners > 0);
	assert.ok(overview.topTopics.length > 0);

	const hiddenOnly = await client.listTopics({ status: "HIDDEN" });
	assert.equal(hiddenOnly.items.length, 1);
	assert.equal(hiddenOnly.items[0].status, "HIDDEN");

	const target = hiddenOnly.items[0];
	const updated = await client.patchTopic(target.id, {
		title: "Y tế & Hỗ trợ khẩn cấp",
		status: "PUBLISHED",
	});
	assert.equal(updated.title, "Y tế & Hỗ trợ khẩn cấp");
	assert.equal(updated.status, "PUBLISHED");

	const searchedLearners = await client.listLearners({ search: "minhanh" });
	assert.equal(searchedLearners.items.length, 1);
	const detail = await client.getLearnerDetail(searchedLearners.items[0].userId);
	assert.equal(detail.learner.displayName, "Nguyễn Minh Anh");
	assert.ok(detail.topics.length >= 3);
});
