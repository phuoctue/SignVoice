import {ClientSession, Types} from 'mongoose';
import {Request} from 'express';
import {AuditLog, AuditAction, AuditSeverity} from '../models/AuditLog.model';
import {Classroom, ClassMembership} from '../models/Class.model';
import {User, AccountStatus} from '../models/User.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {AppError} from '../common/errors/AppError';
import {authClock} from './auth-clock';
import {classConsentVersion} from './class-policy';

export const classMissing = () => new AppError('Không tìm thấy lớp học hoặc thành viên.', 404, 'NOT_FOUND');
export const activeAccount = {status: AccountStatus.ACTIVE, isGuest: false, deletionPendingAt: {$exists: false}};
export async function lockClassAccount(id: Types.ObjectId, session: ClientSession) {
  if (!(await User.updateOne({_id: id, ...activeAccount}, {$inc: {dataVersion: 1}}, {session})).matchedCount) throw classMissing();
}
export async function classTeacherProfile(id: Types.ObjectId, session: ClientSession | null = null) {
  const profile = await TeacherApplication.findOne({userId: id}).session(session);
  if (profile?.status === 'REVOKED' || profile?.classroomAccessSuspended) throw new AppError('Quyền giáo viên đã bị thu hồi.', 403, 'TEACHER_SUSPENDED');
  if (!profile || !['APPROVED', 'PENDING'].includes(profile.status)) throw new AppError('Bạn chưa được duyệt làm giáo viên.', 403, 'TEACHER_NOT_VERIFIED');
  if (!await User.exists({_id: id, ...activeAccount}).session(session)) throw new AppError('Tài khoản đang chờ xóa hoặc không hoạt động.', 423, 'ACCOUNT_DELETION_PENDING');
  return profile;
}
export async function loadClassForTeacher(id: string, userId: Types.ObjectId, session: ClientSession | null = null, writing = false) {
  const row = await Classroom.findById(id).session(session);
  if (!row) throw classMissing();
  if (!row.ownerUserId.equals(userId)) {
    if (await ClassMembership.exists({classId: row._id, userId, state: {$in: ['ACTIVE', 'PENDING']}}).session(session)) {
      throw new AppError('Thao tác này dành cho giáo viên chủ lớp.', 403, 'CLASS_ROLE_FORBIDDEN');
    }
    throw classMissing();
  }
  const profile = await classTeacherProfile(userId, session);
  if (!await classOwnerBound(row._id, userId, session)) throw classMissing();
  if (writing && row.status !== 'ACTIVE') throw new AppError('Lớp đã được lưu trữ.', 409, 'CLASS_ARCHIVED');
  return {row, profile};
}
export async function classOwnerBound(classId: Types.ObjectId, userId: Types.ObjectId, session: ClientSession | null = null) {
  return Boolean(await ClassMembership.exists({classId, userId, role: 'TEACHER', state: 'ACTIVE'}).session(session));
}
export async function eligibleClassMembers(classId: Types.ObjectId, state: 'ACTIVE' | 'PENDING', session: ClientSession | null = null) {
  const members = await ClassMembership.find({classId, role: 'STUDENT', state, consentVersion: classConsentVersion,
    consentAt: {$ne: null}, eligibilityConfirmedAt: {$ne: null}, ...(state === 'PENDING' ? {pendingExpiresAt: {$gt: authClock.now()}} : {})}).session(session).sort({_id: 1});
  const users = await User.find({_id: {$in: members.map(member => member.userId)}, ...activeAccount}).select('_id').session(session);
  const ids = new Set(users.map(user => String(user._id)));
  return members.filter(member => ids.has(String(member.userId)) && Boolean(member.classAlias));
}
export function safeTeacherName(name?: string | null) {
  return name && !/@|http|\p{Cc}/iu.test(name) ? name : 'Giáo viên';
}
const denialTimes = new Map<string, number>();
export async function recordClassDenial(req: Request, codeLimit = false) {
  const userId = String(req.user!.id), now = +authClock.now();
  for (const [key, time] of denialTimes) if (time <= now - 60000) denialTimes.delete(key);
  if (denialTimes.has(userId) || denialTimes.size >= 10000) return;
  if (!codeLimit && (!req.route.path.startsWith('/classes/') || !await Classroom.exists({_id: req.params.id}) ||
    await ClassMembership.exists({classId: req.params.id, userId: req.user!.id}))) return;
  denialTimes.set(userId, now);
  await AuditLog.create({userId: req.user!.id, actorRole: req.user!.role, action: AuditAction.SECURITY_ALERT, severity: AuditSeverity.WARNING,
    success: false, resourceType: 'Class', details: {route: req.route.path, ...(codeLimit ? {reason: 'CLASS_CODE_RATE_LIMITED'} : {classId: req.params.id})}});
}
