import { record } from "./auth-session.ts";

export const rewardKinds = [
	{ value: "BADGE", label: "Huy hiệu" },
	{ value: "TITLE", label: "Danh hiệu" },
	{ value: "AVATAR_FRAME", label: "Khung avatar" },
	{ value: "AVATAR_PICTURE", label: "Ảnh avatar" },
] as const;
export const frameStyleKeys = [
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
] as const;
export type RewardKind = (typeof rewardKinds)[number]["value"];
export const criteriaOptions = [
	["STREAK_DAYS", "Chuỗi ngày"],
	["DAILY_GOAL", "Mục tiêu ngày"],
	["WEEKLY_GOAL", "Mục tiêu tuần"],
	["FIRST_LESSON", "Bài học đầu tiên"],
	["TOPIC_COMPLETED", "Hoàn thành chủ đề"],
	["WORDS_REMEMBERED", "Từ đã nhớ"],
] as const;
export type RewardDefinition = {
	_id: string;
	name: string;
	kind: RewardKind;
	description: string;
	message: string;
	icon: string;
	frameStyle?: string;
	avatarKey?: string;
	criteria: { type: string; threshold: number };
	active: boolean;
	oncePerUser: boolean;
	maxGrants: number | null;
	grantedCount: number;
	validFrom: string | null;
	validTo: string | null;
};
export function canManageRewards(value: unknown): boolean {
	const root = record(value),
		user = record(root?.user) ?? root;
	if (!user) return false;
	if (!user.customRoleId && user.role === "ADMIN") return true;
	return (
		(user.role === "STAFF" || !!user.customRoleId) &&
		Array.isArray(user.permissions) &&
		user.permissions.includes("rewards:write")
	);
}
export function newReward(kind: RewardKind): RewardDefinition {
	return {
		_id: "",
		name: "",
		kind,
		description: "",
		message: "",
		icon: "",
		criteria: { type: "STREAK_DAYS", threshold: 7 },
		active: true,
		oncePerUser: true,
		maxGrants: null,
		grantedCount: 0,
		validFrom: null,
		validTo: null,
		...(kind === "AVATAR_FRAME" ? { frameStyle: "bronze" } : {}),
		...(kind === "AVATAR_PICTURE" ? { avatarKey: "avatar-01" } : {}),
	};
}
export function rewardPayload(draft: RewardDefinition) {
	const fail = (message: string): never => {
		throw new Error(message);
	};
	if (!draft.name.trim() || draft.name.trim().length > 100)
		fail("Tên phần thưởng cần từ 1 đến 100 ký tự.");
	if (draft.description.length > 500) fail("Mô tả tối đa 500 ký tự.");
	if (draft.message.length > 160) fail("Lời nhắn tối đa 160 ký tự.");
	if (draft.icon.length > 100) fail("Biểu tượng tối đa 100 ký tự.");
	if (!rewardKinds.some((item) => item.value === draft.kind))
		fail("Loại phần thưởng không hợp lệ.");
	if (!criteriaOptions.some(([type]) => type === draft.criteria.type))
		fail("Hãy chọn điều kiện hợp lệ.");
	if (
		!Number.isSafeInteger(draft.criteria.threshold) ||
		draft.criteria.threshold < 1
	)
		fail("Ngưỡng đạt phải là số nguyên lớn hơn 0.");
	if (
		draft.maxGrants !== null &&
		(!Number.isSafeInteger(draft.maxGrants) || draft.maxGrants < 0)
	)
		fail("Lượt cấp tối đa phải là số nguyên từ 0.");
	for (const date of [draft.validFrom, draft.validTo])
		if (
			date !== null &&
			(!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(date) ||
				!Number.isFinite(Date.parse(date)))
		)
			fail("Ngày giờ không hợp lệ.");
	if (
		draft.validFrom &&
		draft.validTo &&
		Date.parse(draft.validFrom) > Date.parse(draft.validTo)
	)
		fail("Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.");
	if (
		draft.kind === "AVATAR_FRAME" &&
		!(frameStyleKeys as readonly string[]).includes(draft.frameStyle ?? "")
	)
		fail("Hãy chọn kiểu khung hợp lệ.");
	if (
		draft.kind === "AVATAR_PICTURE" &&
		!/^avatar-(0[1-9]|1[0-9]|2[0-4])$/.test(draft.avatarKey ?? "")
	)
		fail("Hãy chọn ảnh avatar trong danh sách.");
	return {
		name: draft.name.trim(),
		kind: draft.kind,
		description: draft.description,
		message: draft.message,
		icon: draft.icon,
		criteria: { ...draft.criteria },
		active: draft.active,
		oncePerUser:
			draft.criteria.type === "STREAK_DAYS" ? draft.oncePerUser : true,
		maxGrants: draft.maxGrants,
		validFrom: draft.validFrom,
		validTo: draft.validTo,
		...(draft.kind === "AVATAR_FRAME" ? { frameStyle: draft.frameStyle } : {}),
		...(draft.kind === "AVATAR_PICTURE" ? { avatarKey: draft.avatarKey } : {}),
	};
}
export function decodeDefinitions(
	value: unknown,
): RewardDefinition[] | undefined {
	const items = record(value)?.items;
	if (!Array.isArray(items)) return;
	const result: RewardDefinition[] = [];
	for (const value of items) {
		const item = record(value),
			criteria = record(item?.criteria);
		if (!item || typeof item._id !== "string" || typeof item.kind !== "string")
			return;
		if (!rewardKinds.some((kind) => kind.value === item.kind)) continue;
		if (
			typeof item.name !== "string" ||
			!criteria ||
			typeof criteria.type !== "string" ||
			typeof criteria.threshold !== "number" ||
			typeof item.active !== "boolean"
		)
			return;
		result.push({
			...newReward(item.kind as RewardKind),
			_id: item._id,
			name: item.name,
			description: typeof item.description === "string" ? item.description : "",
			message: typeof item.message === "string" ? item.message : "",
			icon: typeof item.icon === "string" ? item.icon : "",
			frameStyle:
				typeof item.frameStyle === "string" ? item.frameStyle : undefined,
			avatarKey:
				typeof item.avatarKey === "string" ? item.avatarKey : undefined,
			criteria: { type: criteria.type, threshold: criteria.threshold },
			active: item.active,
			oncePerUser: item.oncePerUser !== false,
			maxGrants: typeof item.maxGrants === "number" ? item.maxGrants : null,
			grantedCount:
				typeof item.grantedCount === "number" ? item.grantedCount : 0,
			validFrom: typeof item.validFrom === "string" ? item.validFrom : null,
			validTo: typeof item.validTo === "string" ? item.validTo : null,
		});
	}
	return result;
}
export function rewardRequirement(item: RewardDefinition): string {
	return item.criteria.type === "STREAK_DAYS"
		? `Chuỗi ${item.criteria.threshold} ngày`
		: `${criteriaOptions.find(([type]) => type === item.criteria.type)?.[1] ?? "Điều kiện học tập"} · ${item.criteria.threshold}`;
}
export function deleteResultMessage(value: unknown): string {
	const row = record(value);
	if (row?.deleted === true && row.archived === false)
		return "Đã xóa phần thưởng.";
	if (row?.archived === true && row.deleted === false)
		return "Đã ẩn phần thưởng (lưu trữ). Các lượt đã nhận được giữ nguyên.";
	throw new Error("Phản hồi xóa không hợp lệ.");
}
