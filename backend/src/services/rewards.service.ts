import {ClientSession, Types} from 'mongoose';
import {RewardDefinition, RewardEvaluation, RewardGrant, RewardVoucher} from '../models/Reward.model';
import {User} from '../models/User.model';
import {AuditAction, AuditLog} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {userTransaction} from './user-data.service';
import {learningRewardRetention} from './learning-retention.service';
import {createRewardNotification} from './notification.service';
import {ensureRewardIndexes} from './reward-indexes.service';

export const rewardsEnabled = () => process.env.STREAK_REWARDS_ENABLED !== 'false';
export type RewardStreak = {days: number; startDate: string; endDate?: string; sourceStart?: Date; sourceEnd?: Date};
export type RewardMetrics = {streak: {days: number}; rewardStreaks: RewardStreak[]};
export function rewardedStreak(streak: RewardStreak, oncePerUser: boolean) {
  const alternatives: Record<string, unknown>[] = [{period: oncePerUser ? 'once' : streak.sourceStart?.toISOString() || streak.startDate}];
  if (!oncePerUser) {
    alternatives.push({streakStart: {$lte: streak.endDate || streak.startDate}, streakEnd: {$gte: streak.startDate}});
    if (streak.sourceStart) {
      alternatives.push({sourceStart: {$lte: streak.sourceEnd || streak.sourceStart}, sourceEnd: {$gte: streak.sourceStart}});
      // Legacy grants lost their calendar. Cover all legal UTC offsets, but never activity earned after the grant.
      const earliest = new Date(+streak.sourceStart - 12 * 3600000).toISOString().slice(0, 10);
      const latest = new Date(+(streak.sourceEnd || streak.sourceStart) + 14 * 3600000).toISOString().slice(0, 10);
      alternatives.push({$or: [{sourceStart: {$exists: false}, period: /^\d{4}-\d{2}-\d{2}$/}, {legacyPeriod: /^\d{4}-\d{2}-\d{2}$/}],
        streakStart: {$lte: latest}, streakEnd: {$gte: earliest}, grantedAt: {$gte: streak.sourceStart}});
    }
  }
  return {$or: alternatives};
}
export function rewardValidity(now: Date) {
  return {active: true, $and: [{$or: [{validFrom: null}, {validFrom: {$lte: now}}]}, {$or: [{validTo: null}, {validTo: {$gte: now}}]}]};
}
export async function rewardAudit(action: AuditAction, resourceId: Types.ObjectId, userId: Types.ObjectId | undefined,
  details: Record<string, unknown>, session?: ClientSession) {
  await AuditLog.create([{action, resourceType: 'RewardDefinition', resourceId, userId, details, success: true}], {session});
}
export const rewardCatalog = [
  [3, 'Mầm xanh', '🌱', 'bronze'], [7, 'Tuần 1', '🔥', 'bronze'],
  [14, 'Tuần 2', '⭐', 'silver'], [21, 'Tuần 3', '🌟', 'silver'],
  [30, 'Tháng 1', '🏆', 'gold'], [45, 'Bền bỉ', '💪', 'gold'],
  [60, 'Tỏa sáng', '✨', 'emerald'], [100, 'Trăm ngày', '💯', 'sapphire'],
  [150, 'Kiên định', '💎', 'sapphire'], [200, 'Tiên phong', '🚀', 'ruby'],
  [250, 'Rực rỡ', '🌈', 'rainbow'], [300, 'Đỉnh cao', '👑', 'rainbow'],
  [365, 'Huyền thoại một năm', '🦋', 'legend'],
] as const;
export async function seedRewards() {
  for (const [threshold, label, icon, frameStyle] of rewardCatalog) {
    for (const kind of ['BADGE', 'TITLE', 'AVATAR_FRAME', 'EMOJI'] as const) {
      await RewardDefinition.updateOne({seedKey: `${kind}:${threshold}`}, {$setOnInsert: {
        name: `${({BADGE: 'Huy hiệu', TITLE: 'Danh hiệu', AVATAR_FRAME: 'Khung', EMOJI: 'Emoji'})[kind]} ${label}`, kind,
        description: `Học liên tục ${threshold} ngày`, icon,
        ...(kind === 'AVATAR_FRAME' ? {frameStyle} : {}), criteria: {type: 'STREAK_DAYS', threshold},
      }}, {upsert: true});
    }
  }
}
export async function initializeRewards() {
  if (!rewardsEnabled()) return;
  await ensureRewardIndexes();
  await seedRewards();
}
export async function grantReward(userId: Types.ObjectId, definitionId: Types.ObjectId, streak: RewardStreak,
  now = new Date(), manual?: {actor: Types.ObjectId; reason: string}, deadline = Date.now() + 8000) {
  if (!rewardsEnabled()) return null;
  if (manual?.actor.equals(userId)) throw new AppError('Không thể tự cấp phần thưởng.', 403, 'REWARD_SELF_ACTION');
  return userTransaction(userId, async session => {
    const owner = await User.findOne({_id: userId, status: 'ACTIVE', isGuest: {$ne: true}}).session(session).maxTimeMS(1000);
    if (!owner) throw new AppError('Tài khoản không đủ điều kiện.', 404, 'REWARD_USER_NOT_FOUND');
    const definition = await RewardDefinition.findOne({_id: definitionId, ...rewardValidity(now)}).session(session).maxTimeMS(1000);
    if (!definition || (!manual && streak.days < definition.criteria!.threshold!)) return null;
    const period = definition.oncePerUser ? 'once' : streak.sourceStart?.toISOString() || streak.startDate;
    const key = {userId, definitionId, period};
    if (await RewardGrant.exists(key).session(session).maxTimeMS(1000)) return null;
    const existing = await RewardGrant.findOne({userId, definitionId, ...rewardedStreak(streak, definition.oncePerUser)})
      .session(session).maxTimeMS(1000).lean();
    if (existing) {
      if (!definition.oncePerUser && !existing.sourceStart && streak.sourceStart) {
        await RewardGrant.updateOne({_id: existing._id}, {$set: {period, legacyPeriod: existing.period, sourceStart: streak.sourceStart,
          sourceEnd: streak.sourceEnd || streak.sourceStart}}, {session, maxTimeMS: 1000});
      }
      return null;
    }
    const stock = await RewardDefinition.updateOne({_id: definitionId,
      $expr: {$or: [{$eq: ['$maxGrants', null]}, {$lt: ['$grantedCount', '$maxGrants']}]}}, {$inc: {grantedCount: 1}}, {session, maxTimeMS: 1000});
    if (!stock.modifiedCount) return null;
    let code: string | undefined;
    if (definition.kind === 'VOUCHER_CODE') {
      const voucher = await RewardVoucher.findOneAndUpdate({definitionId, allocatedTo: null}, {$set: {allocatedTo: userId}}, {new: true, session, maxTimeMS: 1000}).select('+code');
      if (!voucher) throw new AppError('Kho mã đã hết.', 409, 'REWARD_NO_VOUCHER');
      code = voucher.code;
    }
    const [grant] = await RewardGrant.create([{...key, grantedAt: now, streakDays: streak.days,
      streakStart: streak.startDate, streakEnd: streak.endDate || streak.startDate,
      sourceStart: streak.sourceStart, sourceEnd: streak.sourceEnd,
      name: definition.name, description: definition.description, icon: definition.icon, kind: definition.kind, frameStyle: definition.frameStyle,
      voucherCode: code, reason: manual?.reason}], {session});
    await rewardAudit(AuditAction.REWARD_GRANT, definitionId, manual?.actor, {grantId: String(grant._id), recipientId: String(userId), streakDays: streak.days, reason: manual?.reason || 'AUTO'}, session);
    await createRewardNotification(userId, grant._id, streak.days, definition.name, now, session);
    return grant;
  }, deadline);
}
const inFlight = new Map<string, Promise<RewardMetrics | undefined>>();
export function evaluateRewards(userId: Types.ObjectId, now = new Date()) {
  const key = String(userId), running = inFlight.get(key);
  if (running) return running;
  if (inFlight.size >= 128) return Promise.reject(new AppError('Phần thưởng đang bận, vui lòng thử lại.', 503, 'REWARD_BUSY'));
  const pending = evaluateOwner(userId, now).finally(() => {inFlight.delete(key);});
  inFlight.set(key, pending); return pending;
}
async function evaluateOwner(userId: Types.ObjectId, now: Date): Promise<RewardMetrics | undefined> {
  const deadline = Date.now() + 8000;
  if (!rewardsEnabled() || !await User.exists({_id: userId, status: 'ACTIVE', isGuest: {$ne: true}}).maxTimeMS(1000)) return;
  if (!await RewardDefinition.exists(rewardValidity(now)).maxTimeMS(1000)) return;
  const metrics = await learningRewardRetention(userId, now);
  // Pin the first reward calendar before granting, under the same reset/deletion fence.
  await userTransaction(userId, async session => {
    await RewardEvaluation.updateOne({userId}, {$setOnInsert: {timezone: metrics.timezone, evaluatedAt: now}}, {upsert: true, session});
    await RewardEvaluation.updateOne({userId, timezone: {$exists: false}}, {$set: {timezone: metrics.timezone}}, {session});
  }, deadline);
  const state = await RewardEvaluation.findOne({userId}).maxTimeMS(1000).lean();
  const definitions = await RewardDefinition.find({...rewardValidity(now), ...(state?.definitionAfter ? {_id: {$gt: state.definitionAfter}} : {})})
    .sort({_id: 1}).limit(51).maxTimeMS(1000).lean();
  let offset = 0, work = 0, stopped = false;
  outer: for (const definition of definitions.slice(0, 50)) {
    const streaks = metrics.rewardStreaks.filter(streak => streak.days >= definition.criteria!.threshold!);
    const eligible = definition.oncePerUser ? streaks.sort((a, b) => b.days - a.days).slice(0, 1) : streaks;
    for (const streak of eligible) {
      if (offset < metrics.workOffset) {offset++; continue;}
      if (work >= 50 || Date.now() >= deadline) {stopped = true; break outer;}
      try {await grantReward(userId, definition._id, streak, now, undefined, deadline);}
      catch (error) {if (!(error instanceof AppError && error.code === 'REWARD_NO_VOUCHER')) throw error;}
      offset++; work++;
    }
  }
  const moreDefinitions = definitions.length > 50;
  await userTransaction(userId, async session => {
    const checkpoint = stopped ? {workOffset: offset} : moreDefinitions ? {workOffset: 0, definitionAfter: definitions[49]._id} : {
      workOffset: 0, definitionAfter: null, scanFrom: metrics.historyComplete ? null : metrics.nextScanFrom,
      carry: metrics.historyComplete ? null : metrics.carry,
    };
    await RewardEvaluation.updateOne({userId}, {$set: {...checkpoint, currentStreak: metrics.streak.days, evaluatedAt: now}}, {session});
  }, Date.now() + 1000);
  return metrics;
}
/** Bounded cursor batch; multiple instances are safe through grant transactions and unique keys. */
export async function runRewardsBatch(now = new Date(), after?: Types.ObjectId) {
  if (!rewardsEnabled()) return undefined;
  const deadline = Date.now() + 45000;
  const users = await User.find({status: 'ACTIVE', isGuest: {$ne: true}, ...(after ? {_id: {$gt: after}} : {})}).select('_id').sort({_id: 1}).limit(50).maxTimeMS(1000).lean();
  let processed = 0;
  for (const user of users) {
    if (Date.now() >= deadline) break;
    try {await evaluateRewards(user._id, now);} catch {console.warn('Rewards owner evaluation deferred.');}
    processed++;
  }
  return processed && (processed < users.length || users.length === 50) ? users[processed - 1]._id : undefined;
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
