import {Request} from 'express';
import {ClientSession, Types} from 'mongoose';
import {CollectionTeachingGrant, CollectionGrantKind} from '../models/CollectionTeachingGrant.model';
import {SignCollection} from '../models/SignCollection.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {User, AccountStatus} from '../models/User.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {missing, userTransaction} from './user-data.service';
import {collectionContents, ownedCollection, sharedCollection, type CollectionRow} from './sign-collection.service';
import {ensureCollectionTeachingIndexes} from './collection-teaching-indexes.service';
import {publishRealtime} from './realtime.service';
import {notice, endGrantedPresentations} from './collection-teaching-lifecycle.service';
import {authClock} from './auth-clock';
import {collectionPermission, originalCollection} from './collection-permission-access.service';

type Grant = InstanceType<typeof CollectionTeachingGrant>;
export const teachingReapplyCooldownMs = 24 * 60 * 60 * 1000;
const conflict = () => new AppError('Yêu cầu đã thay đổi. Vui lòng tải lại.', 409, 'COLLECTION_TEACHING_CONFLICT');
export const teachingGrantDto = (row: Grant) => ({id: String(row._id), collectionId: String(row.collectionId),
  kind: row.kind, status: row.status, message: row.message,
  retryAt: ['REJECTED', 'REVOKED'].includes(row.status) ? new Date(+(row.reviewedAt ?? row.updatedAt) + teachingReapplyCooldownMs) : null,
  version: row.version, reviewedAt: row.reviewedAt, createdAt: row.createdAt, updatedAt: row.updatedAt});
