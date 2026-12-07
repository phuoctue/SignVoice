import { record } from "../../../../lib/auth-session.ts";

export type RewardTier = "COMMON" | "RARE" | "EPIC" | "LEGEND";

export type FrameStyleKey =
	| "bronze"
	| "silver"
	| "gold"
	| "emerald"
	| "sapphire"
	| "ruby"
	| "rainbow"
	| "legend"
	| "aurora"
	| "laurel"
	| "wings"
	| "flame"
	| "galaxy"
	| "crystal"
	| "dragon"
	| "phoenix";

export type FrameStyleMeta = {
	key: FrameStyleKey;
	label: string;
	tier: RewardTier;
	gradient: string;
	glow: string;
};

export const FRAME_STYLE_LIST: readonly FrameStyleMeta[] = [
	{
		key: "bronze",
		label: "Đồng",
		tier: "COMMON",
		gradient: "linear-gradient(135deg, #b66e36, #f3ce96, #9e542f)",
		glow: "rgba(196, 128, 72, 0.35)",
	},
	{
		key: "silver",
		label: "Bạc",
		tier: "COMMON",
		gradient: "linear-gradient(135deg, #8e9dab, #f3f7ff, #6b7e91)",
		glow: "rgba(186, 204, 224, 0.35)",
	},
	{
		key: "emerald",
		label: "Ngọc lục bảo",
		tier: "COMMON",
		gradient: "linear-gradient(135deg, #059669, #99f6cf, #047857)",
		glow: "rgba(16, 185, 129, 0.35)",
	},
	{
		key: "laurel",
		label: "Nguyệt quế",
		tier: "COMMON",
		gradient: "linear-gradient(135deg, #65a30d, #d9f99d, #4d7c0f)",
		glow: "rgba(132, 204, 22, 0.35)",
	},
	{
		key: "gold",
		label: "Vàng",
		tier: "RARE",
		gradient: "linear-gradient(135deg, #e6a21c, #fff1a0, #d18d12)",
		glow: "rgba(250, 204, 21, 0.42)",
	},
	{
		key: "sapphire",
		label: "Lam ngọc",
		tier: "RARE",
		gradient: "linear-gradient(135deg, #2563eb, #a5e7ff, #4338ca)",
		glow: "rgba(59, 130, 246, 0.42)",
	},
	{
		key: "crystal",
		label: "Pha lê",
		tier: "RARE",
		gradient: "linear-gradient(135deg, #38bdf8, #e0f2fe, #818cf8)",
		glow: "rgba(56, 189, 248, 0.45)",
	},
	{
		key: "aurora",
		label: "Cực quang",
		tier: "RARE",
		gradient: "linear-gradient(135deg, #2dd4bf, #60a5fa, #a855f7)",
		glow: "rgba(96, 165, 250, 0.45)",
	},
	{
		key: "ruby",
		label: "Hồng ngọc",
		tier: "EPIC",
		gradient: "linear-gradient(135deg, #be123c, #fda4af, #9333ea)",
		glow: "rgba(244, 63, 94, 0.45)",
	},
	{
		key: "wings",
		label: "Đôi cánh",
		tier: "EPIC",
		gradient: "linear-gradient(135deg, #6366f1, #e0e7ff, #a855f7)",
		glow: "rgba(139, 92, 246, 0.48)",
	},
	{
		key: "flame",
		label: "Ngọn lửa",
		tier: "EPIC",
		gradient: "linear-gradient(135deg, #ea580c, #fde047, #dc2626)",
		glow: "rgba(249, 115, 22, 0.48)",
	},
	{
		key: "galaxy",
		label: "Ngân hà",
		tier: "EPIC",
		gradient: "conic-gradient(#6366f1, #c084fc, #38bdf8, #818cf8, #6366f1)",
		glow: "rgba(168, 85, 247, 0.5)",
	},
	{
		key: "rainbow",
		label: "Cầu vồng",
		tier: "LEGEND",
		gradient:
			"conic-gradient(#f87171, #fbbf24, #34d399, #38bdf8, #c084fc, #f87171)",
		glow: "rgba(251, 191, 36, 0.5)",
	},
	{
		key: "legend",
		label: "Huyền thoại",
		tier: "LEGEND",
		gradient: "conic-gradient(#fbbf24, #fef3c7, #a78bfa, #38bdf8, #fbbf24)",
		glow: "rgba(251, 191, 36, 0.55)",
	},
	{
		key: "dragon",
		label: "Rồng thiêng",
		tier: "LEGEND",
		gradient: "conic-gradient(#f59e0b, #ef4444, #fde047, #b91c1c, #f59e0b)",
		glow: "rgba(245, 158, 11, 0.55)",
	},
	{
		key: "phoenix",
		label: "Phượng hoàng",
		tier: "LEGEND",
		gradient: "conic-gradient(#fb923c, #fef08a, #f43f5e, #c084fc, #fb923c)",
		glow: "rgba(251, 146, 60, 0.55)",
	},
] as const;

