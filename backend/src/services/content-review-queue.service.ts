import {createHash} from 'node:crypto';
import {PipelineStage, Types} from 'mongoose';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {ContentReport} from '../models/ContentReport.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {AppError} from '../common/errors/AppError';
import {literalSearch} from '../validation/user-data.validation';
import {realLearnerStages} from './admin-learning.service';
import {editorialMetadataStages} from './editorial-metadata';

type Query = {page?: number; limit?: number; pageSize?: number; cursor?: string; sort?: string;
  category?: string; search?: string; contentSource?: string; needsReview?: string; reviewStatus?: string; rights?: string; source?: string;
  meaningEnStatus?: string; meaningEnSource?: string};
const invalidCursor = () => new AppError('Invalid cursor or changed queue filters.', 400, 'VALIDATION_ERROR');
type Cursor = {v: number; scope: string; id: string; key: number | string};
function readCursor(value: string, scope: string, sort: string): Cursor {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw invalidCursor();
    const row = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Cursor;
    if (row.v !== 1 || row.scope !== scope || !/^[a-f0-9]{24}$/.test(row.id) ||
        (sort === 'priority' ? !Number.isInteger(row.key) || Number(row.key) < 0 || Number(row.key) > 4 :
          typeof row.key !== 'string' || new Date(row.key).toISOString() !== row.key)) throw invalidCursor();
    return row;
  } catch {throw invalidCursor();}
}

export async function contentReviewQueue(query: Query) {
  const {category, search, contentSource, needsReview, reviewStatus, rights, source, meaningEnStatus, meaningEnSource} = query;
  const sort = query.sort ?? 'priority';
  const page = query.page ?? 1, limit = query.pageSize ?? query.limit ?? 20;
  const scope = createHash('sha256').update(JSON.stringify({category, search, contentSource, needsReview, reviewStatus, rights, source, sort, meaningEnStatus, meaningEnSource})).digest('hex');
  const cursor = query.cursor ? readCursor(query.cursor, scope, sort) : undefined;
  if (cursor && page !== 1) throw invalidCursor();
  const filter: Record<string, unknown> = {};
  if (category) filter.categoryId = new Types.ObjectId(category);
  if (meaningEnStatus) filter['meaningEn.status'] = meaningEnStatus;
  if (meaningEnSource) filter['meaningEn.source'] = meaningEnSource;
  if (search) filter.word = {$regex: literalSearch(search), $options: 'i'};
  if (contentSource) filter.contentSource = contentSource === 'UNKNOWN' ? null : contentSource;
  if (needsReview) filter['contentReview.needsReview'] = needsReview === 'true' ? true : {$ne: true};
  const editorialFilter: Record<string, unknown> = {};
  if (reviewStatus) editorialFilter['editorialReview.status'] = reviewStatus;
  if (rights) editorialFilter['mediaRights.state'] = rights;
  if (source) editorialFilter['provenance.originalSource'] = source;
  const itemStages: PipelineStage.FacetPipelineStage[] = [];
  const sortKey = sort === 'priority' ? 'priority' : 'updatedAt';
  if (cursor) {
    const key = sort === 'priority' ? cursor.key : new Date(cursor.key);
    itemStages.push({$match: {$or: [{[sortKey]: {[sort === 'priority' ? '$gt' : '$lt']: key}},
      {[sortKey]: key, _id: {$gt: new Types.ObjectId(cursor.id)}}]}});
  } else itemStages.push({$skip: (page - 1) * limit});
  itemStages.push({$limit: limit + 1}, {$unset: ['_reports', '_hard']});
  const [result] = await DictionaryEntry.aggregate([
    {$match: filter}, ...editorialMetadataStages(), {$match: editorialFilter},
    {$lookup: {from: ContentReport.collection.name, localField: '_id', foreignField: 'entryId', pipeline: [
      {$match: {active: true, status: {$in: ['OPEN', 'IN_REVIEW']}}}, {$project: {_id: 1}}, {$limit: 1},
    ], as: '_reports'}},
    {$lookup: {from: LearningEvent.collection.name, localField: '_id', foreignField: 'entryId', pipeline: [
      {$match: {$or: [{kind: {$in: ['PRACTICE', 'QUIZ_REVIEWED']}, score: 0}, {kind: 'CAMERA', 'camera.outcome': 'FAIL'}]}},
      ...realLearnerStages(), {$project: {_id: 1}}, {$limit: 1},
    ], as: '_hard'}},
    {$set: {priority: {$switch: {branches: [
      {case: {$gt: [{$size: '$_reports'}, 0]}, then: 0},
      {case: {$gt: [{$size: '$_hard'}, 0]}, then: 1},
      {case: {$eq: ['$editorialReview.status', 'UNREVIEWED']}, then: 2},
      {case: {$eq: ['$provenance.originalSource', 'UNKNOWN']}, then: 3},
    ], default: 4}}}},
    {$set: {priorityReason: {$arrayElemAt: [['REPORTED', 'HARD_WORD', 'UNREVIEWED', 'UNKNOWN_SOURCE', 'OTHER'], '$priority']}}},
    {$sort: {[sortKey]: sort === 'priority' ? 1 : -1, _id: 1}},
    {$facet: {items: itemStages, summary: [{$group: {_id: {source: {$ifNull: ['$contentSource', 'UNKNOWN']},
      needsReview: {$eq: ['$contentReview.needsReview', true]}}, count: {$sum: 1}}}]}},
  ]).option({maxTimeMS: 5000});
  const items = result.items;
  const hasMore = items.length > limit;
  if (hasMore) items.pop();
  const last = items[items.length - 1];
  const nextCursor = hasMore ? Buffer.from(JSON.stringify({v: 1, scope, id: String(last._id),
    key: sort === 'priority' ? last.priority : last.updatedAt.toISOString()})).toString('base64url') : null;
  await DictionaryEntry.populate(items, {path: 'categoryId', select: 'name slug'});
  const counts = {byContentSource: {AI_DRAFT: 0, HUMAN: 0, UNKNOWN: 0}, byNeedsReview: {true: 0, false: 0}};
  let total = 0;
  for (const group of result.summary) {
    total += group.count;
    counts.byContentSource[group._id.source as keyof typeof counts.byContentSource] += group.count;
    counts.byNeedsReview[group._id.needsReview ? 'true' : 'false'] += group.count;
  }
  return {items, nextCursor, pagination: {page, limit, total, pages: Math.ceil(total / limit)}, counts};
}
