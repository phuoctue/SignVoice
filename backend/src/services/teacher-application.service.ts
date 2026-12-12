import {Request} from 'express';
import {Types} from 'mongoose';
import {TeacherApplication, teacherStatuses} from '../models/TeacherApplication.model';
import {Classroom} from '../models/Class.model';
import {disabledClassCodes} from './class-policy';
import {User, AccountStatus} from '../models/User.model';
import {AuditLog, AuditAction} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {userTransaction, missing} from './user-data.service';
import {administratorTransaction} from './administrator-transaction.service';
import {ensureTeacherApplicationIndexes} from './teacher-indexes.service';
import {authClock} from './auth-clock';
import {UserNotification} from '../models/Notification.model';
import {publishRealtime, publishTeacherReview} from './realtime.service';

export const teacherReapplyCooldownMs = 24 * 60 * 60 * 1000;

type Application = NonNullable<Awaited<ReturnType<typeof TeacherApplication.findOne>>>;
export function teacherApplicationDto(row: Application) {
  return {id: String(row._id), userId: String(row.userId), displayName: row.displayName,
    organisation: row.organisation, role: row.role, ...(row.isDeaf === undefined ? {} : {isDeaf: row.isDeaf}),
    message: row.message, status: row.status, reviewedBy: row.reviewedBy ? String(row.reviewedBy) : null,
    reviewedAt: row.reviewedAt, reviewReason: row.reviewReason, cooldownResetAt: row.cooldownResetAt,
    retryAt: ['REJECTED', 'REVOKED'].includes(row.status) && !row.cooldownResetAt ? new Date(+(row.reviewedAt ?? row.updatedAt) + teacherReapplyCooldownMs) : null,
    createdAt: row.createdAt, updatedAt: row.updatedAt, version: row.version};
}
const conflict = () => new AppError('Đơn đã thay đổi. Vui lòng tải lại trước khi xét duyệt.', 409, 'TEACHER_REVIEW_CONFLICT');
const audit = (req: Request, row: Application, action: AuditAction) => ({
  userId: req.user!.id, actorRole: req.user!.role, action, resourceType: 'TeacherApplication', resourceId: row._id,
  details: {status: row.status, version: row.version, reason: row.reviewReason, cooldownResetAt: row.cooldownResetAt},
  ipAddress: req.ip, userAgent: req.get('User-Agent')?.slice(0, 500), success: true,
});
export async function applyForTeacher(req: Request) {
  await ensureTeacherApplicationIndexes();
  const result = await userTransaction(req.user!.id, async session => {
    let row = await TeacherApplication.findOne({userId: req.user!.id}).session(session);
    if (row && !['REJECTED', 'REVOKED'].includes(row.status)) {
      throw new AppError('Bạn đã gửi đơn đăng ký. Vui lòng chờ kết quả xét duyệt.', 409, 'TEACHER_APPLICATION_EXISTS');
    }
    if (row) {
      const retryAt = +(row.reviewedAt ?? row.updatedAt) + teacherReapplyCooldownMs;
      if (!row.cooldownResetAt && +authClock.now() < retryAt) {
        throw new AppError(`Vui lòng chờ đến ${new Date(retryAt).toLocaleString('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh'})} (giờ Việt Nam) để gửi lại đơn sau khi bị từ chối hoặc thu hồi.`, 409, 'TEACHER_REAPPLY_COOLDOWN');
      }
      row.set({...req.body, isDeaf: req.body.isDeaf, classroomAccessSuspended: row.classroomAccessSuspended || row.status === 'REVOKED', status: 'PENDING', reviewedBy: null, reviewedAt: null, cooldownResetAt: null, reviewReason: '', version: row.version + 1});
      await row.save({session});
    } else {
      row = (await TeacherApplication.create([{...req.body, userId: req.user!.id}], {session}))[0];
    }
    await AuditLog.create([audit(req, row, AuditAction.TEACHER_APPLY)], {session});
    return teacherApplicationDto(row);
  });
  publishRealtime(result.userId, 'teacher-application');
  publishTeacherReview();
  return result;
}
export async function reviewTeacher(req: Request, action: 'approve' | 'reject' | 'revoke' | 'reset-cooldown') {
  const result = await administratorTransaction(async session => {
    const row = await TeacherApplication.findById(req.params.id).session(session);
    if (!row) throw missing();
    if ((action === 'approve' || action === 'reset-cooldown') && row.userId.equals(req.user!.id)) {
      throw new AppError(action === 'approve' ? 'Bạn không thể tự duyệt đơn của mình. Vui lòng nhờ quản trị viên khác xét duyệt.' :
        'Bạn không thể tự đặt lại thời gian chờ của mình. Vui lòng nhờ người duyệt khác hỗ trợ.', 403, 'TEACHER_SELF_APPROVAL_FORBIDDEN');
    }
    if (row.version !== req.body.version) throw conflict();
    const next = {approve: 'APPROVED', reject: 'REJECTED', revoke: 'REVOKED'} as const;
    const allowed = action === 'reset-cooldown' ? ['REJECTED', 'REVOKED'] : action === 'approve' ? ['PENDING', 'REJECTED', 'REVOKED'] : action === 'reject' ? ['PENDING'] : ['APPROVED'];
    if (!allowed.includes(row.status)) throw new AppError('Không thể thực hiện thao tác này với trạng thái hiện tại.', 409, 'TEACHER_TRANSITION_INVALID');
    // Serialize with account deletion/resubmission so an inactive account cannot gain access.
    const lock = await User.updateOne({_id: row.userId, status: AccountStatus.ACTIVE, isGuest: false, deletionPendingAt: {$exists: false}}, {$inc: {dataVersion: 1}}, {session});
    if (!lock.matchedCount) throw missing();
    row.set(action === 'reset-cooldown' ? {cooldownResetAt: authClock.now(), version: row.version + 1} :
      {status: next[action], reviewedBy: req.user!.id, reviewedAt: authClock.now(), cooldownResetAt: null, reviewReason: req.body.reason ?? '', version: row.version + 1});
    if (action === 'approve' || action === 'revoke') row.classroomAccessSuspended = action === 'revoke';
    await row.save({session});
    await AuditLog.create([audit(req, row, {approve: AuditAction.TEACHER_APPROVE, reject: AuditAction.TEACHER_REJECT, revoke: AuditAction.TEACHER_REVOKE, 'reset-cooldown': AuditAction.TEACHER_RESET_COOLDOWN}[action])], {session});
    if (action === 'revoke') await Classroom.updateMany({ownerUserId: row.userId}, {$set: disabledClassCodes}, {session});
    const copy = {
      approve: ['Bạn đã được duyệt làm giáo viên', 'Bạn có thể mở không gian Giáo viên và bắt đầu chuẩn bị buổi dạy.'],
      reject: ['Đơn đăng ký giáo viên bị từ chối', `Lý do: ${row.reviewReason}. Bạn có thể gửi lại sau 24 giờ hoặc khi được cho phép gửi lại ngay.`],
      revoke: ['Quyền giáo viên đã bị thu hồi', `Lý do: ${row.reviewReason}. Xem trạng thái đơn và thời gian có thể gửi lại.`],
      'reset-cooldown': ['Bạn có thể gửi lại đơn giáo viên ngay', 'Thời gian chờ đã được đặt lại. Mở trang đăng ký để cập nhật thông tin và gửi lại.'],
    }[action];
    await UserNotification.create([{userId: row.userId, key: `TEACHER:${row.id}:${row.version}`, kind: 'TEACHER',
      title: copy[0], body: copy[1], route: action === 'approve' ? '/app/giao-vien' : '/app/ho-so/giao-vien',
      read: false, expiresAt: new Date(+authClock.now() + 90 * 86400000)}], {session});
    return teacherApplicationDto(row);
  });
  publishRealtime(result.userId, 'notification');
  publishRealtime(result.userId, 'teacher-application');
  publishTeacherReview();
  return result;
}
export async function listTeacherApplications(status: typeof teacherStatuses[number] | undefined, cursor: string | undefined, limit: number) {
  const rows = await TeacherApplication.find({...status ? {status} : {}, ...cursor ? {_id: {$gt: new Types.ObjectId(cursor)}} : {}})
    .sort({_id: 1}).limit(limit + 1);
  return {items: rows.slice(0, limit).map(teacherApplicationDto), nextCursor: rows.length > limit ? String(rows[limit - 1]._id) : null};
}
