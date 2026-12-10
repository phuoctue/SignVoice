import {PipelineStage, Types} from 'mongoose';
import {LearningEvent} from '../models/LearningEvent.model';
import {WordProgress} from '../models/Learning.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {Category} from '../models/Category.model';
import {regexLiteral, PAGE_SIZE} from './learning.service';
import {AppError} from '../common/errors/AppError';
import {decodeHistoryCursor, encodeHistoryCursor, historyBefore, historyPage, LEARNING_READ_OPTIONS} from './learning-query';

type HistoryRow = {_id: Types.ObjectId; createdAt: Date; [key: string]: unknown};
const order = {createdAt: -1, _id: -1} as const;
/** Older data is a labeled last-state snapshot, never a fabricated series of past events. */
export async function learningHistory(userId: Types.ObjectId, page: number, search = '', entryId?: Types.ObjectId, pageSize = PAGE_SIZE, cursor?: string) {
  const {skip, limit} = historyPage(page, pageSize);
  const position = decodeHistoryCursor(cursor);
  if (cursor !== undefined && page !== 1) throw new AppError('Con trỏ yêu cầu trang đầu.', 400, 'INVALID_LEARNING_INPUT');
  const owner = {userId, ...(entryId ? {entryId} : {})};
  const searchMatch = search ? {$or: [
    {word: {$regex: regexLiteral(search), $options: 'i'}}, {topicName: {$regex: regexLiteral(search), $options: 'i'}},
  ]} : {};
  const before = historyBefore(position);
  const legacy = (details: boolean, seek = false): PipelineStage.FacetPipelineStage[] => [
    {$match: owner},
    {$set: {createdAt: {$ifNull: ['$reviewedAt', '$updatedAt']}}},
    ...(seek ? [{$match: before}] : []),
    {$lookup: {from: LearningEvent.collection.name, let: {entry: '$entryId'}, pipeline: [
      {$match: {userId, $expr: {$eq: ['$entryId', '$$entry']}}}, {$limit: 1}, {$project: {_id: 1}},
    ], as: 'events'}},
    {$match: {events: {$size: 0}}},
    ...(details || search ? [
      {$lookup: {from: DictionaryEntry.collection.name, localField: 'entryId', foreignField: '_id', as: 'entry'}},
      {$lookup: {from: Category.collection.name, localField: 'topicId', foreignField: '_id', as: 'topic'}},
      {$project: {_id: 1, entryId: 1, topicId: 1, stage: 1, createdAt: 1,
        kind: {$literal: 'RECORDED_PROGRESS'}, applied: {$literal: true},
        word: {$ifNull: [{$first: '$entry.word'}, 'Từ đã được gỡ']},
        topicName: {$ifNull: [{$first: '$topic.name'}, 'Chủ đề đã được gỡ']}}},
      {$match: searchMatch},
    ] : []),
  ];
  // Limit each sorted branch before merging. Cursor pages sort at most 2*(limit+1) candidates.
  const candidates = skip + limit + 1;
  const [rows, eventCount, legacyCount] = await Promise.all([
    LearningEvent.aggregate<HistoryRow>([
      {$match: {$and: [owner, searchMatch, before, {kind: {$ne: 'SENTENCE_REVIEWED'}}]}}, {$sort: order}, {$limit: candidates},
      {$project: {userId: 0, __v: 0, 'camera.fingerprint': 0}},
      {$unionWith: {coll: WordProgress.collection.name, pipeline: [
        ...legacy(true, true), {$sort: order}, {$limit: candidates},
      ]}},
      {$sort: order}, {$skip: skip}, {$limit: limit + 1},
    ]).option(LEARNING_READ_OPTIONS),
    LearningEvent.countDocuments({$and: [owner, searchMatch, {kind: {$ne: 'SENTENCE_REVIEWED'}}]}).maxTimeMS(LEARNING_READ_OPTIONS.maxTimeMS),
    WordProgress.aggregate<{total: number}>([...legacy(false), {$count: 'total'}]).option(LEARNING_READ_OPTIONS),
  ]);
  const total = eventCount + (legacyCount[0]?.total || 0), items = rows.slice(0, limit);
  return {items, pagination: {page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize))},
    nextCursor: rows.length > limit ? encodeHistoryCursor(items[items.length - 1]) : null};
}
