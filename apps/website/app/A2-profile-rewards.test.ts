import assert from "node:assert/strict";
import test from "node:test";
import {
	ACHIEVEMENT_TABS,
	AVATAR_PICKER_STORAGE_KEY,
	avatarSvgSrc,
	badgeSvgSrc,
	decodeExtendedRewards,
	decodeUnseenRewards,
	extractInitials,
	extractUnseenFromExtendedRewards,
	formatEarnedDate,
	FRAME_STYLE_LIST,
	frameOverlaySrc,
	isBadgeSvgIcon,
	isEquipableKind,
	isVisibleRewardKind,
	pickInitialAchievementTab,
	readAvatarPickerPreference,
	resolveInitialAvatarPickerOpen,
	resolveRewardTier,
	writeAvatarPickerPreference,
} from "./(app)/app/ho-so/profile-rewards-helpers.ts";

test("frame overlay registry covers all 16 S0 frame styles and rejects unknown values", () => {
	const expected = [
		"bronze",
		"silver",
		"gold",
		"emerald",
		"sapphire",
		"ruby",
		"rainbow",
		"legend",
		"aurora",
		"laurel",
		"wings",
		"flame",
		"galaxy",
		"crystal",
		"dragon",
		"phoenix",
	];
	assert.equal(FRAME_STYLE_LIST.length, 16);
	for (const key of expected) {
		assert.equal(frameOverlaySrc(key), `/rewards/frames/${key}.svg`);
	}
	assert.equal(frameOverlaySrc("../evil"), undefined);
	assert.equal(frameOverlaySrc(""), undefined);
	assert.equal(frameOverlaySrc(undefined), undefined);
});

test("badge SVG and avatar SVG asset URLs validate strictly", () => {
	assert.equal(isBadgeSvgIcon("badge-01"), true);
	assert.equal(isBadgeSvgIcon("badge-24"), true);
	assert.equal(badgeSvgSrc("badge-07"), "/rewards/badges/badge-07.svg");
	assert.equal(isBadgeSvgIcon("🏅"), false);
	assert.equal(badgeSvgSrc("🏅"), undefined);
	assert.equal(badgeSvgSrc("badge-1"), undefined);
	assert.equal(badgeSvgSrc("../badge-01"), undefined);

	assert.equal(avatarSvgSrc("avatar-01"), "/avatars/avatar-01.svg");
	assert.equal(avatarSvgSrc("avatar-24"), "/avatars/avatar-24.svg");
	assert.equal(avatarSvgSrc("avatar-00"), undefined);
	assert.equal(avatarSvgSrc("avatar-25"), undefined);
	assert.equal(avatarSvgSrc("https://evil.test/a.svg"), undefined);
});

test("collapsible avatar picker defaults collapsed after picking and persists user toggles", () => {
	assert.equal(
		resolveInitialAvatarPickerOpen({ stored: null, hasSelectedAvatar: true }),
		false,
	);
	assert.equal(
		resolveInitialAvatarPickerOpen({ stored: null, hasSelectedAvatar: false }),
		true,
	);
	assert.equal(
		resolveInitialAvatarPickerOpen({ stored: "open", hasSelectedAvatar: true }),
		true,
	);
	assert.equal(
		resolveInitialAvatarPickerOpen({
			stored: "closed",
			hasSelectedAvatar: false,
		}),
		false,
	);

	const map = new Map<string, string>();
	const mockStorage = {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		},
	};
	assert.equal(readAvatarPickerPreference(mockStorage), null);
	writeAvatarPickerPreference(false, mockStorage);
	assert.equal(map.get(AVATAR_PICKER_STORAGE_KEY), "closed");
	assert.equal(readAvatarPickerPreference(mockStorage), "closed");
	writeAvatarPickerPreference(true, mockStorage);
	assert.equal(readAvatarPickerPreference(mockStorage), "open");

	const brokenStorage = {
		getItem: () => {
			throw new Error("denied");
		},
		setItem: () => {
			throw new Error("quota");
		},
	};
	assert.equal(readAvatarPickerPreference(brokenStorage), null);
	assert.doesNotThrow(() => writeAvatarPickerPreference(true, brokenStorage));
});

