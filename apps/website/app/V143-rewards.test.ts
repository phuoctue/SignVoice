import assert from "node:assert/strict";
import test from "node:test";
import { decodeRewards } from "../lib/rewards.ts";
import { readFileSync, readdirSync } from "node:fs";
test("decodes goal messages and avatar ownership without exposing voucher data", () => {
	const data = decodeRewards({
		enabled: true,
		streakDays: 1,
		next: null,
		catalog: [
			{
				_id: "goal",
				name: "Ngày trọn vẹn",
				kind: "AVATAR_PICTURE",
				message: "Bạn làm được!",
				avatarKey: "avatar-14",
				description: "Đạt mục tiêu ngày",
				criteria: { type: "DAILY_GOAL", threshold: 1 },
			},
		],
		grants: [
			{
				_id: "grant",
				definitionId: "goal",
				name: "Ngày trọn vẹn",
				kind: "AVATAR_PICTURE",
				status: "GRANTED",
				message: "Minh ơi, bạn làm được!",
				avatarKey: "avatar-14",
				equipped: true,
				voucherCode: "SECRET",
			},
		],
	});
	assert.ok(data);
	assert.equal(data.grants[0].message, "Minh ơi, bạn làm được!");
	assert.equal(data.catalog?.[0].condition, "DAILY_GOAL");
	assert.equal(data.grants[0].avatarKey, "avatar-14");
	assert.equal(JSON.stringify(data).includes("SECRET"), false);
});
test("24 original SVG avatars are local, self-contained and contain no scripts", () => {
	const dir = new URL("../public/avatars/", import.meta.url);
	const files = readdirSync(dir).filter((f) => /^avatar-\d{2}\.svg$/.test(f));
	assert.equal(files.length, 24);
	for (const file of files) {
		const svg = readFileSync(new URL(file, dir), "utf8");
		assert.match(svg, /<linearGradient/);
		assert.doesNotMatch(svg, /<script|href=|<image/);
	}
});
