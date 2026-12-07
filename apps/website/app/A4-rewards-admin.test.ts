import assert from "node:assert/strict";
import test from "node:test";
import {
	buildDefinitionPayload,
	createEmptyRewardDraft,
	decodeDefinitions,
	decodeGrants,
	decodeStats,
	filterDefinitions,
	formatRequirementText,
	inferRewardTier,
	isBadgeSvgIcon,
	isValidAvatarKey,
	isValidFrameStyle,
	longestStreakMilestone,
	MANUAL_REASON_SEGMENTS,
	REWARD_AVATAR_KEYS,
	REWARD_BADGE_ICONS,
	REWARD_FRAME_OPTIONS,
	REWARD_KINDS,
	renderCongratulationPreview,
	resolveGrantActorDisplay,
	resolveGrantLearnerDisplay,
	resolveGrantReasonDisplay,
	willArchiveOnDelete,
} from "./(app)/app/quan-tri/rewards-admin-data.ts";

test("exposes 5 reward kinds without GOAL and 16 frame styles + 24 badges/avatars", () => {
	assert.deepEqual(
		REWARD_KINDS.map((k) => k.value),
		["BADGE", "TITLE", "AVATAR_FRAME", "AVATAR_PICTURE", "VOUCHER_CODE"],
	);
	assert.equal(REWARD_KINDS.some((k) => String(k.value) === "GOAL"), false);
	assert.equal(REWARD_FRAME_OPTIONS.length, 16);
	assert.equal(REWARD_BADGE_ICONS.length, 24);
	assert.equal(REWARD_AVATAR_KEYS.length, 24);
	assert.deepEqual(MANUAL_REASON_SEGMENTS, [
		"Thưởng thêm",
		"Bù lỗi hệ thống",
		"Sự kiện",
		"Khác",
	]);
	assert.equal(isBadgeSvgIcon("badge-01"), true);
	assert.equal(isBadgeSvgIcon("badge-24"), true);
	assert.equal(isBadgeSvgIcon("badge-25"), false);
	assert.equal(isBadgeSvgIcon("🏅"), false);
	assert.equal(isValidFrameStyle("phoenix"), true);
	assert.equal(isValidFrameStyle("unknown"), false);
	assert.equal(isValidAvatarKey("avatar-01"), true);
	assert.equal(isValidAvatarKey("avatar-24"), true);
	assert.equal(isValidAvatarKey("avatar-25"), false);
});

