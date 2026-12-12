import mongoose, {ClientSession, Types} from 'mongoose';
import {Classroom, ClassMembership, ClassInvitation} from '../models/Class.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {UserNotification} from '../models/Notification.model';
import {authClock} from './auth-clock';
import {disabledClassCodes} from './class-policy';

const zero = new Types.ObjectId('000000000000000000000000');
export async function expireClassPending(classId: Types.ObjectId, session: ClientSession, now = authClock.now()) {
  const expired = await ClassMembership.deleteMany({classId, state: 'PENDING', role: 'STUDENT', pendingExpiresAt: {$lte: now}}, {session});
  if (expired.deletedCount) await Classroom.updateOne({_id: classId}, {$inc: {pendingCount: -expired.deletedCount}}, {session});
}
export async function clearClassNotices(userId: Types.ObjectId, classId: Types.ObjectId, session: ClientSession, budget: {maxTimeMS?: number} = {}) {
  await UserNotification.deleteMany({userId, kind: /^CLASS_/, key: {$regex: `^CLASS:${classId}:`}}, {session, ...budget});
}
/** Both deletion entry points call this inside their existing account transaction/fence. */
export async function detachClassroomAccount(userId: Types.ObjectId, session: ClientSession, now: Date, budget: () => {maxTimeMS?: number} = () => ({})) {
  const owned = await Classroom.find({ownerUserId: userId}).select('_id status retentionUntil').session(session).setOptions(budget());
  for (const row of owned) {
    await Classroom.updateOne({_id: row._id}, {$set: {ownerUserId: zero, status: 'ARCHIVED', ...disabledClassCodes,
      ...(row.status === 'ACTIVE' ? {archivedAt: now, retentionUntil: new Date(+now + 90 * 86400000)} : {})}}, {session, ...budget()});
    await ClassInvitation.deleteMany({classId: row._id}, {session, ...budget()});
    await ClassMembership.updateMany({classId: row._id}, {$unset: {teacherDisplayName: 1, teacherNote: 1}}, {session, ...budget()});
  }
  const memberships = await ClassMembership.find({userId, role: 'STUDENT', state: {$in: ['ACTIVE', 'PENDING']}}).session(session).setOptions(budget());
  for (const member of memberships) {
    await Classroom.updateOne({_id: member.classId}, {$inc: {[member.state === 'ACTIVE' ? 'memberCount' : 'pendingCount']: -1}}, {session, ...budget()});
    await clearClassNotices(userId, member.classId, session, budget());
  }
  await ClassInvitation.deleteMany({$or: [{userId}, {invitedBy: userId}]}, {session, ...budget()});
  await ClassMembership.deleteMany({userId}, {session, ...budget()});
  await TeacherApplication.updateOne({userId}, {$set: {activeClassCount: 0}}, {session, ...budget()});
}
/** Bounded, retry-safe cleanup; single-instance deployment, like the account deletion job. */
export async function sweepClassrooms(now = authClock.now()) {
  const deadline = Date.now() + 10000;
  const pending = await ClassMembership.find({state: 'PENDING', pendingExpiresAt: {$lte: now}}).select('classId').limit(100).maxTimeMS(3000);
  for (const classId of new Set(pending.map(row => String(row.classId)))) {
    if (Date.now() >= deadline) break;
    await mongoose.connection.transaction(session => expireClassPending(new Types.ObjectId(classId), session, now));
  }
  const archived = await Classroom.find({status: 'ARCHIVED', retentionUntil: {$lte: now}}).select('_id').limit(30).maxTimeMS(3000);
  for (const row of archived) {
    if (Date.now() >= deadline) break;
    await mongoose.connection.transaction(async session => {
      if (!(await Classroom.deleteOne({_id: row._id, status: 'ARCHIVED', retentionUntil: {$lte: now}}, {session})).deletedCount) return;
      await ClassMembership.deleteMany({classId: row._id}, {session});
      await ClassInvitation.deleteMany({classId: row._id}, {session});
      await UserNotification.deleteMany({kind: /^CLASS_/, key: {$regex: `^CLASS:${row._id}:`}}, {session});
    });
  }
}
export async function startClassroomJob() {
  let running: Promise<void> | undefined;
  const sweep = () => running ??= sweepClassrooms().catch(() => {console.warn('Classroom cleanup unavailable');}).finally(() => {running = undefined;});
  await sweep();
  const timer = setInterval(() => {void sweep();}, 6 * 3600000); timer.unref();
  return async () => {clearInterval(timer); await running;};
}
