import {env} from '../config/env';
import mongoose, {ClientSession, InferSchemaType, PipelineStage, Types} from 'mongoose';
import {RewardDefinition, RewardEvaluation, RewardGrant, RewardVoucher, avatarKeys} from '../models/Reward.model';
import {WordProgress} from '../models/Learning.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {User, AccountStatus} from '../models/User.model';
import {AuditAction, AuditLog} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {userTransaction} from './user-data.service';
import {learningRewardRetention, learningGoalMetrics, retentionTimezone, rewardStreaks} from './learning-retention.service';
import {createRewardNotification, rewardNotificationValues} from './notification.service';
import {UserNotification} from '../models/Notification.model';
import {ensureRewardIndexes} from './reward-indexes.service';
import {fillRewardMessage, rewardSeedCatalog} from './reward-catalog';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {UserSettings} from '../models/UserSettings.model';
import {learningAnomaly} from './learning-attempt-guards';
import {learningDay, mongoLearningDay} from './learning-day';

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
  return {active: true, archivedAt: null, kind: {$ne: 'EMOJI' as const}, $and: [{$or: [{validFrom: null}, {validFrom: {$lte: now}}]}, {$or: [{validTo: null}, {validTo: {$gte: now}}]}]};
}
export async function rewardAudit(action: AuditAction, resourceId: Types.ObjectId, userId: Types.ObjectId | undefined,
  details: Record<string, unknown>, session?: ClientSession) {
  await AuditLog.create([{action, resourceType: 'RewardDefinition', resourceId, userId, details, success: true}], {session});
}
/**
 * Idempotent catalogue upgrade, safe to run at every startup: inserts missing defaults, refreshes the presentation
 * (name/message/icon/tier/frameStyle) of rows still carrying a generated name, and never touches grants, stock,
 * active flags or rows an admin edited. GOAL definitions are archived: hidden and no longer granted.
 */
export async function seedRewards() {
  // Legacy hidden EMOJI rows may predate messages; backfill so grants never show an empty text.
  await RewardDefinition.updateMany({seedKey: /^EMOJI:\d+$/, message: {$exists: false}}, {$set: {message: '{ten} ơi, chúc mừng! Bạn đã nhận {phan_thuong}.'}});
  await RewardDefinition.updateMany({kind: 'GOAL', archivedAt: null}, {$set: {active: false, archivedAt: new Date()}});
  for (const entry of rewardSeedCatalog()) {
    const {seedKey, legacyName, priorNames = [], avatarIndex, ...fields} = entry;
    await RewardDefinition.updateOne({seedKey}, {$setOnInsert: {...fields, ...(avatarIndex === undefined ? {} : {avatarKey: avatarKeys[avatarIndex]})}}, {upsert: true});
    const present: Record<string, unknown> = {name: fields.name, message: fields.message, tier: fields.tier};
    if (fields.kind === 'BADGE' || fields.kind === 'TITLE') present.icon = fields.icon;
    if (fields.frameStyle) present.frameStyle = fields.frameStyle;
    await RewardDefinition.updateOne({seedKey, editedByAdmin: {$ne: true}, name: {$in: [legacyName, ...priorNames, fields.name]}}, {$set: present});
  }
}
export async function initializeRewards() {
  if (!rewardsEnabled()) return;
  await ensureRewardIndexes();
  // Catalog upgrades can archive GOAL definitions; production needs explicit owner approval.
  if (!env.isProduction || process.env.PRODUCTION_REWARD_SEED === 'true') await seedRewards();
}
type ManualGrant = {actor: Types.ObjectId; reason: string};
function rewardPeriod(definition: InferSchemaType<typeof RewardDefinition.schema>, streak: RewardStreak) {
  return definition.oncePerUser || definition.criteria!.type !== 'STREAK_DAYS' ? 'once' : streak.sourceStart?.toISOString() || streak.startDate;
}
function rewardGrantValues(userId: Types.ObjectId, definitionId: Types.ObjectId, definition: InferSchemaType<typeof RewardDefinition.schema>,
  streak: RewardStreak, now: Date, displayName: string, manual?: ManualGrant, code?: string) {
  const period = rewardPeriod(definition, streak);
  return {_id: new Types.ObjectId(), userId, definitionId, period, grantedAt: now, streakDays: streak.days,
    streakStart: streak.startDate, streakEnd: streak.endDate || streak.startDate,
    sourceStart: streak.sourceStart, sourceEnd: streak.sourceEnd,
    message: fillRewardMessage(definition.message || 'Chúc mừng {ten}! Bạn nhận được {phan_thuong}.', {ten: displayName, ngay: streak.days, phan_thuong: definition.name}), avatarKey: definition.avatarKey,
    name: definition.name, description: definition.description, icon: definition.icon, kind: definition.kind, frameStyle: definition.frameStyle, tier: definition.tier,
    voucherCode: code, reason: manual?.reason, grantedBy: manual?.actor};
}
function grantAuditValues(grant: {userId: Types.ObjectId; definitionId: Types.ObjectId; _id: Types.ObjectId; streakDays: number; grantedBy?: Types.ObjectId | null; reason?: string | null}) {
  return {action: AuditAction.REWARD_GRANT, resourceType: 'RewardDefinition', resourceId: grant.definitionId, userId: grant.grantedBy,
    details: {grantId: String(grant._id), recipientId: String(grant.userId), streakDays: grant.streakDays, reason: grant.reason || 'AUTO'}, success: true};
}

