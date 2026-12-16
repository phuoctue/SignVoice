import {createHash} from 'node:crypto';
import mongoose, {Types, ClientSession} from 'mongoose';
import {AccountDeletionRequest, AccountDeletionTombstone} from '../models/AccountDeletion.model';
import {User, AccountStatus} from '../models/User.model';
import {AuthSession, SessionStatus} from '../models/AuthSession.model';
import {SessionChain} from '../models/SessionChain.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {DictionaryEntry} from '../models/DictionaryEntry.model';
import {RewardVoucher} from '../models/Reward.model';
import {Favorite} from '../models/Favorite.model';
import {ContentReport} from '../models/ContentReport.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {detachClassroomAccount} from './class-lifecycle.service';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {removeOwnedAvatars} from './avatar-media.service';
import {verifyPassword} from '../utils/password.util';
import {AppError} from '../common/errors/AppError';
import {administratorTransaction} from './administrator-transaction.service';
import {assertSessionChain, sameSessionChain} from './session-chain.service';
import {assertSessionEpoch} from './session-fence.service';
import {authClock} from './auth-clock';
// Register every private model even when the corresponding router is not mounted.
import '../models/Learning.model';
import '../models/LearningAdminBackup.model';
import '../models/LearningEvent.model';
import '../models/ReviewQuiz.model';
import '../models/PracticeSession.model';
import '../models/SentenceProgress.model';
import '../models/Class.model';
import '../models/ScoringReport.model';
import '../models/SignCollection.model';
import '../models/CollectionImport.model';
import '../models/Notification.model';
import '../models/UserSettings.model';
import '../models/Conversation.model';
import '../models/SearchHistory.model';

const graceMs = 7 * 86400000;
const reauth = () => new AppError('Vui lòng xác thực lại bằng mật khẩu hiện tại hoặc đăng nhập lại trong 10 phút trước khi yêu cầu xóa.', 401, 'REAUTH_REQUIRED');
export const deletionLocked = () => new AppError('Tài khoản đang chờ xóa vĩnh viễn. Bạn chỉ có thể xem dữ liệu hoặc hủy yêu cầu trong Quyền riêng tư.', 423, 'ACCOUNT_DELETION_PENDING');
const unavailable = () => new AppError('Yêu cầu xóa tạm chưa sẵn sàng: quản trị viên cần tạo các chỉ mục account deletion.', 503, 'ACCOUNT_DELETION_INDEXES_REQUIRED');

export async function ensureAccountDeletionIndexes() {
  // Recheck rather than cache: dropping an index must immediately close the endpoint.
  try {
    for (const [model, name] of [[AccountDeletionRequest, 'account_deletion_user_unique'],
      [AccountDeletionTombstone, 'account_deletion_tombstone_unique']] as const) {
      const indexes = await model.collection.indexes();
      const key = model === AccountDeletionRequest ? 'userId' : 'hashedUserId';
      if (!indexes.some(index => index.name === name && index.unique === true && index.key[key] === 1 &&
        Object.keys(index.key).length === 1 && !index.sparse && !index.partialFilterExpression)) throw unavailable();
    }
    const indexes = await AccountDeletionRequest.collection.indexes();
    if (!indexes.some(index => index.name === 'account_deletion_due' &&
      !index.sparse && !index.partialFilterExpression &&
      JSON.stringify(index.key) === JSON.stringify({status: 1, scheduledPurgeAt: 1, _id: 1}))) throw unavailable();
    if (!indexes.some(index => index.name === 'account_deletion_retry' &&
      !index.sparse && !index.partialFilterExpression &&
      JSON.stringify(index.key) === JSON.stringify({status: 1, lastAttemptAt: 1, scheduledPurgeAt: 1, _id: 1}))) throw unavailable();
  } catch {throw unavailable();}
}

export function deletionStatus(row: {status: string; requestedAt: Date; scheduledPurgeAt: Date} | null) {
  return row ? {status: row.status, requestedAt: row.requestedAt, scheduledPurgeAt: row.scheduledPurgeAt,
    remainingSeconds: row.status === 'CANCELLED' ? 0 : Math.max(0, Math.ceil((+row.scheduledPurgeAt - +authClock.now()) / 1000))}
    : {status: 'NONE', requestedAt: null, scheduledPurgeAt: null, remainingSeconds: 0};
}
export async function getDeletionStatus(userId: Types.ObjectId) {
  return deletionStatus(await AccountDeletionRequest.findOne({userId}).lean());
}

