import assert from "node:assert/strict";
import { test } from "node:test";
import { createTranslator } from "use-intl/core";
import "../scripts/next-test-imports.mjs";
import enAdmin from "../messages/en/admin.ts";
import viAdmin from "../messages/vi/admin.ts";
import {
	countRewardsByKind,
	decodeDefinitions,
	filterDefinitions,
	formatRequirementMessage,
	mergeManualSelection,
	pickerKindOptions,
	REWARD_KIND_MESSAGE_KEYS,
	REWARD_TIER_MESSAGE_KEYS,
	type RequirementMessageKey,
	type RewardDefinitionItem,
} from "./(app)/app/quan-tri/rewards-admin-data.ts";


function makeTranslator(locale: "vi" | "en") {
	const messages = locale === "en" ? enAdmin : viAdmin;
	const errors: string[] = [];
	const translator = createTranslator({
		locale,
		messages: { admin: messages },
		namespace: "admin",
		onError: (error: { message: string }) => errors.push(error.message),
	} as never) as unknown as (
		key: keyof typeof viAdmin,
		values?: Record<string, unknown>,
	) => string;
	return { t: translator, errors };
}

function sampleRewards(): RewardDefinitionItem[] {
	const decoded = decodeDefinitions({
		enabled: true,
		items: [
			{
				_id: "1".repeat(24),
				name: "Bước đầu tiên",
				description: "Bước đầu tiên",
				icon: "badge-01",
				kind: "BADGE",
				tier: "COMMON",
				criteria: { type: "FIRST_LESSON", threshold: 1 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 5,
				validFrom: null,
				validTo: null,
			},
			{
				_id: "2".repeat(24),
				name: "Mười từ đầu tiên",
				description: "Nhớ 10 từ",
				icon: "badge-02",
				kind: "BADGE",
				tier: "COMMON",
				criteria: { type: "WORDS_REMEMBERED", threshold: 10 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 3,
				validFrom: null,
				validTo: null,
			},
			{
				_id: "3".repeat(24),
				name: "Nhịp học bền bỉ",
				description: "Học liên tục 7 ngày",
				icon: "badge-04",
				kind: "TITLE",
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
				_id: "4".repeat(24),
				name: "Hào Quang Cầu Vồng",
				description: "Nhớ 100 từ",
				icon: "🏅",
				kind: "AVATAR_FRAME",
				frameStyle: "rainbow",
				tier: "RARE",
				criteria: { type: "WORDS_REMEMBERED", threshold: 100 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 1,
				validFrom: null,
				validTo: null,
			},
			{
				_id: "5".repeat(24),
				name: "Cáo Đỏ Bắc Cực Quang",
				description: "Chinh phục chủ đề",
				icon: "🏅",
				kind: "AVATAR_PICTURE",
				avatarKey: "avatar-11",
				tier: "RARE",
				criteria: { type: "TOPIC_COMPLETED", threshold: 1 },
				active: true,
				oncePerUser: true,
				maxGrants: null,
				grantedCount: 4,
				validFrom: null,
				validTo: null,
			},
		],
	});
	assert.ok(decoded);
	return decoded.items;
}

test("pickerKindOptions and countRewardsByKind expose the 4 catalog types and include vouchers only when present", () => {
	const items = sampleRewards();
	assert.deepEqual(pickerKindOptions(items), [
		"BADGE",
		"TITLE",
		"AVATAR_FRAME",
		"AVATAR_PICTURE",
	]);
	const counts = countRewardsByKind(items);
	assert.equal(counts.get("BADGE"), 2);
	assert.equal(counts.get("TITLE"), 1);
	assert.equal(counts.get("AVATAR_FRAME"), 1);
	assert.equal(counts.get("AVATAR_PICTURE"), 1);
	assert.equal(counts.get("VOUCHER_CODE"), undefined);

	const withVoucher: RewardDefinitionItem[] = [
		...items,
		{
			...items[0],
			_id: "6".repeat(24),
			name: "Mã giảm giá",
			kind: "VOUCHER_CODE",
		},
	];
	assert.deepEqual(pickerKindOptions(withVoucher), [
		"BADGE",
		"TITLE",
		"AVATAR_FRAME",
		"AVATAR_PICTURE",
		"VOUCHER_CODE",
	]);
	assert.equal(countRewardsByKind(withVoucher).get("VOUCHER_CODE"), 1);
});

test("select all filtered respects both reward type filter and localized search query while capping at 20", () => {
	const items = sampleRewards();
	const { t: tEn } = makeTranslator("en");
	const extraEn = (item: RewardDefinitionItem) =>
		`${tEn(REWARD_KIND_MESSAGE_KEYS[item.kind])} ${tEn(REWARD_TIER_MESSAGE_KEYS[item.tier])} ${formatRequirementMessage(
			item.criteria,
			(key: RequirementMessageKey, values) => tEn(key, values),
			item.description,
		)}`;

	// Filter to BADGE + search "10 words" in English
	const searchMatches = filterDefinitions(
		items,
		{ kind: "", search: "10 words", tier: "", status: "active" },
		extraEn,
	);
	assert.equal(searchMatches.length, 1);
	assert.equal(searchMatches[0]?._id, "2".repeat(24));
	assert.deepEqual(filterDefinitions(items,
		{ kind: "BADGE", search: "10 words", tier: "", status: "active" }, extraEn,
	).map(item => item._id), ["2".repeat(24)]);
	assert.deepEqual(filterDefinitions(items,
		{ kind: "TITLE", search: "10 words", tier: "", status: "active" }, extraEn,
	), []);

	// Filter to AVATAR_PICTURE only and select all filtered while preserving an existing BADGE selection
	const picturesOnly = filterDefinitions(
		items,
		{ kind: "AVATAR_PICTURE", search: "", tier: "", status: "active" },
		extraEn,
	);
	assert.deepEqual(
		picturesOnly.map((item) => item._id),
		["5".repeat(24)],
	);
	const merged = mergeManualSelection(
		["1".repeat(24)],
		picturesOnly.map((item) => item._id),
		20,
	);
	assert.deepEqual(merged, {
		ids: ["1".repeat(24), "5".repeat(24)],
		limited: false,
	});

	// Cap still enforces 20 rewards max
	const manyBadges = Array.from({ length: 25 }, (_, index) => ({
		...items[0],
		_id: (index + 10).toString(16).padStart(24, "0"),
		name: `Badge ${index + 1}`,
	}));
	const capped = mergeManualSelection(
		[],
		manyBadges.map((item) => item._id),
		20,
	);
	assert.equal(capped.ids.length, 20);
	assert.equal(capped.limited, true);
});

test("formatRequirementMessage renders all criteria types in VI and EN and all admin messages compile", async () => {
	const { t: tVi, errors: viErrors } = makeTranslator("vi");
	const { t: tEn, errors: enErrors } = makeTranslator("en");

	const cases: [
		{ type?: string; threshold?: number },
		string,
		string,
		string?,
	][] = [
		[{ type: "STREAK_DAYS", threshold: 7 }, "Chuỗi 7 ngày", "7-day streak"],
		[{ type: "STREAK_DAYS", threshold: 0 }, "Chuỗi ngày học", "Learning streak"],
		[{ type: "DAILY_GOAL", threshold: 1 }, "Đạt mục tiêu ngày", "Reach daily goal"],
		[{ type: "DAILY_GOAL", threshold: 3 }, "Đạt 3 mục tiêu ngày", "Reach 3 daily goals"],
		[{ type: "WEEKLY_GOAL", threshold: 1 }, "Đạt mục tiêu tuần", "Reach weekly goal"],
		[{ type: "WEEKLY_GOAL", threshold: 2 }, "Đạt 2 mục tiêu tuần", "Reach 2 weekly goals"],
		[{ type: "FIRST_LESSON", threshold: 1 }, "Bài học đầu tiên", "First lesson"],
		[{ type: "TOPIC_COMPLETED", threshold: 1 }, "Hoàn thành 1 chủ đề", "Complete 1 topic"],
		[{ type: "TOPIC_COMPLETED", threshold: 5 }, "Hoàn thành 5 chủ đề", "Complete 5 topics"],
		[{ type: "WORDS_REMEMBERED", threshold: 1 }, "Nhớ 1 từ vựng", "Remember 1 word"],
		[{ type: "WORDS_REMEMBERED", threshold: 10 }, "Nhớ 10 từ vựng", "Remember 10 words"],
		[{ type: "UNKNOWN_TYPE", threshold: 1 }, "Custom rule", "Custom rule", "Custom rule"],
	];

	for (const [criteria, expectedVi, expectedEn, fallback] of cases) {
		assert.equal(
			formatRequirementMessage(
				criteria,
				(key, values) => tVi(key, values),
				fallback,
			),
			expectedVi,
		);
		assert.equal(
			formatRequirementMessage(
				criteria,
				(key, values) => tEn(key, values),
				fallback,
			),
			expectedEn,
		);
	}

	// Render every key in viAdmin and enAdmin to catch ICU syntax errors
	for (const [locale, messages, t] of [
		["vi", viAdmin, tVi],
		["en", enAdmin, tEn],
	] as const) {
		for (const [key, text] of Object.entries(messages)) {
			const values: Record<string, unknown> = {};
			for (const match of text.matchAll(/\{\s*(\w+)\s*[,}]/g)) {
				values[match[1]] = match[1] === "name" ? "Badge" : 2;
			}
			assert.doesNotThrow(
				() => t(key as keyof typeof viAdmin, values),
				`${locale}.${key}`,
			);
		}
	}
	assert.deepEqual(viErrors, []);
	assert.deepEqual(enErrors, []);

});
