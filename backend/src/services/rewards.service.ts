import {ClientSession, Types} from 'mongoose';
import {RewardDefinition, RewardEvaluation, RewardGrant, RewardVoucher} from '../models/Reward.model';
import {User} from '../models/User.model';
import {AuditAction, AuditLog} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {userTransaction} from './user-data.service';
import {learningRewardRetention} from './learning-retention.service';
import {createRewardNotification} from './notification.service';

export const rewardsEnabled = () => process.env.STREAK_REWARDS_ENABLED !== 'false';
export type RewardStreak = {days: number; startDate: string; endDate?: string};
export type RewardMetrics = {streak: {days: number}; rewardStreaks: RewardStreak[]};
export function rewardValidity(now: Date) {
  return {active: true, $and: [{$or: [{validFrom: null}, {validFrom: {$lte: now}}]}, {$or: [{validTo: null}, {validTo: {$gte: now}}]}]};
}
export async function rewardAudit(action: AuditAction, resourceId: Types.ObjectId, userId: Types.ObjectId | undefined,
  details: Record<string, unknown>, session?: ClientSession) {
  await AuditLog.create([{action, resourceType: 'RewardDefinition', resourceId, userId, details, success: true}], {session});
}
export async function seedRewards() {
  for (const [threshold, label] of [[7, 'Tuần 1'], [14, 'Tuần 2'], [21, 'Tuần 3'], [30, 'Tháng 1']] as const) {
    for (const kind of ['BADGE', 'TITLE'] as const) {
      await RewardDefinition.updateOne({seedKey: `${kind}:${threshold}`}, {$setOnInsert: {
        name: kind === 'BADGE' ? `Huy hiệu ${label}` : `Danh hiệu ${label}`, kind,
        description: `Học liên tục ${threshold} ngày`, icon: kind === 'BADGE' ? '🏅' : '🌟',
        criteria: {type: 'STREAK_DAYS', threshold},
      }}, {upsert: true});
    }
  }
}
export async function initializeRewards() {
  if (!rewardsEnabled()) return;
  // Provision only additive indexes; unique indexes must exist before enabling evaluation.
  for (const model of [RewardDefinition, RewardGrant, RewardVoucher, RewardEvaluation]) await model.createIndexes();
  await seedRewards();
}
export async function grantReward(userId: Types.ObjectId, definitionId: Types.ObjectId, streak: RewardStreak,
  now = new Date(), manual?: {actor: Types.ObjectId; reason: string}) {
  if (!rewardsEnabled()) return null;
  return userTransaction(userId, async session => {
    const owner = await User.findOne({_id: userId, status: 'ACTIVE', isGuest: {$ne: true}}).session(session);
    if (!owner) throw new AppError('Tài khoản không đủ điều kiện.', 404, 'REWARD_USER_NOT_FOUND');
    const definition = await RewardDefinition.findOne({_id: definitionId, ...rewardValidity(now)}).session(session);
    if (!definition || (!manual && streak.days < definition.criteria!.threshold!)) return null;
    const period = definition.oncePerUser ? 'once' : streak.startDate;
    const key = {userId, definitionId, period};
    if (await RewardGrant.exists(key).session(session)) return null;
    // Backfills or timezone edits can move the start date of an already rewarded streak.
    if (!definition.oncePerUser && await RewardGrant.exists({userId, definitionId,
      streakStart: {$lte: streak.endDate || streak.startDate}, streakEnd: {$gte: streak.startDate}}).session(session)) return null;
    const stock = await RewardDefinition.updateOne({_id: definitionId,
      $expr: {$or: [{$eq: ['$maxGrants', null]}, {$lt: ['$grantedCount', '$maxGrants']}]}}, {$inc: {grantedCount: 1}}, {session});
    if (!stock.modifiedCount) return null;
    let code: string | undefined;
    if (definition.kind === 'VOUCHER_CODE') {
      const voucher = await RewardVoucher.findOneAndUpdate({definitionId, allocatedTo: null}, {$set: {allocatedTo: userId}}, {new: true, session}).select('+code');
      if (!voucher) throw new AppError('Kho mã đã hết.', 409, 'REWARD_NO_VOUCHER');
      code = voucher.code;
    }
    const [grant] = await RewardGrant.create([{...key, grantedAt: now, streakDays: streak.days,
      streakStart: streak.startDate, streakEnd: streak.endDate || streak.startDate,
      name: definition.name, description: definition.description, icon: definition.icon, kind: definition.kind,
      voucherCode: code, reason: manual?.reason}], {session});
    await rewardAudit(AuditAction.REWARD_GRANT, definitionId, manual?.actor, {grantId: String(grant._id), recipientId: String(userId), streakDays: streak.days, reason: manual?.reason || 'AUTO'}, session);
    await createRewardNotification(userId, grant._id, streak.days, definition.name, now, session);
    return grant;
  });
}
export async function evaluateRewards(userId: Types.ObjectId, now = new Date(), supplied?: RewardMetrics) {
  if (!rewardsEnabled() || !await User.exists({_id: userId, status: 'ACTIVE', isGuest: {$ne: true}})) return;
  const definitions = await RewardDefinition.find(rewardValidity(now)).sort({'criteria.threshold': 1}).lean();
  if (!definitions.length) return;
  const metrics = supplied || await learningRewardRetention(userId, now);
  const existing = new Set((await RewardGrant.find({userId}).select('definitionId period').lean()).map(grant => `${grant.definitionId}:${grant.period}`));
  for (const definition of definitions) {
    const streaks = metrics.rewardStreaks.filter(streak => streak.days >= definition.criteria!.threshold!);
    const eligible = definition.oncePerUser ? streaks.sort((a, b) => b.days - a.days).slice(0, 1) : streaks;
    for (const streak of eligible) {
      if (existing.has(`${definition._id}:${definition.oncePerUser ? 'once' : streak.startDate}`)) continue;
      try {await grantReward(userId, definition._id, streak, now);}
      catch (error) {if (!(error instanceof AppError && error.code === 'REWARD_NO_VOUCHER')) throw error;}
    }
  }
  await RewardEvaluation.updateOne({userId}, {$set: {currentStreak: metrics.streak.days, evaluatedAt: now}}, {upsert: true});
}
/** Bounded cursor batch; multiple instances are safe through grant transactions and unique keys. */
export async function runRewardsBatch(now = new Date(), after?: Types.ObjectId) {
  if (!rewardsEnabled()) return undefined;
  const users = await User.find({status: 'ACTIVE', isGuest: {$ne: true}, ...(after ? {_id: {$gt: after}} : {})}).select('_id').sort({_id: 1}).limit(50).lean();
  for (const user of users) await evaluateRewards(user._id, now);
  return users.length === 50 ? users[users.length - 1]._id : undefined;
}
export function startRewardsJob() {
  let running = false, cursor: Types.ObjectId | undefined, nextRun = 0;
  const tick = async () => {
    if (running || Date.now() < nextRun || !rewardsEnabled()) return;
    running = true;
    try {cursor = await runRewardsBatch(new Date(), cursor); if (!cursor) nextRun = Date.now() + 86400000;}
    catch {console.warn('Rewards batch deferred.');}
    finally {running = false;}
  };
  const timer = setInterval(() => {void tick();}, 60000); timer.unref(); void tick();
  return () => clearInterval(timer);
}
