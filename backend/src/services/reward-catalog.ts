/** Pure catalogue data for the default rewards (no database access, unit-testable). */
export const rewardTiers = ['COMMON', 'RARE', 'EPIC', 'LEGEND'] as const;
export type RewardTier = typeof rewardTiers[number];
export const rewardNameMax = 28;
export const rewardMessageMax = 160;

export type CatalogEntry = {
  seedKey: string; kind: 'BADGE' | 'TITLE' | 'AVATAR_FRAME' | 'AVATAR_PICTURE';
  criteria: {type: string; threshold: number}; name: string; legacyName: string; priorNames?: string[]; message: string; description: string;
  tier: RewardTier; icon: string; frameStyle?: string; avatarIndex?: number;
};

/** Tier follows how hard the threshold is; also used for admin-created rewards without an explicit tier. */
export function tierFor(type: string | undefined, threshold: number): RewardTier {
  const ladders: Record<string, number[]> = {STREAK_DAYS: [7, 45, 200], WORDS_REMEMBERED: [10, 100, 500]};
  const cuts = ladders[type || 'STREAK_DAYS'];
  if (!cuts) return type === 'WEEKLY_GOAL' || type === 'TOPIC_COMPLETED' ? 'RARE' : 'COMMON';
  return rewardTiers[cuts.filter(cut => threshold > cut).length];
}

export function fillRewardMessage(template: string, values: {ten: string; ngay: number | string; phan_thuong: string}) {
  return template.replace(/\{(ten|ngay|phan_thuong)\}/g, (_, key: 'ten' | 'ngay' | 'phan_thuong') => String(values[key]));
}

// Names follow the art: frames = names in public/rewards/manifest.json (A1), pictures = <title> of avatar-NN.svg.
const avatarTitles = ['Bàn Tay Xin Chào', 'Cún Shiba Vui Vẻ', 'Robot SignVoice', 'Trăng Khuyết Mơ Màng', 'Mèo Tam Thể Đáng Yêu', 'Ký Hiệu Yêu Thương', 'Cú Mèo Tri Thức', 'Tên Lửa Khám Phá',
  'Tinh Linh Mây Âm Nhạc', 'Ký Hiệu Tuyệt Vời', 'Cáo Đỏ Bắc Cực Quang', 'Sao Thổ Mộng Mơ', 'Phù Thủy Ngôi Sao', 'Gấu Trúc Ánh Trăng', 'Ký Hiệu Chiến Thắng', 'Phi Hành Gia Nhí', 'Sói Tuyết Pha Lê',
  'Cáo Ninja Ánh Sáng', 'Rồng Con Hoàng Kim', 'Mặt Trời Siêu Tân Tinh', 'Đôi Tay Trái Tim', 'Phượng Hoàng Nhí', 'Kỳ Lân Cầu Vồng', 'Thần Hộ Mệnh Ngân Hà'];
