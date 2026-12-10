import { PipelineStage, Types } from 'mongoose';
import { LearningEvent } from '../models/LearningEvent.model';
import { ReviewQuiz } from '../models/ReviewQuiz.model';
import { UserSettings } from '../models/UserSettings.model';
import { Category } from '../models/Category.model';
import { pagination, PAGE_SIZE } from './learning.service';
import {learningRetention} from './learning-retention.service';
import {learningMistakes} from './learning-mistakes.service';
import {DEFAULT_LEARNING_TIMEZONE, learningDay, learningDayRange, learningTimezone, mongoLearningDay, shiftLearningDay} from './learning-day';
import {LEARNING_READ_OPTIONS} from './learning-query';
import {sentenceActivityUnion} from './sentence-review-activity';
export {learningDayRange} from './learning-day';

/** Self ratings, plus practice runs that actually promoted a word. */
const LEARNED_EVENTS = [{ kind: 'SELF_RATED' }, { kind: 'PRACTICE', applied: true }];
export function learningCalendar(days: 1 | 7 | 30, now = new Date(), timeZone = DEFAULT_LEARNING_TIMEZONE) {
  const localDate = learningDay(now, timeZone);
  const dates = Array.from({ length: days }, (_, i) => shiftLearningDay(localDate, i - days + 1));
  return { dates, start: learningDayRange(dates[0], timeZone).start, now, startDate: dates[0], endDate: localDate };
}

function studyStages(userId: Types.ObjectId, start: Date, now: Date, timeZone: string): PipelineStage[] {
  return [
    { $match: { userId, $or: LEARNED_EVENTS, entryId: { $ne: null }, createdAt: { $gte: start, $lte: now } } },
    { $group: { _id: { day: mongoLearningDay('$createdAt', timeZone), entry: '$entryId' },
      first: { $max: { $cond: [{ $eq: ['$firstLearning', true] }, 1, 0] } } } },
    { $group: { _id: '$_id.day', learned: { $sum: 1 }, newWords: { $sum: '$first' } } },
  ];
}
function reviewStages(userId: Types.ObjectId, start: Date, now: Date, timeZone: string): PipelineStage[] {
  return [
    { $match: { userId, status: 'COMPLETED', 'result.source': { $in: ['sign-ai-camera', 'video-choice', 'video-recall'] }, completedAt: { $gte: start, $lte: now } } },
    { $unwind: '$result.items' },
    { $match: { 'result.items.entryId': { $type: 'string' }, 'result.items.score': { $in: [0, 10] } } },
    {$project: {date: mongoLearningDay('$completedAt', timeZone), entry: '$result.items.entryId', lastQuizAt: '$completedAt'}},
    sentenceActivityUnion(userId, start, now, timeZone),
    {$group: {_id: {day: '$date', entry: {$ifNull: ['$entry', {$concat: ['sentence:', '$sentence']}]}}, lastQuizAt: {$max: '$lastQuizAt'}}},
    {$group: {_id: '$_id.day', reviewed: {$sum: 1}, lastQuizAt: {$max: '$lastQuizAt'}}},
  ];
}
function savedGoals(settings: { learningGoals?: { newWords?: number; reviewWords?: number } } | null) {
  return { newWords: settings?.learningGoals?.newWords || 5, reviewWords: settings?.learningGoals?.reviewWords || 10 };
}
export async function learningToday(userId: Types.ObjectId, now = new Date()) {
  const settings = await UserSettings.findOne({ userId }).select('learningGoals studyReminder.timezone').maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).lean();
  const timeZone = learningTimezone(settings?.studyReminder?.timezone), period = learningCalendar(1, now, timeZone);
  const [studies, reviews] = await Promise.all([
    LearningEvent.aggregate(studyStages(userId, period.start, now, timeZone)).option(LEARNING_READ_OPTIONS),
    ReviewQuiz.aggregate(reviewStages(userId, period.start, now, timeZone)).option(LEARNING_READ_OPTIONS),
  ]);
  return { retention: await learningRetention(userId, now), timeZone, today: fillLearningDays(period, studies, reviews)[0], goals: savedGoals(settings), lastQuizAt: reviews[0]?.lastQuizAt || null };
}

