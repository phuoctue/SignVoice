import {PipelineStage, Types} from 'mongoose';
import {LearningEvent} from '../models/LearningEvent.model';
import {mongoLearningDay} from './learning-day';

/** Durable REVIEW activity; word-shaped ids are never used for sentence metrics. */
export function sentenceActivityStages(userId: Types.ObjectId, start: Date, now: Date, timeZone: string) {
  return [
    {$match: {userId, kind: 'SENTENCE_REVIEWED', unitId: {$type: 'objectId'}, createdAt: {$gte: start, $lte: now}}},
    {$project: {date: mongoLearningDay('$createdAt', timeZone), sentence: {$toString: '$unitId'},
      minute: {$dateToString: {date: '$createdAt', format: '%Y-%m-%dT%H:%M', timezone: 'UTC'}}}},
  ] satisfies PipelineStage[];
}
export function sentenceActivityUnion(userId: Types.ObjectId, start: Date, now: Date, timeZone: string): PipelineStage.UnionWith {
  return {$unionWith: {coll: LearningEvent.collection.name, pipeline: sentenceActivityStages(userId, start, now, timeZone)}};
}