export async function requestAccountDeletion(userId: Types.ObjectId, sessionId: Types.ObjectId, currentPassword?: string) {
  await ensureAccountDeletionIndexes();
  return administratorTransaction(async session => {
    const user = await User.findById(userId).select('+passwordHash +sessionRevocationEpoch').session(session);
    const caller = await AuthSession.findOne({_id: sessionId, userId}).session(session);
    if (!user?.isActive() || user.isGuest || !caller?.isValid()) throw reauth();
    assertSessionEpoch(caller, user);
    if (caller.passwordVersion !== user.passwordVersion) throw reauth();
    await assertSessionChain(caller, session);
    if (user.passwordHash) {
      if (!currentPassword || !await verifyPassword(user.passwordHash, currentPassword)) throw reauth();
    } else if (!caller.authenticatedAt || +authClock.now() - +caller.authenticatedAt > 600000 || +caller.authenticatedAt > +authClock.now()) throw reauth();
    const previous = await AccountDeletionRequest.findOne({userId}).session(session);
    if (previous && previous.status !== 'CANCELLED') return deletionStatus(previous);
    const requestedAt = authClock.now();
    const lock = await User.updateOne({_id: userId, status: AccountStatus.ACTIVE}, {
      $set: {deletionPendingAt: requestedAt}, $inc: {dataVersion: 1},
    }, {session});
    if (!lock.matchedCount) throw reauth();
    const row = await AccountDeletionRequest.findOneAndUpdate({userId}, {$set: {status: 'PENDING', requestedAt,
      scheduledPurgeAt: new Date(+requestedAt + graceMs), attempts: 0}, $unset: {lastAttemptAt: 1}}, {upsert: true, returnDocument: 'after', session});
    const others = (await AuthSession.find({userId}).session(session)).filter(item => !sameSessionChain(caller, item) && !item._id.equals(caller._id));
    await AuthSession.updateMany({_id: {$in: others.map(item => item._id)}, userId},
      {$set: {status: SessionStatus.REVOKED, revokedAt: requestedAt}, $unset: {graceReplay: 1}}, {session});
    await SessionChain.updateMany({userId, ...(caller.chainId ? {chainId: {$ne: caller.chainId}} : {})},
      {$set: {status: 'REVOKED', revokedAt: requestedAt}, $inc: {guardRevision: 1}}, {session});
    await AuditLog.create([{userId, action: AuditAction.USER_DELETE, details: {phase: 'REQUESTED', scheduledPurgeAt: row!.scheduledPurgeAt}}], {session});
    return deletionStatus(row);
  });
}

export async function cancelAccountDeletion(userId: Types.ObjectId) {
  return mongoose.connection.transaction(async session => {
    const lock = await User.updateOne({_id: userId, status: AccountStatus.ACTIVE}, {$inc: {dataVersion: 1}, $unset: {deletionPendingAt: 1}}, {session});
    if (!lock.matchedCount) throw new AppError('Không tìm thấy tài khoản.', 404, 'NOT_FOUND');
    const row = await AccountDeletionRequest.findOneAndUpdate({userId, status: {$in: ['PENDING', 'PURGE_FAILED']}},
      {$set: {status: 'CANCELLED'}}, {session, returnDocument: 'after'});
    if (row) await AuditLog.create([{userId, action: AuditAction.USER_UPDATE, details: {phase: 'DELETION_CANCELLED'}}], {session});
    return deletionStatus(row ?? await AccountDeletionRequest.findOne({userId}).session(session));
  });
}