/** External codes can have monetary value. Only server-graded achievements may allocate them automatically. */
async function verifiedVoucherEligible(userId: Types.ObjectId, condition: string, threshold: number,
  streak: RewardStreak, now: Date, session: ClientSession) {
  if (condition !== 'STREAK_DAYS' && condition !== 'WORDS_REMEMBERED') return false;
  const pipeline: PipelineStage[] = [
    {$match: {userId, applied: true, score: 10, entryId: {$ne: null}, createdAt: {$lte: now},
      $or: [{kind: 'PRACTICE', practiceId: /^session:[a-f0-9]{24}$/}, {kind: 'QUIZ_REVIEWED'}]}},
    {$lookup: {from: ReviewQuiz.collection.name, localField: 'quizId', foreignField: '_id', pipeline: [
      {$match: {userId, status: 'COMPLETED', kind: {$in: ['VIDEO_CHOICE', 'VIDEO_RECALL']}}}, {$project: {_id: 1}},
    ], as: 'verifiedQuiz'}},
    // The session: namespace is written only by completePracticeSession, and survives session TTL cleanup.
    {$match: {$or: [{kind: 'PRACTICE'}, {'verifiedQuiz.0': {$exists: true}}]}},
  ];
  if (condition === 'WORDS_REMEMBERED') {
    pipeline.push(
      {$group: {_id: '$entryId'}},
      {$lookup: {from: WordProgress.collection.name, localField: '_id', foreignField: 'entryId', pipeline: [
        {$match: {userId, stage: {$in: ['REMEMBERED', 'REVIEW']}}}, {$limit: 1}, {$project: {_id: 1}},
      ], as: 'remembered'}},
      {$match: {'remembered.0': {$exists: true}}}, {$limit: threshold}, {$count: 'count'},
    );
    const [result] = await LearningEvent.aggregate<{count: number}>(pipeline).session(session).option({maxTimeMS: 1000});
    return (result?.count || 0) >= threshold;
  }
  const evaluation = await RewardEvaluation.findOne({userId}).select('timezone').session(session).maxTimeMS(1000).lean();
  const settings = evaluation?.timezone ? null : await UserSettings.findOne({userId}).select('studyReminder.timezone').session(session).maxTimeMS(1000).lean();
  const timezone = retentionTimezone(evaluation?.timezone || settings?.studyReminder?.timezone);
  pipeline.push(
    {$project: {date: mongoLearningDay('$createdAt', timezone)}},
    {$match: {date: {$gte: streak.startDate, $lte: streak.endDate || streak.startDate}}}, {$group: {_id: '$date'}},
  );
  const days = await LearningEvent.aggregate<{_id: string}>(pipeline).session(session).option({maxTimeMS: 1000});
  return rewardStreaks(days.map(row => ({date: row._id, words: 1, minutes: 0, newWords: 0, reviewed: 0})))
    .some(verified => verified.days >= threshold);
}

