import {Request} from 'express';
import {ClientSession, Types} from 'mongoose';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {SignCollection} from '../models/SignCollection.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {User, AccountStatus} from '../models/User.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {UserNotification} from '../models/Notification.model';
import {AppError} from '../common/errors/AppError';
import {missing, userTransaction} from './user-data.service';
import {collectionContents, ownedCollection, sharedCollection, type CollectionRow} from './sign-collection.service';
import {ensureCollectionTeachingIndexes} from './collection-teaching-indexes.service';
import {publishRealtime} from './realtime.service';
import {realtimeBus} from './realtime-bus.service';

type Grant = InstanceType<typeof CollectionTeachingGrant>;
const conflict = () => new AppError('Yêu cầu đã thay đổi. Vui lòng tải lại.', 409, 'COLLECTION_TEACHING_CONFLICT');
export const teachingGrantDto = (row: Grant) => ({id: String(row._id), collectionId: String(row.collectionId),
  ownerId: String(row.ownerId), teacherId: String(row.teacherId), status: row.status, message: row.message,
  version: row.version, reviewedAt: row.reviewedAt, createdAt: row.createdAt, updatedAt: row.updatedAt});
const activeUser = {status: AccountStatus.ACTIVE, isGuest: false, deletionPendingAt: {$exists: false}};
async function lockUser(id: Types.ObjectId, session: ClientSession) {
  if (!(await User.updateOne({...activeUser, _id: id}, {$inc: {dataVersion: 1}}, {session})).matchedCount) throw missing();
}
async function notice(row: Grant, userId: Types.ObjectId, title: string, body: string, route: string, session: ClientSession) {
  await UserNotification.create([{userId, key: `COLLECTION_TEACHING:${row.id}:${row.version}`, kind: 'TEACHER',
    title, body, route, read: false, expiresAt: new Date(Date.now() + 90 * 86400000)}], {session});
}
async function audit(req: Request, row: Grant, action: AuditAction, session: ClientSession) {
  await AuditLog.create([{userId: req.user!.id, actorRole: req.user!.role, action, resourceType: 'CollectionTeachingGrant', resourceId: row._id,
    details: {collectionId: String(row.collectionId), status: row.status, version: row.version}, success: true,
    ipAddress: req.ip, userAgent: req.get('User-Agent')?.slice(0, 500)}], {session});
}
function changed(ownerId: string, teacherId: string) {
  for (const id of [ownerId, teacherId]) {publishRealtime(id, 'collection-teaching'); publishRealtime(id, 'notification');}
}
export async function teachingStatus(userId: Types.ObjectId, code: string) {
  const collection = await sharedCollection(code);
  const owner = await User.findById(collection.userId).select('displayName').lean();
  const row = await CollectionTeachingGrant.findOne({collectionId: collection._id, teacherId: userId});
  return {collectionId: String(collection._id), own: collection.userId.equals(userId), ownerName: owner?.displayName || 'Chủ bộ', grant: row ? teachingGrantDto(row) : null};
}
export async function requestTeaching(req: Request) {
  await ensureCollectionTeachingIndexes();
  const result = await userTransaction(req.user!.id, async session => {
    if (!await TeacherApplication.exists({userId: req.user!.id, status: 'APPROVED'}).session(session)) throw missing();
    const collection = await sharedCollection(req.params.code, session);
    if (collection.userId.equals(req.user!.id)) throw new AppError('Bạn được dạy bộ của mình mà không cần xin phép.', 403, 'COLLECTION_TEACHING_SELF');
    await lockUser(collection.userId, session);
    // Write the collection to serialize requests against unshare, deletion and moderation.
    await SignCollection.updateOne({_id: collection._id}, {$inc: {moderationVersion: 1}}, {session});
    let row = await CollectionTeachingGrant.findOne({collectionId: collection._id, teacherId: req.user!.id}).session(session);
    if (row && ['PENDING', 'APPROVED'].includes(row.status)) throw conflict();
    if (row) {row.set({status: 'PENDING', message: req.body.message ?? '', shareToken: req.params.code, reviewedAt: null, version: row.version + 1}); await row.save({session});}
    else row = (await CollectionTeachingGrant.create([{collectionId: collection._id, ownerId: collection.userId, teacherId: req.user!.id,
      message: req.body.message ?? '', shareToken: req.params.code}], {session}))[0];
    await audit(req, row, AuditAction.COLLECTION_TEACHING_REQUEST, session);
    const teacher = await User.findById(req.user!.id).select('displayName').session(session);
    await notice(row, row.ownerId, 'Có yêu cầu dùng bộ để dạy', `${teacher?.displayName || 'Giáo viên'} xin phép dùng bộ “${collection.name}”.`, `/app/tu-dien/bo-suu-tap/${collection._id}`, session);
    return teachingGrantDto(row);
  });
  changed(result.ownerId, result.teacherId); return result;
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
      if (!await TeacherApplication.exists({userId: row.teacherId, status: 'APPROVED'}).session(session)) throw conflict();
    }
    await SignCollection.updateOne({_id: collection._id}, {$inc: {moderationVersion: 1}}, {session});
    row.set({status: {approve: 'APPROVED', reject: 'REJECTED', revoke: 'REVOKED'}[action], reviewedAt: new Date(), version: row.version + 1});
    await row.save({session});
    await audit(req, row, {approve: AuditAction.COLLECTION_TEACHING_APPROVE, reject: AuditAction.COLLECTION_TEACHING_REJECT, revoke: AuditAction.COLLECTION_TEACHING_REVOKE}[action], session);
    const title = {approve: 'Bạn được phép dùng bộ để dạy', reject: 'Yêu cầu dùng bộ để dạy bị từ chối', revoke: 'Quyền dùng bộ để dạy đã bị thu hồi'}[action];
    await notice(row, row.teacherId, title, `Bộ “${collection.name}”. ${action === 'approve' ? 'Mở Không gian Giáo viên để chuẩn bị buổi dạy.' : 'Bạn hiện chưa được phép dạy bộ này.'}`,
      '/app/giao-vien', session);
    return teachingGrantDto(row);
  });
  if (action === 'revoke') await endGrantedPresentations(result.collectionId, result.teacherId);
  changed(result.ownerId, result.teacherId); return result;
}
export async function teachingRequests(userId: Types.ObjectId, id: Types.ObjectId, page: number) {
  await ownedCollection(userId, id);
  const filter = {collectionId: id, ownerId: userId};
  const [rows, total] = await Promise.all([CollectionTeachingGrant.find(filter).sort({_id: -1}).skip((page - 1) * 20).limit(20), CollectionTeachingGrant.countDocuments(filter)]);
  const names = await User.find({_id: {$in: rows.map(row => row.teacherId)}}).select('displayName').lean();
  return {items: rows.map(row => ({...teachingGrantDto(row), teacherName: names.find(user => user._id.equals(row.teacherId))?.displayName || 'Giáo viên'})), page, pages: Math.max(1, Math.ceil(total / 20))};
}
/** A rotated share capability never restores an older teaching approval. */
export async function teachingCollection(teacherId: Types.ObjectId, collectionId: string, session?: ClientSession) {
  if (!await User.exists({...activeUser, _id: teacherId}).session(session ?? null) || !await TeacherApplication.exists({userId: teacherId, status: 'APPROVED'}).session(session ?? null)) throw missing();
  const row = await SignCollection.findById(collectionId).select('+shareToken').session(session ?? null).lean();
  if (!row || !await User.exists({...activeUser, _id: row.userId}).session(session ?? null)) throw missing();
  if (!row.userId.equals(teacherId)) {
    if (!row.shareToken || row.moderationState === 'BLOCKED' || !await CollectionTeachingGrant.exists({collectionId: row._id, ownerId: row.userId, teacherId, status: 'APPROVED', shareToken: row.shareToken}).session(session ?? null)) throw missing();
  }
  return row as unknown as CollectionRow;
}
export async function teachingLesson(teacherId: Types.ObjectId, id: string, page: number) {
  const row = await teachingCollection(teacherId, id);
  const own = row.userId.equals(teacherId);
  const owner = await User.findById(row.userId).select('displayName').lean();
  return {...await collectionContents(row, page, '', own ? teacherId : undefined), shareCode: row.shareToken ?? '', readOnly: !own, attribution: own ? '' : owner?.displayName || 'Chủ bộ'};
}
export async function grantedCollections(teacherId: Types.ObjectId, page: number) {
  const filter = {teacherId, status: 'APPROVED'};
  const rows = await CollectionTeachingGrant.aggregate([
    {$match: filter}, {$lookup: {from: SignCollection.collection.name, localField: 'collectionId', foreignField: '_id', as: 'collection'}}, {$unwind: '$collection'},
    {$match: {'collection.moderationState': {$ne: 'BLOCKED'}, 'collection.shareToken': {$type: 'string'}, $expr: {$and: [{$eq: ['$shareToken', '$collection.shareToken']}, {$eq: ['$ownerId', '$collection.userId']}]}}},
    {$lookup: {from: User.collection.name, localField: 'ownerId', foreignField: '_id', pipeline: [{$match: {status: 'ACTIVE', isGuest: false, deletionPendingAt: {$exists: false}}}, {$project: {displayName: 1}}], as: 'owner'}}, {$unwind: '$owner'},
    {$sort: {_id: -1}}, {$facet: {items: [{$skip: (page - 1) * 20}, {$limit: 20}, {$project: {collectionId: 1, name: '$collection.name', ownerName: '$owner.displayName'}}], count: [{$count: 'total'}]}},
  ]);
  return {items: rows[0].items.map((row: {_id: Types.ObjectId; collectionId: Types.ObjectId; name: string; ownerName: string}) => ({id: String(row._id), collectionId: String(row.collectionId), name: row.name, ownerName: row.ownerName})), page, pages: Math.max(1, Math.ceil((rows[0].count[0]?.total ?? 0) / 20))};
}
export async function endGrantedPresentations(collectionId: string, teacherId?: string) {
  const db = CollectionTeachingGrant.db.db!;
  const filter = {collectionId, ended: false, ...(teacherId ? {userId: teacherId} : {})};
  const rows = await db.collection('presentation_sessions').find(filter).project({id: 1}).toArray();
  await db.collection('presentation_sessions').updateMany(filter, {$set: {ended: true, expiresAt: new Date()}});
  await Promise.all(rows.map(row => realtimeBus.publish(`presentation:${row.id}`, 'position').catch(() => undefined)));
}
export async function revokeCollectionTeaching(collectionId: Types.ObjectId, session: ClientSession) {
  const rows = await CollectionTeachingGrant.find({collectionId, status: {$in: ['PENDING', 'APPROVED']}}).session(session);
  for (const row of rows) {
    row.set({status: 'REVOKED', reviewedAt: new Date(), version: row.version + 1}); await row.save({session});
    await AuditLog.create([{userId: row.ownerId, action: AuditAction.COLLECTION_TEACHING_REVOKE, resourceType: 'CollectionTeachingGrant', resourceId: row._id,
      details: {reason: 'COLLECTION_UNSHARED', collectionId: String(collectionId), version: row.version}, success: true}], {session});
    await notice(row, row.teacherId, 'Bộ đã ngừng chia sẻ', 'Quyền dùng bộ để dạy không còn hiệu lực. Bạn cần xin phép lại khi chủ bộ chia sẻ trở lại.', '/app/giao-vien', session);
  }
  return rows.map(row => String(row.teacherId));
}
