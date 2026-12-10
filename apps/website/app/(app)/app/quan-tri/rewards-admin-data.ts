function record(value: unknown): Record<string, unknown> | undefined {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

export type RewardKind =
	| "BADGE"
	| "TITLE"
	| "AVATAR_FRAME"
	| "AVATAR_PICTURE"
	| "VOUCHER_CODE";

export type RewardTier = "COMMON" | "RARE" | "EPIC" | "LEGEND";

export type RewardFrameStyle =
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

export type RewardCriteriaType =
	| "STREAK_DAYS"
	| "DAILY_GOAL"
	| "WEEKLY_GOAL"
	| "FIRST_LESSON"
	| "TOPIC_COMPLETED"
	| "WORDS_REMEMBERED";

export type RewardDefinitionItem = {
	_id: string;
	seedKey?: string;
	name: string;
	description: string;
	message?: string;
	icon: string;
	kind: RewardKind;
	tier: RewardTier;
	frameStyle?: RewardFrameStyle | string;
	avatarKey?: string;
	criteria: { type: string; threshold: number };
	active: boolean;
	oncePerUser: boolean;
	maxGrants: number | null;
	grantedCount: number;
	validFrom: string | null;
	validTo: string | null;
};

export type RewardStudentItem = {
	_id: string;
	displayName: string;
	email: string;
	avatarUrl?: string;
};

export type RewardGrantItem = {
	_id: string;
	definitionId: string;
	userId: string;
	name: string;
	icon?: string;
	kind?: string;
	frameStyle?: string;
	avatarKey?: string;
	tier?: RewardTier;
	status: string;
	streakDays: number;
	grantedAt: string;
	revokedAt?: string | null;
	reason?: string;
	userDisplayName?: string;
	userEmail?: string;
	userAvatarUrl?: string;
	grantedByName?: string;
	isManual?: boolean;
};

export type RewardStatsData = {
	grantedThisWeek: number;
	byReward: { _id: { definitionId: string; status: string }; count: number }[];
	distribution: { _id: number | string; count: number }[];
	evaluated: number;
};

export const REWARD_KINDS: readonly { value: RewardKind; label: string }[] = [
	{ value: "BADGE", label: "Huy hiệu" },
	{ value: "TITLE", label: "Danh hiệu" },
	{ value: "AVATAR_FRAME", label: "Khung avatar" },
	{ value: "AVATAR_PICTURE", label: "Ảnh đại diện" },
	{ value: "VOUCHER_CODE", label: "Mã ưu đãi" },
];

export const REWARD_PICKER_DEFAULT_KINDS: readonly RewardKind[] = [
	"BADGE",
	"TITLE",
	"AVATAR_FRAME",
	"AVATAR_PICTURE",
];

export const REWARD_KIND_MESSAGE_KEYS: Record<
	RewardKind,
	| "rewardKindBadge"
	| "rewardKindTitle"
	| "rewardKindAvatarFrame"
	| "rewardKindAvatarPicture"
	| "rewardKindVoucherCode"
> = {
	BADGE: "rewardKindBadge",
	TITLE: "rewardKindTitle",
	AVATAR_FRAME: "rewardKindAvatarFrame",
	AVATAR_PICTURE: "rewardKindAvatarPicture",
	VOUCHER_CODE: "rewardKindVoucherCode",
};

export const REWARD_TIER_MESSAGE_KEYS: Record<
	RewardTier,
	"rewardTierCommon" | "rewardTierRare" | "rewardTierEpic" | "rewardTierLegend"
> = {
	COMMON: "rewardTierCommon",
	RARE: "rewardTierRare",
	EPIC: "rewardTierEpic",
	LEGEND: "rewardTierLegend",
};

const EXPOSED_KIND_SET = new Set<string>(REWARD_KINDS.map((item) => item.value));

export const REWARD_TIERS: readonly {
	value: RewardTier;
	label: string;
	tone: "common" | "rare" | "epic" | "legend";
}[] = [
	{ value: "COMMON", label: "Phổ thông", tone: "common" },
	{ value: "RARE", label: "Hiếm", tone: "rare" },
	{ value: "EPIC", label: "Sử thi", tone: "epic" },
	{ value: "LEGEND", label: "Huyền thoại", tone: "legend" },
];

export const REWARD_FRAME_OPTIONS: readonly {
	key: RewardFrameStyle;
	label: string;
	gradient: string;
}[] = [
	{ key: "bronze", label: "Đồng", gradient: "linear-gradient(135deg,#b66e36,#f3ce96,#9e542f)" },
	{ key: "silver", label: "Bạc", gradient: "linear-gradient(135deg,#8e9dab,#f3f7ff,#6b7e91)" },
	{ key: "gold", label: "Vàng", gradient: "linear-gradient(135deg,#e6a21c,#fff1a0,#d18d12)" },
	{ key: "emerald", label: "Ngọc lục bảo", gradient: "linear-gradient(135deg,#059669,#99f6cf,#047857)" },
	{ key: "sapphire", label: "Lam ngọc", gradient: "linear-gradient(135deg,#2563eb,#a5e7ff,#4338ca)" },
	{ key: "ruby", label: "Hồng ngọc", gradient: "linear-gradient(135deg,#be123c,#fda4af,#9333ea)" },
	{ key: "rainbow", label: "Cầu vồng", gradient: "conic-gradient(#f87171,#fbbf24,#34d399,#38bdf8,#c084fc,#f87171)" },
	{ key: "legend", label: "Huyền thoại", gradient: "conic-gradient(#fbbf24,#fef3c7,#a78bfa,#38bdf8,#fbbf24)" },
	{ key: "aurora", label: "Cực quang", gradient: "linear-gradient(135deg,#06b6d4,#a855f7,#34d399)" },
	{ key: "laurel", label: "Nguyệt quế", gradient: "linear-gradient(135deg,#ca8a04,#fde047,#15803d)" },
	{ key: "wings", label: "Đôi cánh", gradient: "linear-gradient(135deg,#38bdf8,#e0f2fe,#6366f1)" },
	{ key: "flame", label: "Ngọn lửa", gradient: "linear-gradient(135deg,#dc2626,#fb923c,#fde047)" },
	{ key: "galaxy", label: "Ngân hà", gradient: "linear-gradient(135deg,#312e81,#7c3aed,#ec4899)" },
	{ key: "crystal", label: "Pha lê", gradient: "linear-gradient(135deg,#0ea5e9,#e0f2fe,#818cf8)" },
	{ key: "dragon", label: "Rồng thiêng", gradient: "linear-gradient(135deg,#b91c1c,#f59e0b,#14532d)" },
	{ key: "phoenix", label: "Phượng hoàng", gradient: "linear-gradient(135deg,#ea580c,#facc15,#db2777)" },
];

const FRAME_STYLE_SET = new Set<string>(REWARD_FRAME_OPTIONS.map((item) => item.key));

export const REWARD_BADGE_ICONS: readonly {
	key: string;
	label: string;
	tier: RewardTier;
}[] = Array.from({ length: 24 }, (_, index) => {
	const num = String(index + 1).padStart(2, "0");
	const tier: RewardTier =
		index < 6 ? "COMMON" : index < 12 ? "RARE" : index < 18 ? "EPIC" : "LEGEND";
	return {
		key: `badge-${num}`,
		label: `Huy hiệu ${num}`,
		tier,
	};
});

export const REWARD_AVATAR_KEYS: readonly string[] = Array.from(
	{ length: 24 },
	(_, index) => `avatar-${String(index + 1).padStart(2, "0")}`,
);

export const REWARD_CRITERIA_OPTIONS: readonly {
	value: RewardCriteriaType;
	label: string;
}[] = [
	{ value: "STREAK_DAYS", label: "Chuỗi ngày học liên tiếp" },
	{ value: "DAILY_GOAL", label: "Mục tiêu ngày" },
	{ value: "WEEKLY_GOAL", label: "Mục tiêu tuần" },
	{ value: "FIRST_LESSON", label: "Bài học đầu tiên" },
	{ value: "TOPIC_COMPLETED", label: "Hoàn thành chủ đề" },
	{ value: "WORDS_REMEMBERED", label: "Số từ đã nhớ" },
];

export const MANUAL_REASON_PRESETS = [
	"Thưởng thêm",
	"Bù lỗi hệ thống",
	"Sự kiện",
] as const;

export const MANUAL_REASON_SEGMENTS = [
	...MANUAL_REASON_PRESETS,
	"Khác",
] as const;

export type ManualReasonSegment = (typeof MANUAL_REASON_SEGMENTS)[number];

export const GRANT_STATUS_META: Record<
	string,
	{ label: string; variant: "green" | "blue" | "red" | "neutral" }
> = {
	GRANTED: { label: "Đã cấp", variant: "green" },
	CLAIMED: { label: "Đã mở mã", variant: "blue" },
	REVOKED: { label: "Đã thu hồi", variant: "red" },
};

export function isExposedRewardKind(kind: string): kind is RewardKind {
	return EXPOSED_KIND_SET.has(kind);
}

export function isBadgeSvgIcon(icon?: string | null): boolean {
	return typeof icon === "string" && /^badge-(?:0[1-9]|1\d|2[0-4])$/.test(icon.trim());
}

export function isValidFrameStyle(style?: string | null): style is RewardFrameStyle {
	return typeof style === "string" && FRAME_STYLE_SET.has(style);
}

export function isValidAvatarKey(key?: string | null): boolean {
	return typeof key === "string" && /^avatar-(?:0[1-9]|1\d|2[0-4])$/.test(key);
}

export function rewardKindLabel(kind?: string): string {
	return REWARD_KINDS.find((item) => item.value === kind)?.label ?? "Phần thưởng";
}

export function rewardTierMeta(tier?: string) {
	return REWARD_TIERS.find((item) => item.value === tier) ?? REWARD_TIERS[0];
}

export function inferRewardTier(
	criteriaType?: string,
	threshold = 1,
): RewardTier {
	const ladders: Record<string, number[]> = {
		STREAK_DAYS: [7, 45, 200],
		WORDS_REMEMBERED: [10, 100, 500],
	};
	const cuts = ladders[criteriaType || "STREAK_DAYS"];
	if (!cuts) {
		return criteriaType === "WEEKLY_GOAL" || criteriaType === "TOPIC_COMPLETED"
			? "RARE"
			: "COMMON";
	}
	const idx = cuts.filter((cut) => threshold > cut).length;
	return REWARD_TIERS[idx]?.value ?? "COMMON";
}

function parseTier(
	raw: unknown,
	criteriaType?: string,
	threshold = 1,
): RewardTier {
	if (raw === "COMMON" || raw === "RARE" || raw === "EPIC" || raw === "LEGEND") {
		return raw;
	}
	return inferRewardTier(criteriaType, threshold);
}

export type RequirementMessageKey =
	| "rewardCriteriaStreakDays"
	| "rewardCriteriaStreakDefault"
	| "rewardCriteriaDailyGoalSingle"
	| "rewardCriteriaDailyGoalMulti"
	| "rewardCriteriaWeeklyGoalSingle"
	| "rewardCriteriaWeeklyGoalMulti"
	| "rewardCriteriaFirstLesson"
	| "rewardCriteriaTopicCompletedSingle"
	| "rewardCriteriaTopicCompletedMulti"
	| "rewardCriteriaWordsRemembered"
	| "rewardCriteriaWordsDefault"
	| "rewardCriteriaDefault";

export function formatRequirementMessage(
	criteria: { type?: string; threshold?: number } | undefined,
	t: (key: RequirementMessageKey, values?: { count: number }) => string,
	fallbackDescription?: string,
): string {
	const type = criteria?.type || "STREAK_DAYS";
	const threshold = Number(criteria?.threshold ?? 0);
	switch (type) {
		case "STREAK_DAYS":
			return threshold > 0
				? t("rewardCriteriaStreakDays", { count: threshold })
				: t("rewardCriteriaStreakDefault");
		case "DAILY_GOAL":
			return threshold <= 1
				? t("rewardCriteriaDailyGoalSingle")
				: t("rewardCriteriaDailyGoalMulti", { count: threshold });
		case "WEEKLY_GOAL":
			return threshold <= 1
				? t("rewardCriteriaWeeklyGoalSingle")
				: t("rewardCriteriaWeeklyGoalMulti", { count: threshold });
		case "FIRST_LESSON":
			return t("rewardCriteriaFirstLesson");
		case "TOPIC_COMPLETED":
			return threshold <= 1
				? t("rewardCriteriaTopicCompletedSingle")
				: t("rewardCriteriaTopicCompletedMulti", { count: threshold });
		case "WORDS_REMEMBERED":
			return threshold > 0
				? t("rewardCriteriaWordsRemembered", { count: threshold })
				: t("rewardCriteriaWordsDefault");
		default:
			return fallbackDescription?.trim() || t("rewardCriteriaDefault");
	}
}

export function countRewardsByKind(
	items: readonly RewardDefinitionItem[],
): Map<RewardKind, number> {
	const counts = new Map<RewardKind, number>();
	for (const item of items) {
		if (!isExposedRewardKind(item.kind)) continue;
		counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
	}
	return counts;
}

export function pickerKindOptions(
	items: readonly RewardDefinitionItem[],
): RewardKind[] {
	const kinds: RewardKind[] = [...REWARD_PICKER_DEFAULT_KINDS];
	if (items.some((item) => item.kind === "VOUCHER_CODE")) {
		kinds.push("VOUCHER_CODE");
	}
	return kinds;
}

export function formatRequirementText(
	criteria?: { type?: string; threshold?: number },
	fallbackDescription?: string,
): string {
	const type = criteria?.type || "STREAK_DAYS";
	const threshold = Number(criteria?.threshold ?? 0);
	switch (type) {
		case "STREAK_DAYS":
			return threshold > 0 ? `Chuỗi ${threshold} ngày` : "Chuỗi ngày học";
		case "DAILY_GOAL":
			return threshold <= 1
				? "Đạt mục tiêu ngày"
				: `Đạt ${threshold} mục tiêu ngày`;
		case "WEEKLY_GOAL":
			return threshold <= 1
				? "Đạt mục tiêu tuần"
				: `Đạt ${threshold} mục tiêu tuần`;
		case "FIRST_LESSON":
			return "Bài học đầu tiên";
		case "TOPIC_COMPLETED":
			return threshold <= 1
				? "Hoàn thành 1 chủ đề"
				: `Hoàn thành ${threshold} chủ đề`;
		case "WORDS_REMEMBERED":
			return threshold > 0 ? `Nhớ ${threshold} từ vựng` : "Ghi nhớ từ vựng";
		default:
			return fallbackDescription?.trim() || "Điều kiện học tập";
	}
}

export function renderCongratulationPreview(
	template: string | undefined,
	sample: { ten?: string; ngay?: number | string; phan_thuong?: string },
): string {
	const trimmed = (template ?? "").trim();
	const ten = sample.ten?.trim() || "Minh Anh";
	const ngay = String(sample.ngay ?? 7);
	const phanThuong = sample.phan_thuong?.trim() || "Hạt mầm đầu tiên";
	if (!trimmed) {
		return `Chúc mừng ${ten}! Bạn vừa mở khóa phần thưởng ${phanThuong}.`;
	}
	return trimmed.replace(/\{(ten|ngay|phan_thuong)\}/g, (_, token: string) => {
		if (token === "ten") return ten;
		if (token === "ngay") return ngay;
		return phanThuong;
	});
}

export function createEmptyRewardDraft(
	defaultKind: RewardKind = "BADGE",
): RewardDefinitionItem {
	return {
		_id: "",
		name: "",
		description: "",
		message: "Chúc mừng {ten}! Bạn đã mở khóa {phan_thuong}.",
		icon: "badge-01",
		kind: defaultKind,
		tier: "COMMON",
		frameStyle: defaultKind === "AVATAR_FRAME" ? "bronze" : undefined,
		avatarKey: defaultKind === "AVATAR_PICTURE" ? "avatar-01" : undefined,
		criteria: { type: "STREAK_DAYS", threshold: 7 },
		active: false,
		oncePerUser: true,
		maxGrants: null,
		grantedCount: 0,
		validFrom: null,
		validTo: null,
	};
}

export function decodeDefinitions(value: unknown): {
	enabled: boolean;
	items: RewardDefinitionItem[];
} | undefined {
	const row = record(value);
	if (!row || !Array.isArray(row.items)) return undefined;
	const items: RewardDefinitionItem[] = [];
	for (const entry of row.items) {
		const raw = record(entry);
		if (!raw || typeof raw._id !== "string" || typeof raw.kind !== "string") {
			continue;
		}
		if (!isExposedRewardKind(raw.kind)) {
			continue;
		}
		const criteriaRaw = record(raw.criteria);
		const criteriaType =
			typeof criteriaRaw?.type === "string" ? criteriaRaw.type : "STREAK_DAYS";
		const threshold = Math.max(1, Number(criteriaRaw?.threshold ?? 1) || 1);
		items.push({
			_id: raw._id,
			seedKey: typeof raw.seedKey === "string" ? raw.seedKey : undefined,
			name: typeof raw.name === "string" ? raw.name : "",
			description: typeof raw.description === "string" ? raw.description : "",
			message: typeof raw.message === "string" ? raw.message : "",
			icon: typeof raw.icon === "string" ? raw.icon : "",
			kind: raw.kind,
			tier: parseTier(raw.tier, criteriaType, threshold),
			frameStyle:
				typeof raw.frameStyle === "string" ? raw.frameStyle : undefined,
			avatarKey: typeof raw.avatarKey === "string" ? raw.avatarKey : undefined,
			criteria: { type: criteriaType, threshold },
			active: raw.active === true,
			oncePerUser: raw.oncePerUser !== false,
			maxGrants:
				raw.maxGrants === null || raw.maxGrants === undefined
					? null
					: Number(raw.maxGrants),
			grantedCount: Number(raw.grantedCount ?? 0) || 0,
			validFrom: typeof raw.validFrom === "string" ? raw.validFrom : null,
			validTo: typeof raw.validTo === "string" ? raw.validTo : null,
		});
	}
	return { enabled: row.enabled === true, items };
}

export function decodeGrants(value: unknown): {
	items: RewardGrantItem[];
	total: number;
} | undefined {
	const row = record(value);
	if (!row || !Array.isArray(row.items) || typeof row.total !== "number") {
		return undefined;
	}
	const items: RewardGrantItem[] = [];
	for (const entry of row.items) {
		const raw = record(entry);
		if (!raw || typeof raw._id !== "string") continue;
		const learnerObj =
			record(raw.learner) ?? record(raw.user) ?? record(raw.userId);
		const rewardObj = record(raw.reward);
		const actorObj = record(raw.grantedBy) ?? record(raw.actor);
		const userId =
			typeof learnerObj?.id === "string"
				? learnerObj.id
				: typeof raw.userId === "string"
					? raw.userId
					: typeof learnerObj?._id === "string"
						? learnerObj._id
						: "";
		const userDisplayName =
			typeof learnerObj?.displayName === "string"
				? learnerObj.displayName
				: typeof raw.userDisplayName === "string"
					? raw.userDisplayName
					: undefined;
		const userEmail =
			typeof learnerObj?.email === "string"
				? learnerObj.email
				: typeof raw.userEmail === "string"
					? raw.userEmail
					: undefined;
		const userAvatarUrl =
			typeof learnerObj?.avatarUrl === "string"
				? learnerObj.avatarUrl
				: typeof raw.userAvatarUrl === "string"
					? raw.userAvatarUrl
					: undefined;
		const grantedByName =
			typeof actorObj?.displayName === "string"
				? actorObj.displayName
				: typeof raw.grantedByName === "string"
					? raw.grantedByName
					: undefined;
		const tierRaw = rewardObj?.tier ?? raw.tier;
		const tier: RewardTier | undefined =
			tierRaw === "COMMON" ||
			tierRaw === "RARE" ||
			tierRaw === "EPIC" ||
			tierRaw === "LEGEND"
				? tierRaw
				: undefined;
		const definitionId =
			typeof rewardObj?.id === "string"
				? rewardObj.id
				: typeof raw.definitionId === "string"
					? raw.definitionId
					: "";
		items.push({
			_id: raw._id,
			definitionId,
			userId,
			name:
				typeof rewardObj?.name === "string"
					? rewardObj.name
					: typeof raw.name === "string"
						? raw.name
						: "Phần thưởng",
			icon:
				typeof rewardObj?.icon === "string"
					? rewardObj.icon
					: typeof raw.icon === "string"
						? raw.icon
						: undefined,
			kind:
				typeof rewardObj?.kind === "string"
					? rewardObj.kind
					: typeof raw.kind === "string"
						? raw.kind
						: undefined,
			frameStyle:
				typeof rewardObj?.frameStyle === "string"
					? rewardObj.frameStyle
					: typeof raw.frameStyle === "string"
						? raw.frameStyle
						: undefined,
			avatarKey:
				typeof rewardObj?.avatarKey === "string"
					? rewardObj.avatarKey
					: typeof raw.avatarKey === "string"
						? raw.avatarKey
						: undefined,
			tier,
			status: typeof raw.status === "string" ? raw.status : "GRANTED",
			streakDays: Number(raw.streakDays ?? 0) || 0,
			grantedAt: typeof raw.grantedAt === "string" ? raw.grantedAt : "",
			revokedAt: typeof raw.revokedAt === "string" ? raw.revokedAt : null,
			reason: typeof raw.reason === "string" ? raw.reason : undefined,
			userDisplayName,
			userEmail,
			userAvatarUrl,
			grantedByName,
			isManual: raw.isManual === true || Boolean(grantedByName),
		});
	}
	return { items, total: row.total };
}

export function decodeStats(value: unknown): RewardStatsData | undefined {
	const row = record(value);
	if (!row || !Array.isArray(row.byReward) || !Array.isArray(row.distribution)) {
		return undefined;
	}
	return {
		grantedThisWeek: Number(row.grantedThisWeek || 0),
		byReward: row.byReward as RewardStatsData["byReward"],
		distribution: row.distribution as RewardStatsData["distribution"],
		evaluated: Number(row.evaluated || 0),
	};
}

export function decodeStudentSearch(
	value: unknown,
): RewardStudentItem[] | undefined {
	const row = record(value);
	if (!row || !Array.isArray(row.items)) return undefined;
	return row.items as RewardStudentItem[];
}

function normalizeSearch(text: string): string {
	return text
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.toLowerCase()
		.trim();
}

export function filterDefinitions(
	items: readonly RewardDefinitionItem[],
	filters: {
		kind: string;
		search: string;
		tier: string;
		status: "" | "active" | "inactive";
	},
	extraSearchText?: (item: RewardDefinitionItem) => string,
): RewardDefinitionItem[] {
	const query = normalizeSearch(filters.search);
	return items
		.filter((item) => {
			if (!isExposedRewardKind(item.kind)) return false;
			if (filters.kind && item.kind !== filters.kind) return false;
			if (filters.tier && item.tier !== filters.tier) return false;
			if (filters.status === "active" && !item.active) return false;
			if (filters.status === "inactive" && item.active) return false;
			if (query) {
				const extra = extraSearchText ? ` ${extraSearchText(item)}` : "";
				const haystack = normalizeSearch(
					`${item.name} ${item.description} ${formatRequirementText(item.criteria, item.description)}${extra}`,
				);
				if (!haystack.includes(query)) return false;
			}
			return true;
		})
		.slice()
		.sort((a, b) => {
			if (a.criteria.threshold !== b.criteria.threshold) {
				return a.criteria.threshold - b.criteria.threshold;
			}
			return a.name.localeCompare(b.name, "vi");
		});
}

export function longestStreakMilestone(
	items: readonly RewardDefinitionItem[] | undefined,
): string {
	if (!items || items.length === 0) return "—";
	let maxDays = 0;
	for (const item of items) {
		if (item.criteria.type === "STREAK_DAYS" && item.criteria.threshold > maxDays) {
			maxDays = item.criteria.threshold;
		}
	}
	return maxDays > 0 ? `${maxDays} ngày` : "—";
}

export function willArchiveOnDelete(item: RewardDefinitionItem): boolean {
	return Boolean(item.seedKey || item.grantedCount > 0);
}

export function buildDefinitionPayload(draft: RewardDefinitionItem) {
	const payload: Record<string, unknown> = {
		name: draft.name.trim(),
		description: draft.description.trim(),
		message: (draft.message ?? "").trim(),
		icon: draft.icon.trim() || "badge-01",
		kind: draft.kind,
		tier: draft.tier,
		criteria: {
			type: draft.criteria.type,
			threshold: Math.max(1, Math.trunc(Number(draft.criteria.threshold) || 1)),
		},
		active: draft.active,
		oncePerUser: draft.criteria.type === "STREAK_DAYS" ? draft.oncePerUser : true,
		maxGrants:
			draft.maxGrants === null || draft.maxGrants === undefined
				? null
				: Math.max(0, Math.trunc(Number(draft.maxGrants))),
		validFrom: draft.validFrom,
		validTo: draft.validTo,
	};
	if (draft.kind === "AVATAR_PICTURE") {
		payload.avatarKey = isValidAvatarKey(draft.avatarKey)
			? draft.avatarKey
			: "avatar-01";
	}
	if (draft.kind === "AVATAR_FRAME") {
		payload.frameStyle = isValidFrameStyle(draft.frameStyle)
			? draft.frameStyle
			: "bronze";
	}
	return payload;
}

export function isLikelyObjectId(value?: string): boolean {
	return typeof value === "string" && /^[a-f\d]{24}$/i.test(value.trim());
}

export function mergeManualSelection(
	selected: readonly string[],
	additions: readonly string[],
	limit: number,
) {
	const ids = [...new Set([...selected, ...additions])];
	return { ids: ids.slice(0, limit), limited: ids.length > limit };
}

export type BulkGrantResult = {
	granted: number;
	skipped: { userId: string; rewardId: string; reason: string }[];
	failed: { userId: string; rewardId: string; error: string }[];
};

export function decodeBulkGrantResult(
	value: unknown,
): BulkGrantResult | undefined {
	const row = record(value);
	if (
		!row ||
		!Number.isSafeInteger(row.granted) ||
		(row.granted as number) < 0 ||
		!Array.isArray(row.skipped) ||
		!Array.isArray(row.failed)
	)
		return undefined;
	for (const [items, field] of [
		[row.skipped, "reason"],
		[row.failed, "error"],
	] as const) {
		if (
			!items.every((item: unknown) => {
				const pair = record(item);
				return (
					pair &&
					typeof pair.userId === "string" &&
					typeof pair.rewardId === "string" &&
					typeof pair[field] === "string"
				);
			})
		)
			return undefined;
	}
	return row as BulkGrantResult;
}

export function bulkGrantFeedback(
	result: BulkGrantResult,
	learners: number,
  label: (value: string) => string = value => value,
): {
	tone: "success" | "info" | "error";
	message: string;
} {
	let message = label(`Đã cấp ${result.granted} lượt cho ${learners} học viên`);
	if (result.skipped.length)
		message += label(`, bỏ qua ${result.skipped.length} vì đã có`);
	if (result.failed.length) {
		const reasons = [...new Set(result.failed.map((pair) => pair.error))].join(
			" ",
		);
		return {
			tone: "error",
			message: label(`${result.granted ? label("Một phần thành công. ") : ""}${message}. ${result.failed.length} lượt thất bại: ${reasons}`),
		};
	}
	return { tone: result.granted ? "success" : "info", message };
}

export function rewardToastOptions(tone: "success" | "info" | "error") {
	return {
		duration: tone === "error" ? 10000 : 6000,
		closeButton: true,
		role: tone === "error" ? ("alert" as const) : ("status" as const),
	};
}

export function resolveGrantLearnerDisplay(
	grant: RewardGrantItem,
	knownStudents: ReadonlyMap<string, RewardStudentItem>,
): {
	name: string;
	email: string;
	avatarUrl?: string;
	rawId: string;
	isMasked: boolean;
} {
	const cached = knownStudents.get(grant.userId);
	const nameCandidate = grant.userDisplayName || cached?.displayName;
	const emailCandidate = grant.userEmail || cached?.email;
	if (nameCandidate && !isLikelyObjectId(nameCandidate)) {
		return {
			name: nameCandidate,
			email:
				emailCandidate ||
				(nameCandidate === "Tài khoản đã xóa"
					? "Không còn email"
					: "Học viên SignVoice"),
			avatarUrl: grant.userAvatarUrl || cached?.avatarUrl,
			rawId: grant.userId,
			isMasked: false,
		};
	}
	return {
		name: "Học viên đã đăng ký",
		email: "Thông tin ẩn danh",
		avatarUrl: grant.userAvatarUrl || cached?.avatarUrl,
		rawId: grant.userId,
		isMasked: true,
	};
}

export function resolveGrantActorDisplay(grant: RewardGrantItem): string {
	if (grant.grantedByName && !isLikelyObjectId(grant.grantedByName)) {
		return grant.grantedByName;
	}
	if (grant.isManual || (grant.reason && grant.reason.trim().length > 0)) {
		return "Quản trị viên";
	}
	return "Hệ thống tự động";
}

export function resolveGrantReasonDisplay(grant: RewardGrantItem): string {
	const trimmed = grant.reason?.trim();
	if (trimmed) {
		return trimmed;
	}
	if (grant.status === "REVOKED") {
		return "Thu hồi bởi quản trị";
	}
	return grant.streakDays > 0
		? `Tự động · Chuỗi ${grant.streakDays} ngày`
		: "Tự động đạt điều kiện";
}

export function localDateTimeInput(value: string | null): string {
	if (!value) return "";
	const parsed = new Date(value);
	if (Number.isNaN(parsed.getTime())) return "";
	return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000)
		.toISOString()
		.slice(0, 16);
}
