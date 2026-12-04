import {Types} from 'mongoose';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {UserSettings} from '../models/UserSettings.model';

const DAY = 86400000;
/** History read per request. Streaks longer than this are reported with capped:true instead of scanning all history. */
export const RETENTION_WINDOW_DAYS = 400;
export const DEFAULT_RETENTION_TIMEZONE = 'Asia/Ho_Chi_Minh';
export type WeeklyGoal = {unit: 'words' | 'minutes'; target: number};
type Activity = {date: string; words: number; minutes: number; newWords?: number; reviewed?: number};
export function retentionTimezone(value?: string) {
  try { new Intl.DateTimeFormat('en', {timeZone: value || DEFAULT_RETENTION_TIMEZONE}).format(); return value || DEFAULT_RETENTION_TIMEZONE; }
  catch { return DEFAULT_RETENTION_TIMEZONE; }
}
export function retentionDay(now: Date, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Calendar days, no freezes: yesterday survives until today's end; a full missed day resets. */
export function retentionSummary(rows: Activity[], now: Date, timeZone: string, goal: WeeklyGoal) {
  const date = retentionDay(now, timeZone);
  const windowStart = shift(date, -(RETENTION_WINDOW_DAYS - 1));
  // One day before the window is kept only to tell a streak that truly starts at the window edge from one that is truncated.
  const beforeWindow = shift(windowStart, -1);
  const byDate = new Map(rows.filter(row => row.date <= date && row.date >= beforeWindow).map(row => [row.date, row]));
  const active = (day: string) => (byDate.get(day)?.words || 0) > 0;
  const windowDays = [...byDate.keys()].filter(day => day >= windowStart).length;
  const studiedToday = active(date);
  let cursor = studiedToday ? date : shift(date, -1), days = 0;
  while (cursor >= windowStart && active(cursor)) { days++; cursor = shift(cursor, -1); }
  const capped = cursor < windowStart && active(cursor);
  const startDate = shift(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  const done = [...byDate.values()].filter(row => row.date >= startDate).reduce((sum, row) => sum + row[goal.unit], 0);
  return {timeZone, date, streak: {days, studiedToday, canExtendToday: !studiedToday && days > 0,
    activeDaysInWindow: windowDays, windowDays, capped,
    recentDays: Array.from({length: 7}, (_, i) => ({date: shift(date, i - 6), active: active(shift(date, i - 6)), isToday: i === 6})),
    milestone: studiedToday && [3, 7, 14, 30, 60, 100, 365].includes(days) ? days : null},
  weekly: {...goal, startDate, endDate: shift(startDate, 6), done, ratio: Math.min(1, done / goal.target)},
  today: {words: byDate.get(date)?.words || 0, minutes: byDate.get(date)?.minutes || 0,
    newWords: byDate.get(date)?.newWords || 0, reviewed: byDate.get(date)?.reviewed || 0}};
}

/** Read immutable server timestamps afresh: historical imports and timezone changes are reflected immediately. */
const inFlight = new Map<string, ReturnType<typeof computeRetention>>();
/** Concurrent callers (retention, today, insights, reminders) share one calculation per owner; explicit `now` bypasses sharing. */
export function learningRetention(userId: Types.ObjectId, now?: Date) {
  if (now) return computeRetention(userId, now);
  const key = String(userId), running = inFlight.get(key);
  if (running) return running;
  const started = computeRetention(userId, new Date()).finally(() => { if (inFlight.get(key) === started) inFlight.delete(key); });
  inFlight.set(key, started);
  return started;
}
export function rewardStreaks(rows: Activity[]) {
  const dates = [...new Set(rows.filter(row => row.words > 0).map(row => row.date))].sort();
  const streaks: {days: number; startDate: string; endDate: string}[] = [];
  let previous = '';
  for (const date of dates) {
    if (previous && shift(previous, 1) === date) {streaks[streaks.length - 1].days++; streaks[streaks.length - 1].endDate = date;}
    else streaks.push({days: 1, startDate: date, endDate: date});
    previous = date;
  }
  return streaks;
}
/** Full server history for retroactive rewards, including milestones outside the summary window. */
export function learningRewardRetention(userId: Types.ObjectId, now: Date) {return computeRetention(userId, now, true);}
async function computeRetention(userId: Types.ObjectId, now: Date, rewardsOnly = false) {
  const settings = await UserSettings.findOne({userId}).select('studyReminder.timezone weeklyGoal learningGoals').lean();
  const timeZone = retentionTimezone(settings?.studyReminder?.timezone);
  const day = (field: string) => ({$dateToString: {date: field, format: '%Y-%m-%d', timezone: timeZone}});
  const minute = (field: string) => ({$dateToString: {date: field, format: '%Y-%m-%dT%H:%M', timezone: 'UTC'}});
  const since = rewardsOnly ? new Date(0) : new Date(now.getTime() - (RETENTION_WINDOW_DAYS + 1) * DAY);
  const rows = await LearningEvent.aggregate<Activity>([
    {$match: {userId, entryId: {$ne: null}, createdAt: {$gte: since, $lte: now}, $or: [{kind: 'SELF_RATED'}, {kind: 'PRACTICE', applied: true}]}},
    {$project: {date: day('$createdAt'), entry: {$toString: '$entryId'}, minute: minute('$createdAt'),
      newEntry: {$cond: [{$eq: ['$firstLearning', true]}, {$toString: '$entryId'}, null]}, reviewEntry: {$literal: null}}},
    {$unionWith: {coll: ReviewQuiz.collection.name, pipeline: [
      {$match: {userId, status: 'COMPLETED', 'result.source': {$in: ['sign-ai-camera', 'video-choice', 'video-recall']}, completedAt: {$gte: since, $lte: now}}},
      {$unwind: '$result.items'},
      {$match: {'result.items.entryId': {$type: 'string'}, 'result.items.score': {$in: [0, 10]}}},
      {$project: {date: day('$completedAt'), entry: '$result.items.entryId', minute: minute('$completedAt'),
        reviewEntry: '$result.items.entryId', newEntry: {$literal: null}}},
    ]}},
    {$group: {_id: '$date', words: {$addToSet: '$entry'}, minutes: {$addToSet: '$minute'}, newWords: {$addToSet: '$newEntry'}, reviewed: {$addToSet: '$reviewEntry'}}},
    {$project: {_id: 0, date: '$_id', words: {$size: '$words'}, minutes: {$size: '$minutes'},
      newWords: {$size: {$setDifference: ['$newWords', [null]]}}, reviewed: {$size: {$setDifference: ['$reviewed', [null]]}}}},
  ]);
  const result = retentionSummary(rows, now, timeZone, settings?.weeklyGoal || {unit: 'words', target: 35});
  const goals = settings?.learningGoals || {newWords: 5, reviewWords: 10};
  const metrics = {...result, rewardStreaks: rewardStreaks(rows), dailyGoalCompleted: result.today.newWords >= goals.newWords && result.today.reviewed >= goals.reviewWords};
  if (rewardsOnly) {
    const latest = metrics.rewardStreaks.at(-1);
    metrics.streak.days = latest && latest.endDate >= shift(result.date, -1) ? latest.days : 0;
  }
  if (!rewardsOnly) {
    // A capped window cannot provide a stable per-streak idempotency key.
    try {await (await import('./rewards.service')).evaluateRewards(userId, now);}
    catch {console.warn('Rewards evaluation deferred to daily batch.');}
  }
  return metrics;
}