const OLDFRAME: Record<string, string> = {'bronze': 'Vòng đồng khởi đầu', 'flame': 'Vòng lửa nhiệt huyết', 'silver': 'Vòng bạc lấp lánh', 'laurel': 'Vòng nguyệt quế', 'gold': 'Vòng vàng chiến thắng', 'emerald': 'Vòng lục bảo', 'sapphire': 'Vòng lam ngọc', 'crystal': 'Vòng pha lê', 'aurora': 'Vòng cực quang', 'ruby': 'Vòng hồng ngọc', 'wings': 'Cánh thiên thần', 'galaxy': 'Vòng ngân hà', 'legend': 'Vòng huyền thoại', 'rainbow': 'Vòng cầu vồng', 'dragon': 'Vòng rồng thiêng', 'phoenix': 'Phượng hoàng tái sinh'};
const pad = (n: number) => String(n).padStart(2, '0');
// Streak ladder: [days, legacy label, legacy emoji, frameStyle, badge, title, frame, picture, feat].
const streakRows = [
  [3, 'Mầm xanh', '🌱', 'bronze', 'Hạt mầm đầu tiên', 'Người gieo mầm', 'Viền Đồng Cổ Điển', 'Bạn nhỏ mầm xanh', 'đã gieo hạt mầm đầu tiên sau 3 ngày học liên tiếp'],
  [7, 'Tuần 1', '🔥', 'flame', 'Tuần lửa', 'Nhịp học bền bỉ', 'Liệt Hỏa Rực Cháy', 'Bạn nhỏ tuần lửa', 'đã giữ lửa học trọn 7 ngày liền'],
  [14, 'Tuần 2', '⭐', 'silver', 'Hai tuần rực sáng', 'Người giữ nhịp', 'Viền Bạc Ánh Trăng', 'Bạn nhỏ ánh bạc', 'đã bền bỉ suốt 14 ngày, tròn hai tuần không nghỉ'],
  [21, 'Tuần 3', '🌟', 'laurel', 'Ba tuần vững vàng', 'Người tạo thói quen', 'Vòng Nguyệt Quế', 'Bạn nhỏ tia sáng', 'đã biến việc học thành thói quen sau 21 ngày liên tục'],
  [30, 'Tháng 1', '🏆', 'gold', 'Một tháng trọn vẹn', 'Tiếng nói đôi tay', 'Viền Hoàng Kim', 'Bạn nhỏ chiến thắng', 'đã hoàn thành trọn một tháng học liên tục'],
  [45, 'Bền bỉ', '💪', 'emerald', 'Kiên định như đá', 'Bền chí vượt núi', 'Viền Ngọc Lục Bảo', 'Bạn nhỏ bền chí', 'đã kiên trì suốt 45 ngày mà không bỏ cuộc'],
  [60, 'Tỏa sáng', '✨', 'sapphire', 'Hai tháng tỏa sáng', 'Sứ giả thầm lặng', 'Viền Lam Ngọc', 'Bạn nhỏ lấp lánh', 'đã học đều đặn suốt 60 ngày, hai tháng tỏa sáng'],
  [100, 'Trăm ngày', '💯', 'crystal', 'Trăm ngày vàng', 'Trăm ngày tỏa sáng', 'Pha Lê Băng Giá', 'Bạn đồng hành trăm ngày', 'đã chạm cột mốc 100 ngày học liên tục'],
  [150, 'Kiên định', '💎', 'aurora', 'Viên ngọc kiên trì', 'Bậc thầy ký hiệu', 'Cực Quang Phương Bắc', 'Bạn đồng hành kim cương', 'đã vững bước suốt 150 ngày, quý như một viên ngọc'],
  [200, 'Tiên phong', '🚀', 'ruby', 'Mũi tên tiên phong', 'Người dẫn đường', 'Viền Hồng Ngọc', 'Bạn đồng hành tiên phong', 'đã đi tiên phong với 200 ngày học liên tục'],
  [250, 'Rực rỡ', '🌈', 'wings', 'Cầu vồng bền bỉ', 'Ngôi sao ký hiệu', 'Đôi Cánh Thiên Thần', 'Bạn đồng hành cầu vồng', 'đã rực rỡ qua 250 ngày không gián đoạn'],
  [300, 'Đỉnh cao', '👑', 'galaxy', 'Đỉnh núi tri thức', 'Đại sứ đôi tay', 'Tinh Vân Ngân Hà', 'Bạn đồng hành đỉnh cao', 'đã leo tới đỉnh cao với 300 ngày học liên tục'],
  [365, 'Huyền thoại một năm', '🦋', 'legend', 'Vòng quanh một năm', 'Huyền thoại một năm', 'Vương Miện Huyền Thoại', 'Bạn đồng hành huyền thoại', 'đã học trọn một năm, 365 ngày liên tiếp'],
] as const;
const streakPictureAvatars = [0, 1, 2, 3, 6, 7, 8, 12, 13, 14, 18, 19, 23];
// Goal ladder: [type, threshold, legacy label, badge, picture, feat, frameStyle?, frame name?].
type GoalRow = [string, number, string, string, string, string, string?, string?];
const goalRows: GoalRow[] = [
  ['DAILY_GOAL', 1, 'Một ngày trọn vẹn', 'Ngày trọn vẹn', 'Bạn của ngày trọn vẹn', 'đã chạm đủ mục tiêu học trong một ngày'],
  ['WEEKLY_GOAL', 1, 'Tuần học rực rỡ', 'Tuần học rực rỡ', 'Bạn của tuần rực rỡ', 'đã hoàn thành mục tiêu học của cả một tuần'],
  ['FIRST_LESSON', 1, 'Bước đầu tiên', 'Bước đầu tiên', 'Bạn của buổi học đầu', 'đã hoàn thành bài học đầu tiên của mình'],
  ['TOPIC_COMPLETED', 1, 'Chinh phục chủ đề', 'Chinh phục chủ đề', 'Bạn chinh phục chủ đề', 'đã học xong toàn bộ từ của một chủ đề'],
  ['WORDS_REMEMBERED', 10, 'Nhớ 10 từ', 'Mười từ đầu tiên', 'Bạn của mười từ đầu', 'đã ghi nhớ 10 từ ký hiệu đầu tiên'],
  ['WORDS_REMEMBERED', 50, 'Nhớ 50 từ', 'Vốn từ lớn dần', 'Bạn của năm mươi từ', 'đã ghi nhớ 50 từ ký hiệu'],
  ['WORDS_REMEMBERED', 100, 'Nhớ 100 từ', 'Trăm từ trong tay', 'Bạn của trăm từ', 'đã ghi nhớ 100 từ ký hiệu', 'rainbow', 'Hào Quang Cầu Vồng'],
  ['WORDS_REMEMBERED', 250, 'Nhớ 250 từ', 'Kho từ ký hiệu', 'Bạn của kho từ lớn', 'đã ghi nhớ 250 từ ký hiệu'],
  ['WORDS_REMEMBERED', 500, 'Nhớ 500 từ', 'Nửa nghìn từ vựng', 'Bạn của nửa nghìn từ', 'đã ghi nhớ 500 từ ký hiệu', 'dragon', 'Long Vương Huyền Thoại'],
  ['WORDS_REMEMBERED', 1000, 'Nhớ 1000 từ', 'Ngàn từ thành thạo', 'Bạn của ngàn từ', 'đã ghi nhớ 1000 từ ký hiệu, một kho tàng thật sự', 'phoenix', 'Phượng Hoàng Tái Sinh'],
];
const goalPictureAvatars = [4, 9, 5, 10, 11, 15, 16, 17, 20, 21];