const frameStyleMap = new Map<string, FrameStyleMeta>(
	FRAME_STYLE_LIST.map((item) => [item.key, item]),
);

export const TIER_META: Record<
	RewardTier,
	{ label: string; accent: string; softBg: string; border: string; glow: string }
> = {
	COMMON: {
		label: "Thường",
		accent: "#cbd5e1",
		softBg: "rgba(148, 163, 184, 0.16)",
		border: "rgba(148, 163, 184, 0.36)",
		glow: "rgba(148, 163, 184, 0.25)",
	},
	RARE: {
		label: "Hiếm",
		accent: "#60a5fa",
		softBg: "rgba(59, 130, 246, 0.16)",
		border: "rgba(96, 165, 250, 0.42)",
		glow: "rgba(59, 130, 246, 0.34)",
	},
	EPIC: {
		label: "Sử thi",
		accent: "#c084fc",
		softBg: "rgba(168, 85, 247, 0.18)",
		border: "rgba(192, 132, 252, 0.46)",
		glow: "rgba(168, 85, 247, 0.38)",
	},
	LEGEND: {
		label: "Huyền thoại",
		accent: "#fbbf24",
		softBg: "rgba(245, 158, 11, 0.18)",
		border: "rgba(251, 191, 36, 0.52)",
		glow: "rgba(251, 191, 36, 0.44)",
	},
};

export const ACHIEVEMENT_TABS = [
	{ key: "BADGE", label: "Huy hiệu" },
	{ key: "TITLE", label: "Danh hiệu" },
	{ key: "AVATAR_FRAME", label: "Khung avatar" },
	{ key: "AVATAR_PICTURE", label: "Ảnh đại diện" },
] as const;

export type AchievementTabKey = (typeof ACHIEVEMENT_TABS)[number]["key"];

export const KIND_LABELS: Record<string, string> = {
	BADGE: "Huy hiệu",
	TITLE: "Danh hiệu",
	AVATAR_FRAME: "Khung avatar",
	AVATAR_PICTURE: "Ảnh đại diện",
	VOUCHER_CODE: "Mã ưu đãi",
};

export const AVATAR_PICKER_STORAGE_KEY = "signvoice:profile-avatar-picker-open";

export function isValidFrameStyle(value?: string | null): value is FrameStyleKey {
	return typeof value === "string" && frameStyleMap.has(value);
}

export function getFrameStyleMeta(value?: string | null): FrameStyleMeta | undefined {
	return typeof value === "string" ? frameStyleMap.get(value) : undefined;
}

export function frameOverlaySrc(frameStyle?: string | null): string | undefined {
	return isValidFrameStyle(frameStyle)
		? `/rewards/frames/${frameStyle}.svg`
		: undefined;
}

export function isValidAvatarKey(value?: string | null): boolean {
	return (
		typeof value === "string" &&
		/^avatar-(0[1-9]|1[0-9]|2[0-4])$/.test(value)
	);
}

export function avatarSvgSrc(avatarKey?: string | null): string | undefined {
	return isValidAvatarKey(avatarKey) ? `/avatars/${avatarKey}.svg` : undefined;
}

export function isBadgeSvgIcon(icon?: string | null): boolean {
	return typeof icon === "string" && /^badge-\d\d$/.test(icon);
}

export function badgeSvgSrc(icon?: string | null): string | undefined {
	return isBadgeSvgIcon(icon) ? `/rewards/badges/${icon}.svg` : undefined;
}

