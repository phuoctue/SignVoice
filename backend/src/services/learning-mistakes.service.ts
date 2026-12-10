import {randomUUID, randomBytes} from 'node:crypto';
import {PipelineStage, Types} from 'mongoose';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {TopicEnrollment} from '../models/Learning.model';
import {PracticeSession, SessionQuestion} from '../models/PracticeSession.model';
import {AppError} from '../common/errors/AppError';
import {withAvailableMedia, withLearningAssets} from './learning.service';
import {userTransaction} from './user-data.service';
import {generatePracticeQuestions} from './practice-generator';
import {entryAnswerMask} from './answer-mask';
import {getPracticeSession} from './practice-session.service';
import {UserSettings} from '../models/UserSettings.model';
import {DEFAULT_LEARNING_TIMEZONE, learningDay, learningDayRange, learningTimezone, shiftLearningDay} from './learning-day';

const budget = 1500;
type MistakeWord = Record<string, unknown> & {_id: Types.ObjectId; entryId: string; topicId: Types.ObjectId; topicName: string;
  word: string; attempts: number; misses: number; resolved: boolean; lastWrongAt: Date; lastReviewedAt: Date; missRate: number};
/** Dùng chung cho Insights 30 ngày và sổ lỗi 90 ngày, không đếm trùng sự kiện quiz. */
export function mistakeStages(userId: Types.ObjectId, days: number, now: Date, timeZone = DEFAULT_LEARNING_TIMEZONE): PipelineStage[] {
  const start = days === 30 ? learningDayRange(shiftLearningDay(learningDay(now, timeZone), -29), timeZone).start
    : new Date(+now - days * 86400000);
  return [
    {$match: {userId, status: 'COMPLETED', 'result.source': {$in: ['sign-ai-camera', 'video-choice', 'video-recall']}, completedAt: {$gte: start, $lte: now}}},
    {$unwind: '$result.items'}, {$match: {'result.items.score': {$in: [0, 10]}}},
    {$project: {entryObjectId: {$convert: {input: '$result.items.entryId', to: 'objectId', onError: null, onNull: null}},
      score: '$result.items.score', at: '$completedAt'}},
    ...(days === 90 ? [{$unionWith: {coll: LearningEvent.collection.name, pipeline: [
      {$match: {userId, kind: 'PRACTICE', score: {$in: [0, 10]}, createdAt: {$gte: start, $lte: now}}},
      {$project: {entryObjectId: '$entryId', score: 1, at: '$createdAt'}},
    ]}}] : []),
    {$match: {entryObjectId: {$ne: null}}}, {$sort: {at: -1, _id: -1}},
    {$group: {_id: '$entryObjectId', attempts: {$sum: 1}, misses: {$sum: {$cond: [{$eq: ['$score', 0]}, 1, 0]}},
      lastScore: {$first: '$score'}, lastReviewedAt: {$first: '$at'}, lastWrongAt: {$max: {$cond: [{$eq: ['$score', 0]}, '$at', null]}}}},
    {$match: {misses: {$gt: 0}}},
    {$lookup: {from: DictionaryEntry.collection.name, localField: '_id', foreignField: '_id', as: 'entry'}}, {$unwind: '$entry'},
    {$match: {'entry.status': 'PUBLISHED'}},
    {$lookup: {from: Category.collection.name, localField: 'entry.categoryId', foreignField: '_id', as: 'topic'}}, {$unwind: '$topic'},
    {$match: {'topic.status': 'ACTIVE'}},
    {$lookup: {from: TopicEnrollment.collection.name, let: {topic: '$entry.categoryId'}, pipeline: [
      {$match: {userId, $expr: {$eq: ['$topicId', '$$topic']}}}, {$limit: 1}], as: 'enrollment'}},
    {$match: {'enrollment.0': {$exists: true}}},
    {$project: {entryId: {$toString: '$_id'}, attempts: 1, misses: 1, lastWrongAt: 1, lastReviewedAt: 1,
      resolved: {$eq: ['$lastScore', 10]}, latestMatched: {$eq: ['$lastScore', 10]},
      missRate: {$multiply: [{$divide: ['$misses', '$attempts']}, 100]}, word: '$entry.word', definition: '$entry.definition', meaningEn: '$entry.meaningEn',
      usageExample: '$entry.usageExample', notes: '$entry.notes', thumbnailUrl: '$entry.thumbnailUrl', imageUrls: '$entry.imageUrls',
      videoUrl: '$entry.videoUrl', topicId: '$entry.categoryId', topicName: '$topic.name'}},
    {$sort: {...(days === 90 ? {resolved: 1 as const} : {}), misses: -1, missRate: -1, lastReviewedAt: -1, _id: 1}},
  ];
}
export async function learningMistakes(userId: Types.ObjectId, page = 1, pageSize = 20, days = 90, now = new Date(), timeZone?: string) {
  if (!timeZone) timeZone = learningTimezone((await UserSettings.findOne({userId}).select('studyReminder.timezone').maxTimeMS(budget).lean())?.studyReminder?.timezone);
  const [result] = await ReviewQuiz.aggregate<{items: MistakeWord[]; counts: {total: number; resolved: number; unresolved: number}[]}>([
    ...mistakeStages(userId, days, now, timeZone), {$facet: {
      items: [{$skip: (page - 1) * pageSize}, {$limit: pageSize}],
      counts: [{$group: {_id: null, total: {$sum: 1}, resolved: {$sum: {$cond: ['$resolved', 1, 0]}}, unresolved: {$sum: {$cond: ['$resolved', 0, 1]}}}}],
    }},
  ]).option({maxTimeMS: budget});
  const counts = result?.counts[0] ?? {total: 0, resolved: 0, unresolved: 0};
  return {items: (result?.items ?? []).map(item => ({...withAvailableMedia(item), entryId: String(item._id),
    topicId: String(item.topicId), missRate: Math.round(item.missRate)})), windowDays: days,
    counts: {total: counts.total, unresolved: counts.unresolved, resolved: counts.resolved},
    pagination: {page, pageSize, total: counts.total, totalPages: Math.ceil(counts.total / pageSize)}};
}
export async function startMistakesPractice(userId: Types.ObjectId, input: {entryIds?: string[]; limit: number}) {
  // Mongo không cho phép $unionWith trong transaction; kiểm tra lại quyền học và nội dung khi đã khóa tài khoản.
  const rows = await ReviewQuiz.aggregate<MistakeWord>([...mistakeStages(userId, 90, new Date()),
    {$match: input.entryIds ? {entryId: {$in: input.entryIds}} : {resolved: false}}, {$limit: input.limit},
  ]).option({maxTimeMS: budget});
  if (input.entryIds && rows.length !== new Set(input.entryIds).size) throw new AppError('Một số từ không còn thuộc sổ lỗi của bạn.', 400, 'INVALID_MISTAKE_ENTRY');
  if (!rows.length) throw new AppError('Bạn chưa có từ cần luyện lại. Hãy tiếp tục học nhé!', 409, 'EMPTY_MISTAKES');
  const id = await userTransaction(userId, async session => {
    const topicIds = [...new Set(rows.map(row => String(row.topicId)))];
    if (await TopicEnrollment.countDocuments({userId, topicId: {$in: topicIds}}).maxTimeMS(budget).session(session) !== topicIds.length ||
      await Category.countDocuments({_id: {$in: topicIds}, status: CategoryStatus.ACTIVE}).maxTimeMS(budget).session(session) !== topicIds.length)
      throw new AppError('Chủ đề đã thay đổi. Hãy tải lại sổ lỗi.', 409, 'MISTAKES_CHANGED');
    const previous = await PracticeSession.findOne({userId, source: 'MISTAKES', status: 'OPEN'}).maxTimeMS(budget).session(session);
    if (previous) await PracticeSession.updateOne({_id: previous._id}, {$set: {status: 'EXPIRED'}}, {session});
    const activeTopics = await Category.find({status: CategoryStatus.ACTIVE}).select('_id').sort({_id: 1}).limit(100).maxTimeMS(budget).session(session).lean();
    const poolTopics = [...new Set([...topicIds, ...activeTopics.map(t => String(t._id))])];
    const pool = await DictionaryEntry.find({status: EntryStatus.PUBLISHED, categoryId: {$in: poolTopics}})
      .select('word aliases categoryId videoUrl thumbnailUrl notes').limit(500).maxTimeMS(budget).session(session).lean();
    const targets = await DictionaryEntry.find({_id: {$in: rows.map(r => r._id)}, status: EntryStatus.PUBLISHED})
      .select('word aliases categoryId videoUrl thumbnailUrl notes').maxTimeMS(budget).session(session).lean();
    if (targets.length !== rows.length || targets.some(entry => !entry.categoryId.equals(rows.find(row => row._id.equals(entry._id))!.topicId)))
      throw new AppError('Nội dung đã thay đổi. Hãy tải lại sổ lỗi.', 409, 'MISTAKES_CHANGED');
    const entries = [...targets, ...pool.filter(e => !targets.some(t => t._id.equals(e._id)))];
    const questions = await withLearningAssets(entries, () => {
      const words = entries.map(e => ({id: String(e._id), word: e.word, aliases: e.aliases,
        videoPath: withAvailableMedia(e as unknown as Record<string, unknown>).videoUrl, stage: 'REVIEW'}));
      const selected = rows.map(r => words.find(w => w.id === String(r._id))!).filter(Boolean);
      const generated = generatePracticeQuestions(selected, randomBytes(32).toString('hex'), words.filter(w => !selected.includes(w)), selected.map(w => w.id));
      // Bộ sinh có thể thêm từ ôn; phiên này chỉ giữ các từ đã chọn trong sổ lỗi.
      const chosen = new Set(selected.map(w => w.id));
      const filtered = generated.filter(q => chosen.has(q.target.id));
      if (selected.some(w => !filtered.some(q => q.target.id === w.id))) throw new AppError('Chưa đủ bốn mẫu ký hiệu khác nhau để luyện các từ này.', 409, 'PRACTICE_UNAVAILABLE');
      const media = (id: string) => {const e = entries.find(e => String(e._id) === id)!;
        const m = withAvailableMedia(e as unknown as Record<string, unknown>);
        return {videoUrl: String(m.videoUrl || ''), posterUrl: String(m.thumbnailUrl || ''), ...entryAnswerMask(e.notes || '')};};
      return filtered.map(q => ({questionId: randomUUID(), direction: q.direction, targetEntryId: new Types.ObjectId(q.target.id),
        topicId: targets.find(e => String(e._id) === q.target.id)!.categoryId,
        topicName: rows.find(r => String(r._id) === q.target.id)!.topicName, word: q.target.word, ...media(q.target.id), attempts: [],
        options: q.choices.map(o => ({optionId: randomUUID(), entryId: new Types.ObjectId(o.id), label: o.word, ...media(o.id)})),
      })) as SessionQuestion[];
    });
    const [created] = await PracticeSession.create([{userId, source: 'MISTAKES', page: 1, topicName: 'Sổ lỗi', questions,
      expiresAt: new Date(Date.now() + 2 * 3600000)}], {session});
    return created._id;
  });
  return getPracticeSession(userId, id);
}