/** Only registered private collections with an explicit userId ownership path are swept. */
export function deletionOwnedCollections() {
  return [...new Set(Object.values(mongoose.models).filter(model => model.schema.path('userId') &&
    model !== AccountDeletionRequest && model !== AccountDeletionTombstone).map(model => model.collection.name))].sort();
}
async function purgeDue(userId: Types.ObjectId, now: Date, session: ClientSession, deadline: number) {
  const budget = () => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('Account purge deadline exhausted');
    return {maxTimeMS: remaining};
  };
  const due = await AccountDeletionRequest.findOne({userId, status: {$in: ['PENDING', 'PURGE_FAILED']}, scheduledPurgeAt: {$lte: now}}).session(session).setOptions(budget());
  if (!due) return false;
  // Cancel, restore, saves and this purge serialize on the same account document.
  const lock = await User.updateOne({_id: userId, deletionPendingAt: {$exists: true}}, {$inc: {dataVersion: 1}}, {session, ...budget()});
  // An earlier administrator purge may leave a due request and learning backups behind.
  if (!lock.matchedCount && await User.exists({_id: userId}).session(session).setOptions(budget())) throw new Error('Deletion account fence missing');
  await removeOwnedAvatars(String(userId));
  const counts: Record<string, number> = {};
  await detachClassroomAccount(userId, session, now, budget);
  const favoriteEntries = await Favorite.distinct('entryId', {userId}).session(session).setOptions(budget());
  const applications = await TeacherApplication.find({userId}).select('_id').session(session).setOptions(budget());
  const grants = await CollectionTeachingGrant.find({$or: [{ownerId: userId}, {teacherId: userId}]}).select('_id').session(session).setOptions(budget());
  await AuditLog.deleteMany({resourceType: 'CollectionTeachingGrant', resourceId: {$in: grants.map(row => row._id)}}, {session, ...budget()});
  await CollectionTeachingGrant.deleteMany({$or: [{ownerId: userId}, {teacherId: userId}]}, {session, ...budget()});
  await AuditLog.deleteMany({resourceType: 'TeacherApplication', resourceId: {$in: applications.map(row => row._id)}}, {session, ...budget()});
  await TeacherApplication.updateMany({reviewedBy: userId}, {$set: {reviewedBy: null}}, {session, ...budget()});
  for (const name of deletionOwnedCollections()) {
    counts[name] = (await mongoose.connection.db!.collection(name).deleteMany({userId}, {session, ...budget()})).deletedCount;
  }
  for (const entryId of favoriteEntries) {
    const favoriteCount = await Favorite.countDocuments({entryId}).session(session).setOptions(budget());
    await DictionaryEntry.updateOne({_id: entryId}, {$set: {favoriteCount}}, {session, ...budget()});
  }
  // Keep spent voucher stock unavailable; detach identity without returning codes to circulation.
  counts.voucherAllocations = (await RewardVoucher.updateMany({allocatedTo: userId},
    {$set: {allocatedTo: new Types.ObjectId('000000000000000000000000')}}, {session, ...budget()})).modifiedCount;
  counts.dictionaryAuthors = (await DictionaryEntry.collection.updateMany({createdBy: userId}, {$set: {createdBy: null}}, {session, ...budget()})).modifiedCount;
  await DictionaryEntry.collection.updateMany({lastModifiedBy: userId}, {$set: {lastModifiedBy: null}}, {session, ...budget()});
  counts.contentReports = (await ContentReport.deleteMany({reporterId: userId}, {session, ...budget()})).deletedCount;
  await ContentReport.updateMany({handledBy: userId}, {$set: {handledBy: null}}, {session, ...budget()});
  // Logs may identify the deleted account as target rather than actor.
  await AuditLog.deleteMany({resourceType: 'User', resourceId: userId}, {session, ...budget()});
  counts.users = (await User.deleteMany({_id: userId}, {session, ...budget()})).deletedCount;
  const hashedUserId = createHash('sha256').update(`signvoice-account-purge:${userId}`).digest('hex');
  await AccountDeletionTombstone.create([{hashedUserId, purgedAt: now, counts}], {session});
  budget();
  await AuditLog.create([{action: AuditAction.USER_DELETE, details: {phase: 'PURGED', hashedUserId, counts}}], {session});
  budget();
  await AccountDeletionRequest.deleteMany({userId}, {session, ...budget()});
  return true;
}

let running: Promise<{considered: number; purged: number; failed: number}> | undefined;
export function sweepAccountDeletions() {
  if (running) return running;
  running = (async () => {
    await ensureAccountDeletionIndexes();
    const now = authClock.now(), deadline = Date.now() + 30000;
    const rows = await AccountDeletionRequest.find({status: {$in: ['PENDING', 'PURGE_FAILED']}, scheduledPurgeAt: {$lte: now}})
      .sort({lastAttemptAt: 1, scheduledPurgeAt: 1, _id: 1}).limit(20).select('userId').lean().maxTimeMS(3000);
    const result = {considered: 0, purged: 0, failed: 0};
    for (const row of rows) {
      if (Date.now() >= deadline) break;
      result.considered++;
      try {
        // Filesystem work is retryable while the request/account still exist; never drop failures.
        const purged = await administratorTransaction(session => purgeDue(row.userId, now, session, deadline),
          {deadline, maxCommitTimeMS: 3000});
        if (purged) result.purged++;
      } catch {
        result.failed++;
        await AccountDeletionRequest.updateOne({userId: row.userId, status: {$in: ['PENDING', 'PURGE_FAILED']}},
          {$set: {status: 'PURGE_FAILED', lastAttemptAt: authClock.now()}, $inc: {attempts: 1}});
        await AuditLog.create({userId: row.userId, action: AuditAction.SYSTEM_ERROR, success: false, details: {phase: 'PURGE_FAILED'}});
      }
    }
    return result;
  })().finally(() => {running = undefined;});
  return running;
}

export async function startAccountDeletionJob() {
  const sweep = async () => {try {await sweepAccountDeletions();} catch {console.warn('Account deletion sweep unavailable; check indexes/database.');}};
  await sweep();
  const timer = setInterval(() => {void sweep();}, 6 * 3600000);
  timer.unref();
  return async () => {clearInterval(timer); try {await running;} catch { /* The sweep already reports unavailable storage/indexes. */ }};
}
