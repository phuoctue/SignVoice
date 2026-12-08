import {PipelineStage, Types} from 'mongoose';
import {Category} from '../models/Category.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress} from '../models/Learning.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {User} from '../models/User.model';
import {realLearnerStages} from './admin-learning.service';
import {AppError} from '../common/errors/AppError';

const budget = 5000, ttl = 60000;
const cache = new Map<string, {at: number; value: Promise<unknown>}>();
export function resetAdminLearningV2Cache() {cache.clear();}
async function cached<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const old = cache.get(key);
  if (old && Date.now() - old.at < ttl) return old.value as Promise<T>;
  if (cache.size >= 128) cache.delete(cache.keys().next().value!);
  const value = compute(); const entry = {at: Date.now(), value}; cache.set(key, entry);
  try {return await value;} catch (error) {if (cache.get(key) === entry) cache.delete(key); throw error;}
}
const ratio = (a: number, b: number) => b ? Math.round(a / b * 10000) / 10000 : 0;
type Funnel = {topicId: string; topicTitle: string; wordCount: number; enrolled: number; started: number; remembered: number; completed: number};
async function funnelRows(topicId?: Types.ObjectId) {
  return Category.aggregate<Funnel>([
    ...(topicId ? [{$match: {_id: topicId}}] : []), {$sort: {_id: 1}}, {$limit: 5000},
    {$lookup: {from: DictionaryEntry.collection.name, let: {topic: '$_id'}, pipeline: [
      {$match: {status: 'PUBLISHED', $expr: {$eq: ['$categoryId', '$$topic']}}}, {$project: {_id: 1}}], as: 'words'}},
    {$lookup: {from: TopicEnrollment.collection.name, let: {topic: '$_id', words: '$words._id'}, pipeline: [
      {$match: {$expr: {$eq: ['$topicId', '$$topic']}}}, ...realLearnerStages(),
      {$lookup: {from: WordProgress.collection.name, let: {owner: '$userId'}, pipeline: [
        {$match: {$expr: {$and: [{$eq: ['$userId', '$$owner']}, {$eq: ['$topicId', '$$topic']}, {$in: ['$entryId', '$$words']}]}}},
        {$group: {_id: null, started: {$sum: 1}, remembered: {$sum: {$cond: [{$eq: ['$stage', 'REMEMBERED']}, 1, 0]}}}}], as: 'progress'}},
      {$project: {started: {$gt: [{$ifNull: [{$first: '$progress.started'}, 0]}, 0]},
        remembered: {$ifNull: [{$first: '$progress.remembered'}, 0]}}},
      {$group: {_id: null, enrolled: {$sum: 1}, started: {$sum: {$cond: ['$started', 1, 0]}},
        remembered: {$sum: {$cond: [{$gt: ['$remembered', 0]}, 1, 0]}},
        completed: {$sum: {$cond: [{$and: [{$gt: [{$size: '$$words'}, 0]}, {$gte: ['$remembered', {$size: '$$words'}]}]}, 1, 0]}}}},
    ], as: 'funnel'}},
    {$project: {_id: 0, topicId: {$toString: '$_id'}, topicTitle: '$name', wordCount: {$size: '$words'},
      enrolled: {$ifNull: [{$first: '$funnel.enrolled'}, 0]}, started: {$ifNull: [{$first: '$funnel.started'}, 0]},
      remembered: {$ifNull: [{$first: '$funnel.remembered'}, 0]}, completed: {$ifNull: [{$first: '$funnel.completed'}, 0]}}},
  ]).option({maxTimeMS: budget});
}
export async function adminTopicFunnel(topicId: Types.ObjectId) {
  return cached(`funnel:${topicId}`, async () => {
    const [row] = await funnelRows(topicId);
    if (!row) throw new AppError('Không tìm thấy chủ đề.', 404, 'TOPIC_NOT_FOUND');
    const drop = (a: number, b: number) => ({count: a - b, rate: ratio(a - b, a)});
    return {...row, dropOff: {enrolledToStarted: drop(row.enrolled, row.started),
      startedToRemembered: drop(row.started, row.remembered), rememberedToCompleted: drop(row.remembered, row.completed)}};
  });
}
type HardWord = {entryId: string; word: string; topicId: string; topicTitle: string; attempts: number; wrong: number;
  cameraAttempts: number; cameraFailures: number; topCameraReasons: {reason: string; count: number}[]};
