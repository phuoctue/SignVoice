import {Types} from 'mongoose';
import {SentenceExercise, SentenceProgress} from '../models/SentenceProgress.model';
import {SentenceUnit} from '../models/SentenceUnit.model';
import {Category, DictionaryEntry} from '../models';
import {sentencePublicationFilter} from './sentence-publication.service';

/** Recent server-graded receipts only; this is not a persistent mistake history. */
export async function sentenceMistakes(userId: Types.ObjectId, page = 1, pageSize = 20, now = new Date()) {
  const [result] = await SentenceExercise.aggregate([
    {$match: {userId, answeredAt: {$gte: new Date(+now - 7 * 86400000), $lte: now}, purgeAt: {$gt: now},
      correct: {$in: [true, false]}, type: {$in: ['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS']}}},
    {$sort: {answeredAt: -1, _id: -1}},
    {$group: {_id: {unitId: '$unitId', version: '$contentVersion', type: '$type'}, attempts: {$sum: 1},
      misses: {$sum: {$cond: ['$correct', 0, 1]}}, latestCorrect: {$first: '$correct'}, lastReviewedAt: {$first: '$answeredAt'},
      lastWrongAt: {$max: {$cond: ['$correct', null, '$answeredAt']}}}},
    {$match: {misses: {$gt: 0}}},
    {$group: {_id: {unitId: '$_id.unitId', version: '$_id.version'}, attempts: {$sum: '$attempts'}, misses: {$sum: '$misses'},
      exerciseTypes: {$addToSet: '$_id.type'},
      unresolvedTypes: {$sum: {$cond: ['$latestCorrect', 0, 1]}}, lastReviewedAt: {$max: '$lastReviewedAt'}, lastWrongAt: {$max: '$lastWrongAt'}}},
    {$lookup: {from: SentenceUnit.collection.name, localField: '_id.unitId', foreignField: '_id', as: 'unit'}},
    {$unwind: {path: '$unit', preserveNullAndEmptyArrays: true}},
    {$lookup: {from: SentenceUnit.collection.name, let: {id: '$_id.unitId'}, pipeline: [
      {$match: {...sentencePublicationFilter, $expr: {$eq: ['$_id', '$$id']}}}, {$project: {_id: 1}},
    ], as: 'published'}},
    {$lookup: {from: Category.collection.name, localField: 'unit.topicId', foreignField: '_id', as: 'topic'}},
    {$lookup: {from: DictionaryEntry.collection.name, let: {ids: {$ifNull: ['$unit.constituentEntryIds', []]}, topic: '$unit.topicId'}, pipeline: [
      {$match: {status: 'PUBLISHED', $expr: {$and: [{$in: ['$_id', '$$ids']}, {$eq: ['$categoryId', '$$topic']}]}}}, {$project: {_id: 1}},
    ], as: 'words'}},
    {$lookup: {from: SentenceProgress.collection.name, let: {unitId: '$_id.unitId', version: '$_id.version'}, pipeline: [
      {$match: {userId, $expr: {$and: [{$eq: ['$unitId', '$$unitId']}, {$eq: ['$contentVersion', '$$version']}]}}}, {$limit: 1},
      {$project: {_id: 1}},
    ], as: 'progress'}},
    {$set: {unavailableReason: {$switch: {branches: [
      {case: {$ne: ['$unit.contentVersion', '$_id.version']}, then: 'VERSION_CHANGED'},
      {case: {$or: [{$eq: [{$size: '$published'}, 0]}, {$ne: [{$arrayElemAt: ['$topic.status', 0]}, 'ACTIVE']},
        {$eq: [{$size: '$words'}, 0]}, {$ne: [{$size: '$words'}, {$size: {$ifNull: ['$unit.constituentEntryIds', []]}}]}]}, then: 'CONTENT_UNAVAILABLE'},
      {case: {$eq: [{$size: '$progress'}, 0]}, then: 'PROGRESS_RESET'},
    ], default: null}}}},
    {$project: {_id: 0, unitId: {$toString: '$_id.unitId'}, contentVersion: '$_id.version',
      topicId: {$ifNull: [{$toString: '$unit.topicId'}, null]},
      title: {$cond: [{$eq: ['$unavailableReason', null]}, '$unit.vietnameseMeaning', 'Câu không còn khả dụng']},
      topicName: {$cond: [{$eq: ['$unavailableReason', null]}, {$arrayElemAt: ['$topic.name', 0]}, 'Chủ đề không còn khả dụng']},
      exerciseTypes: {$filter: {input: ['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS'], as: 'type', cond: {$in: ['$$type', '$exerciseTypes']}}},
      available: {$eq: ['$unavailableReason', null]}, unavailableReason: 1, resolved: {$eq: ['$unresolvedTypes', 0]},
      attempts: 1, misses: 1, lastWrongAt: 1, lastReviewedAt: 1}},
    {$sort: {available: -1, resolved: 1, lastReviewedAt: -1, unitId: 1, contentVersion: -1}},
    {$facet: {items: [{$skip: (page - 1) * pageSize}, {$limit: pageSize}], counts: [{$group: {_id: null,
      total: {$sum: {$cond: ['$available', 1, 0]}}, unavailable: {$sum: {$cond: ['$available', 0, 1]}},
      resolved: {$sum: {$cond: [{$and: ['$available', '$resolved']}, 1, 0]}},
      unresolved: {$sum: {$cond: [{$and: ['$available', {$not: ['$resolved']}]}, 1, 0]}}}}]}},
  ]).option({maxTimeMS: 1500});
  const {_id: ignored, ...counts} = result?.counts[0] ?? {total: 0, resolved: 0, unresolved: 0, unavailable: 0};
  void ignored;
  const total = counts.total + counts.unavailable;
  return {items: result?.items ?? [], windowDays: 7, counts,
    pagination: {page, pageSize, total, totalPages: Math.ceil(total / pageSize)}};
}