export function extractInitials(name?: string | null, maxChars = 1): string {
	const cleaned = (name ?? "").trim();
	if (!cleaned) return "S";
	if (maxChars <= 1) {
		return Array.from(cleaned)[0]?.toLocaleUpperCase("vi") || "S";
	}
	return (
		cleaned
			.split(/\s+/)
			.slice(0, maxChars)
			.map((word) => Array.from(word)[0] ?? "")
			.join("")
			.toLocaleUpperCase("vi") || "S"
	);
}

export function isValidRewardTier(value: unknown): value is RewardTier {
	return (
		value === "COMMON" ||
		value === "RARE" ||
		value === "EPIC" ||
		value === "LEGEND"
	);
}

export function resolveRewardTier(input: {
	tier?: unknown;
	avatarKey?: string;
	frameStyle?: string;
	icon?: string;
	threshold?: number;
}): RewardTier {
	if (isValidRewardTier(input.tier)) return input.tier;
	const frameMeta = getFrameStyleMeta(input.frameStyle);
	if (frameMeta) return frameMeta.tier;
	if (input.avatarKey && isValidAvatarKey(input.avatarKey)) {
		const idx = Number(input.avatarKey.slice(-2)) - 1;
		const tiers: RewardTier[] = ["COMMON", "RARE", "EPIC", "LEGEND"];
		return tiers[Math.max(0, Math.min(3, Math.floor(idx / 6)))];
	}
	if (input.icon && isBadgeSvgIcon(input.icon)) {
		const num = Number(input.icon.slice(-2));
		if (num >= 19) return "LEGEND";
		if (num >= 13) return "EPIC";
		if (num >= 7) return "RARE";
		return "COMMON";
	}
	if (typeof input.threshold === "number") {
		if (input.threshold >= 180) return "LEGEND";
		if (input.threshold >= 60) return "EPIC";
		if (input.threshold >= 14) return "RARE";
	}
	return "COMMON";
}

export function isVisibleRewardKind(kind?: string | null): boolean {
	return typeof kind === "string" && kind.length > 0 && kind !== "GOAL";
}

export function isEquipableKind(kind?: string | null): boolean {
	return (
		kind === "TITLE" ||
		kind === "AVATAR_FRAME" ||
		kind === "AVATAR_PICTURE"
	);
}

export function formatEarnedDate(iso?: string | null): string {
	if (!iso) return "";
	const timestamp = Date.parse(iso);
	if (!Number.isFinite(timestamp)) return "";
	const date = new Date(timestamp);
	const dd = String(date.getDate()).padStart(2, "0");
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const yyyy = date.getFullYear();
	return `${dd}/${mm}/${yyyy}`;
}

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function resolveInitialAvatarPickerOpen(options: {
	stored: string | null;
	hasSelectedAvatar: boolean;
}): boolean {
	if (options.stored === "open") return true;
	if (options.stored === "closed") return false;
	return !options.hasSelectedAvatar;
}

export function readAvatarPickerPreference(
	storage?: StorageLike | null,
): string | null {
	try {
		const target =
			storage ?? (typeof window !== "undefined" ? window.localStorage : null);
		const value = target?.getItem(AVATAR_PICKER_STORAGE_KEY) ?? null;
		return value === "open" || value === "closed" ? value : null;
	} catch {
		return null;
	}
}

export function writeAvatarPickerPreference(
	open: boolean,
	storage?: StorageLike | null,
): void {
	try {
		const target =
			storage ?? (typeof window !== "undefined" ? window.localStorage : null);
		target?.setItem(AVATAR_PICKER_STORAGE_KEY, open ? "open" : "closed");
	} catch {
		// Ignore storage quota or private-mode access errors.
	}
}

export type ExtendedEarnedReward = {
	id: string;
	name: string;
	description: string;
	icon: string;
	kind: string;
	status: string;
	seen: boolean;
	tier: RewardTier;
	message: string;
	avatarKey?: string;
	definitionId?: string;
	equipped: boolean;
	frameStyle?: string;
	grantedAt?: string;
};

export type ExtendedRewardMilestone = {
	id: string;
	name: string;
	icon: string;
	kind: string;
	threshold: number;
	condition: string;
	tier: RewardTier;
	message: string;
	avatarKey?: string;
	requirement: string;
	frameStyle?: string;
};