const messages = {
  BADGE: (feat: string) => `Chúc mừng {ten}, bạn ${feat}! Huy hiệu {phan_thuong} giờ đã thuộc về bạn.`,
  TITLE: (feat: string) => `{ten} ơi, bạn ${feat}, nên danh hiệu {phan_thuong} là dành cho bạn. Hãy tự hào nhé!`,
  AVATAR_FRAME: (feat: string) => `Thật đáng nể, {ten}: bạn ${feat}! Hãy đeo {phan_thuong} để mọi người thấy thành quả của bạn.`,
  AVATAR_PICTURE: (feat: string) => `{ten} ơi, bạn ${feat} và mở khóa ảnh đại diện mới: {phan_thuong}. Hãy thử ngay nhé!`,
};
const legacyPrefix = {BADGE: 'Huy hiệu', TITLE: 'Danh hiệu', AVATAR_FRAME: 'Khung', AVATAR_PICTURE: 'Ảnh đại diện'} as const;

export function rewardSeedCatalog(): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  const slots = new Map<string, number>();
  // Icons: badge-01..06 COMMON, 07..12 RARE, 13..18 EPIC, 19..24 LEGEND; titles start 3 motifs later than badges.
  const iconFor = (kind: 'BADGE' | 'TITLE', tier: RewardTier) => {
    const key = `${kind}:${tier}`, n = slots.get(key) ?? 0; slots.set(key, n + 1);
    return `badge-${pad(rewardTiers.indexOf(tier) * 6 + ((n + (kind === 'TITLE' ? 3 : 0)) % 6) + 1)}`;
  };
  for (const [index, row] of streakRows.entries()) {
    const [threshold, label, emoji, frameStyle, badge, title, frame, picture, feat] = row;
    const tier = tierFor('STREAK_DAYS', threshold), criteria = {type: 'STREAK_DAYS', threshold};
    const common = {criteria, tier, description: `Học liên tục ${threshold} ngày`};
    entries.push(
      {...common, seedKey: `BADGE:${threshold}`, kind: 'BADGE', name: badge, legacyName: `${legacyPrefix.BADGE} ${label}`, message: messages.BADGE(feat), icon: iconFor('BADGE', tier)},
      {...common, seedKey: `TITLE:${threshold}`, kind: 'TITLE', name: title, legacyName: `${legacyPrefix.TITLE} ${label}`, message: messages.TITLE(feat), icon: iconFor('TITLE', tier)},
      {...common, seedKey: `AVATAR_FRAME:${threshold}`, kind: 'AVATAR_FRAME', name: frame, legacyName: `${legacyPrefix.AVATAR_FRAME} ${label}`, priorNames: [OLDFRAME[frameStyle]], message: messages.AVATAR_FRAME(feat), icon: emoji, frameStyle},
      {...common, seedKey: `AVATAR_PICTURE:${threshold}`, kind: 'AVATAR_PICTURE', name: avatarTitles[streakPictureAvatars[index]], legacyName: `${legacyPrefix.AVATAR_PICTURE} ${label}`, priorNames: [picture], message: messages.AVATAR_PICTURE(feat), icon: emoji, avatarIndex: streakPictureAvatars[index]},
    );
  }
  for (const [index, row] of goalRows.entries()) {
    const [type, threshold, label, badge, picture, feat, goalFrameStyle, goalFrame] = row;
    const tier = tierFor(type, threshold), criteria = {type, threshold}, common = {criteria, tier, description: label};
    entries.push(
      {...common, seedKey: `BADGE:${type}:${threshold}`, kind: 'BADGE', name: badge, legacyName: badge, message: messages.BADGE(feat), icon: iconFor('BADGE', tier)},
      {...common, seedKey: `PICTURE:${type}:${threshold}`, kind: 'AVATAR_PICTURE', name: avatarTitles[goalPictureAvatars[index]], legacyName: `Ảnh ${label}`, priorNames: [picture], message: messages.AVATAR_PICTURE(feat), icon: '🏅', avatarIndex: goalPictureAvatars[index]},
    );
    if (goalFrameStyle && goalFrame) entries.push({...common, seedKey: `AVATAR_FRAME:${type}:${threshold}`, kind: 'AVATAR_FRAME', name: goalFrame, legacyName: goalFrame, priorNames: [OLDFRAME[goalFrameStyle]], message: messages.AVATAR_FRAME(feat), icon: '🏅', frameStyle: goalFrameStyle});
  }
  entries.push({seedKey: 'PICTURE:STREAK_DAYS:365:LEGEND', kind: 'AVATAR_PICTURE', criteria: {type: 'STREAK_DAYS', threshold: 365}, name: avatarTitles[22], legacyName: 'Vệ tinh tri thức',
    message: '{ten} ơi, sau 365 ngày học trọn vẹn, {phan_thuong} sẽ soi sáng hành trình tri thức của bạn!', description: 'Đạt chuỗi 365 ngày', tier: 'LEGEND', icon: '🏅', avatarIndex: 22});
  return entries;
}

