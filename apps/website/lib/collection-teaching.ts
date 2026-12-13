import {record} from './auth-session.ts';
import {isObjectId} from '../app/(app)/app/tu-dien/library.ts';
import {decodeCollection} from '../app/(app)/app/tu-dien/bo-suu-tap/collection-data.ts';

export type TeachingGrant = {id: string; collectionId: string; kind: 'LEARN' | 'TEACH'; retryAt: number | null; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED'; version: number; message: string; teacherName: string};
export function decodeTeachingGrant(value: unknown): TeachingGrant | undefined {
  const row = record(value);
  if (!row || !isObjectId(row.id) || !isObjectId(row.collectionId) || !['PENDING', 'APPROVED', 'REJECTED', 'REVOKED'].includes(String(row.status)) || !Number.isSafeInteger(row.version) || Number(row.version) < 1) return;
  if (row.kind !== undefined && row.kind !== 'LEARN' && row.kind !== 'TEACH') return;
  const retryAt = typeof row.retryAt === 'string' ? Date.parse(row.retryAt) : NaN;
  return {id: row.id, collectionId: row.collectionId, kind: row.kind === 'LEARN' ? 'LEARN' : 'TEACH', retryAt: Number.isFinite(retryAt) ? retryAt : null,
    status: row.status as TeachingGrant['status'], version: Number(row.version), message: typeof row.message === 'string' ? row.message : '', teacherName: typeof row.teacherName === 'string' ? row.teacherName : ''};
}
export function decodeTeachingStatus(value: unknown) {
  const row = record(value);
  if (!row || !isObjectId(row.collectionId) || typeof row.own !== 'boolean' || typeof row.ownerName !== 'string') return;
  const grant = row.grant === null ? null : decodeTeachingGrant(row.grant);
  if (grant === undefined) return;
  return {collectionId: row.collectionId, own: row.own, ownerName: row.ownerName, allowed: row.allowed === undefined ? grant?.status === 'APPROVED' : row.allowed === true, grant};
}
export function decodeTeachingRequests(value: unknown) {
  const row = record(value);
  if (!row || !Array.isArray(row.items) || !Number.isSafeInteger(row.pages) || Number(row.pages) < 1) return;
  const items = row.items.map(decodeTeachingGrant);
  if (items.some(item => !item)) return;
  return {items: items as TeachingGrant[], pages: Number(row.pages)};
}
export function decodeGrantedCollections(value: unknown) {
  const row = record(value);
  if (!row || !Array.isArray(row.items) || !Number.isSafeInteger(row.pages) || Number(row.pages) < 1) return;
  const items = row.items.flatMap(value => {const item = record(value); return item && isObjectId(item.collectionId) && typeof item.name === 'string' && typeof item.ownerName === 'string' ? [{collectionId: item.collectionId, name: item.name, ownerName: item.ownerName}] : [];});
  if (items.length !== row.items.length) return;
  return {items, pages: Number(row.pages)};
}
export function decodeTeachingLesson(value: unknown) {
  const row = record(value), data = decodeCollection(value);
  if (!row || !data || typeof row.attribution !== 'string' || typeof row.readOnly !== 'boolean' || typeof row.shareCode !== 'string') return;
  return {...data, attribution: row.attribution, readOnly: row.readOnly, shareCode: /^[a-f\d]{32}$/.test(row.shareCode) ? row.shareCode : undefined};
}
