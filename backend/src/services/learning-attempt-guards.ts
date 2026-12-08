import {ClientSession, Types} from 'mongoose';
import {z} from 'zod';
import {AppError} from '../common/errors/AppError';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';

const MIN_DURATION_MS = 250;
const COOLDOWN_MS = 2000;
const DAILY_REWARDED_ATTEMPTS = 200;
const anomalyCounts = new Map<string, {lastWarnAt: number; count: number}>();

export function learningAnomaly(userId: Types.ObjectId, kind: string, reason: string, code?: string) {
  // Keys use the fixed reason vocabulary, never user IDs: bursts across accounts share one warning.
  const key = JSON.stringify([kind, reason, code]);
  const state = anomalyCounts.get(key) || {lastWarnAt: -Infinity, count: 0};
  state.count++;
  anomalyCounts.set(key, state);
  const now = Date.now();
  if (now - state.lastWarnAt < 60000) return;
  state.lastWarnAt = now;
  console.warn({userId: String(userId), kind, reason, ...(code ? {code} : {}), count: state.count});
}

const metricsSchema = z.object({
  score: z.number().finite().min(0).max(1).optional(),
  quality: z.number().finite().min(0).max(1).optional(),
  durationMs: z.number().int().min(MIN_DURATION_MS).max(120000).optional(),
}).strict();

export function assertCameraMetrics(userId: Types.ObjectId, kind: string, metrics: unknown) {
  if (!metricsSchema.safeParse(metrics).success) {
    learningAnomaly(userId, kind, 'INVALID_METRICS');
    throw new AppError('Kết quả camera chưa hợp lệ. Hãy thực hiện ký hiệu ít nhất 0,25 giây rồi thử lại.', 400, 'INVALID_CAMERA_METRICS');
  }
}

/** Call inside userTransaction, after replay detection: its account fence serializes both camera lanes. */
export async function assertCameraAttemptAllowed(userId: Types.ObjectId, entryId: Types.ObjectId, kind: string,
  rewarded: boolean, session: ClientSession, now = new Date()) {
  const since = new Date(+now - COOLDOWN_MS);
  const recentAttempt = await LearningEvent.exists({userId, entryId, kind: 'CAMERA', createdAt: {$gt: since}})
    .session(session).maxTimeMS(1000);
  const recentCapture = await ReviewQuiz.exists({userId, captures: {$elemMatch: {entryId: String(entryId), capturedAt: {$gt: since}}}})
    .session(session).maxTimeMS(1000);
  if (recentAttempt || recentCapture) {
    learningAnomaly(userId, kind, 'WORD_COOLDOWN');
    throw new AppError('Bạn vừa thử từ này. Hãy đợi 2 giây rồi thực hiện lại nhé.', 429, 'CAMERA_COOLDOWN');
  }
  if (!rewarded) return;
  const day = new Date(now); day.setUTCHours(0, 0, 0, 0);
  const attempts = await LearningEvent.countDocuments({userId, kind: 'CAMERA', 'camera.passed': true, createdAt: {$gte: day}})
    .session(session).maxTimeMS(1000);
  // Reserve budget for pending captures too; submitting many drafts cannot bypass the cap.
  const [captures] = await ReviewQuiz.aggregate<{count: number}>([
    {$match: {userId, 'captures.capturedAt': {$gte: day}}}, {$unwind: '$captures'},
    {$project: {count: {$size: {$filter: {input: {$ifNull: ['$captures.rewardedCaptures',
      {$cond: [{$ne: ['$captures.recognizedLabel', '']}, ['$captures.capturedAt'], []]}]},
      as: 'at', cond: {$gte: ['$$at', day]}}}}}},
    {$match: {count: {$gt: 0}}}, {$limit: DAILY_REWARDED_ATTEMPTS}, {$group: {_id: null, count: {$sum: '$count'}}},
  ]).session(session).option({maxTimeMS: 1000});
  if (attempts + (captures?.count || 0) >= DAILY_REWARDED_ATTEMPTS) {
    learningAnomaly(userId, kind, 'DAILY_REWARD_LIMIT');
    throw new AppError('Bạn đã đạt giới hạn ghi nhận camera hôm nay. Hãy nghỉ ngơi và quay lại vào ngày mai nhé.', 429, 'CAMERA_DAILY_LIMIT');
  }
}
