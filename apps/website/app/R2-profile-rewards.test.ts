import assert from "node:assert/strict";
import test from "node:test";
import {
	canManageRewards,
	frameStyleKeys,
	newReward,
	rewardPayload,
	rewardRequirement,
	decodeDefinitions,
	deleteResultMessage,
} from "../lib/profile-rewards.ts";
test("management permission uses verified roles and custom grants", () => {
	assert.equal(canManageRewards({ user: { role: "ADMIN" } }), true);
	assert.equal(
		canManageRewards({
			role: "ADMIN",
			customRoleId: "limited",
			permissions: [],
		}),
		false,
	);
	assert.equal(
		canManageRewards({ role: "STAFF", permissions: ["rewards:write"] }),
		true,
	);
	assert.equal(
		canManageRewards({
			role: "USER",
			customRoleId: "editor",
			permissions: ["rewards:write"],
		}),
		true,
	);
	for (const value of [{ role: "USER" }, { role: "STAFF" }, null])
		assert.equal(canManageRewards(value), false);
});
test("payload validates and strips server fields while preserving repeat settings", () => {
	const draft = {
		...newReward("BADGE"),
		name: "  Học đều  ",
		oncePerUser: false,
	};
	const body = rewardPayload(draft);
	assert.equal(body.name, "Học đều");
	assert.equal(body.oncePerUser, false);
	assert.equal("_id" in body, false);
	assert.equal("grantedCount" in body, false);
	assert.equal(rewardRequirement(draft), "Chuỗi 7 ngày");
	for (const change of [
		{ name: " " },
		{ name: "a".repeat(101) },
		{ description: "a".repeat(501) },
		{ message: "a".repeat(161) },
		{ criteria: { type: "UNKNOWN", threshold: 1 } },
		{ criteria: { type: "STREAK_DAYS", threshold: 1.5 } },
		{ maxGrants: -1 },
		{ validFrom: "invalid" },
		{ validFrom: "2026-12-08T00:00:00Z", validTo: "2026-12-07T00:00:00Z" },
	])
		assert.throws(() => rewardPayload({ ...draft, ...change }));
	assert.equal(
		rewardPayload({ ...draft, criteria: { type: "DAILY_GOAL", threshold: 1 } })
			.oncePerUser,
		true,
	);
});
test("cosmetic fields are allowlisted and unrelated fields omitted", () => {
	assert.equal(
		rewardPayload({ ...newReward("AVATAR_PICTURE"), name: "Ảnh" }).avatarKey,
		"avatar-01",
	);
	assert.throws(() =>
		rewardPayload({
			...newReward("AVATAR_PICTURE"),
			name: "Ảnh",
			avatarKey: "https://evil.test",
		}),
	);
	assert.equal(frameStyleKeys.length, 16);
	for (const style of frameStyleKeys) {
		assert.equal(
			rewardPayload({
				...newReward("AVATAR_FRAME"),
				name: "Khung",
				frameStyle: style,
			}).frameStyle,
			style,
		);
	}
	assert.throws(() =>
		rewardPayload({
			...newReward("AVATAR_FRAME"),
			name: "Khung",
			frameStyle: "invalid",
		}),
	);
	assert.equal(
		"avatarKey" in
			rewardPayload({
				...newReward("TITLE"),
				name: "Tên",
				avatarKey: "avatar-24",
			}),
		false,
	);
});
test("catalog decoding fails closed and delete feedback reflects server result", () => {
	assert.equal(decodeDefinitions({ items: "bad" }), undefined);
	assert.equal(decodeDefinitions({ items: [{ _id: "bad" }] }), undefined);
	assert.deepEqual(decodeDefinitions({ items: [] }), []);
	assert.match(
		deleteResultMessage({ id: "1", deleted: true, archived: false }),
		/Đã xóa/,
	);
	assert.match(
		deleteResultMessage({ id: "1", deleted: false, archived: true }),
		/lưu trữ/,
	);
	assert.throws(() => deleteResultMessage({ deleted: false, archived: false }));
});
