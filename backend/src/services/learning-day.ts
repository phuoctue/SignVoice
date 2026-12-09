import {AppError} from '../common/errors/AppError';

export const DEFAULT_LEARNING_TIMEZONE = 'Asia/Ho_Chi_Minh';
const DAY = 86400000;
const formats = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'});
    if (formats.size >= 64) formats.clear();
    formats.set(timeZone, format);
  }
  return format;
}
export function learningTimezone(value?: string) {
  try {formatter(value || DEFAULT_LEARNING_TIMEZONE); return value || DEFAULT_LEARNING_TIMEZONE;}
  catch {return DEFAULT_LEARNING_TIMEZONE;}
}
export function learningDay(now: Date, timeZone = DEFAULT_LEARNING_TIMEZONE) {
  const parts = Object.fromEntries(formatter(timeZone).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
/** Shift a civil date, never an instant: DST days need not last 24 hours. */
export const shiftLearningDay = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
export const mongoLearningDay = (date: string, timezone: string | Record<string, unknown>) => ({$dateToString: {date, format: '%Y-%m-%d', timezone}});

export function learningDayRange(date: string, timeZone = DEFAULT_LEARNING_TIMEZONE) {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) {
    throw new AppError('Ngày chưa hợp lệ.', 400, 'INVALID_LEARNING_DATE');
  }
  // Find the first instant of each civil day, including midnight offset changes and skipped dates.
  const boundary = (day: string, utc: number) => {
    let low = utc - 2 * DAY, high = utc + 2 * DAY;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (learningDay(new Date(middle), timeZone) < day) low = middle + 1;
      else high = middle;
    }
    return new Date(low);
  };
  return {start: boundary(date, midnight), end: boundary(shiftLearningDay(date, 1), midnight + DAY)};
}