export type ExtendedRewardsData = {
	enabled: boolean;
	streakDays: number;
	next: {
		id: string;
		name: string;
		icon: string;
		threshold: number;
		kind?: string;
		frameStyle?: string;
		avatarKey?: string;
		tier: RewardTier;
	} | null;
	catalog: ExtendedRewardMilestone[];
	grants: ExtendedEarnedReward[];
};

export function decodeExtendedRewards(
	value: unknown,
): ExtendedRewardsData | undefined {
	const row = record(value);
	if (
		typeof row?.enabled !== "boolean" ||
		typeof row.streakDays !== "number" ||
		!Number.isSafeInteger(row.streakDays) ||
		row.streakDays < 0 ||
		!Array.isArray(row.grants)
	) {
		return undefined;
	}
	const next = record(row.next);
	if (
		next &&
		(typeof next.id !== "string" ||
			typeof next.name !== "string" ||
			typeof next.threshold !== "number" ||
			!Number.isSafeInteger(next.threshold) ||
			next.threshold <= 0)
	) {
		return undefined;
	}

	const catalog: ExtendedRewardMilestone[] = Array.isArray(row.catalog)
		? row.catalog.flatMap((entry) => {
				const item = record(entry);
				const criteria = record(item?.criteria);
				if (
					typeof item?._id !== "string" ||
					typeof item.name !== "string" ||
					typeof item.kind !== "string" ||
					!isVisibleRewardKind(item.kind) ||
					typeof criteria?.threshold !== "number" ||
					!Number.isSafeInteger(criteria.threshold) ||
					criteria.threshold <= 0
				) {
					return [];
				}
				const icon = typeof item.icon === "string" ? item.icon : "";
				const frameStyle =
					typeof item.frameStyle === "string" ? item.frameStyle : undefined;
				const avatarKey =
					typeof item.avatarKey === "string" ? item.avatarKey : undefined;
				return [
					{
						id: item._id,
						name: item.name,
						icon,
						kind: item.kind,
						threshold: criteria.threshold,
						condition:
							typeof criteria.type === "string"
								? criteria.type
								: "STREAK_DAYS",
						tier: resolveRewardTier({
							tier: item.tier,
							avatarKey,
							frameStyle,
							icon,
							threshold: criteria.threshold,
						}),
						message: typeof item.message === "string" ? item.message : "",
						avatarKey,
						requirement:
							typeof item.description === "string" ? item.description : "",
						frameStyle,
					},
				];
			})
		: [];

	const catalogById = new Map(catalog.map((item) => [item.id, item]));

	const grants: ExtendedEarnedReward[] = row.grants.flatMap((entry) => {
		const item = record(entry);
		if (
			typeof item?._id !== "string" ||
			typeof item.name !== "string" ||
			typeof item.kind !== "string" ||
			!isVisibleRewardKind(item.kind) ||
			!["GRANTED", "CLAIMED"].includes(String(item.status))
		) {
			return [];
		}
		const definitionId =
			typeof item.definitionId === "string" ? item.definitionId : undefined;
		const def = definitionId ? catalogById.get(definitionId) : undefined;
		const icon =
			typeof item.icon === "string" && item.icon
				? item.icon
				: (def?.icon ?? "");
		const frameStyle =
			typeof item.frameStyle === "string"
				? item.frameStyle
				: def?.frameStyle;
		const avatarKey =
			typeof item.avatarKey === "string" ? item.avatarKey : def?.avatarKey;
		const grantedAt =
			typeof item.grantedAt === "string"
				? item.grantedAt
				: typeof item.createdAt === "string"
					? item.createdAt
					: undefined;
		return [
			{
				id: item._id,
				name: item.name,
				description:
					typeof item.description === "string" ? item.description : "",
				message: typeof item.message === "string" ? item.message : "",
				icon,
				kind: item.kind,
				status: String(item.status),
				seen:
					typeof item.unseen === "boolean"
						? !item.unseen
						: item.seenAt != null && item.seenAt !== false,
				tier: resolveRewardTier({
					tier: item.tier ?? def?.tier,
					avatarKey,
					frameStyle,
					icon,
					threshold: def?.threshold,
				}),
				avatarKey,
				definitionId,
				equipped: item.equipped === true,
				frameStyle,
				grantedAt,
			},
		];
	});

	const nextDef = next && typeof next.id === "string" ? catalogById.get(next.id) : undefined;
	const nextKind =
		next && typeof next.kind === "string" ? next.kind : nextDef?.kind;
	const safeNext =
		next && nextKind !== "GOAL"
			? {
					id: next.id as string,
					name: next.name as string,
					icon: typeof next.icon === "string" ? next.icon : (nextDef?.icon ?? ""),
					threshold: next.threshold as number,
					kind: nextKind,
					frameStyle:
						typeof next.frameStyle === "string"
							? next.frameStyle
							: nextDef?.frameStyle,
					avatarKey:
						typeof next.avatarKey === "string"
							? next.avatarKey
							: nextDef?.avatarKey,
					tier: resolveRewardTier({
						tier: next.tier ?? nextDef?.tier,
						frameStyle:
							typeof next.frameStyle === "string"
								? next.frameStyle
								: nextDef?.frameStyle,
						avatarKey:
							typeof next.avatarKey === "string"
								? next.avatarKey
								: nextDef?.avatarKey,
						icon: typeof next.icon === "string" ? next.icon : nextDef?.icon,
						threshold: next.threshold as number,
					}),
				}
			: null;

	return {
		enabled: row.enabled,
		streakDays: row.streakDays,
		next: safeNext,
		catalog,
		grants,
	};
}

