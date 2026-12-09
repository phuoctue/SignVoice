import {Types} from 'mongoose';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress} from '../models/Learning.model';
import {AppError} from '../common/errors/AppError';
import {isReviewDue} from './learning-schedule.service';

export const SUMMARY_DEFAULT_PAGE_SIZE = 25;
export const SUMMARY_MAX_PAGE_SIZE = 50;
const TIME_BUDGET_MS = 1500;
const MAX_WORDS_PER_PAGE = 20000;
const inFlightUsers = new Set<string>();
let inFlight = 0;
type Counts = {total: number; unseen: number; learning: number; remembered: number; review: number};
type Topic = {_id: Types.ObjectId; name: string; parentId?: Types.ObjectId; sortOrder: number};
const timeout = () => new AppError('Tải tiến độ quá thời gian cho phép. Vui lòng thử lại.', 503, 'PROGRESS_SUMMARY_TIMEOUT');

/** Fixed batch reads, no per-word lookup; entry ownership comes from the current published dictionary. */
export async function topicProgressSummary(userId: Types.ObjectId, page = 1, requestedPageSize = SUMMARY_DEFAULT_PAGE_SIZE, parentId?: Types.ObjectId) {
  const owner = String(userId);
  if (inFlightUsers.has(owner) || inFlight >= 4) throw new AppError('Đang xử lý tiến độ. Vui lòng thử lại sau.', 429, 'PROGRESS_SUMMARY_BUSY');
  inFlightUsers.add(owner); inFlight++;
  const deadline = performance.now() + TIME_BUDGET_MS;
  const signal = AbortSignal.timeout(TIME_BUDGET_MS);
  const budget = () => {
    const remaining = Math.ceil(deadline - performance.now());
    if (remaining <= 0) throw timeout();
    return {maxTimeMS: remaining, signal};
  };
  try {
    if (parentId && !await Category.findOne({_id: parentId, status: CategoryStatus.ACTIVE}).select('_id').setOptions(budget()).lean()) {
      throw new AppError('Chủ đề không còn khả dụng.', 404, 'TOPIC_NOT_FOUND');
    }
    const pageSize = Math.min(SUMMARY_MAX_PAGE_SIZE, Math.max(1, requestedPageSize));
    const [catalog] = await Category.aggregate<{count: {total: number}[]; items: Topic[]}>([
      {$match: {status: 'ACTIVE', ...(parentId ? {parentId} : {})}},
      {$sort: {sortOrder: 1, _id: 1}},
      {$facet: {count: [{$count: 'total'}], items: [{$skip: (page - 1) * pageSize}, {$limit: pageSize}, {$project: {name: 1, parentId: 1, sortOrder: 1}}]}},
    ]).option(budget());
    const total = catalog?.count[0]?.total ?? 0;
    const topics = catalog?.items ?? [];
    const pagination = {page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)), maxPageSize: SUMMARY_MAX_PAGE_SIZE};
    if (!topics.length) return {items: [] as {topic: Topic; enrolled: boolean; completed: boolean; summary: Counts}[], pagination};
    const topicIds = topics.map(topic => topic._id);
    const words = await DictionaryEntry.aggregate<{_id: Types.ObjectId; entryIds: Types.ObjectId[]}>([
      {$match: {categoryId: {$in: topicIds}, status: 'PUBLISHED'}},
      {$limit: MAX_WORDS_PER_PAGE + 1},
      {$group: {_id: '$categoryId', entryIds: {$push: '$_id'}}},
    ]).option(budget());
    const entryIds = words.flatMap(row => row.entryIds);
    if (entryIds.length > MAX_WORDS_PER_PAGE) throw new AppError('Nhóm chủ đề quá lớn. Vui lòng chọn nhóm nhỏ hơn.', 503, 'PROGRESS_SUMMARY_TOO_LARGE');
    const counts = new Map<string, Counts>(topics.map(topic => [String(topic._id), {total: 0, unseen: 0, learning: 0, remembered: 0, review: 0}]));
    const topicByEntry = new Map<string, string>();
    for (const row of words) {
      const key = String(row._id), summary = counts.get(key)!;
      summary.total = row.entryIds.length; summary.unseen = row.entryIds.length;
      for (const id of row.entryIds) topicByEntry.set(String(id), key);
    }
    // This bounded result is consumed in full; avoid repeated default-size cursor batches.
    const progress = entryIds.length ? await WordProgress.find({userId, entryId: {$in: entryIds}})
      .select('entryId stage nextReviewAt -_id').batchSize(MAX_WORDS_PER_PAGE).setOptions(budget()).lean() : [];
    const now = new Date();
    for (const row of progress) {
      const key = topicByEntry.get(String(row.entryId));
      if (!key) continue;
      const summary = counts.get(key)!;
      summary.unseen--;
      if (isReviewDue(row, now)) summary.review++;
      else if (row.stage === 'REMEMBERED') summary.remembered++;
      else summary.learning++;
    }
    const enrollments = await TopicEnrollment.find({userId, topicId: {$in: topicIds}}).select('topicId -_id').setOptions(budget()).lean();
    const enrolledIds = new Set(enrollments.map(row => String(row.topicId)));
    budget();
    return {items: topics.map(topic => {
      const key = String(topic._id), summary = counts.get(key)!, enrolled = enrolledIds.has(key);
      return {topic, enrolled, summary, completed: enrolled && summary.total > 0 && summary.remembered === summary.total};
    }), pagination};
  } catch (error) {
    const failure = error as {code?: unknown; name?: string};
    if (signal.aborted || failure.code === 50 || failure.name === 'MongoOperationTimeoutError' || failure.name === 'MongoNetworkTimeoutError') throw timeout();
    throw error;
  } finally {inFlightUsers.delete(owner); inFlight--;}
}
