import {record} from './auth-session.ts';

export function decodeRetention(value: unknown) {
  const data = record(value), weekly = record(data?.weekly), streak = record(data?.streak);
  if (!data || !weekly || !streak || typeof data.date !== 'string' ||
    !['words', 'minutes'].includes(String(weekly.unit)) ||
    ![weekly.done, weekly.target, streak.days].every(v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) || Number(weekly.target) < 1) return;
  return {date: data.date, timeZone: String(data.timeZone),
    weekly: {unit: weekly.unit as 'words' | 'minutes', done: Number(weekly.done), target: Number(weekly.target)},
    streak: {days: Number(streak.days), studiedToday: streak.studiedToday === true, canExtendToday: streak.canExtendToday === true,
      recentDays: Array.isArray(streak.recentDays) ? streak.recentDays.flatMap(value => {
        const day = record(value);
        return typeof day?.date === 'string' ? [{date: day.date, active: day.active === true, isToday: day.isToday === true}] : [];
      }) : [],
      milestone: typeof streak.milestone === 'number' ? streak.milestone : null}};
}

export type RetentionSlotState = 'loading' | 'populated' | 'hidden';

export function getRetentionSlotState(input: {busy: boolean; hasData: boolean; retention: unknown}): RetentionSlotState {
  if (decodeRetention(input.retention)) return 'populated';
  return input.busy && !input.hasData ? 'loading' : 'hidden';
}

export const RETENTION_RULES = 'Một ngày học từ hoặc ôn từ/câu được tính vào chuỗi. Ôn câu không tính vào điều kiện nhận thưởng; phần thưởng vẫn dựa trên hoạt động từ. Hôm nay chưa học vẫn giữ chuỗi đến hết ngày; nghỉ trọn một ngày thì bắt đầu lại. Không có đóng băng chuỗi.';
export const WEEKLY_MINUTES_COPY = 'Tuần từ thứ Hai đến Chủ nhật. Phút học là số phút có hoạt động được máy chủ ghi nhận, không phải thời gian mở ứng dụng.';
export const REMINDER_COPY = 'Dành vài phút học và ôn lại ký hiệu cùng SignVoice nhé.';
export const QUIET_HOURS_COPY = 'Giờ yên tĩnh: 22:00–08:00. Không nhắc khi đã hoàn thành mục tiêu hôm nay.';