test("decodeDefinitions filters out GOAL/EMOJI/CUSTOM_TEXT and infers missing tiers", () => {
	const decoded = decodeDefinitions({
		enabled: true,
		items: [
			{
				_id: "aaaaaaaaaaaaaaaaaaaaaaaa",
				name: "Hạt mầm đầu tiên",
				description: "Học 3 ngày",
				icon: "badge-01",
				kind: "BADGE",
				criteria: { type: "STREAK_DAYS", threshold: 3 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 4,
				validFrom: null,
				validTo: null,
			},
			{
				_id: "bbbbbbbbbbbbbbbbbbbbbbbb",
				name: "Mục tiêu cũ",
				description: "GOAL legacy",
				icon: "🎯",
				kind: "GOAL",
				criteria: { type: "DAILY_GOAL", threshold: 1 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 0,
				validFrom: null,
				validTo: null,
			},
			{
				_id: "cccccccccccccccccccccccc",
				name: "Vòng huyền thoại",
				description: "Học 365 ngày",
				icon: "🦋",
				kind: "AVATAR_FRAME",
				frameStyle: "legend",
				criteria: { type: "STREAK_DAYS", threshold: 365 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 1,
				validFrom: null,
				validTo: null,
			},
		],
	});
	assert.ok(decoded);
	assert.equal(decoded.enabled, true);
	assert.equal(decoded.items.length, 2);
	assert.equal(decoded.items[0]?.tier, "COMMON");
	assert.equal(decoded.items[1]?.tier, "LEGEND");
	assert.equal(longestStreakMilestone(decoded.items), "365 ngày");
});

test("filterDefinitions supports kind, search, tier, and status filters", () => {
	const decoded = decodeDefinitions({
		enabled: true,
		items: [
			{
				_id: "1".repeat(24),
				name: "Tuần lửa",
				description: "Giữ chuỗi 7 ngày",
				icon: "badge-02",
				kind: "BADGE",
				tier: "COMMON",
				criteria: { type: "STREAK_DAYS", threshold: 7 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 2,
				validFrom: null,
				validTo: null,
			},
			{
				_id: "2".repeat(24),
				name: "Vòng phượng hoàng",
				description: "Nhớ 1000 từ",
				icon: "badge-24",
				kind: "AVATAR_FRAME",
				frameStyle: "phoenix",
				tier: "LEGEND",
				criteria: { type: "WORDS_REMEMBERED", threshold: 1000 },
				active: false,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 0,
				validFrom: null,
				validTo: null,
			},
		],
	});
	assert.ok(decoded);
	assert.equal(
		filterDefinitions(decoded.items, {
			kind: "AVATAR_FRAME",
			search: "phuong hoang",
			tier: "LEGEND",
			status: "inactive",
		}).length,
		1,
	);
	assert.equal(
		filterDefinitions(decoded.items, {
			kind: "",
			search: "",
			tier: "",
			status: "active",
		}).length,
		1,
	);
});

test("formats requirement copy, congratulation live preview, and strict API payload", () => {
	assert.equal(
		formatRequirementText({ type: "STREAK_DAYS", threshold: 30 }),
		"Chuỗi 30 ngày",
	);
	assert.equal(
		formatRequirementText({ type: "WORDS_REMEMBERED", threshold: 100 }),
		"Nhớ 100 từ vựng",
	);
	assert.equal(
		formatRequirementText({ type: "FIRST_LESSON", threshold: 1 }),
		"Bài học đầu tiên",
	);
	assert.equal(
		renderCongratulationPreview(
			"Chúc mừng {ten} sau {ngay} ngày nhận {phan_thuong}!",
			{ ten: "Minh Anh", ngay: 30, phan_thuong: "Một tháng trọn vẹn" },
		),
		"Chúc mừng Minh Anh sau 30 ngày nhận Một tháng trọn vẹn!",
	);
	assert.equal(inferRewardTier("STREAK_DAYS", 250), "LEGEND");

	const draft = {
		...createEmptyRewardDraft("AVATAR_FRAME"),
		_id: "a".repeat(24),
		seedKey: "AVATAR_FRAME:30",
		name: "Vòng vàng chiến thắng",
		frameStyle: "gold",
		tier: "RARE" as const,
		grantedCount: 3,
	};
	assert.equal(willArchiveOnDelete(draft), true);
	assert.equal(
		willArchiveOnDelete({ ...draft, seedKey: undefined, grantedCount: 0 }),
		false,
	);

	const payload = buildDefinitionPayload(draft);
	assert.equal(Object.hasOwn(payload, "_id"), false);
	assert.equal(Object.hasOwn(payload, "seedKey"), false);
	assert.equal(Object.hasOwn(payload, "grantedCount"), false);
	assert.equal(payload.frameStyle, "gold");
	assert.equal(payload.tier, "RARE");
});

test("history learner display uses Q1 learner/reward/grantedBy shape and never renders raw ObjectId as primary text", () => {
	const rawUserId = "6b158deb1234567890abcdef";
	const grants = decodeGrants({
		total: 3,
		items: [
			{
				_id: "6b16d1711234567890abcdef",
				definitionId: "1".repeat(24),
				userId: rawUserId,
				name: "Tuần lửa",
				status: "GRANTED",
				streakDays: 7,
				grantedAt: "2026-12-06T08:00:00Z",
			},
			{
				_id: "6b16d1721234567890abcdef",
				definitionId: "1".repeat(24),
				userId: "6b158deb9999999999abcdef",
				name: "Danh hiệu cũ",
				status: "REVOKED",
				streakDays: 30,
				grantedAt: "2026-12-06T09:00:00Z",
				learner: {
					id: "6b158deb9999999999abcdef",
					displayName: "Lan Anh",
					email: "lananh@example.test",
				},
				reward: {
					id: "1".repeat(24),
					name: "Đôi Cánh Thiên Thần",
					kind: "AVATAR_FRAME",
					icon: "🌈",
					frameStyle: "wings",
					tier: "LEGEND",
				},
				reason: "Cấp nhầm tài khoản",
				grantedBy: { displayName: "Quản trị viên Minh" },
			},
			{
				_id: "6b16d1731234567890abcdef",
				definitionId: "1".repeat(24),
				userId: "6b158deb8888888888abcdef",
				name: "Hạt mầm đầu tiên",
				status: "GRANTED",
				streakDays: 3,
				grantedAt: "2026-12-06T10:00:00Z",
				learner: {
					id: "6b158deb8888888888abcdef",
					displayName: "Tài khoản đã xóa",
					email: null,
				},
				reason: null,
				grantedBy: null,
			},
		],
	});
	assert.ok(grants);
	const firstGrant = grants.items[0];
	const secondGrant = grants.items[1];
	const thirdGrant = grants.items[2];
	assert.ok(firstGrant);
	assert.ok(secondGrant);
	assert.ok(thirdGrant);
	const known = new Map();
	const masked = resolveGrantLearnerDisplay(firstGrant, known);
	assert.equal(masked.isMasked, true);
	assert.equal(masked.name.includes(rawUserId), false);
	assert.equal(masked.email.includes(rawUserId), false);
	assert.equal(masked.rawId, rawUserId);
	assert.equal(resolveGrantActorDisplay(firstGrant), "Hệ thống tự động");
	assert.equal(
		resolveGrantReasonDisplay(firstGrant),
		"Tự động · Chuỗi 7 ngày",
	);

	const populated = resolveGrantLearnerDisplay(secondGrant, known);
	assert.equal(populated.isMasked, false);
	assert.equal(populated.name, "Lan Anh");
	assert.equal(populated.email, "lananh@example.test");
	assert.equal(secondGrant.name, "Đôi Cánh Thiên Thần");
	assert.equal(secondGrant.frameStyle, "wings");
	assert.equal(secondGrant.tier, "LEGEND");
	assert.equal(resolveGrantActorDisplay(secondGrant), "Quản trị viên Minh");
	assert.equal(resolveGrantReasonDisplay(secondGrant), "Cấp nhầm tài khoản");

	const deletedLearner = resolveGrantLearnerDisplay(thirdGrant, known);
	assert.equal(deletedLearner.isMasked, false);
	assert.equal(deletedLearner.name, "Tài khoản đã xóa");
	assert.equal(deletedLearner.email, "Không còn email");
	assert.equal(resolveGrantActorDisplay(thirdGrant), "Hệ thống tự động");

	const stats = decodeStats({
		grantedThisWeek: 12,
		byReward: [],
		distribution: [{ _id: 7, count: 5 }],
		evaluated: 10,
	});
	assert.equal(stats?.grantedThisWeek, 12);
	assert.equal(stats?.evaluated, 10);
});
