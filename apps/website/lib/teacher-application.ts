import {record} from './auth-session.ts';

export type TeacherStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
export type TeacherRole = 'TEACHER' | 'ASSISTANT' | 'INTERPRETER';
export type TeacherReviewAction = 'approve' | 'reject' | 'revoke' | 'reset-cooldown';
export type TeacherApplication = {
  id: string; userId: string; displayName: string; organisation: string; role: TeacherRole;
  isDeaf?: boolean; message: string; status: TeacherStatus; version: number; reviewReason: string;
  reviewedAt: string | null; createdAt: string;
  cooldownResetAt?: string | null; retryAt?: string | null;
};
export function decodeTeacherApplication(raw: unknown): TeacherApplication | null | undefined {
  if (raw === null) return null;
  const row = record(raw);
  if (!row || !['id', 'userId', 'displayName', 'organisation', 'message', 'reviewReason', 'createdAt'].every(key => typeof row[key] === 'string') ||
    !/^[a-f\d]{24}$/i.test(String(row.id)) || !/^[a-f\d]{24}$/i.test(String(row.userId)) ||
    !['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'].includes(String(row.status)) ||
    !['TEACHER', 'ASSISTANT', 'INTERPRETER'].includes(String(row.role)) ||
    typeof row.version !== 'number' || !Number.isSafeInteger(row.version) || row.version < 1 ||
    (row.isDeaf !== undefined && typeof row.isDeaf !== 'boolean') ||
    (row.reviewedAt !== null && typeof row.reviewedAt !== 'string')) return undefined;
  return row as TeacherApplication;
}
export function decodeTeacherPage(raw: unknown) {
  const page = record(raw);
  if (!page || !Array.isArray(page.items) || (page.nextCursor !== null && (typeof page.nextCursor !== 'string' || !/^[a-f\d]{24}$/i.test(page.nextCursor)))) return undefined;
  const items = page.items.map(decodeTeacherApplication);
  if (items.some(row => !row)) return undefined;
  return {items: items as TeacherApplication[], nextCursor: page.nextCursor as string | null};
}
export function teacherReviewActions(status: TeacherStatus): TeacherReviewAction[] {
  if (status === 'PENDING') return ['approve', 'reject'];
  return status === 'APPROVED' ? ['revoke'] : ['approve', 'reset-cooldown'];
}

export function teacherWorkspaceHref(permissions: readonly string[]) {
  return permissions.includes('teacher:use') ? '/app/giao-vien' : undefined;
}
export function teacherApplicationErrorKey(error: {status: number; code?: unknown}) {
  if (error.code === 'TEACHER_REAPPLY_COOLDOWN') return 'cooldown';
  return error.status === 429 ? 'rateLimited' : error.status === 409 ? 'exists' : 'saveError';
}

export function teacherServerReason(error: {serverMessage?: string}, fallback: string) {
  return error.serverMessage?.trim() || fallback;
}
export function teacherFieldErrors(displayName: string, organisation: string) {
  const invalid = (value: string, max: number) => !value.trim() || value.trim().length > max || /\p{Cc}/u.test(value);
  return {displayName: invalid(displayName, 80), organisation: invalid(organisation, 120)};
}
export function teacherRetryAt(row: Pick<TeacherApplication, 'status' | 'reviewedAt' | 'cooldownResetAt' | 'retryAt'>) {
  if (row.cooldownResetAt || row.retryAt === null) return null;
  if (typeof row.retryAt === 'string') {const time = Date.parse(row.retryAt); if (Number.isFinite(time)) return time;}
  if (!['REJECTED', 'REVOKED'].includes(row.status) || !row.reviewedAt) return null;
  const time = Date.parse(row.reviewedAt);
  return Number.isFinite(time) ? time + 24 * 60 * 60 * 1000 : null;
}
export function filterTeacherApplications(rows: TeacherApplication[], status: TeacherStatus, search: string) {
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase();
  const query = normalize(search.trim());
  return rows.filter(row => row.status === status && normalize(`${row.displayName} ${row.organisation}`).includes(query));
}
