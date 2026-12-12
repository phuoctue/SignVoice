import {ClientSession, Types} from 'mongoose';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {UserNotification} from '../models/Notification.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {realtimeBus} from './realtime-bus.service';
import {authClock} from './auth-clock';

type Grant = InstanceType<typeof CollectionTeachingGrant>;
export async function notice(row: Grant, userId: Types.ObjectId, title: string, body: string, route: string, session: ClientSession) {
  await UserNotification.create([{userId, key: `COLLECTION_TEACHING:${row.id}:${row.version}`, kind: 'TEACHER',
    title, body, route, read: false, expiresAt: new Date(Date.now() + 90 * 86400000)}], {session});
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
    row.set({status: 'REVOKED', reviewedAt: authClock.now(), version: row.version + 1}); await row.save({session});
    await AuditLog.create([{userId: row.ownerId, action: AuditAction.COLLECTION_TEACHING_REVOKE, resourceType: 'CollectionTeachingGrant', resourceId: row._id,
      details: {reason: 'COLLECTION_UNSHARED', collectionId: String(collectionId), version: row.version}, success: true}], {session});
    await notice(row, row.teacherId, 'Bộ đã ngừng chia sẻ', 'Quyền dùng bộ để dạy không còn hiệu lực. Bạn cần xin phép lại khi chủ bộ chia sẻ trở lại.', '/app/giao-vien', session);
  }
  return rows.map(row => String(row.teacherId));
}