test("decodeExtendedRewards removes GOAL everywhere, preserves tier/dates and strips voucher secrets", () => {
	assert.equal(isVisibleRewardKind("GOAL"), false);
	assert.equal(isVisibleRewardKind("BADGE"), true);
	assert.deepEqual(
		ACHIEVEMENT_TABS.map((t) => t.key),
		["BADGE", "TITLE", "AVATAR_FRAME", "AVATAR_PICTURE"],
	);

	const data = decodeExtendedRewards({
		enabled: true,
		streakDays: 14,
		next: {
			id: "next-frame",
			name: "Khung Phượng hoàng",
			icon: "badge-20",
			threshold: 30,
			kind: "AVATAR_FRAME",
			frameStyle: "phoenix",
			tier: "LEGEND",
		},
		catalog: [
			{
				_id: "goal-def",
				name: "Mục tiêu ngày",
				kind: "GOAL",
				icon: "badge-01",
				criteria: { type: "DAILY_GOAL", threshold: 1 },
			},
			{
				_id: "badge-def",
				name: "Tuần lửa",
				kind: "BADGE",
				icon: "badge-08",
				tier: "RARE",
				criteria: { type: "STREAK_DAYS", threshold: 7 },
			},
		],
		grants: [
			{
				_id: "goal-grant",
				definitionId: "goal-def",
				name: "Mục tiêu ngày",
				kind: "GOAL",
				status: "GRANTED",
			},
			{
				_id: "badge-grant",
				definitionId: "badge-def",
				name: "Tuần lửa",
				kind: "BADGE",
				status: "GRANTED",
				icon: "badge-08",
				tier: "RARE",
				message: "Chúc mừng An đã đạt Tuần lửa!",
				grantedAt: "2026-12-07T08:30:00.000Z",
				seenAt: null,
				voucherCode: "DO-NOT-LEAK",
			},
		],
	});

	assert.ok(data);
	assert.equal(data.catalog.length, 1);
	assert.equal(data.catalog[0].id, "badge-def");
	assert.equal(data.grants.length, 1);
	assert.equal(data.grants[0].id, "badge-grant");
	assert.equal(data.grants[0].tier, "RARE");
	assert.equal(data.grants[0].seen, false);
	assert.equal(data.next?.frameStyle, "phoenix");
	assert.equal(data.next?.tier, "LEGEND");
	assert.equal(JSON.stringify(data).includes("DO-NOT-LEAK"), false);
	assert.equal(pickInitialAchievementTab(data.grants), "BADGE");

	const unseenFromFallback = extractUnseenFromExtendedRewards(data);
	assert.equal(unseenFromFallback.length, 1);
	assert.equal(unseenFromFallback[0].id, "badge-grant");
});

test("decodeUnseenRewards handles unseen API contract, omits GOAL, and resolves equipability", () => {
	const items = decodeUnseenRewards({
		items: [
			{
				id: "u-goal",
				kind: "GOAL",
				name: "Mục tiêu ẩn",
				icon: "badge-01",
				message: "Ignored",
			},
			{
				id: "u-frame",
				kind: "AVATAR_FRAME",
				name: "Vòng nguyệt quế",
				icon: "",
				frameStyle: "laurel",
				tier: "EPIC",
				message: "Minh ơi, bạn đã mở khóa Vòng nguyệt quế!",
				grantedAt: "2026-12-07T09:00:00Z",
			},
			{
				_id: "u-avatar",
				kind: "AVATAR_PICTURE",
				name: "Cú thông thái",
				avatarKey: "avatar-21",
				message: "Chào mừng người bạn đồng hành mới!",
			},
		],
	});
	assert.ok(items);
	assert.equal(items.length, 2);
	assert.equal(items[0].id, "u-frame");
	assert.equal(items[0].tier, "EPIC");
	assert.equal(isEquipableKind(items[0].kind), true);
	assert.equal(items[1].id, "u-avatar");
	assert.equal(items[1].tier, "LEGEND");
	assert.equal(isEquipableKind("BADGE"), false);
	assert.equal(isEquipableKind("TITLE"), true);
	assert.equal(decodeUnseenRewards({ wrong: true }), undefined);
});

test("formatting and tier derivation helpers handle Vietnamese names and edge cases", () => {
	assert.equal(extractInitials("Phước Tuệ", 1), "P");
	assert.equal(extractInitials("Minh Anh", 2), "MA");
	assert.equal(extractInitials("   "), "S");
	assert.equal(formatEarnedDate("2026-12-07T10:00:00Z"), "07/12/2026");
	assert.equal(formatEarnedDate("not-a-date"), "");
	assert.equal(resolveRewardTier({ frameStyle: "dragon" }), "LEGEND");
	assert.equal(resolveRewardTier({ icon: "badge-15" }), "EPIC");
	assert.equal(resolveRewardTier({ threshold: 30 }), "RARE");
	assert.equal(resolveRewardTier({ threshold: 3 }), "COMMON");
});