interface DayWord extends Record<string, unknown> { _id: Types.ObjectId | string; isNew?: number }
interface DayFacet { items: DayWord[]; count: { total: number }[] }
export async function learningDayWords(userId: Types.ObjectId, date: string, kind: 'learned' | 'reviewed', page = 1, now = new Date()) {
  const settings = await UserSettings.findOne({userId}).select('studyReminder.timezone').maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).lean();
  const timeZone = learningTimezone(settings?.studyReminder?.timezone);
  const { start, end } = learningDayRange(date, timeZone);
  const range = { $gte: start, $lt: end, $lte: now };
  const tail: PipelineStage[] = [{ $sort: { occurredAt: -1, _id: 1 } },
    { $facet: { count: [{ $count: 'total' }], items: [{ $skip: (page - 1) * PAGE_SIZE }, { $limit: PAGE_SIZE }] } }];
  const rows = kind === 'learned'
    ? await LearningEvent.aggregate<DayFacet>([
      { $match: { userId, $or: LEARNED_EVENTS, entryId: { $ne: null }, createdAt: range } },
      { $sort: { createdAt: -1, _id: -1 } },
      { $group: { _id: '$entryId', word: { $first: '$word' }, topicName: { $first: '$topicName' },
        occurredAt: { $first: '$createdAt' }, stage: { $first: '$stage' }, isNew: { $max: { $cond: [{ $eq: ['$firstLearning', true] }, 1, 0] } } } },
      ...tail,
    ]).option(LEARNING_READ_OPTIONS)
    : await ReviewQuiz.aggregate<DayFacet>([
      { $match: { userId, status: 'COMPLETED', 'result.source': { $in: ['sign-ai-camera', 'video-choice', 'video-recall'] }, completedAt: range } },
      { $unwind: '$result.items' },
      { $match: { 'result.items.entryId': { $type: 'string' }, 'result.items.score': { $in: [0, 10] } } },
      { $sort: { completedAt: -1, _id: -1 } },
      { $group: { _id: '$result.items.entryId', word: { $first: '$result.items.word' }, topicId: { $first: '$topicId' },
        occurredAt: { $first: '$completedAt' }, matched: { $first: { $eq: ['$result.items.score', 10] } }, attempts: { $sum: 1 } } },
      { $lookup: { from: Category.collection.name, localField: 'topicId', foreignField: '_id', as: 'topic' } },
      { $project: { word: 1, occurredAt: 1, matched: 1, attempts: 1,
        topicName: { $ifNull: [{ $first: '$topic.name' }, 'Chủ đề đã được gỡ'] } } },
      ...tail,
    ]).option(LEARNING_READ_OPTIONS);
  const result = rows[0];
  return { date, kind, timeZone, items: (result?.items || []).map(({ _id, ...item }) =>
    ({ ...item, entryId: String(_id), isNew: Boolean(item.isNew) })), pagination: pagination(page, result?.count[0]?.total || 0) };
}
export function fillLearningDays(period: ReturnType<typeof learningCalendar>, studies: { _id: string; learned: number; newWords: number }[], reviews: { _id: string; reviewed: number }[]) {
  const study = new Map(studies.map(row => [row._id, row]));
  const review = new Map(reviews.map(row => [row._id, row.reviewed]));
  return period.dates.map(date => ({ date, learned: study.get(date)?.learned || 0,
    newWords: study.get(date)?.newWords || 0, reviewed: review.get(date) || 0 }));
}

export async function learningInsights(userId: Types.ObjectId, days: 7 | 30, page = 1, now = new Date()) {
  const settings = await UserSettings.findOne({ userId }).select('learningGoals studyReminder.timezone').maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS).lean();
  const timeZone = learningTimezone(settings?.studyReminder?.timezone), period = learningCalendar(days, now, timeZone);
  const [studies, reviews, weak] = await Promise.all([
    LearningEvent.aggregate(studyStages(userId, period.start, now, timeZone)).option(LEARNING_READ_OPTIONS),
    ReviewQuiz.aggregate(reviewStages(userId, period.start, now, timeZone)).option(LEARNING_READ_OPTIONS),
    learningMistakes(userId, page, PAGE_SIZE, 30, now, timeZone),
  ]);
  const activity = fillLearningDays(period, studies, reviews);
  const goals = savedGoals(settings);
  return { retention: await learningRetention(userId, now), timeZone, days, startDate: period.startDate, endDate: period.endDate,
    activity, today: activity[activity.length - 1], goals, lastQuizAt: reviews.find(row => row._id === period.endDate)?.lastQuizAt || null,
    weakWords: {items: weak.items, pagination: pagination(page, weak.counts.total)} };
}
