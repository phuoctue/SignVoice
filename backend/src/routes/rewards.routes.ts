import {Router, Request, Response, NextFunction} from 'express';
import {rateLimit} from 'express-rate-limit';
import {createHash} from 'node:crypto';
import {Types} from 'mongoose';
import {z} from 'zod';
import {requireAuth, requireManagement, requirePermission, requirePermanentAccount} from '../common/middlewares/auth.middleware';
import {AppError} from '../common/errors/AppError';
import {RewardDefinition, RewardEvaluation, RewardGrant, RewardVoucher, rewardKinds, creatableRewardKinds, rewardTierKeys, frameStyles, conditionKeys, avatarKeys} from '../models/Reward.model';
import {AuditAction, AuditLog} from '../models/AuditLog.model';
import {UserSettings} from '../models/UserSettings.model';
import {literalSearch} from '../validation/user-data.validation';
import {User, UserRole, AccountStatus} from '../models/User.model';
import {UserNotification} from '../models/Notification.model';
import {userTransaction} from '../services/user-data.service';
import {evaluateRewards, grantManualReward, grantRewardsBulk, rewardAudit, rewardGoalValues, rewardedStreak, rewardsEnabled, rewardValidity} from '../services/rewards.service';
import {learningRewardRetention} from '../services/learning-retention.service';
import {fillRewardMessage, tierFor} from '../services/reward-catalog';

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('Kiểm tra lại dữ liệu phần thưởng.', 400, 'INVALID_REWARD_INPUT');
  return result.data;
}
const id = z.string().regex(/^[a-f\d]{24}$/i);
const objectId = (value: unknown) => new Types.ObjectId(parse(id, value));
const empty = z.object({}).strict();
const reason = z.string().trim().min(3).max(500);
const instant = z.iso.datetime({offset: true}).transform(value => new Date(value)).nullable().default(null);
const definitionSchema = z.object({name: z.string().trim().min(1).max(100), description: z.string().trim().max(500).default(''),
  message: z.string().trim().max(160).default(''), avatarKey: z.string().refine(v=>avatarKeys.includes(v)).optional(),
  icon: z.string().trim().max(100).default('🏅'), kind: z.enum(creatableRewardKinds), frameStyle: z.enum(frameStyles).optional(), tier: z.enum(rewardTierKeys).optional(),
  criteria: z.object({type: z.enum(conditionKeys), threshold: z.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).strict(),
  active: z.boolean().default(true), validFrom: instant, validTo: instant,
  maxGrants: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().default(null), oncePerUser: z.boolean().default(true),
}).strict().refine(value => value.kind !== 'EMOJI').refine(value=>value.kind !== 'AVATAR_PICTURE' || !!value.avatarKey).refine(value=>value.criteria.type === 'STREAK_DAYS' || value.oncePerUser).refine(value => value.kind !== 'AVATAR_FRAME' || !!value.frameStyle).refine(value => !value.validFrom || !value.validTo || value.validFrom <= value.validTo);
const limit = (max: number) => rateLimit({windowMs: 60000, limit: max, keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false});
function setup(router: Router) {
  router.use(requireAuth, requirePermanentAccount, (_req, res, next) => {res.setHeader('Cache-Control', 'no-store'); next();});
}
/**
 * Presentation of earned rewards: system catalogue rows (seedKey) show their current name/icon/frame/message so a
 * catalogue upgrade also reaches grants snapshotted earlier; admin-created rows keep the grant snapshot. Always adds tier.
 */
async function presentGrants<T extends {definitionId?: Types.ObjectId; name: string; icon?: string | null; frameStyle?: string | null; message?: string | null; streakDays?: number; tier?: string | null; seenAt?: Date | null}>(grants: T[], displayName?: string) {
  const ids = [...new Set(grants.map(grant => String(grant.definitionId)))].filter(value => /^[a-f\d]{24}$/i.test(value));
  const definitions = new Map((ids.length ? await RewardDefinition.find({_id: {$in: ids}}).select('seedKey name icon frameStyle message tier criteria').maxTimeMS(1000).lean() : []).map(item => [String(item._id), item]));
  return grants.map(grant => {
    const definition = definitions.get(String(grant.definitionId)), live = definition?.seedKey;
    return {...grant, ...(live ? {name: definition.name, icon: definition.icon, frameStyle: definition.frameStyle ?? grant.frameStyle,
      ...(displayName && definition.message ? {message: fillRewardMessage(definition.message, {ten: displayName, ngay: grant.streakDays ?? 0, phan_thuong: definition.name})} : {})} : {}),
      tier: definition?.tier ?? grant.tier ?? tierFor(definition?.criteria?.type, definition?.criteria?.threshold ?? 1), unseen: grant.seenAt == null};
  });
}
/** Admin history rows: learner, reward and manual-grant context in three batched queries (no N+1); additive to the raw grant. */
const deletedName = 'Tài khoản đã xóa';
async function describeGrants<T extends {_id: Types.ObjectId; userId: Types.ObjectId; definitionId: Types.ObjectId; name: string; kind: string; icon?: string | null;
  frameStyle?: string | null; tier?: string | null; reason?: string | null; grantedBy?: Types.ObjectId | null}>(grants: T[]) {
  // Legacy manual grants predate grantedBy; recover the actor from the grant audit (indexed by resource, one batched query).
  const legacy = grants.filter(grant => grant.reason && !grant.grantedBy);
  const audits = legacy.length ? await AuditLog.find({action: AuditAction.REWARD_GRANT, resourceType: 'RewardDefinition', resourceId: {$in: legacy.map(grant => grant.definitionId)},
    'details.grantId': {$in: legacy.map(grant => String(grant._id))}}).select('userId details.grantId').maxTimeMS(1000).lean() : [];
  const actors = new Map(audits.map(audit => [String((audit.details as {grantId?: string})?.grantId), audit.userId]));
  const actorOf = (grant: T) => grant.grantedBy ?? actors.get(String(grant._id));
  const userIds = [...new Set(grants.flatMap(grant => [grant.userId, actorOf(grant)]).filter(Boolean).map(String))];
  const [users, definitions] = await Promise.all([
    userIds.length ? User.find({_id: {$in: userIds}}).select('displayName email status').maxTimeMS(1000).lean() : [],
    RewardDefinition.find({_id: {$in: [...new Set(grants.map(grant => String(grant.definitionId)))]}}).select('name kind icon frameStyle tier criteria').maxTimeMS(1000).lean()]);
  const userById = new Map(users.map(user => [String(user._id), user])), definitionById = new Map(definitions.map(item => [String(item._id), item]));
  const person = (value?: Types.ObjectId | null) => {
    const user = value ? userById.get(String(value)) : undefined;
    return !user || user.status === 'DELETED' ? {displayName: deletedName, email: null} : {displayName: user.displayName, email: user.email ?? null};
  };
  return grants.map(grant => {
    const definition = definitionById.get(String(grant.definitionId)), actor = actorOf(grant);
    return {...grant, learner: {id: String(grant.userId), ...person(grant.userId)}, reason: grant.reason ?? null,
      grantedBy: grant.reason && actor ? {displayName: person(actor).displayName} : null,
      reward: {id: String(grant.definitionId), name: definition?.name ?? grant.name, kind: definition?.kind ?? grant.kind, icon: definition?.icon ?? grant.icon ?? null,
        frameStyle: definition?.frameStyle ?? grant.frameStyle ?? null, tier: definition?.tier ?? grant.tier ?? tierFor(definition?.criteria?.type, definition?.criteria?.threshold ?? 1)}};
  });
}
const router = Router(); setup(router); router.use(limit(60));
router.get('/', wrap(async (req, res) => {
  parse(empty, req.query);
  if (!rewardsEnabled()) return res.json({success: true, data: {enabled: false, streakDays: 0, next: null, grants: []}});
  const now = new Date(), metrics = await evaluateRewards(req.user!.id, now) || await learningRewardRetention(req.user!.id, now);
  const grants = await RewardGrant.find({userId: req.user!.id, status: {$ne: 'REVOKED'}})
    .select('_id definitionId grantedAt streakDays status name description icon kind frameStyle tier message avatarKey equipped seenAt claimedAt').sort({grantedAt: -1, _id: -1}).limit(200).lean();
  const definitions = await RewardDefinition.find({...rewardValidity(now), 'criteria.type':'STREAK_DAYS', 'criteria.threshold': {$gt: metrics.streak.days}}).sort({'criteria.threshold': 1}).limit(50).maxTimeMS(1000).lean();
  const deadline = Date.now() + 2000;
  const currentPeriod = metrics.rewardStreaks.at(-1)?.startDate;
  let next: typeof definitions[number] | undefined;
  for (const item of definitions) {
    if (Date.now() >= deadline) break;
    if (item.maxGrants != null && item.grantedCount >= item.maxGrants) continue;
    if (await RewardGrant.exists({userId: req.user!.id, definitionId: item._id, period: item.oncePerUser ? 'once' : currentPeriod}).maxTimeMS(1000)) continue;
    if (item.kind === 'VOUCHER_CODE' && !await RewardVoucher.exists({definitionId: item._id, allocatedTo: null}).maxTimeMS(1000)) continue;
    next = item; break;
  }
  const owner = await User.findById(req.user!.id).select('displayName').maxTimeMS(1000).lean();
  const catalog = await RewardDefinition.find(rewardValidity(now)).select('name description icon kind frameStyle tier criteria message avatarKey').sort({'criteria.threshold': 1}).limit(500).lean();
  return res.json({success: true, data: {enabled: true, streakDays: metrics.streak.days, catalog: catalog.map(item => ({...item, tier: item.tier ?? tierFor(item.criteria?.type, item.criteria?.threshold ?? 1)})),
    next: next ? {id: next._id, name: next.name, icon: next.icon, threshold: next.criteria!.threshold} : null, grants: await presentGrants(grants, owner?.displayName)}});
}));
router.get('/equipment', wrap(async (req, res) => {
  parse(empty, req.query);
  const items = rewardsEnabled() ? await RewardGrant.find({userId: req.user!.id, equipped: true, status: {$ne: 'REVOKED'}})
    .select('_id definitionId name icon kind frameStyle tier avatarKey').limit(4).lean() : [];
  return res.json({success: true, data: {items: await presentGrants(items)}});
}));
/** Celebration feed: rewards granted but not yet acknowledged (recent ones only, oldest first, message ready to show). */
router.get('/unseen', wrap(async (req, res) => {
  parse(empty, req.query);
  if (!rewardsEnabled()) return res.json({success: true, data: {items: []}});
  try {await evaluateRewards(req.user!.id);} catch {/* show what is already granted */}
  const items = await RewardGrant.find({userId: req.user!.id, status: {$ne: 'REVOKED'}, seenAt: null, grantedAt: {$gte: new Date(Date.now() - 14 * 86400000)}})
    .select('_id definitionId grantedAt streakDays name icon kind frameStyle tier message avatarKey seenAt').sort({grantedAt: 1, _id: 1}).limit(10).lean();
  const owner = await User.findById(req.user!.id).select('displayName').maxTimeMS(1000).lean();
  return res.json({success: true, data: {items: await presentGrants(items, owner?.displayName)}});
}));
router.post('/seen-all', wrap(async (req, res) => {
  parse(empty, req.body);
  const result = rewardsEnabled() ? await RewardGrant.updateMany({userId: req.user!.id, seenAt: null}, {$set: {seenAt: new Date()}}) : {modifiedCount: 0};
  return res.json({success: true, data: {seen: result.modifiedCount}});
}));
router.post('/:id/equip', wrap(async (req, res) => {
  if (!rewardsEnabled()) throw new AppError('Phần thưởng đang tắt.', 404, 'REWARDS_DISABLED');
  const grantId = objectId(req.params.id), {equipped} = parse(z.object({equipped: z.boolean()}).strict(), req.body);
  await userTransaction(req.user!.id, async session => {
    const grant = await RewardGrant.findOne({_id: grantId, userId: req.user!.id, status: {$ne: 'REVOKED'}}).session(session);
    if (!grant) throw new AppError('Không tìm thấy phần thưởng.', 404, 'REWARD_NOT_FOUND');
    if (!['AVATAR_FRAME', 'AVATAR_PICTURE', 'TITLE'].includes(grant.kind)) throw new AppError('Phần thưởng này không thể trang bị.', 400, 'REWARD_NOT_EQUIPPABLE');
    if (equipped) await RewardGrant.updateMany({userId: req.user!.id, kind: grant.kind, equipped: true}, {$set: {equipped: false}}, {session});
    await RewardGrant.updateOne({_id: grantId}, {$set: {equipped}}, {session});
    if(grant.kind === 'AVATAR_PICTURE') await UserSettings.updateOne({userId:req.user!.id},{$set:{avatarPicture:equipped ? grant.avatarKey : ''}},{session,upsert:true});
  });
  return res.json({success: true, data: {equipped}});
}));
router.post('/:id/seen', wrap(async (req, res) => {
  if (!rewardsEnabled()) throw new AppError('Phần thưởng đang tắt.', 404, 'REWARDS_DISABLED');
  parse(empty, req.body); const grantId = objectId(req.params.id);
  const result = await RewardGrant.updateOne({_id: grantId, userId: req.user!.id, status: {$ne: 'REVOKED'}}, {$set: {seenAt: new Date()}});
  if (!result.matchedCount) throw new AppError('Không tìm thấy phần thưởng.', 404, 'REWARD_NOT_FOUND');
  return res.json({success: true, data: {seen: true}});
}));
router.post('/:id/reveal', wrap(async (req, res) => {
  if (!rewardsEnabled()) throw new AppError('Phần thưởng đang tắt.', 404, 'REWARDS_DISABLED');
  parse(empty, req.body); const grantId = objectId(req.params.id);
  const code = await userTransaction(req.user!.id, async session => {
    const grant = await RewardGrant.findOne({_id: grantId, userId: req.user!.id, kind: 'VOUCHER_CODE', status: {$ne: 'REVOKED'}}).select('+voucherCode').session(session);
    if (!grant) throw new AppError('Không tìm thấy phần thưởng.', 404, 'REWARD_NOT_FOUND');
    const now = new Date();
    // Read and fence definition edits in the same recipient transaction before disclosure.
    const valid = await RewardDefinition.updateOne({_id: grant.definitionId, ...rewardValidity(now)}, {$inc: {__v: 1}}, {session});
    if (!valid.matchedCount) throw new AppError('Phần thưởng không còn hiệu lực.', 409, 'REWARD_UNAVAILABLE');
    if (grant.status === 'GRANTED') {
      grant.status = 'CLAIMED'; grant.claimedAt = new Date(); await grant.save({session});
      await rewardAudit(AuditAction.REWARD_CLAIM, grant.definitionId, req.user!.id, {grantId: String(grantId)}, session);
    }
    return grant.voucherCode;
  });
  return res.json({success: true, data: {code}});
}));
export default router;

export const adminRewardsRouter = Router(); setup(adminRewardsRouter);
adminRewardsRouter.use(requireManagement, limit(120));
adminRewardsRouter.get('/', requirePermission('rewards:read'), wrap(async (req, res) => {
  const {kind} = parse(z.object({kind: z.enum(rewardKinds).optional()}).strict(), req.query);
  return res.json({success: true, data: {enabled: rewardsEnabled(), items: await RewardDefinition.find({archivedAt: null, kind: {$nin:['EMOJI','CUSTOM_TEXT','GOAL'], ...(kind ? {$eq: kind} : {})}}).sort({'criteria.threshold': 1}).limit(500).lean()}});
}));
adminRewardsRouter.get('/students', requirePermission('rewards:read'), wrap(async(req,res)=>{
  const {q}=parse(z.object({q:z.string().trim().min(2).max(80)}).strict(),req.query);
  const pattern=new RegExp(literalSearch(q),'i');
  const items=await User.find({status:AccountStatus.ACTIVE,isGuest:{$ne:true},role:UserRole.USER,_id:{$ne:req.user!.id},$or:[{displayName:pattern},{email:pattern}]}).select('_id displayName email avatarUrl').sort({displayName:1,_id:1}).limit(8).maxTimeMS(1000).lean();
  return res.json({success:true,data:{items}});
}));
adminRewardsRouter.post('/', requirePermission('rewards:write'), wrap(async (req, res) => {
  const values = parse(definitionSchema, req.body);
  const item = await userTransaction(req.user!.id, async session => {
    const [created] = await RewardDefinition.create([{...values, tier: values.tier ?? tierFor(values.criteria.type, values.criteria.threshold)}], {session});
    await rewardAudit(AuditAction.REWARD_UPDATE, created._id, req.user!.id, {operation: 'CREATE'}, session); return created;
  });
  return res.status(201).json({success: true, data: item});
}));
adminRewardsRouter.get('/grants', requirePermission('rewards:read'), wrap(async (req, res) => {
  const query = parse(z.object({reward: id.optional(), user: id.optional(), from: z.iso.datetime({offset: true}).optional(), to: z.iso.datetime({offset: true}).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(50).default(50), export: z.enum(['csv']).optional()}).strict(), req.query);
  const filter = {...(query.reward ? {definitionId: objectId(query.reward)} : {}), ...(query.user ? {userId: objectId(query.user)} : {}),
    ...(query.from || query.to ? {grantedAt: {...(query.from ? {$gte: new Date(query.from)} : {}), ...(query.to ? {$lte: new Date(query.to)} : {})}} : {})};
  const pageSize = query.export ? 5000 : query.limit;
  const found = await RewardGrant.find(filter).select(query.export ? '-reason -grantedBy' : '-voucherCode').sort({grantedAt: -1, _id: -1}).skip(query.export ? 0 : (query.page - 1) * pageSize).limit(pageSize).lean();
  const items = query.export ? found : await describeGrants(found);
  const total = await RewardGrant.countDocuments(filter);
  if (query.export) {
    // Return CSV inside the authenticated JSON envelope so both clients use the existing session transport.
    const cell = (value: unknown) => `"${String(value ?? '').replace(/^[=+@\-\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const csv = [['grantId', 'rewardId', 'userId', 'reward', 'grantedAt', 'streakDays', 'status'].join(','), ...items.map(item =>
      [item._id, item.definitionId, item.userId, item.name, item.grantedAt?.toISOString(), item.streakDays, item.status].map(cell).join(','))].join('\r\n');
    await rewardAudit(AuditAction.REWARD_EXPORT, req.user!.id, req.user!.id, {rows: items.length, total});
    return res.json({success: true, data: {csv, total, truncated: total > items.length}});
  }
  return res.json({success: true, data: {items, total, page: query.page, pageSize}});
}));
adminRewardsRouter.get('/stats', requirePermission('rewards:read'), wrap(async (req, res) => {
  parse(empty, req.query);
  const byReward = await RewardGrant.aggregate([{$group: {_id: {definitionId: '$definitionId', status: '$status'}, count: {$sum: 1}}}]);
  const distribution = await RewardEvaluation.aggregate([{$bucket: {groupBy: '$currentStreak', boundaries: [0, 1, 7, 14, 21, 30], default: '30+', output: {count: {$sum: 1}}}}]);
  const grantedThisWeek = await RewardGrant.countDocuments({grantedAt: {$gte: new Date(Date.now() - 7 * 86400000)}});
  const evaluated = await RewardEvaluation.countDocuments();
  return res.json({success: true, data: {byReward, distribution, evaluated, grantedThisWeek, updatedAt: (await RewardEvaluation.findOne().sort({evaluatedAt: -1}).lean())?.evaluatedAt || null}});
}));
adminRewardsRouter.patch('/:id', requirePermission('rewards:write'), wrap(async (req, res) => {
  const definitionId = objectId(req.params.id), values = parse(z.union([definitionSchema, z.object({active: z.boolean()}).strict()]), req.body);
  const item = await userTransaction(req.user!.id, async session => {
    const existing = await RewardDefinition.findOne({_id: definitionId, archivedAt: null}).session(session);
    if (!existing) throw new AppError('Không tìm thấy phần thưởng.', 404, 'REWARD_NOT_FOUND');
    if ('kind' in values && existing.grantedCount > 0 && (existing.kind !== values.kind || existing.oncePerUser !== values.oncePerUser)) throw new AppError('Tạo phần thưởng mới để đổi loại hoặc cách lặp sau khi đã cấp.', 409, 'REWARD_IMMUTABLE');
    existing.set('kind' in values ? {...values, editedByAdmin: true} : values); await existing.save({session});
    await rewardAudit(AuditAction.REWARD_UPDATE, definitionId, req.user!.id, {operation: 'kind' in values ? 'UPDATE' : values.active ? 'ENABLE' : 'DISABLE', active: values.active}, session); return existing;
  });
  return res.json({success: true, data: item});
}));
adminRewardsRouter.delete('/:id', requirePermission('rewards:write'), wrap(async (req, res) => {
  parse(empty, req.body ?? {}); parse(empty, req.query);
  const definitionId = objectId(req.params.id);
  const result = await userTransaction(req.user!.id, async session => {
    // A definition write conflicts with grants' stock fence, including grants by another admin.
    const item = await RewardDefinition.findOneAndUpdate({_id: definitionId}, {$inc: {__v: 1}}, {returnDocument: 'after', session});
    if (!item) throw new AppError('Không tìm thấy phần thưởng.', 404, 'REWARD_NOT_FOUND');
    // Keep seeded keys reserved so startup cannot recreate a deleted catalogue entry.
    const archived = !!item.seedKey || item.grantedCount > 0 || !!await RewardGrant.exists({definitionId}).session(session);
    if (archived) {
      item.active = false; item.archivedAt ??= new Date(); await item.save({session});
    } else {
      await RewardVoucher.deleteMany({definitionId}, {session});
      await RewardDefinition.deleteOne({_id: definitionId}, {session});
    }
    await rewardAudit(AuditAction.REWARD_UPDATE, definitionId, req.user!.id,
      {operation: archived ? 'ARCHIVE' : 'DELETE', kind: item.kind, seedKey: item.seedKey}, session);
    return {id: String(definitionId), deleted: !archived, archived};
  });
  return res.json({success: true, data: result});
}));
adminRewardsRouter.post('/:id/vouchers', requirePermission('rewards:write'), limit(10), wrap(async (req, res) => {
  const definitionId = objectId(req.params.id), {codes} = parse(z.object({codes: z.array(z.string().trim().min(1).max(200).refine(code => [...code].every(character => character.charCodeAt(0) >= 32))).min(1).max(2000)}).strict(), req.body);
  const result = await userTransaction(req.user!.id, async session => {
    if (!await RewardDefinition.exists({_id: definitionId, kind: 'VOUCHER_CODE'}).session(session)) throw new AppError('Chọn phần thưởng mã ưu đãi.', 404, 'REWARD_NOT_FOUND');
    // Serialize concurrent imports for the same pool as well as unique code hashes.
    await RewardDefinition.updateOne({_id: definitionId}, {$inc: {__v: 1}}, {session});
    let added = 0;
    for (const code of new Set(codes)) {
      const codeHash = createHash('sha256').update(code).digest('hex');
      const update = await RewardVoucher.updateOne({definitionId, codeHash}, {$setOnInsert: {definitionId, codeHash, code}}, {upsert: true, session});
      added += update.upsertedCount;
    }
    await rewardAudit(AuditAction.REWARD_UPDATE, definitionId, req.user!.id, {operation: 'VOUCHER_UPLOAD', added}, session); return {added, duplicates: codes.length - added};
  });
  return res.json({success: true, data: result});
}));
adminRewardsRouter.get('/:id/vouchers', requirePermission('rewards:read'), wrap(async (req, res) => {
  parse(empty, req.query); const definitionId = objectId(req.params.id);
  const items = await RewardVoucher.find({definitionId}).select('_id allocatedTo').limit(100).lean();
  const available = await RewardVoucher.countDocuments({definitionId, allocatedTo: null});
  return res.json({success: true, data: {available, items: items.map(item => ({id: item._id, code: '••••••••', allocated: item.allocatedTo != null}))}});
}));
adminRewardsRouter.post('/:id/preview', requirePermission('rewards:read'), limit(3), wrap(async (req, res) => {
  const {cursor} = parse(z.object({cursor: id.optional()}).strict(), req.body);
  const definitionId = objectId(req.params.id), definition = await RewardDefinition.findOne({_id: definitionId, archivedAt: null}).maxTimeMS(1000).lean();
  if (!definition) throw new AppError('Không tìm thấy phần thưởng.', 404, 'REWARD_NOT_FOUND');
  const now = new Date(), deadline = Date.now() + 8000; let eligible = 0, wouldReceive = 0, sampled = 0, partial = false;
  let nextCursor: string | null = null;
  const users = await User.find({status: AccountStatus.ACTIVE, isGuest: {$ne: true}, ...(cursor ? {_id: {$gt: objectId(cursor)}} : {})})
    .select('_id').sort({_id: 1}).limit(51).maxTimeMS(1000).lean();
  let capacity = definition.maxGrants == null ? Infinity : Math.max(0, definition.maxGrants - definition.grantedCount);
  if (definition.kind === 'VOUCHER_CODE') capacity = Math.min(capacity, await RewardVoucher.countDocuments({definitionId, allocatedTo: null}).maxTimeMS(1000));
  if ((!definition.validFrom || definition.validFrom <= now) && (!definition.validTo || definition.validTo >= now)) {
    for (const user of users.slice(0, 50)) {
      if (Date.now() >= deadline) {partial = true; break;}
      const metrics = await learningRewardRetention(user._id, now);
      sampled++; nextCursor = String(user._id); partial ||= !metrics.historyComplete;
      let pending = 0;
      const condition=definition.criteria!.type || 'STREAK_DAYS';
      const goals=condition==='STREAK_DAYS'?{}:await rewardGoalValues(user._id,now);
      const streaks = condition==='STREAK_DAYS' ? metrics.rewardStreaks.filter(item => item.days >= definition.criteria!.threshold!) : goals[condition]>=definition.criteria!.threshold! ? [{days:goals[condition],startDate:now.toISOString().slice(0,10)}] : [];
      for (const streak of streaks.slice(0, 50)) {
        if (Date.now() >= deadline) {partial = true; break;}
        if (await RewardGrant.exists({userId: user._id, definitionId, ...rewardedStreak(streak, definition.oncePerUser)}).maxTimeMS(1000)) continue;
        pending++; if (definition.oncePerUser) break;
      }
      partial ||= streaks.length > 50;
      if (pending) {eligible++; if (capacity > 0) {wouldReceive++; capacity = Math.max(0, capacity - pending);}}
    }
  }
  const more = sampled < users.length;
  return res.json({success: true, data: {eligible, wouldReceive, sampled, partial: partial || more,
    totalIsExact: !partial && !more && !cursor, nextCursor: more ? nextCursor : null}});
}));
adminRewardsRouter.post('/:id/grant', requirePermission('rewards:write'), limit(20), wrap(async (req, res) => {
  const definitionId = objectId(req.params.id), body = parse(z.object({userId: id, reason}).strict(), req.body), now = new Date();
  const userId = objectId(body.userId);
  const grant = await grantManualReward(userId, definitionId, req.user!.id, body.reason, now);
  return res.status(201).json({success: true, data: {id: grant._id}});
}));
adminRewardsRouter.post('/grant-bulk', requirePermission('rewards:write'), limit(20), wrap(async (req, res) => {
  const body = parse(z.object({rewardIds: z.array(id).min(1).max(20), userIds: z.array(id).min(1).max(50), reason}).strict(), req.body);
  const uniqueIds = (values: string[]) => [...new Set(values.map(value => value.toLowerCase()))].map(value => new Types.ObjectId(value));
  const result = await grantRewardsBulk(uniqueIds(body.rewardIds), uniqueIds(body.userIds), req.user!.id, body.reason);
  return res.json({success: true, data: result});
}));
adminRewardsRouter.post('/grants/:id/revoke', requirePermission('rewards:write'), wrap(async (req, res) => {
  const grantId = objectId(req.params.id), body = parse(z.object({reason}).strict(), req.body);
  // Fence against claims and account deletion using the recipient's existing transaction lock.
  const found = await RewardGrant.findById(grantId).select('userId').lean();
  if (!found) throw new AppError('Không tìm thấy lượt cấp.', 404, 'REWARD_NOT_FOUND');
  if (found.userId.equals(req.user!.id)) throw new AppError('Không thể tự thu hồi phần thưởng.', 403, 'REWARD_SELF_ACTION');
  await userTransaction(found.userId, async session => {
    const grant = await RewardGrant.findOneAndUpdate({_id: grantId, status: {$ne: 'REVOKED'}}, {$set: {status: 'REVOKED', equipped: false, revokedAt: new Date(), reason: body.reason}}, {returnDocument: 'after', session});
    if (grant) {
      await rewardAudit(AuditAction.REWARD_REVOKE, grant.definitionId, req.user!.id, {grantId: String(grantId), reason: body.reason}, session);
      await UserNotification.deleteOne({userId: found.userId, key: `REWARD:${grantId}`}, {session});
      if(grant.kind==='AVATAR_PICTURE' && grant.avatarKey) await UserSettings.updateOne({userId:found.userId,avatarPicture:grant.avatarKey},{$set:{avatarPicture:''}},{session});
    }
  });
  return res.json({success: true, data: {revoked: true}});
}));