export async function grantReward(userId: Types.ObjectId, definitionId: Types.ObjectId, streak: RewardStreak,
  now = new Date(), manual?: ManualGrant, deadline = Date.now() + 8000, condition = 'STREAK_DAYS') {
  if (!rewardsEnabled()) return null;
  if (manual?.actor.equals(userId)) throw new AppError('Không thể tự cấp phần thưởng.', 403, 'REWARD_SELF_ACTION');
  return userTransaction(userId, async session => {
    const owner = await User.findOne({_id: userId, status: AccountStatus.ACTIVE, isGuest: {$ne: true}}).session(session).maxTimeMS(1000);
    if (!owner) throw new AppError('Tài khoản không đủ điều kiện.', 404, 'REWARD_USER_NOT_FOUND');
    const definition = await RewardDefinition.findOne({_id: definitionId, ...rewardValidity(now)}).session(session).maxTimeMS(1000);
    if (!definition || (!manual && (definition.criteria!.type !== condition || streak.days < definition.criteria!.threshold!))) return null;
    const period = rewardPeriod(definition, streak);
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
    if (!manual && definition.kind === 'VOUCHER_CODE' && !await verifiedVoucherEligible(userId, condition, definition.criteria!.threshold!, streak, now, session)) {
      learningAnomaly(userId, 'VOUCHER_REWARD', 'SERVER_VERIFIED_ACTIVITY_REQUIRED');
      return null;
    }
    const stock = await RewardDefinition.updateOne({_id: definitionId,
      $expr: {$or: [{$eq: ['$maxGrants', null]}, {$lt: ['$grantedCount', '$maxGrants']}]}}, {$inc: {grantedCount: 1}}, {session, maxTimeMS: 1000});
    if (!stock.modifiedCount) return null;
    let code: string | undefined;
    if (definition.kind === 'VOUCHER_CODE') {
      const voucher = await RewardVoucher.findOneAndUpdate({definitionId, allocatedTo: null}, {$set: {allocatedTo: userId}}, {returnDocument: 'after', session, maxTimeMS: 1000}).select('+code');
      if (!voucher) throw new AppError('Kho mã đã hết.', 409, 'REWARD_NO_VOUCHER');
      code = voucher.code;
    }
    const [grant] = await RewardGrant.create([rewardGrantValues(userId, definitionId, definition, streak, now, owner.displayName, manual, code)], {session});
    await AuditLog.create([grantAuditValues(grant)], {session});
    await createRewardNotification(userId, grant._id, streak.days, definition.name, now, session, grant.message || '');
    return grant;
  }, deadline);
}

export async function grantManualReward(userId: Types.ObjectId, definitionId: Types.ObjectId,
  actor: Types.ObjectId, reason: string, now = new Date()) {
  if (actor.equals(userId)) throw new AppError('Không thể tự cấp phần thưởng.', 403, 'REWARD_SELF_ACTION');
  const metrics = await learningRewardRetention(userId, now);
  // Empty manual grants keep their legacy UTC period key; no learning day is inferred from zero activity.
  const streak = metrics.rewardStreaks.at(-1) || {days: 0, startDate: learningDay(now, 'UTC')};
  const grant = await grantReward(userId, definitionId, streak, now, {actor, reason});
  if (!grant) throw new AppError('Đã cấp, đã hết hoặc ngoài thời hạn.', 409, 'REWARD_UNAVAILABLE');
  return grant;
}