async function hardWords(page: number, pageSize: number, topicId?: Types.ObjectId) {
  const scored = {$and: [{$in: ['$kind', ['PRACTICE', 'QUIZ_REVIEWED']]}, {$in: ['$score', [0, 10]]}]};
  const camera = {$and: [{$eq: ['$kind', 'CAMERA']}, {$in: ['$camera.outcome', ['PASS', 'FAIL']]}]};
  const failure = {$and: [{$eq: ['$kind', 'CAMERA']}, {$eq: ['$camera.outcome', 'FAIL']}]};
  const stages: PipelineStage[] = [
    {$match: {entryId: {$ne: null}, kind: {$in: ['PRACTICE', 'QUIZ_REVIEWED', 'CAMERA']}, ...(topicId ? {topicId} : {})}},
    ...realLearnerStages(),
    {$group: {_id: '$entryId', attempts: {$sum: {$cond: [scored, 1, 0]}},
      wrong: {$sum: {$cond: [{$and: [scored, {$eq: ['$score', 0]}]}, 1, 0]}},
      cameraAttempts: {$sum: {$cond: [camera, 1, 0]}}, cameraFailures: {$sum: {$cond: [failure, 1, 0]}}}},
    {$lookup: {from: DictionaryEntry.collection.name, localField: '_id', foreignField: '_id', as: 'entry'}}, {$unwind: '$entry'},
    {$lookup: {from: Category.collection.name, localField: 'entry.categoryId', foreignField: '_id', as: 'topic'}}, {$unwind: '$topic'},
    {$match: {'entry.status': 'PUBLISHED', 'topic.status': 'ACTIVE', ...(topicId ? {'entry.categoryId': topicId} : {})}},
    {$set: {wrongRate: {$cond: [{$gt: ['$attempts', 0]}, {$divide: ['$wrong', '$attempts']}, 0]}}},
    {$sort: {wrongRate: -1, wrong: -1, cameraFailures: -1, _id: 1}},
    {$facet: {count: [{$count: 'total'}], items: [{$skip: (page - 1) * pageSize}, {$limit: pageSize},
      {$lookup: {from: LearningEvent.collection.name, let: {entry: '$_id'}, pipeline: [
        {$match: {kind: 'CAMERA', 'camera.outcome': 'FAIL', $expr: {$eq: ['$entryId', '$$entry']}, ...(topicId ? {topicId} : {})}},
        ...realLearnerStages(), {$unwind: '$camera.reasons'},
        {$group: {_id: {event: '$_id', reason: '$camera.reasons'}}}, {$group: {_id: '$_id.reason', count: {$sum: 1}}},
        {$sort: {count: -1, _id: 1}}, {$limit: 5}, {$project: {_id: 0, reason: '$_id', count: 1}},
      ], as: 'topCameraReasons'}},
      {$project: {_id: 0, entryId: {$toString: '$_id'}, word: '$entry.word', topicId: {$toString: '$entry.categoryId'},
        topicTitle: '$topic.name', attempts: 1, wrong: 1, cameraAttempts: 1, cameraFailures: 1, topCameraReasons: 1}},
    ]}},
  ];
  const [result] = await LearningEvent.aggregate<{items: HardWord[]; count: {total: number}[]}>(stages).option({maxTimeMS: budget});
  const total = result?.count[0]?.total ?? 0;
  return {items: (result?.items ?? []).map(row => ({...row, wrongRate: ratio(row.wrong, row.attempts),
    cameraFailureRate: ratio(row.cameraFailures, row.cameraAttempts)})), pagination: {page, pageSize, total, totalPages: Math.ceil(total / pageSize)}};
}
export async function adminHardWords(page: number, pageSize: number, topicId?: Types.ObjectId) {
  return cached(`hard:${topicId ?? ''}:${page}:${pageSize}`, () => hardWords(page, pageSize, topicId));
}
async function learnerRows() {
  return TopicEnrollment.aggregate<{userId: string; displayName: string; topicsEnrolled: number; wordsRemembered: number}>([
    {$group: {_id: '$userId', topicsEnrolled: {$sum: 1}}}, ...realLearnerStages('$_id'), {$sort: {_id: 1}}, {$limit: 5000},
    {$lookup: {from: User.collection.name, localField: '_id', foreignField: '_id', pipeline: [{$project: {displayName: 1}}], as: 'user'}},
    {$lookup: {from: WordProgress.collection.name, let: {owner: '$_id'}, pipeline: [
      {$match: {stage: 'REMEMBERED', $expr: {$eq: ['$userId', '$$owner']}}}, {$count: 'total'}], as: 'remembered'}},
    {$project: {_id: 0, userId: {$toString: '$_id'}, displayName: {$first: '$user.displayName'}, topicsEnrolled: 1,
      wordsRemembered: {$ifNull: [{$first: '$remembered.total'}, 0]}}},
  ]).option({maxTimeMS: budget});
}
export function learningCsvCell(value: unknown) {
  let text = String(value ?? '');
  const leading = [...text].findIndex(char => char.charCodeAt(0) > 32);
  if (leading >= 0 && '=+-@'.includes(text[leading]) || /^[\t\r\n]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export async function adminLearningExport(type: 'funnel' | 'hard-words' | 'learners') {
  return cached(`export:${type}`, async () => {
    let headers: string[], rows: unknown[][];
    if (type === 'funnel') {
      headers = ['Mã chủ đề', 'Chủ đề', 'Số từ', 'Đăng ký', 'Bắt đầu', 'Đã nhớ', 'Hoàn thành'];
      rows = (await funnelRows()).map(r => [r.topicId, r.topicTitle, r.wordCount, r.enrolled, r.started, r.remembered, r.completed]);
    } else if (type === 'hard-words') {
      headers = ['Mã từ', 'Từ', 'Chủ đề', 'Lượt trả lời', 'Lượt sai', 'Tỷ lệ sai', 'Lượt camera', 'Camera thất bại', 'Tỷ lệ camera thất bại', 'Lý do camera'];
      rows = (await hardWords(1, 5000)).items.map(r => [r.entryId, r.word, r.topicTitle, r.attempts, r.wrong, r.wrongRate,
        r.cameraAttempts, r.cameraFailures, r.cameraFailureRate, r.topCameraReasons.map(reason => `${reason.reason}:${reason.count}`).join('; ')]);
    } else {
      headers = ['Mã học viên', 'Tên hiển thị', 'Chủ đề đã đăng ký', 'Từ đã nhớ'];
      rows = (await learnerRows()).map(r => [r.userId, r.displayName, r.topicsEnrolled, r.wordsRemembered]);
    }
    return '\uFEFF' + [headers, ...rows.slice(0, 5000)].map(row => row.map(learningCsvCell).join(',')).join('\r\n') + '\r\n';
  });
}
