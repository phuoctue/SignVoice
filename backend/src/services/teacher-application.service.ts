import {Request} from 'express';
import {Types} from 'mongoose';
import {TeacherApplication, teacherStatuses} from '../models/TeacherApplication.model';
import {User, AccountStatus} from '../models/User.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {userTransaction, missing} from './user-data.service';
import {administratorTransaction} from './administrator-transaction.service';
import {ensureTeacherApplicationIndexes} from './teacher-indexes.service';
import {authClock} from './auth-clock';

export const teacherReapplyCooldownMs = 24 * 60 * 60 * 1000;

type Application = NonNullable<Awaited<ReturnType<typeof TeacherApplication.findOne>>>;
export function teacherApplicationDto(row: Application) {
  return {id: String(row._id), userId: String(row.userId), displayName: row.displayName,
    organisation: row.organisation, role: row.role, ...(row.isDeaf === undefined ? {} : {isDeaf: row.isDeaf}),
    message: row.message, status: row.status, reviewedBy: row.reviewedBy ? String(row.reviewedBy) : null,
    reviewedAt: row.reviewedAt, reviewReason: row.reviewReason, createdAt: row.createdAt, updatedAt: row.updatedAt, version: row.version};
}
const conflict = () => new AppError('Đơn đã thay đổi. Vui lòng tải lại trước khi xét duyệt.', 409, 'TEACHER_REVIEW_CONFLICT');
const audit = (req: Request, row: Application, action: AuditAction) => ({
  userId: req.user!.id, actorRole: req.user!.role, action, resourceType: 'TeacherApplication', resourceId: row._id,
  details: {status: row.status, version: row.version, reason: row.reviewReason},
  ipAddress: req.ip, userAgent: req.get('User-Agent')?.slice(0, 500), success: true,
});
export async function applyForTeacher(req: Request) {
  await ensureTeacherApplicationIndexes();
  return userTransaction(req.user!.id, async session => {
    let row = await TeacherApplication.findOne({userId: req.user!.id}).session(session);
    if (row && !['REJECTED', 'REVOKED'].includes(row.status)) {
      throw new AppError('Bạn đã gửi đơn đăng ký. Vui lòng chờ kết quả xét duyệt.', 409, 'TEACHER_APPLICATION_EXISTS');
    }
    if (row) {
      const retryAt = +(row.reviewedAt ?? row.updatedAt) + teacherReapplyCooldownMs;
      if (+authClock.now() < retryAt) {
        throw new AppError(`Vui lòng chờ đến ${new Date(retryAt).toLocaleString('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh'})} (giờ Việt Nam) để gửi lại đơn sau khi bị từ chối hoặc thu hồi.`, 409, 'TEACHER_REAPPLY_COOLDOWN');
      }
      row.set({...req.body, isDeaf: req.body.isDeaf, status: 'PENDING', reviewedBy: null, reviewedAt: null, reviewReason: '', version: row.version + 1});
      await row.save({session});
    } else {
      row = (await TeacherApplication.create([{...req.body, userId: req.user!.id}], {session}))[0];
    }
    await AuditLog.create([audit(req, row, AuditAction.TEACHER_APPLY)], {session});
    return teacherApplicationDto(row);
  });
}
export async function reviewTeacher(req: Request, action: 'approve' | 'reject' | 'revoke') {
  return administratorTransaction(async session => {
    const row = await TeacherApplication.findById(req.params.id).session(session);
    if (!row) throw missing();
    if (action === 'approve' && row.userId.equals(req.user!.id)) {
      throw new AppError('Bạn không thể tự duyệt đơn của mình. Vui lòng nhờ quản trị viên khác xét duyệt.', 403, 'TEACHER_SELF_APPROVAL_FORBIDDEN');
    }
    if (row.version !== req.body.version) throw conflict();
    const next = {approve: 'APPROVED', reject: 'REJECTED', revoke: 'REVOKED'} as const;
    const allowed = action === 'approve' ? ['PENDING', 'REJECTED', 'REVOKED'] : action === 'reject' ? ['PENDING'] : ['APPROVED'];
    if (!allowed.includes(row.status)) throw new AppError('Không thể thực hiện thao tác này với trạng thái hiện tại.', 409, 'TEACHER_TRANSITION_INVALID');
    // Serialize with account deletion/resubmission so an inactive account cannot gain access.
    const lock = await User.updateOne({_id: row.userId, status: AccountStatus.ACTIVE, isGuest: false, deletionPendingAt: {$exists: false}}, {$inc: {dataVersion: 1}}, {session});
    if (!lock.matchedCount) throw missing();
    row.set({status: next[action], reviewedBy: req.user!.id, reviewedAt: authClock.now(), reviewReason: req.body.reason ?? '', version: row.version + 1});
    await row.save({session});
    await AuditLog.create([audit(req, row, {approve: AuditAction.TEACHER_APPROVE, reject: AuditAction.TEACHER_REJECT, revoke: AuditAction.TEACHER_REVOKE}[action])], {session});
    return teacherApplicationDto(row);
  });
}
export async function listTeacherApplications(status: typeof teacherStatuses[number] | undefined, cursor: string | undefined, limit: number) {
  const rows = await TeacherApplication.find({...status ? {status} : {}, ...cursor ? {_id: {$gt: new Types.ObjectId(cursor)}} : {}})
    .sort({_id: 1}).limit(limit + 1);
  return {items: rows.slice(0, limit).map(teacherApplicationDto), nextCursor: rows.length > limit ? String(rows[limit - 1]._id) : null};
}
