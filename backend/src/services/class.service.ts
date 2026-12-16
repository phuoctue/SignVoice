import {Request} from 'express';
import {ClientSession, Types} from 'mongoose';
import {Classroom, ClassMembership, ClassInvitation, Assignment, type ClassroomDocument} from '../models/Class.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {UserNotification} from '../models/Notification.model';
import {UserSettings} from '../models/UserSettings.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {userTransaction} from './user-data.service';
import {authClock} from './auth-clock';
import {publishRealtime} from './realtime.service';
import {classTeacherProfile, eligibleClassMembers, loadClassForTeacher} from './class-access.service';
import {classConsentVersion, disabledClassCodes, classCodeHash, generateClassCode} from './class-policy';

export type ClassMutation = {session: ClientSession; notify: Set<string>};
export async function mutateClass<T>(req: Request, operation: (context: ClassMutation) => Promise<T>) {
  const notify = new Set<string>([String(req.user!.id)]);
  const result = await userTransaction(req.user!.id, session => operation({session, notify}));
  for (const userId of notify) {publishRealtime(userId, 'classroom'); publishRealtime(userId, 'notification');}
  return result;
}
export async function classAudit(req: Request, context: ClassMutation, action: AuditAction, resourceId: Types.ObjectId, details: Record<string, unknown> = {}) {
  await AuditLog.create([{userId: req.user!.id, actorRole: req.user!.role, action, resourceType: 'Class', resourceId,
    details, success: true}], {session: context.session});
}
export async function classNotice(context: ClassMutation, userId: Types.ObjectId, classId: Types.ObjectId, kind: 'CLASS_INVITATION' | 'CLASS_JOIN_APPROVED' | 'CLASS_MEMBER_REMOVED', key: string, name: string) {
  const settings = await UserSettings.findOne({userId}).session(context.session);
  context.notify.add(String(userId));
  if (settings?.notificationsEnabled === false) return;
  const english = settings?.language === 'en';
  const copy = {
    CLASS_INVITATION: english ? ['Class invitation', `You are invited to ${name}. Review the consent screen before joining.`] : ['Lời mời tham gia lớp', `Bạn được mời vào lớp ${name}. Xem nội dung đồng ý trước khi tham gia.`],
    CLASS_JOIN_APPROVED: english ? ['Class request approved', `You can now join ${name}.`] : ['Đã duyệt tham gia lớp', `Bạn đã được tham gia lớp ${name}.`],
    CLASS_MEMBER_REMOVED: english ? ['Class membership updated', `You are no longer in ${name}. Your personal learning data is retained.`] : ['Cập nhật thành viên lớp', `Bạn không còn trong lớp ${name}. Dữ liệu học cá nhân của bạn vẫn được giữ.`],
  }[kind];
  await UserNotification.updateOne({userId, key: `CLASS:${classId}:${key}`}, {$setOnInsert: {kind, title: copy[0], body: copy[1],
    route: '/app/lop-cua-toi', read: false, expiresAt: new Date(+authClock.now() + (kind === 'CLASS_INVITATION' ? 7 : 30) * 86400000)}}, {upsert: true, session: context.session});
}
export async function classDto(row: ClassroomDocument, session: ClientSession | null = null) {
  return {id: String(row._id), name: row.name, description: row.description, level: row.level, joinMode: row.joinMode, status: row.status,
    studentCount: row.status === 'ACTIVE' ? (await eligibleClassMembers(row._id, 'ACTIVE', session)).length : 0,
    pendingCount: row.status === 'ACTIVE' ? (await eligibleClassMembers(row._id, 'PENDING', session)).length : 0,
    joinCodeActive: Boolean(row.joinCodeHash && row.joinCodeExpiresAt && +row.joinCodeExpiresAt > +authClock.now()), joinCodeExpiresAt: row.joinCodeExpiresAt,
    consentVersion: classConsentVersion, retentionUntil: row.retentionUntil, createdAt: row.createdAt};
}
async function newCode(row: ClassroomDocument, days: number | undefined, session: ClientSession) {
  const max = row.joinMode === 'OPEN' ? 7 : 30;
  if (days && days > max) throw new AppError('Mã tự vào lớp chỉ có thời hạn tối đa 7 ngày.', 422, 'VALIDATION_ERROR');
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = generateClassCode(), hash = classCodeHash(code);
    if (await Classroom.exists({$or: [{joinCodeHash: hash}, {previousJoinCodeHash: hash}]}).session(session)) continue;
    const now = authClock.now();
    row.set({previousJoinCodeHash: row.joinCodeHash, previousJoinCodeExpiresAt: row.joinCodeHash && row.joinCodeExpiresAt ? new Date(Math.min(+row.joinCodeExpiresAt, +now + 600000)) : null,
      joinCodeHash: hash, joinCodeExpiresAt: new Date(+now + (days ?? (row.joinMode === 'OPEN' ? 7 : 14)) * 86400000)});
    return code;
  }
  throw new AppError('Chưa tạo được mã lớp. Vui lòng thử lại.', 503, 'CLASS_CODE_UNAVAILABLE');
}
export async function createClass(req: Request) {
  return mutateClass(req, async context => {
    const profile = await classTeacherProfile(req.user!.id, context.session);
    const cap = profile.status === 'APPROVED' ? 10 : 1;
    const lock = await TeacherApplication.updateOne({_id: profile._id, $or: [{activeClassCount: {$lt: cap}}, {activeClassCount: {$exists: false}}]}, {$inc: {activeClassCount: 1}}, {session: context.session});
    if (!lock.matchedCount) throw new AppError('Bạn đã đạt giới hạn số lớp đang mở.', 409, 'CLASS_LIMIT_REACHED');
    const row = new Classroom({...req.body, ownerUserId: req.user!.id, consentVersion: classConsentVersion});
    const code = await newCode(row, undefined, context.session); await row.save({session: context.session});
    await ClassMembership.create([{classId: row._id, userId: req.user!.id, role: 'TEACHER', state: 'ACTIVE', joinedAt: authClock.now()}], {session: context.session});
    await classAudit(req, context, AuditAction.CLASS_CREATE, row._id);
    return {class: await classDto(row, context.session), joinCode: code, joinCodeExpiresAt: row.joinCodeExpiresAt};
  });
}
export async function listClasses(req: Request) {
  await classTeacherProfile(req.user!.id);
  const limit = Number(req.query.limit ?? 60);
  const bound = await ClassMembership.find({userId: req.user!.id, role: 'TEACHER', state: 'ACTIVE'}).distinct('classId');
  const rows = await Classroom.find({ownerUserId: req.user!.id, _id: {$in: bound, ...(req.query.cursor ? {$gt: req.query.cursor} : {})}}).sort({_id: 1}).limit(limit + 1);
  const items = [];
  for (const row of rows.slice(0, limit)) items.push(await classDto(row));
  return {items, nextCursor: rows.length > limit ? String(rows[limit - 1]._id) : null};
}
export async function updateClass(req: Request, action: 'update' | 'archive' | 'rotate' | 'disable') {
  return mutateClass(req, async context => {
    const {row} = await loadClassForTeacher(req.params.id, req.user!.id, context.session, action !== 'archive');
    let code: string | undefined;
    if (action === 'update') {
      row.set(req.body);
      if (row.joinMode === 'OPEN') for (const key of ['joinCodeExpiresAt', 'previousJoinCodeExpiresAt'] as const) {
        if (row[key]) row[key] = new Date(Math.min(+row[key]!, +authClock.now() + 7 * 86400000));
      }
    } else if (action === 'rotate') code = await newCode(row, req.body.expiresInDays, context.session);
    else if (action === 'disable') row.set(disabledClassCodes);
    else {
      if (row.status === 'ARCHIVED') return classDto(row, context.session);
      row.set({status: 'ARCHIVED', archivedAt: authClock.now(), retentionUntil: new Date(+authClock.now() + 90 * 86400000), ...disabledClassCodes});
      await Assignment.updateMany({classId: row._id, status: 'ACTIVE'}, {$set: {status: 'CANCELLED'}}, {session: context.session});
      await TeacherApplication.updateOne({userId: req.user!.id, activeClassCount: {$gt: 0}}, {$inc: {activeClassCount: -1}}, {session: context.session});
      const members = await ClassMembership.find({classId: row._id}).select('userId').session(context.session);
      for (const member of members) context.notify.add(String(member.userId));
      await ClassInvitation.deleteMany({classId: row._id}, {session: context.session});
    }
    await row.save({session: context.session});
    await classAudit(req, context, {update: AuditAction.CLASS_UPDATE, archive: AuditAction.CLASS_ARCHIVE, rotate: AuditAction.CLASS_CODE_ROTATE, disable: AuditAction.CLASS_CODE_DISABLE}[action], row._id);
    return code ? {joinCode: code, joinCodeExpiresAt: row.joinCodeExpiresAt} : action === 'disable' ? {joinCodeActive: false} : classDto(row, context.session);
  });
}
