import { IUser, UserRole } from '../models/User.model';
import { Role, permissions, Permission } from '../models/Role.model';
import { AppError } from '../common/errors/AppError';
import { ErrorCodes } from '../common/errors/errorCodes';
import {TeacherApplication} from '../models/TeacherApplication.model';

export function assertCanGrant(actor: readonly string[], target: readonly string[]): void {
  // Teacher access is derived from approval and cannot be granted through account/role management.
  if(target.some(permission=>permission !== 'teacher:use' && !actor.includes(permission))) throw new AppError('Bạn không thể quản lý hoặc cấp quyền cao hơn quyền hiện có.',403,ErrorCodes.AUTH_FORBIDDEN);
}

export const builtInPermissions: Record<UserRole, readonly Permission[]> = {
  ADMIN: permissions,
  STAFF: ['staff:access','dictionary:read','dictionary:write','content:publish','categories:read','categories:write','collections:read','collections:moderate','learning:read','teachers:review','rewards:read','rewards:write'],
  USER: [],
};
export function roleForPermissions(granted: readonly string[]): UserRole {
  if(granted.includes('admin:access')) return UserRole.ADMIN;
  if(granted.includes('staff:access')) return UserRole.STAFF;
  return UserRole.USER;
}
export async function authorizationFor(user: IUser) {
  // Approval is the only grant source, including for built-in admins and custom roles.
  const approved = !user.isGuest && !user.deletionPendingAt && user.isActive() &&
    await TeacherApplication.exists({userId: user._id, status: 'APPROVED'});
  const withTeacher = (values: readonly string[]) => [
    ...values.filter(value => value !== 'teacher:use'), ...(approved ? ['teacher:use'] : []),
  ];
  if(user.customRoleId) {
    const custom=await Role.findById(user.customRoleId);
    const granted=custom?.permissions || [];
    return {role:roleForPermissions(granted),permissions:withTeacher(granted),customRoleId:user.customRoleId.toString(),customRoleName:custom?.name || 'Role không còn tồn tại'};
  }
  return {role:user.role,permissions:withTeacher(builtInPermissions[user.role])};
}
