import {record} from './auth-session.ts';
import {localePath, type Locale} from './i18n/types.ts';

const objectId = /^[a-f\d]{24}$/i;
export type ClassSummary = {
  id: string;
  name: string;
  description: string;
  joinMode: 'OPEN' | 'APPROVE';
  status: 'ACTIVE' | 'ARCHIVED';
  studentCount: number;
  pendingCount: number;
  joinCodeActive: boolean;
  assignmentCount?: number;
  dueSoonCount?: number;
  pendingConsent?: number;
};
export type ClassMember = {
  memberId: string;
  displayName: string;
  note: string;
  state: 'ACTIVE' | 'PENDING';
  joinedAt?: string;
  assignmentsDone?: number;
  assignmentsTotal?: number;
};
export type ClassPreview = {className: string; teacherName: string; teacherVerified: boolean; joinMode: 'OPEN' | 'APPROVE'; consentVersion: string};
export type MyClass = {classId: string; name: string; teacherName: string; teacherVerified: boolean; state: 'ACTIVE' | 'PENDING'; role: 'TEACHER' | 'STUDENT'; classAlias: string; archived: boolean; suspended: boolean; consentCurrent: boolean; consentVersion: string; studentPath: string | null};
export type ClassInvite = ClassPreview & {id: string};
function list<T>(value: unknown, decode: (row: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return;
  const rows = value.map(decode);
  if (rows.some(row => row === undefined)) return;
  return rows as T[];
}
function summary(value: unknown): ClassSummary | undefined {
  const row = record(value);
  if (typeof row?.id !== 'string' || !objectId.test(row.id) || typeof row.name !== 'string' || !['OPEN', 'APPROVE'].includes(String(row.joinMode)) || !['ACTIVE', 'ARCHIVED'].includes(String(row.status))) return;
  if (typeof row.studentCount !== 'number' || typeof row.pendingCount !== 'number') return;
  return {
    id: row.id, name: row.name, description: typeof row.description === 'string' ? row.description : '', joinMode: row.joinMode as ClassSummary['joinMode'], status: row.status as ClassSummary['status'],
    studentCount: row.studentCount, pendingCount: row.pendingCount, joinCodeActive: row.joinCodeActive === true,
    ...(typeof row.assignmentCount === 'number' && row.assignmentCount >= 0 ? {assignmentCount: Math.floor(row.assignmentCount)} : {}),
    ...(typeof row.dueSoonCount === 'number' && row.dueSoonCount >= 0 ? {dueSoonCount: Math.floor(row.dueSoonCount)} : {}),
    ...(typeof row.pendingConsent === 'number' && row.pendingConsent >= 0 ? {pendingConsent: Math.floor(row.pendingConsent)} : {}),
  };
}
export function decodeClasses(value: unknown) {
  const row = record(value), items = list(row?.items, summary);
  return items ? {items, nextCursor: typeof row?.nextCursor === 'string' && objectId.test(row.nextCursor) ? row.nextCursor : null} : undefined;
}
export const decodeClassSummary = summary;
export function decodeCreatedClass(value: unknown) {
  const row = record(value), classroom = summary(row?.class);
  if (classroom && typeof row?.joinCode === 'string' && /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(row.joinCode)) return {classroom, code: row.joinCode};
}
export function decodeMembers(value: unknown) {
  const items = list(record(value)?.items, (raw): ClassMember | undefined => {
    const row = record(raw);
    if (typeof row?.memberId !== 'string' || !objectId.test(row.memberId) || typeof row.displayName !== 'string' || !['ACTIVE', 'PENDING'].includes(String(row.state))) return;
    return {
      memberId: row.memberId, displayName: row.displayName, note: typeof row.note === 'string' ? row.note : '', state: row.state as ClassMember['state'],
      ...(typeof row.joinedAt === 'string' ? {joinedAt: row.joinedAt} : {}),
      ...(typeof row.assignmentsDone === 'number' && row.assignmentsDone >= 0 ? {assignmentsDone: Math.floor(row.assignmentsDone)} : {}),
      ...(typeof row.assignmentsTotal === 'number' && row.assignmentsTotal >= 0 ? {assignmentsTotal: Math.floor(row.assignmentsTotal)} : {}),
    };
  });
  return items ? {items} : undefined;
}
export function decodeClassPreview(value: unknown): ClassPreview | undefined {
  const row = record(value), consent = record(row?.consent);
  if (typeof row?.className !== 'string' || typeof row.teacherName !== 'string' || !['OPEN', 'APPROVE'].includes(String(row.joinMode)) || typeof consent?.version !== 'string') return;
  return {className: row.className, teacherName: row.teacherName, teacherVerified: row.teacherVerified === true, joinMode: row.joinMode as ClassPreview['joinMode'], consentVersion: consent.version};
}
export function decodeMyClasses(value: unknown) {
  const row = record(value);
  const items = list(row?.items, (raw): MyClass | undefined => {
    const item = record(raw);
    if (typeof item?.classId !== 'string' || !objectId.test(item.classId) || typeof item.name !== 'string' || typeof item.teacherName !== 'string' || !['ACTIVE', 'PENDING'].includes(String(item.state)) || !['TEACHER', 'STUDENT'].includes(String(item.role)) || typeof item.consentVersion !== 'string') return;
    return {classId: item.classId, name: item.name, teacherName: item.teacherName, teacherVerified: item.teacherVerified === true, state: item.state as MyClass['state'], role: item.role as MyClass['role'], classAlias: typeof item.classAlias === 'string' ? item.classAlias : '',
      archived: item.archived === true, suspended: item.suspended === true, consentCurrent: item.consentCurrent === true, consentVersion: item.consentVersion,
      studentPath: typeof item.studentPath === 'string' && /^\/(?:en\/)?bo-suu-tap\/chia-se\/[a-f0-9]{32}\?/.test(item.studentPath) ? item.studentPath : null};
  });
  const invitations = list(row?.invitations, (raw): ClassInvite | undefined => {
    const item = record(raw), preview = decodeClassPreview(raw);
    if (preview && typeof item?.id === 'string' && objectId.test(item.id)) return {...preview, id: item.id};
  });
  return items && invitations ? {items, invitations, nextCursor: typeof row?.nextCursor === 'string' && objectId.test(row.nextCursor) ? row.nextCursor : null} : undefined;
}
export function decodeOnboarding(value: unknown) {
  const row = record(value); return typeof row?.understood === 'boolean' ? {understood: row.understood} : undefined;
}
export const decodeClassMutation = (value: unknown) => record(value);
export function decodeRotatedCode(value: unknown) {
  const row = record(value); return typeof row?.joinCode === 'string' && /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/.test(row.joinCode) ? row.joinCode : undefined;
}
export const classJoinHref = (code: string, locale: Locale) => localePath(`/app/lop-cua-toi?${new URLSearchParams({code})}`, locale);
