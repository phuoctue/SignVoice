import {publicMeaningEn, type MeaningEn} from './dictionary-meaning';
import {Types} from 'mongoose';
import {WordProgress, TopicEnrollment} from '../models/Learning.model';
import {Category} from '../models/Category.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {SentenceExercise} from '../models/SentenceProgress.model';
import {UserSettings} from '../models/UserSettings.model';
import {sentenceReviewDue} from './sentence-learning.service';
import {learningDay as retentionDay, learningTimezone as retentionTimezone, learningDayRange} from './learning-day';
import {learningAnomaly} from './learning-attempt-guards';
import {AppError} from '../common/errors/AppError';
import {createQueueReviewQuiz} from './review-quiz.service';
import {userTransaction} from './user-data.service';

type QueueWord = {type: 'WORD'; entryId: string; topicId: string; topicTitle: string; word: string;
  meaningEn?: MeaningEn; stage: 'REVIEW'; dueAt: Date | null; stubborn: boolean};
const budget = 1500;
export async function reviewDayBudget(userId: Types.ObjectId, now = new Date()) {
  const signal = AbortSignal.timeout(budget);
  try {return await dayBudgetRead(userId, now, signal);}
  catch (error) {
    const failure = error as {code?: unknown; name?: string};
    if (signal.aborted || failure.code === 50 || failure.name === 'MongoOperationTimeoutError' || failure.name === 'MongoNetworkTimeoutError') {
      throw new AppError('Chưa tải được hàng đợi. Vui lòng thử lại.', 503, 'REVIEW_QUEUE_UNAVAILABLE');
    }
    throw error;
  }
}
async function dayBudgetRead(userId: Types.ObjectId, now: Date, signal: AbortSignal) {
  const settings = await UserSettings.findOne({userId}).select('learningGoals studyReminder.timezone').setOptions({signal}).maxTimeMS(budget).lean();
  const timeZone = retentionTimezone(settings?.studyReminder?.timezone);
  const date = retentionDay(now, timeZone);
  const since = learningDayRange(date, timeZone).start;
  const [reviewed, sentencesDone] = await Promise.all([
    ReviewQuiz.aggregate<{total: number; ids: string[]}>([
      // Keep kind bounds for the existing user/status/kind/completedAt index, including legacy quiz kinds.
      {$match: {userId, status: 'COMPLETED', kind: {$in: ['TEXT', 'CAMERA', 'VIDEO_CHOICE', 'VIDEO_RECALL']},
        'result.source': {$in: ['sign-ai-camera', 'video-choice', 'video-recall']}, completedAt: {$gte: since, $lte: now}}},
      {$unwind: '$result.items'},
      {$match: {'result.items.entryId': {$type: 'string'}, 'result.items.score': {$in: [0, 10]}}},
      {$group: {_id: '$result.items.entryId'}}, {$group: {_id: null, total: {$sum: 1}, ids: {$push: '$_id'}}},
    ]).option({maxTimeMS: budget, signal}),
    SentenceExercise.aggregate<{total: number; ids: Types.ObjectId[]}>([
      {$match: {userId, mode: 'REVIEW', answeredAt: {$gte: since, $lte: now}}},
      {$unionWith: {coll: LearningEvent.collection.name, pipeline: [
        {$match: {userId, kind: 'SENTENCE_REVIEWED', unitId: {$type: 'objectId'}, createdAt: {$gte: since, $lte: now}}},
        {$project: {unitId: 1}},
      ]}},
      {$group: {_id: '$unitId'}}, {$group: {_id: null, total: {$sum: 1}, ids: {$push: '$_id'}}},
    ]).option({maxTimeMS: budget, signal}),
  ]);
  return {reviewedWordIds: reviewed[0]?.ids ?? [], reviewedSentenceIds: (sentencesDone[0]?.ids ?? []).map(String),
    reviewedToday: (reviewed[0]?.total ?? 0) + (sentencesDone[0]?.total ?? 0),
    dailyLimit: Math.min(200, Math.max(1, settings?.learningGoals?.reviewWords || 10)), timeZone, date};
}
async function queueData(userId: Types.ObjectId, now: Date) {
  const day = await reviewDayBudget(userId, now);
  const words = await WordProgress.aggregate<{items: QueueWord[]; count: {total: number}[]}>([
      {$match: {userId, $or: [{stage: 'REVIEW'}, {stage: 'REMEMBERED', nextReviewAt: {$ne: null, $lte: now}}]}},
      {$lookup: {from: DictionaryEntry.collection.name, localField: 'entryId', foreignField: '_id', as: 'entry'}}, {$unwind: '$entry'},
      {$match: {'entry.status': 'PUBLISHED', $expr: {$eq: ['$entry.categoryId', '$topicId']}}},
      {$lookup: {from: Category.collection.name, localField: 'topicId', foreignField: '_id', as: 'topic'}}, {$unwind: '$topic'},
      {$match: {'topic.status': 'ACTIVE'}},
      {$lookup: {from: TopicEnrollment.collection.name, let: {topic: '$topicId'}, pipeline: [
        {$match: {userId, $expr: {$eq: ['$topicId', '$$topic']}}}, {$limit: 1}], as: 'enrolled'}},
      {$match: {'enrolled.0': {$exists: true}}},
      {$lookup: {from: LearningEvent.collection.name, let: {entry: '$entryId'}, pipeline: [
        {$match: {userId, kind: {$in: ['PRACTICE', 'QUIZ_REVIEWED']}, score: 0, $expr: {$eq: ['$entryId', '$$entry']}}},
        {$limit: 3}, {$count: 'total'}], as: 'wrong'}},
      {$project: {_id: 0, type: {$literal: 'WORD'}, entryId: {$toString: '$entryId'}, topicId: {$toString: '$topicId'},
        topicTitle: '$topic.name', word: '$entry.word', meaningEn: '$entry.meaningEn', stage: {$literal: 'REVIEW'}, dueAt: '$nextReviewAt',
        stubborn: {$gte: [{$ifNull: [{$first: '$wrong.total'}, 0]}, 3]}}},
      {$sort: {stubborn: -1, dueAt: 1, entryId: 1}},
      {$facet: {items: [{$match: {entryId: {$nin: day.reviewedWordIds}}}, {$limit: 200}], count: [{$count: 'total'}]}},
    ]).option({maxTimeMS: budget, signal: AbortSignal.timeout(budget)});
  return {...day, words: (words[0]?.items ?? []).map(item => ({...item, meaningEn: publicMeaningEn(item.meaningEn)})), wordCount: words[0]?.count[0]?.total ?? 0};
}
export async function reviewQueue(userId: Types.ObjectId, now = new Date()) {
  const [wordResult, sentenceResult] = await Promise.allSettled([queueData(userId, now), sentenceReviewDue(userId, 200).then(async result => {
    const topics = result.units.length ? await Category.find({_id: {$in: result.units.map(unit => unit.topicId)}}).select('name')
      .setOptions({signal: AbortSignal.timeout(budget)}).maxTimeMS(budget).lean() : [];
    const names = new Map(topics.map(topic => [String(topic._id), topic.name]));
    return {...result, units: result.units.map(unit => ({...unit, topicTitle: names.get(unit.topicId) ?? 'Chủ đề'}))};
  })]);
  const degraded = wordResult.status === 'rejected' || sentenceResult.status === 'rejected';
  if (degraded) learningAnomaly(userId, 'REVIEW_QUEUE', 'REVIEW_QUEUE_UNAVAILABLE');
  const data = wordResult.status === 'fulfilled' ? wordResult.value : null;
  const sentences = sentenceResult.status === 'fulfilled' ? sentenceResult.value : null;
  const remaining = data ? Math.max(0, data.dailyLimit - data.reviewedToday) : 0;
  const sentenceItems = (sentences?.units ?? []).filter(unit => !data?.reviewedSentenceIds.includes(unit.id)).map(unit => ({type: 'SENTENCE' as const, entryId: null,
    unitId: unit.id, topicId: unit.topicId, topicTitle: unit.topicTitle, word: unit.title, stage: 'REVIEW' as const,
    dueAt: unit.progress?.nextReviewAt ?? null, stubborn: false}));
  const items = data ? [...data.words, ...sentenceItems].sort((a, b) => Number(b.stubborn) - Number(a.stubborn) ||
    +(a.dueAt ?? 0) - +(b.dueAt ?? 0) || String(a.entryId ?? '').localeCompare(String(b.entryId ?? ''))).slice(0, remaining) : [];
  return {items, counts: {words: data?.wordCount ?? null, sentences: sentences?.summary.due ?? null,
    total: data && sentences ? data.wordCount + sentences.summary.due : null,
    reviewedToday: data?.reviewedToday ?? null, remaining: data ? remaining : null},
    dailyLimit: data?.dailyLimit ?? null, timeZone: data?.timeZone ?? null, date: data?.date ?? null,
    estimatedMinutes: Math.ceil(items.length / 2), degraded,
    message: items.length ? 'Chọn thời lượng để ôn các từ và câu đến hạn.' : degraded ? 'Chưa tải được đầy đủ hàng đợi. Bạn có thể tiếp tục học và thử lại sau.'
      : remaining === 0 && data?.reviewedToday ? 'Bạn đã đạt mục tiêu ôn hôm nay. Hẹn gặp bạn ngày mai!' : 'Hôm nay chưa có từ hoặc câu cần ôn. Hãy tiếp tục học nhé!'};
}
export async function startQueueReview(userId: Types.ObjectId, input: {format: 'VIDEO_CHOICE' | 'RECALL' | 'CAMERA'; minutes: 5 | 10 | 15; includeSentences?: boolean}) {
  // Sentence listing owns its unlock transaction; finish it before taking the quiz account fence.
  const due = input.format === 'CAMERA' && input.includeSentences !== false ? await sentenceReviewDue(userId, 100, undefined, true) : null;
  return userTransaction(userId, async session => {
    const queue = await queueData(userId, new Date()).catch(() => {throw new AppError('Chưa tải được hàng đợi. Vui lòng thử lại.', 503, 'REVIEW_QUEUE_UNAVAILABLE');});
    const limit = Math.max(0, Math.min(20, input.minutes * 2, queue.dailyLimit - queue.reviewedToday));
    const sentences = (due?.units ?? []).filter(unit => !queue.reviewedSentenceIds.includes(unit.id));
    const selected: typeof sentences = [];
    const ids: string[] = [];
    for (let i = 0; ids.length + selected.length < limit && (i < queue.words.length || i < sentences.length); i++) {
      if (queue.words[i]) ids.push(queue.words[i].entryId);
      if (sentences[i] && ids.length + selected.length < limit) selected.push(sentences[i]);
    }
    if (!ids.length && !selected.length) throw new AppError('Chưa có từ hoặc câu cần ôn trong mục tiêu hôm nay.', 409, 'EMPTY_REVIEW');
    return createQueueReviewQuiz(userId, ids, input.format === 'CAMERA' ? 'CAMERA' : input.format === 'RECALL' ? 'VIDEO_RECALL' : 'VIDEO_CHOICE', session, selected);
  });
}
