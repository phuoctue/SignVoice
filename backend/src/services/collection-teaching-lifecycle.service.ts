import {ClientSession, Types} from 'mongoose';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {UserNotification} from '../models/Notification.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {realtimeBus} from './realtime-bus.service';
import {authClock} from './auth-clock';
import {SignCollection} from '../models/SignCollection.model';
import {publishRealtime} from './realtime.service';

type Grant = InstanceType<typeof CollectionTeachingGrant>;
export async function notice(row: Grant, userId: Types.ObjectId, title: string, body: string, route: string, session: ClientSession) {
  await UserNotification.create([{userId, key: `COLLECTION_TEACHING:${row.id}:${row.version}`, kind: 'TEACHER',
    title, body, route, read: false, expiresAt: new Date(Date.now() + 90 * 86400000)}], {session});
}
export async function collectionCopies(collectionId: string | Types.ObjectId): Promise<{_id: Types.ObjectId; userId: Types.ObjectId}[]> {
  const copies = await SignCollection.aggregate([{$match: {_id: new Types.ObjectId(collectionId)}},
    {$graphLookup: {from: SignCollection.collection.name, startWith: '$_id', connectFromField: '_id', connectToField: 'importedFrom', as: 'copies', maxDepth: 99}}, {$project: {'copies._id': 1, 'copies.userId': 1}}]);
  return copies[0]?.copies ?? [];
}
export async function endGrantedPresentations(collectionId: string, teacherId?: string, exemptUsers: string[] = []) {
  const db = CollectionTeachingGrant.db.db!;
  const copies = await collectionCopies(collectionId);
  const ids = [collectionId, ...copies.map(row => String(row._id))];
  const filter = {collectionId: {$in: ids}, ended: false, ...(teacherId ? {userId: teacherId} : exemptUsers.length ? {userId: {$nin: exemptUsers}} : {})};
  const rows = await db.collection('presentation_sessions').find(filter).project({id: 1, userId: 1}).toArray();
  await db.collection('presentation_sessions').updateMany(filter, {$set: {ended: true, expiresAt: new Date()}});
  await Promise.all(rows.map(row => realtimeBus.publish(`presentation:${row.id}`, 'position').catch(() => undefined)));
  for (const userId of new Set(rows.map(row => String(row.userId)))) publishRealtime(userId, 'collection-teaching');
}
export async function revokeCollectionTeaching(collectionId: Types.ObjectId, session: ClientSession) {
  const rows = await CollectionTeachingGrant.find({collectionId, status: {$in: ['PENDING', 'APPROVED']}}).session(session);
  for (const row of rows) {
    row.set({status: 'REVOKED', reviewedAt: authClock.now(), version: row.version + 1}); await row.save({session});
    await AuditLog.create([{userId: row.ownerId, action: AuditAction.COLLECTION_TEACHING_REVOKE, resourceType: 'CollectionTeachingGrant', resourceId: row._id,
      details: {reason: 'COLLECTION_UNSHARED', collectionId: String(collectionId), version: row.version}, success: true}], {session});
    await notice(row, row.teacherId, 'Bộ đã ngừng chia sẻ', row.kind === 'LEARN' ? 'Quyền lưu mới đã dừng. Bản đã lưu vẫn học được.' : 'Quyền dùng bộ để dạy không còn hiệu lực. Bạn cần xin phép lại khi chủ bộ chia sẻ trở lại.', row.kind === 'LEARN' ? '/app/tu-dien/bo-suu-tap' : '/app/giao-vien', session);
  }
  return rows.map(row => String(row.teacherId));
}