export type UnseenRewardItem = {
	id: string;
	kind: string;
	name: string;
	icon: string;
	frameStyle?: string;
	avatarKey?: string;
	tier: RewardTier;
	message: string;
	grantedAt?: string;
};

export function decodeUnseenRewards(
	value: unknown,
): UnseenRewardItem[] | undefined {
	const row = record(value);
	const list = Array.isArray(row?.items) ? row.items : undefined;
	if (!list) return undefined;
	return list.flatMap((entry) => {
		const item = record(entry);
		const id =
			typeof item?.id === "string"
				? item.id
				: typeof item?._id === "string"
					? item._id
					: undefined;
		if (
			!id ||
			typeof item?.name !== "string" ||
			typeof item?.kind !== "string" ||
			!isVisibleRewardKind(item.kind)
		) {
			return [];
		}
		const icon = typeof item.icon === "string" ? item.icon : "";
		const frameStyle =
			typeof item.frameStyle === "string" ? item.frameStyle : undefined;
		const avatarKey =
			typeof item.avatarKey === "string" ? item.avatarKey : undefined;
		const message =
			typeof item.message === "string" && item.message.trim()
				? item.message
				: typeof item.description === "string" && item.description.trim()
					? item.description
					: `Chúc mừng bạn đã nhận được ${item.name}!`;
		const grantedAt =
			typeof item.grantedAt === "string"
				? item.grantedAt
				: typeof item.createdAt === "string"
					? item.createdAt
					: undefined;
		return [
			{
				id,
				kind: item.kind,
				name: item.name,
				icon,
				frameStyle,
				avatarKey,
				tier: resolveRewardTier({
					tier: item.tier,
					avatarKey,
					frameStyle,
					icon,
				}),
				message,
				grantedAt,
			},
		];
	});
}

export function extractUnseenFromExtendedRewards(
	data: ExtendedRewardsData,
): UnseenRewardItem[] {
	return data.grants
		.filter((grant) => !grant.seen && isVisibleRewardKind(grant.kind))
		.map((grant) => ({
			id: grant.id,
			kind: grant.kind,
			name: grant.name,
			icon: grant.icon,
			frameStyle: grant.frameStyle,
			avatarKey: grant.avatarKey,
			tier: grant.tier,
			message:
				grant.message.trim() ||
				grant.description.trim() ||
				`Chúc mừng bạn đã nhận được ${grant.name}!`,
			grantedAt: grant.grantedAt,
		}));
}

export function pickInitialAchievementTab(
	grants: readonly ExtendedEarnedReward[],
): AchievementTabKey {
	for (const tab of ACHIEVEMENT_TABS) {
		if (grants.some((grant) => grant.kind === tab.key)) {
			return tab.key;
		}
	}
	return "BADGE";
}
