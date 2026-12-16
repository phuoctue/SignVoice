import mongoose, {ClientSession, Types} from 'mongoose';
import {Classroom, ClassMembership, ClassInvitation, Assignment, AssignmentProgress} from '../models/Class.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {UserNotification} from '../models/Notification.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {authClock} from './auth-clock';
import {disabledClassCodes} from './class-policy';

const zero = new Types.ObjectId('000000000000000000000000');
export async function expireClassPending(classId: Types.ObjectId, session: ClientSession, now = authClock.now(), budget: () => {maxTimeMS?: number; signal?: AbortSignal} = () => ({})) {
  const expired = await ClassMembership.deleteMany({classId, state: 'PENDING', role: 'STUDENT', pendingExpiresAt: {$lte: now}}, {session, ...budget()});
  if (expired.deletedCount) await Classroom.updateOne({_id: classId}, {$inc: {pendingCount: -expired.deletedCount}}, {session, ...budget()});
}
export async function clearClassNotices(userId: Types.ObjectId, classId: Types.ObjectId, session: ClientSession, budget: {maxTimeMS?: number} = {}) {
  await UserNotification.deleteMany({userId, kind: /^CLASS_/, key: {$regex: `^CLASS:${classId}:`}}, {session, ...budget});
  const assignments = await Assignment.find({classId}).select('_id').session(session).setOptions(budget);
  await UserNotification.deleteMany({userId, kind: /^ASSIGNMENT_/, route: {$in: assignments.map(a => `/assignments/${a._id}`)}}, {session, ...budget});
  await AssignmentProgress.deleteMany({classId, userId}, {session, ...budget});
}
/** Both deletion entry points call this inside their existing account transaction/fence. */
export async function detachClassroomAccount(userId: Types.ObjectId, session: ClientSession, now: Date, budget: () => {maxTimeMS?: number} = () => ({})) {
  const owned = await Classroom.find({ownerUserId: userId}).select('_id status retentionUntil').session(session).setOptions(budget());
  for (const row of owned) {
    await Classroom.updateOne({_id: row._id}, {$set: {ownerUserId: zero, status: 'ARCHIVED', ...disabledClassCodes,
      ...(row.status === 'ACTIVE' ? {archivedAt: now, retentionUntil: new Date(+now + 90 * 86400000)} : {})}}, {session, ...budget()});
    await ClassInvitation.deleteMany({classId: row._id}, {session, ...budget()});
    await Assignment.updateMany({classId: row._id, status: 'ACTIVE'}, {$set: {status: 'CANCELLED'}}, {session, ...budget()});
    await ClassMembership.updateMany({classId: row._id}, {$unset: {teacherDisplayName: 1, teacherNote: 1}}, {session, ...budget()});
  }
  const memberships = await ClassMembership.find({userId, role: 'STUDENT', state: {$in: ['ACTIVE', 'PENDING']}}).session(session).setOptions(budget());
  for (const member of memberships) {
    await Classroom.updateOne({_id: member.classId}, {$inc: {[member.state === 'ACTIVE' ? 'memberCount' : 'pendingCount']: -1}}, {session, ...budget()});
    await clearClassNotices(userId, member.classId, session, budget());
  }
  await ClassInvitation.deleteMany({$or: [{userId}, {invitedBy: userId}]}, {session, ...budget()});
  await ClassMembership.deleteMany({userId}, {session, ...budget()});
  await AssignmentProgress.deleteMany({userId}, {session, ...budget()});
  await Assignment.updateMany({createdBy: userId}, {$set: {createdBy: zero}}, {session, ...budget()});
  await TeacherApplication.updateMany({reviewedBy: userId}, {$set: {reviewedBy: null}}, {session, ...budget()});
  await TeacherApplication.updateOne({userId}, {$set: {activeClassCount: 0}}, {session, ...budget()});
}
/** Bounded, retry-safe cleanup; single-instance deployment, like the account deletion job. */
export async function sweepClassrooms(now = authClock.now(), deadline = Date.now() + 30000) {
  const remaining = Math.max(1, deadline - Date.now());
  const workDeadline = deadline - Math.min(1000, Math.floor(remaining / 10));
  const signal = AbortSignal.timeout(Math.max(1, workDeadline - Date.now()));
  const rollbackSignal = AbortSignal.timeout(remaining);
  const budget = () => {
    const remaining = workDeadline - Date.now();
    if (remaining <= 0) throw new Error('Classroom cleanup deadline exhausted');
    signal.throwIfAborted();
    return {maxTimeMS: remaining, signal};
  };
  const transaction = async (operation: (session: ClientSession) => Promise<void>) => {
    // Failed batches retry on the next sweep, never in an unbounded driver transaction loop.
    const session = await mongoose.startSession();
    // shortcut: driver 7.9 hides state transitions in its types; replace when commit/abort support AbortSignal.
    const transition = (value: 'TRANSACTION_COMMITTED' | 'TRANSACTION_ABORTED') =>
      (session as ClientSession & {transaction: {transition(value: 'TRANSACTION_COMMITTED' | 'TRANSACTION_ABORTED'): void}}).transaction.transition(value);
    try {
      session.startTransaction({maxCommitTimeMS: budget().maxTimeMS});
      await operation(session);
      // The driver commit helper has no AbortSignal support; issue its command with the sweep signal.
      const remaining = budget().maxTimeMS;
      await mongoose.connection.db!.admin().command({commitTransaction: 1, maxTimeMS: remaining, writeConcern: {w: 'majority', wtimeout: remaining}}, {session, signal});
      transition('TRANSACTION_COMMITTED');
    } finally {
      try {
        if (session.inTransaction()) {
          // Reserve rollback time inside the same sweep deadline.
          try {await mongoose.connection.db!.admin().command({abortTransaction: 1}, {session, signal: rollbackSignal});}
          finally {
            // Match the driver's state transition so endSession cannot issue an unbounded second abort.
            transition('TRANSACTION_ABORTED');
          }
        }
      } finally {await session.endSession();}
    }
  };
  const pending = await ClassMembership.find({state: 'PENDING', pendingExpiresAt: {$lte: now}}).select('classId').limit(100).setOptions(budget());
  for (const classId of new Set(pending.map(row => String(row.classId)))) {
    await transaction(session => expireClassPending(new Types.ObjectId(classId), session, now, budget));
  }
  const archived = await Classroom.find({status: 'ARCHIVED', retentionUntil: {$lte: now}}).select('_id').limit(20).setOptions(budget());
  for (const row of archived) {
    await transaction(async session => {
      if (!await Classroom.exists({_id: row._id, status: 'ARCHIVED', retentionUntil: {$lte: now}}).session(session).setOptions(budget())) return;
      const assigned = await Assignment.find({classId: row._id}).select('_id').session(session).setOptions(budget());
      const progress = await AssignmentProgress.deleteMany({classId: row._id}, {session, ...budget()});
      const assignments = await Assignment.deleteMany({classId: row._id}, {session, ...budget()});
      const memberships = await ClassMembership.deleteMany({classId: row._id}, {session, ...budget()});
      const invitations = await ClassInvitation.deleteMany({classId: row._id}, {session, ...budget()});
      const notifications = await UserNotification.deleteMany({$or: [{kind: /^CLASS_/, key: {$regex: `^CLASS:${row._id}:`}},
        {kind: /^ASSIGNMENT_/, route: {$in: assigned.map(a => `/assignments/${a._id}`)}}]}, {session, ...budget()});
      await Classroom.deleteOne({_id: row._id}, {session, ...budget()});
      const audit = await mongoose.connection.db!.command({insert: AuditLog.collection.name, documents: [new AuditLog({action: AuditAction.CLASS_DATA_PURGE, resourceType: 'Class', success: true,
        details: {classes: 1, memberships: memberships.deletedCount, invitations: invitations.deletedCount, notifications: notifications.deletedCount,
          assignments: assignments.deletedCount, assignmentProgress: progress.deletedCount}}).toObject()], maxTimeMS: budget().maxTimeMS}, {session, signal});
      if (audit.writeErrors?.length || audit.writeConcernError) throw new Error('Classroom purge audit write failed');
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
