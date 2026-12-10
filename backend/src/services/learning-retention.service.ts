import {Types} from 'mongoose';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {UserSettings} from '../models/UserSettings.model';
import {sentenceActivityStages} from './sentence-review-activity';
import {learningDay as retentionDay, learningTimezone as retentionTimezone, shiftLearningDay as shift, mongoLearningDay} from './learning-day';
export {learningDay as retentionDay, learningTimezone as retentionTimezone, DEFAULT_LEARNING_TIMEZONE as DEFAULT_RETENTION_TIMEZONE} from './learning-day';

const DAY = 86400000;
/** History read per request. Streaks longer than this are reported with capped:true instead of scanning all history. */
export const RETENTION_WINDOW_DAYS = 400;
export type WeeklyGoal = {unit: 'words' | 'minutes'; target: number};
type Activity = {date: string; words: number; minutes: number; newWords?: number; reviewed?: number; sentences?: number};

/** Calendar days, no freezes: yesterday survives until today's end; a full missed day resets. */
export function retentionSummary(rows: Activity[], now: Date, timeZone: string, goal: WeeklyGoal) {
  const date = retentionDay(now, timeZone);
  const windowStart = shift(date, -(RETENTION_WINDOW_DAYS - 1));
  // One day before the window is kept only to tell a streak that truly starts at the window edge from one that is truncated.
  const beforeWindow = shift(windowStart, -1);
  const byDate = new Map(rows.filter(row => row.date <= date && row.date >= beforeWindow).map(row => [row.date, row]));
  const active = (day: string) => (byDate.get(day)?.words || 0) + (byDate.get(day)?.sentences || 0) > 0;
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
/** Bounded historical page with checkpoint continuity, including milestones beyond 400 days. */
export async function learningRewardRetention(userId: Types.ObjectId, now: Date) {
  return (await import('./reward-history.service')).rewardHistoryPage(userId, now);
}
export const learningGoalMetrics = (userId: Types.ObjectId, now: Date) => computeRetention(userId,now,false,false);
async function computeRetention(userId: Types.ObjectId, now: Date, evaluate = true, includeSentences = true) {
  const settings = await UserSettings.findOne({userId}).select('studyReminder.timezone weeklyGoal learningGoals').maxTimeMS(1000).lean();
  const timeZone = retentionTimezone(settings?.studyReminder?.timezone);
  const day = (field: string) => mongoLearningDay(field, timeZone);
  const minute = (field: string) => ({$dateToString: {date: field, format: '%Y-%m-%dT%H:%M', timezone: 'UTC'}});
  const since = new Date(now.getTime() - (RETENTION_WINDOW_DAYS + 1) * DAY);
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
    ...(includeSentences ? [{$unionWith: {coll: LearningEvent.collection.name, pipeline: [
      ...sentenceActivityStages(userId, since, now, timeZone),
      {$set: {entry: null, newEntry: null, reviewEntry: {$concat: ['sentence:', '$sentence']}}},
    ]}}] : []),
    {$group: {_id: '$date', words: {$addToSet: '$entry'}, sentences: {$addToSet: '$sentence'}, minutes: {$addToSet: '$minute'}, newWords: {$addToSet: '$newEntry'}, reviewed: {$addToSet: '$reviewEntry'}}},
    {$project: {_id: 0, date: '$_id', words: {$size: {$setDifference: ['$words', [null]]}},
      sentences: {$size: {$setDifference: ['$sentences', [null]]}}, minutes: {$size: '$minutes'},
      newWords: {$size: {$setDifference: ['$newWords', [null]]}}, reviewed: {$size: {$setDifference: ['$reviewed', [null]]}}}},
  ]).option({maxTimeMS:1000});
  const result = retentionSummary(rows, now, timeZone, settings?.weeklyGoal || {unit: 'words', target: 35});
  const goals = settings?.learningGoals || {newWords: 5, reviewWords: 10};
  const metrics = {...result, rewardStreaks: rewardStreaks(rows), dailyGoalCompleted: result.today.newWords >= goals.newWords && result.today.reviewed >= goals.reviewWords};
  try {if(evaluate) await (await import('./rewards.service')).evaluateRewards(userId, now);}
  catch {console.warn('Rewards evaluation deferred to daily batch.');}
  return metrics;
}
