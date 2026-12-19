export type GoalTone = "teal" | "primary" | "violet";

export const SIGN_GUIDE_SECTION_IDS = [
  "prepare",
  "camera",
  "round",
  "select",
  "sentence",
  "troubleshoot",
] as const;

export type SignGuideSectionId = (typeof SIGN_GUIDE_SECTION_IDS)[number];

export interface DailyGoalOption {
  newWords: number;
  reviewWords: number;
  estimate: string;
  pace: string;
  tone: GoalTone;
  recommended: boolean;
}

export interface FirstRunStepMeta {
  id: "goal" | "camera" | "sign" | "roadmap";
  shortLabel: string;
  title: string;
  subtitle: string;
  tone: "blue" | "teal" | "amber";
}

export type RewardLadderTier = "COMMON" | "RARE" | "EPIC" | "LEGEND";

export interface RewardLadderItem {
  days: number;
  milestone: string;
  kinds: string;
  copy: string;
  tier: RewardLadderTier;
  artKind: "badge" | "framed-avatar";
  badgeIcon: `badge-${string}`;
  frameStyle: "bronze" | "flame" | "gold" | "crystal" | "legend";
  avatarKey: `avatar-${string}`;
}

export const FIRST_RUN_STEPS: readonly FirstRunStepMeta[] = [
  {
    id: "goal",
    shortLabel: "Mục tiêu",
    title: "Chọn mục tiêu mỗi ngày",
    subtitle: "Một chút mỗi ngày. Bạn có thể đổi mục tiêu trong Tiến độ học tập.",
    tone: "blue",
  },
  {
    id: "camera",
    shortLabel: "Camera",
    title: "Làm quen với camera",
    subtitle: "Camera giúp bạn đối chiếu động tác với video mẫu khi luyện tập.",
    tone: "teal",
  },
  {
    id: "sign",
    shortLabel: "Sign",
    title: "Sign recognition",
    subtitle: "How to frame, sign, pick results, and build sentences.",
    tone: "blue",
  },
  {
    id: "roadmap",
    shortLabel: "Lộ trình",
    title: "Lộ trình học của bạn",
    subtitle: "Học đều từng bước ngắn và tích lũy phần thưởng qua mỗi cột mốc.",
    tone: "amber",
  },
];

export const DAILY_GOAL_OPTIONS: readonly DailyGoalOption[] = [
  {
    newWords: 3,
    reviewWords: 5,
    estimate: "Khoảng 5 phút/ngày",
    pace: "Khởi đầu nhẹ nhàng",
    tone: "teal",
    recommended: false,
  },
  {
    newWords: 5,
    reviewWords: 10,
    estimate: "Khoảng 10 phút/ngày",
    pace: "Nhịp học cân bằng",
    tone: "primary",
    recommended: true,
  },
  {
    newWords: 10,
    reviewWords: 20,
    estimate: "Khoảng 20 phút/ngày",
    pace: "Tăng tốc vốn từ",
    tone: "violet",
    recommended: false,
  },
];

export const REWARD_LADDER: readonly RewardLadderItem[] = [
  {
    days: 3,
    milestone: "3 ngày liên tiếp",
    kinds: "Huy hiệu · Danh hiệu · Khung",
    copy: "Khởi động chuỗi học đầu tiên",
    tier: "COMMON",
    artKind: "badge",
    badgeIcon: "badge-01",
    frameStyle: "bronze",
    avatarKey: "avatar-01",
  },
  {
    days: 7,
    milestone: "7 ngày liên tiếp",
    kinds: "Huy hiệu · Khung · Ảnh đại diện",
    copy: "Giữ lửa trọn tuần đầu tiên",
    tier: "COMMON",
    artKind: "framed-avatar",
    badgeIcon: "badge-02",
    frameStyle: "flame",
    avatarKey: "avatar-02",
  },
  {
    days: 30,
    milestone: "30 ngày liên tiếp",
    kinds: "Huy hiệu · Danh hiệu · Khung · Ảnh đại diện",
    copy: "Tròn một tháng tạo thói quen",
    tier: "RARE",
    artKind: "framed-avatar",
    badgeIcon: "badge-09",
    frameStyle: "gold",
    avatarKey: "avatar-07",
  },
  {
    days: 100,
    milestone: "100 ngày liên tiếp",
    kinds: "Huy hiệu · Danh hiệu · Khung · Ảnh đại diện",
    copy: "Bền bỉ chinh phục trăm ngày",
    tier: "EPIC",
    artKind: "badge",
    badgeIcon: "badge-14",
    frameStyle: "crystal",
    avatarKey: "avatar-13",
  },
  {
    days: 365,
    milestone: "1 năm · 365 ngày",
    kinds: "Huy hiệu · Danh hiệu · Khung · Ảnh đại diện",
    copy: "Cột mốc rực rỡ suốt một năm đồng hành",
    tier: "LEGEND",
    artKind: "framed-avatar",
    badgeIcon: "badge-21",
    frameStyle: "legend",
    avatarKey: "avatar-24",
  },
];

export function badgeAssetUrl(icon: string): string {
  return `/rewards/badges/${icon}.svg`;
}

export function frameAssetUrl(style: string): string {
  return `/rewards/frames/${style}.svg`;
}

export function avatarAssetUrl(avatarKey: string): string {
  return `/avatars/${avatarKey}.svg`;
}