const activeUser = {status: AccountStatus.ACTIVE, isGuest: false, deletionPendingAt: {$exists: false}};
async function lockUser(id: Types.ObjectId, session: ClientSession) {
  if (!(await User.updateOne({...activeUser, _id: id}, {$inc: {dataVersion: 1}}, {session})).matchedCount) throw missing();
}
async function audit(req: Request, row: Grant, action: AuditAction, session: ClientSession) {
  await AuditLog.create([{userId: req.user!.id, actorRole: req.user!.role, action, resourceType: 'CollectionTeachingGrant', resourceId: row._id,
    details: {collectionId: String(row.collectionId), kind: row.kind, status: row.status, version: row.version}, success: true,
    ipAddress: req.ip, userAgent: req.get('User-Agent')?.slice(0, 500)}], {session});
}
function changed(ownerId: string, teacherId: string) {
  for (const id of [ownerId, teacherId]) {publishRealtime(id, 'collection-teaching'); publishRealtime(id, 'notification');}
}
export async function teachingStatus(userId: Types.ObjectId, code: string, kind: CollectionGrantKind = 'TEACH') {
  const collection = await sharedCollection(code);
  const owner = await User.findById(collection.userId).select('displayName').lean();
  const row = await CollectionTeachingGrant.findOne({collectionId: collection._id, teacherId: userId, kind});
  const original = await originalCollection(collection._id);
  return {collectionId: String(collection._id), own: collection.userId.equals(userId), ownerName: owner?.displayName || 'Chủ bộ',
    allowed: await collectionPermission(userId, original, kind), grant: row ? teachingGrantDto(row) : null};
}
export async function requestTeaching(req: Request) {
  const kind: CollectionGrantKind = req.body.kind ?? 'TEACH';
  await ensureCollectionTeachingIndexes();
  const result = await userTransaction(req.user!.id, async session => {
    if (kind === 'TEACH' && !await TeacherApplication.exists({userId: req.user!.id, status: 'APPROVED'}).session(session)) throw missing();
    const collection = await sharedCollection(req.params.code, session);
    if (collection.userId.equals(req.user!.id)) throw new AppError('Bạn được dạy bộ của mình mà không cần xin phép.', 403, 'COLLECTION_TEACHING_SELF');
    await lockUser(collection.userId, session);
    // Write the collection to serialize requests against unshare, deletion and moderation.
    await SignCollection.updateOne({_id: collection._id}, {$inc: {moderationVersion: 1}}, {session});
    let row = await CollectionTeachingGrant.findOne({collectionId: collection._id, teacherId: req.user!.id, kind}).session(session);
    if (row && ['PENDING', 'APPROVED'].includes(row.status)) throw conflict();
    if (row && +authClock.now() < +(row.reviewedAt ?? row.updatedAt) + teachingReapplyCooldownMs) {
      throw new AppError('Vui lòng chờ 24 giờ sau khi yêu cầu bị từ chối hoặc quyền dùng bộ để dạy bị thu hồi để gửi lại yêu cầu.', 409, 'COLLECTION_TEACHING_REAPPLY_COOLDOWN');
    }
    if (row) {row.set({status: 'PENDING', message: req.body.message ?? '', shareToken: req.params.code, reviewedAt: null, version: row.version + 1}); await row.save({session});}
    else row = (await CollectionTeachingGrant.create([{collectionId: collection._id, ownerId: collection.userId, teacherId: req.user!.id,
      kind, message: req.body.message ?? '', shareToken: req.params.code}], {session}))[0];
    await audit(req, row, AuditAction.COLLECTION_TEACHING_REQUEST, session);
    const teacher = await User.findById(req.user!.id).select('displayName').session(session);
    await notice(row, row.ownerId, kind === 'LEARN' ? 'Có yêu cầu lưu bộ để học' : 'Có yêu cầu dùng bộ để dạy', `${teacher?.displayName || 'Người học'} xin phép ${kind === 'LEARN' ? 'lưu để học' : 'dùng để dạy'} bộ “${collection.name}”.`, `/app/tu-dien/bo-suu-tap/${collection._id}`, session);
    return row;
  });
  changed(String(result.ownerId), String(result.teacherId)); return teachingGrantDto(result);
}
export async function reviewTeaching(req: Request, action: 'approve' | 'reject' | 'revoke') {
  const result = await userTransaction(req.user!.id, async session => {
    const row = await CollectionTeachingGrant.findOne({_id: req.params.id, ownerId: req.user!.id}).select('+shareToken').session(session);
    if (!row) throw missing();
    const collection = await ownedCollection(req.user!.id, row.collectionId, session);
    if (row.version !== req.body.version || (action === 'revoke' ? row.status !== 'APPROVED' : row.status !== 'PENDING')) throw conflict();
    if (action === 'approve') {
      if (!collection.shareToken || collection.shareToken !== row.shareToken || collection.moderationState === 'BLOCKED') throw conflict();
      await lockUser(row.teacherId, session);
      if (row.kind === 'TEACH' && !await TeacherApplication.exists({userId: row.teacherId, status: 'APPROVED'}).session(session)) throw conflict();
    }
    await SignCollection.updateOne({_id: collection._id}, {$inc: {moderationVersion: 1}}, {session});
    row.set({status: {approve: 'APPROVED', reject: 'REJECTED', revoke: 'REVOKED'}[action], reviewedAt: authClock.now(), version: row.version + 1});
    await row.save({session});
    await audit(req, row, {approve: AuditAction.COLLECTION_TEACHING_APPROVE, reject: AuditAction.COLLECTION_TEACHING_REJECT, revoke: AuditAction.COLLECTION_TEACHING_REVOKE}[action], session);
    const title = row.kind === 'LEARN' ? {approve: 'Bạn được phép lưu bộ để học', reject: 'Yêu cầu lưu bộ để học bị từ chối', revoke: 'Quyền lưu mới đã bị thu hồi'}[action]
      : {approve: 'Bạn được phép dùng bộ để dạy', reject: 'Yêu cầu dùng bộ để dạy bị từ chối', revoke: 'Quyền dùng bộ để dạy đã bị thu hồi'}[action];
    await notice(row, row.teacherId, title, `Bộ “${collection.name}”. ${row.kind === 'LEARN' ? 'Bản đã lưu vẫn dùng để học và ôn bình thường.' : action === 'approve' ? 'Mở Không gian Giáo viên để chuẩn bị buổi dạy.' : 'Bạn hiện chưa được phép dạy bộ này.'}`,
      row.kind === 'LEARN' ? `/app/tu-dien/bo-suu-tap/chia-se/${row.shareToken}` : '/app/giao-vien', session);
    return row;
  });
  if (action === 'revoke' && result.kind === 'TEACH') await endGrantedPresentations(String(result.collectionId), String(result.teacherId));
  changed(String(result.ownerId), String(result.teacherId)); return teachingGrantDto(result);
}
export async function teachingRequests(userId: Types.ObjectId, id: Types.ObjectId, page: number, kind?: CollectionGrantKind) {
  await ownedCollection(userId, id);
  const filter = {collectionId: id, ownerId: userId, ...(kind ? {kind} : {})};
  const [rows, total] = await Promise.all([CollectionTeachingGrant.find(filter).sort({_id: -1}).skip((page - 1) * 20).limit(20), CollectionTeachingGrant.countDocuments(filter)]);
  const names = await User.find({_id: {$in: rows.map(row => row.teacherId)}}).select('displayName').lean();
  return {items: rows.map(row => ({...teachingGrantDto(row), teacherName: names.find(user => user._id.equals(row.teacherId))?.displayName || 'Giáo viên'})), page, pages: Math.max(1, Math.ceil(total / 20))};
}
/** A rotated share capability never restores an older teaching approval. */
export async function teachingCollection(teacherId: Types.ObjectId, collectionId: string, session?: ClientSession) {
  if (!await User.exists({...activeUser, _id: teacherId}).session(session ?? null) || !await TeacherApplication.exists({userId: teacherId, status: 'APPROVED'}).session(session ?? null)) throw missing();
  const candidate = await SignCollection.findById(collectionId).select('+shareToken').session(session ?? null).lean();
  if (!candidate || candidate.importedFrom && !candidate.userId.equals(teacherId)) throw missing();
  const row = candidate.importedFrom ? await originalCollection(candidate.importedFrom, session) : candidate;
  if (!await collectionPermission(teacherId, row, 'TEACH', session)) throw missing();
  return row as unknown as CollectionRow;
}
export async function teachingLesson(teacherId: Types.ObjectId, id: string, page: number) {
  const row = await teachingCollection(teacherId, id);
  const own = row.userId.equals(teacherId);
  const owner = await User.findById(row.userId).select('displayName').lean();
  return {...await collectionContents(row, page, '', own ? teacherId : undefined), shareCode: row.shareToken ?? '', readOnly: !own, attribution: own ? '' : owner?.displayName || 'Chủ bộ'};
}
export async function grantedCollections(teacherId: Types.ObjectId, page: number) {
  const filter = {teacherId, kind: 'TEACH', status: 'APPROVED'};
  const rows = await CollectionTeachingGrant.aggregate([
    {$match: filter}, {$lookup: {from: SignCollection.collection.name, localField: 'collectionId', foreignField: '_id', as: 'collection'}}, {$unwind: '$collection'},
    {$match: {'collection.importedFrom': {$exists: false}, 'collection.moderationState': {$ne: 'BLOCKED'}, 'collection.shareToken': {$type: 'string'}, $expr: {$and: [{$eq: ['$shareToken', '$collection.shareToken']}, {$eq: ['$ownerId', '$collection.userId']}]}}},
    {$lookup: {from: User.collection.name, localField: 'ownerId', foreignField: '_id', pipeline: [{$match: {status: 'ACTIVE', isGuest: false, deletionPendingAt: {$exists: false}}}, {$project: {displayName: 1}}], as: 'owner'}}, {$unwind: '$owner'},
    {$sort: {_id: -1}}, {$facet: {items: [{$skip: (page - 1) * 20}, {$limit: 20}, {$project: {collectionId: 1, name: '$collection.name', ownerName: '$owner.displayName'}}], count: [{$count: 'total'}]}},
  ]);
  return {items: rows[0].items.map((row: {_id: Types.ObjectId; collectionId: Types.ObjectId; name: string; ownerName: string}) => ({id: String(row._id), collectionId: String(row.collectionId), name: row.name, ownerName: row.ownerName})), page, pages: Math.max(1, Math.ceil((rows[0].count[0]?.total ?? 0) / 20))};
}
