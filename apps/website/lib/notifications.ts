import { record } from "./auth-session.ts";
import viHome from "../messages/vi/home.ts";
import enHome from "../messages/en/home.ts";
import type { Locale } from "./i18n/types.ts";

const objectId = /^[a-f\d]{24}$/i;

export function decodeInbox(value: unknown, locale: Locale = "vi") {
  const rows = record(value)?.items;
  if (!Array.isArray(rows)) return;
  return rows.flatMap((raw: unknown) => {
    const row = record(raw);
    if (typeof row?._id !== "string" || !objectId.test(row._id) || typeof row.title !== "string" || typeof row.body !== "string") return [];
    const text = notificationText(row.title, row.body, locale);
    return [{ id: row._id, ...text, read: row.read === true,
      ...(typeof row.kind === 'string' ? {kind: row.kind} : {}),
      ...(typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt)) ? {createdAt: row.createdAt} : {}),
      ...(row.kind === 'STUDY_REMINDER' && row.browserReminder === true ? {reminder: true} : {}),
      review: row.kind === "REVIEW", learning: row.route === "/learn" || row.route === "/learn?tab=1", ...(row.route === '/rewards' ? {reward: true} : {}),
      ...((['/app/giao-vien', '/app/ho-so/giao-vien', '/app/lop-cua-toi', '/app/tu-dien/bo-suu-tap'].includes(String(row.route)) || /^\/app\/tu-dien\/bo-suu-tap\/(?:[a-f\d]{24}|chia-se\/[a-f\d]{32})$/.test(String(row.route))) ? {href: row.route as string} : {}) }];
  });
}

/** Translate known system templates; custom messages remain content supplied by their author. */
function notificationText(title: string, body: string, locale: Locale) {
  if (locale === "vi") return { title, body };
  const keys = ["notificationReviewTitle", "notificationNewWordsTitle", "notificationStudyTitle", "notificationRewardTitle", "notificationTestTitle", "notificationStudyBody", "notificationTestBody"] as const;
  const translate = (text: string) => {
    const key = keys.find(key => viHome[key] === text);
    return key ? enHome[key] : text;
  };
  let translatedBody = translate(body);
  const review = body.match(/^Bạn có (\d+) từ cần ôn tập\. Cùng củng cố ký hiệu đã học nhé\.$/);
  const newWords = body.match(/^(\d+) từ mới trong từ điển đang chờ bạn khám phá\.$/);
  const reward = body.match(/^Bạn đạt chuỗi (\d+) ngày - nhận (.+)\.$/);
  if (review) translatedBody = enHome.notificationReviewBody.replace("{count}", review[1]);
  if (newWords) translatedBody = enHome.notificationNewWordsBody.replace("{count}", newWords[1]);
  if (reward) translatedBody = enHome.notificationRewardBody.replace("{count}", reward[1]).replace("{name}", reward[2]);
  return { title: translate(title), body: translatedBody };
}

export type Notice = NonNullable<ReturnType<typeof decodeInbox>>[number];

export function notificationDestination(item: Notice): string {
  if (item.kind && !['NEW_WORDS', 'REVIEW', 'TEST', 'STUDY_REMINDER', 'REWARD', 'TEACHER', 'TEACHER_APPROVED', 'TEACHER_REJECTED', 'CLASS_INVITATION', 'CLASS_JOIN_APPROVED', 'CLASS_MEMBER_REMOVED'].includes(item.kind)) return '/app/thong-bao';
  if (item.href) {
    return item.kind === 'TEACHER' && /^\/app\/tu-dien\/bo-suu-tap\/[a-f\d]{24}$/.test(item.href)
      ? `${item.href}#collection-grants-title` : item.href;
  }
  if (item.reward || item.kind === 'REWARD') return '/app/phan-thuong';
  if (item.review || item.kind === 'STUDY_REMINDER') return '/app/tu-dien/dang-hoc';
  if (item.learning || item.kind === 'NEW_WORDS') return '/app/tu-dien';
  return '/app/thong-bao';
}

export function notificationAge(createdAt: string | undefined, now: number): {value: number; unit: Intl.RelativeTimeFormatUnit} | undefined {
  if (!createdAt) return;
  const time = Date.parse(createdAt);
  if (!Number.isFinite(time)) return;
  const elapsed = Math.max(0, now - time);
  const [unit, length] = elapsed >= 86400000 ? ['day', 86400000] as const : elapsed >= 3600000 ? ['hour', 3600000] as const : ['minute', 60000] as const;
  return {value: -Math.floor(elapsed / length), unit};
}