export async function grantRewardsBulk(rewardIds: Types.ObjectId[], userIds: Types.ObjectId[], actor: Types.ObjectId, reason: string) {
  const emptyResult = () => ({granted: 0, skipped: [] as {userId: string; rewardId: string; reason: string}[],
    failed: [] as {userId: string; rewardId: string; error: string}[]});
  const unavailable = 'Đã cấp, đã hết hoặc ngoài thời hạn.';
  const failureMessage = (error: unknown) => error instanceof AppError ? error.message : 'Chưa cấp được phần thưởng. Vui lòng thử lại.';
  const now = new Date();
  const streaks = new Map<string, RewardStreak>(), metricErrors = new Map<string, string>();
  // Bound history reads independently of the write transaction; never parallelize commands on its session.
  for (let offset = 0; offset < userIds.length; offset += 4) {
    await Promise.all(userIds.slice(offset, offset + 4).map(async userId => {
      if (actor.equals(userId) || !rewardsEnabled()) return;
      try {
        const metrics = await learningRewardRetention(userId, now);
        streaks.set(String(userId), metrics.rewardStreaks.at(-1) || {days: 0, startDate: learningDay(now, 'UTC')});
      } catch (error) {metricErrors.set(String(userId), failureMessage(error));}
    }));
  }
  try {
    return await mongoose.connection.transaction(async session => {
      const result = emptyResult();
      const recipients = {_id: {$in: userIds, $ne: actor}, status: AccountStatus.ACTIVE, isGuest: {$ne: true}};
      // Same dataVersion fence as userTransaction: account reset/deletion and all grant paths conflict here.
      await User.updateMany(recipients, {$inc: {dataVersion: 1}}, {session, maxTimeMS: 1000});
      const owners = new Map((await User.find(recipients).select('_id displayName').session(session).maxTimeMS(1000).lean()).map(owner => [String(owner._id), owner]));
      const definitions = await RewardDefinition.find({_id: {$in: rewardIds}, ...rewardValidity(now)}).session(session).maxTimeMS(1000).lean();
      const byId = new Map(definitions.map(definition => [String(definition._id), definition]));
      const owned = new Set((await RewardGrant.find({userId: {$in: userIds}, definitionId: {$in: rewardIds}})
        .select('userId definitionId').session(session).maxTimeMS(1000).lean()).map(grant => `${grant.userId}:${grant.definitionId}`));
      const vouchers = new Map<string, {_id: Types.ObjectId; code?: string | null}[]>();
      for (const definition of definitions.filter(row => row.kind === 'VOUCHER_CODE')) {
        vouchers.set(String(definition._id), await RewardVoucher.find({definitionId: definition._id, allocatedTo: null})
          .select('+code').sort({_id: 1}).limit(userIds.length).session(session).maxTimeMS(1000).lean());
      }
      const grants: ReturnType<typeof rewardGrantValues>[] = [];
      const increments = new Map<string, number>();
      const voucherWrites: {updateOne: {filter: {_id: Types.ObjectId; allocatedTo: null}; update: {$set: {allocatedTo: Types.ObjectId}}}}[] = [];
      for (const userId of userIds) {
        const owner = owners.get(String(userId)), streak = streaks.get(String(userId));
        for (const rewardId of rewardIds) {
          const pair = {userId: String(userId), rewardId: String(rewardId)}, definition = byId.get(String(rewardId));
          const invalid = actor.equals(userId) ? 'Không thể tự cấp phần thưởng.' : !rewardsEnabled() ? unavailable
            : !owner ? 'Tài khoản không đủ điều kiện.' : metricErrors.get(String(userId));
          if (invalid) {result.failed.push({...pair, error: invalid}); continue;}
          if (owned.has(`${userId}:${rewardId}`)) {result.skipped.push({...pair, reason: 'Học viên đã có phần thưởng này.'}); continue;}
          const count = increments.get(String(rewardId)) || 0;
          if (!definition || (definition.maxGrants != null && definition.grantedCount + count >= definition.maxGrants)) {
            result.failed.push({...pair, error: unavailable}); continue;
          }
          const voucher = vouchers.get(String(rewardId))?.shift();
          if (definition.kind === 'VOUCHER_CODE' && !voucher) {result.failed.push({...pair, error: 'Kho mã đã hết.'}); continue;}
          if (voucher) voucherWrites.push({updateOne: {filter: {_id: voucher._id, allocatedTo: null}, update: {$set: {allocatedTo: userId}}}});
          grants.push(rewardGrantValues(userId, rewardId, definition, streak!, now, owner!.displayName, {actor, reason}, voucher?.code ?? undefined));
          increments.set(String(rewardId), count + 1);
        }
      }
      if (grants.length) {
        const stock = await RewardDefinition.bulkWrite([...increments].map(([definitionId, count]) => ({updateOne: {
          filter: {_id: new Types.ObjectId(definitionId), $expr: {$or: [{$eq: ['$maxGrants', null]}, {$lte: [{$add: ['$grantedCount', count]}, '$maxGrants']}] }},
          update: {$inc: {grantedCount: count}},
        }})), {session});
        if (stock.modifiedCount !== increments.size) throw new AppError('Kho phần thưởng vừa thay đổi. Vui lòng thử lại.', 409, 'REWARD_BUSY');
        if (voucherWrites.length) {
          const allocated = await RewardVoucher.bulkWrite(voucherWrites, {session});
          if (allocated.modifiedCount !== voucherWrites.length) throw new AppError('Kho mã vừa thay đổi. Vui lòng thử lại.', 409, 'REWARD_BUSY');
        }
        await RewardGrant.insertMany(grants, {session});
        await AuditLog.insertMany(grants.map(grantAuditValues), {session});
        const languages = new Map((await UserSettings.find({userId: {$in: grants.map(grant => grant.userId)}})
          .select('userId language').session(session).lean()).map(settings => [String(settings.userId), settings.language]));
        await UserNotification.insertMany(grants.map(grant => rewardNotificationValues(grant.userId, grant._id, grant.streakDays, grant.name, now, grant.message, languages.get(String(grant.userId)))), {session});
      }
      result.granted = grants.length;
      return result;
    }, {maxCommitTimeMS: 1000});
  } catch (error) {
    // No successful count escapes an aborted transaction, including audit/notification persistence errors.
    const result = emptyResult();
    for (const userId of userIds) for (const rewardId of rewardIds) result.failed.push({userId: String(userId), rewardId: String(rewardId), error: failureMessage(error)});
    return result;
  }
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
  if (!rewardsEnabled() || !await User.exists({_id: userId, status: AccountStatus.ACTIVE, isGuest: {$ne: true}}).maxTimeMS(1000)) return;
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
  const goals=definitions.some(d=>d.criteria?.type !== 'STREAK_DAYS') ? await rewardGoalValues(userId,now) : {};
  let offset = 0, work = 0, stopped = false;
  outer: for (const definition of definitions.slice(0, 50)) {
    const condition=definition.criteria!.type || 'STREAK_DAYS';
    const streaks = condition === 'STREAK_DAYS' ? metrics.rewardStreaks.filter(streak => streak.days >= definition.criteria!.threshold!) : (goals[condition] >= definition.criteria!.threshold! ? [{days:goals[condition],startDate:learningDay(now, metrics.timezone)}] : []);
    // A longer self-rated streak may fail voucher verification; keep trying within the work budget.
    const eligible = definition.oncePerUser && definition.kind !== 'VOUCHER_CODE' ? streaks.sort((a, b) => b.days - a.days).slice(0, 1) : streaks;
    for (const streak of eligible) {
      if (offset < metrics.workOffset) {offset++; continue;}
      if (work >= 50 || Date.now() >= deadline) {stopped = true; break outer;}
      try {await grantReward(userId, definition._id, streak, now, undefined, deadline, condition);}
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
  const users = await User.find({status: AccountStatus.ACTIVE, isGuest: {$ne: true}, ...(after ? {_id: {$gt: after}} : {})}).select('_id').sort({_id: 1}).limit(50).maxTimeMS(1000).lean();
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

export async function rewardGoalValues(userId: Types.ObjectId,now:Date):Promise<Record<string,number>> {
  const goalMetrics = await learningGoalMetrics(userId,now);
  const remembered = goalMetrics ? await WordProgress.countDocuments({userId,stage:{$in:['REMEMBERED','REVIEW']}}).maxTimeMS(1000) : 0;
  const topicDone = goalMetrics ? await WordProgress.aggregate([{$match:{userId,stage:{$in:['REMEMBERED','REVIEW']}}},{$group:{_id:'$topicId',entries:{$addToSet:'$entryId'}}},{$lookup:{from:DictionaryEntry.collection.name,let:{topic:'$_id',learned:'$entries'},pipeline:[{$match:{$expr:{$and:[{$eq:['$categoryId','$$topic']},{$eq:['$status','PUBLISHED']}]}}},{$group:{_id:null,total:{$sum:1},missing:{$sum:{$cond:[{$in:['$_id','$$learned']},0,1]}}}}],as:'coverage'}},{$match:{'coverage.0.total':{$gt:0},'coverage.0.missing':0}},{$limit:1}]).option({maxTimeMS:1000}) : [];
  return {DAILY_GOAL:goalMetrics?.dailyGoalCompleted ? 1:0,WEEKLY_GOAL:goalMetrics && goalMetrics.weekly.ratio>=1 ? 1:0,FIRST_LESSON:goalMetrics && await WordProgress.exists({userId,stage:{$in:['REMEMBERED','REVIEW']}}).maxTimeMS(1000) ? 1:0,TOPIC_COMPLETED:topicDone.length ? 1:0,WORDS_REMEMBERED:remembered};
}
