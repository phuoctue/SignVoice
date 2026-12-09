import {Types} from 'mongoose';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {UserSettings} from '../models/UserSettings.model';
import {RewardEvaluation} from '../models/Reward.model';
import {learningDay as retentionDay, learningTimezone as retentionTimezone, shiftLearningDay, mongoLearningDay} from './learning-day';
import type {RewardStreak} from './rewards.service';

const DAY = 86400000;
const shift = (date: string) => shiftLearningDay(date, 1);
/** One bounded page, read-only for previews; evaluator commits its checkpoint only after processing it. */
export async function rewardHistoryPage(userId: Types.ObjectId, now: Date) {
  const state = await RewardEvaluation.findOne({userId}).maxTimeMS(1000).lean();
  const settings = await UserSettings.findOne({userId}).select('studyReminder.timezone').maxTimeMS(1000).lean();
  const timezone = retentionTimezone(state?.timezone || settings?.studyReminder?.timezone);
  const eventFilter = {userId, entryId: {$ne: null}, $or: [{kind: 'SELF_RATED' as const}, {kind: 'PRACTICE' as const, applied: true}]};
  const quizFilter = {userId, status: 'COMPLETED' as const, 'result.source': {$in: ['sign-ai-camera', 'video-choice', 'video-recall']},
    'result.items': {$elemMatch: {entryId: {$type: 'string' as const}, score: {$in: [0, 10]}}}};
  let from = state?.scanFrom;
  if (!from) {
    const [event, quiz] = await Promise.all([
      LearningEvent.findOne({...eventFilter, createdAt: {$lte: now}}).sort({createdAt: 1}).select('createdAt').maxTimeMS(1000).lean(),
      ReviewQuiz.findOne({...quizFilter, completedAt: {$lte: now}}).sort({completedAt: 1}).select('completedAt').maxTimeMS(1000).lean(),
    ]);
    from = new Date(Math.min(event?.createdAt?.getTime() ?? +now, quiz?.completedAt?.getTime() ?? +now));
  }
  const to = new Date(Math.min(+from + 512 * DAY, +now + 1));
  const project = (field: string) => ({date: mongoLearningDay(field, timezone), instant: field});
  const rows = await LearningEvent.aggregate<{_id: string; sourceStart: Date; sourceEnd: Date}>([
    {$match: {...eventFilter, createdAt: {$gte: from, $lt: to}}}, {$project: project('$createdAt')},
    {$unionWith: {coll: ReviewQuiz.collection.name, pipeline: [
      {$match: {...quizFilter, completedAt: {$gte: from, $lt: to}}}, {$project: project('$completedAt')},
    ]}},
    {$group: {_id: '$date', sourceStart: {$min: '$instant'}, sourceEnd: {$max: '$instant'}}}, {$sort: {_id: 1}},
  ]).option({maxTimeMS: 1000});
  const rewardStreaks: RewardStreak[] = [];
  if (state?.scanFrom && state.carry?.startDate) rewardStreaks.push(state.carry as RewardStreak);
  for (const row of rows) {
    const previous = rewardStreaks.at(-1);
    if (previous && (previous.endDate === row._id || shift(previous.endDate!) === row._id)) {
      if (previous.endDate !== row._id) previous.days++;
      previous.endDate = row._id; previous.sourceEnd = row.sourceEnd;
    } else rewardStreaks.push({days: 1, startDate: row._id, endDate: row._id, sourceStart: row.sourceStart, sourceEnd: row.sourceEnd});
  }
  const latest = rewardStreaks.at(-1), today = retentionDay(now, timezone);
  const historyComplete = +to > +now;
  const currentDays = latest && (latest.endDate === today || shift(latest.endDate!) === today) ? latest.days : 0;
  // A retrospective page must not replace the last completed current-streak calculation with zero.
  return {streak: {days: historyComplete ? currentDays : state?.currentStreak || 0},
    rewardStreaks, timezone, historyComplete, nextScanFrom: to, carry: latest, workOffset: state?.workOffset || 0};
}