/** Returns human-readable problems; empty means the catalogue satisfies the naming/message rules. */
export function validateRewardCatalog(entries: CatalogEntry[]): string[] {
  const problems: string[] = [], names = new Set<string>(), texts = new Set<string>(), keys = new Set<string>();
  for (const entry of entries) {
    const at = entry.seedKey;
    if (keys.has(at)) problems.push(`${at}: seedKey trùng`); keys.add(at);
    if (!entry.name || [...entry.name].length > rewardNameMax) problems.push(`${at}: tên rỗng hoặc dài quá ${rewardNameMax} ký tự`);
    if (/^(Danh hiệu|Huy hiệu) /.test(entry.name)) problems.push(`${at}: tên còn tiền tố cơ học`);
    if (names.has(entry.name)) problems.push(`${at}: tên trùng`); names.add(entry.name);
    if (!entry.message || entry.message.length > rewardMessageMax) problems.push(`${at}: lời chúc rỗng hoặc dài quá ${rewardMessageMax} ký tự`);
    if (!entry.message.includes('{ten}') || !entry.message.includes('{phan_thuong}')) problems.push(`${at}: lời chúc thiếu {ten} hoặc {phan_thuong}`);
    if (/\p{Extended_Pictographic}/u.test(entry.message)) problems.push(`${at}: lời chúc có emoji`);
    if (texts.has(entry.message)) problems.push(`${at}: lời chúc trùng`); texts.add(entry.message);
    if ((entry.kind === 'BADGE' || entry.kind === 'TITLE') && !/^badge-(?:0[1-9]|1\d|2[0-4])$/.test(entry.icon)) problems.push(`${at}: icon không theo badge-01..24`);
    if (entry.kind === 'AVATAR_FRAME' && !entry.frameStyle) problems.push(`${at}: khung thiếu frameStyle`);
  }
  return problems;
}
