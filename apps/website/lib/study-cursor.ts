import {record} from './auth-session.ts';
import {ApiError} from './app-session.ts';
import type {SessionRequest} from './learning-today.ts';

export type StudyCursor = {
  entryId: string | null; version: number; page: number; ordinal: number; pageSize: number;
  word: string | null; updatedAt: string | null; contentVersion: string | null; fallbackReason?: string;
};
export function decodeStudyCursor(value: unknown): StudyCursor | undefined {
  const row = record(value);
  if (!row || !(row.entryId === null || typeof row.entryId === 'string' && /^[a-f\d]{24}$/i.test(row.entryId))) return;
  for (const key of ['version', 'page', 'ordinal', 'pageSize']) {
    if (typeof row[key] !== 'number' || !Number.isSafeInteger(row[key]) || row[key] < (key === 'version' || key === 'ordinal' ? 0 : 1)) return;
  }
  return {entryId: row.entryId as string | null, version: row.version as number, page: row.page as number,
    ordinal: row.ordinal as number, pageSize: row.pageSize as number,
    word: typeof row.word === 'string' ? row.word : null,
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
    contentVersion: typeof row.contentVersion === 'string' ? row.contentVersion : null,
    ...(typeof row.fallbackReason === 'string' ? {fallbackReason: row.fallbackReason} : {})};
}
const objectId = /^[a-f\d]{24}$/i;
function validAssignmentId(value?: string): string | undefined {
  return value && objectId.test(value) ? value.toLowerCase() : undefined;
}
export function readStudyCursor(request: SessionRequest, topicId: string, signal?: AbortSignal, entryId?: string, assignmentId?: string) {
  const params = new URLSearchParams();
  if (entryId) params.set('entryId', entryId);
  const aid = validAssignmentId(assignmentId);
  if (aid) params.set('assignmentId', aid);
  const qs = params.toString() ? `?${params}` : '';
  return request(`/api/v1/learning/topics/${topicId}/cursor${qs}`, decodeStudyCursor, {signal});
}
export async function saveStudyCursor(request: SessionRequest, topicId: string, entryId: string, expectedVersion: number, signal?: AbortSignal, assignmentId?: string) {
  const aid = validAssignmentId(assignmentId);
  try {
    return {cursor: await request(`/api/v1/learning/topics/${topicId}/cursor`, decodeStudyCursor,
      {method: 'PATCH', body: {entryId, expectedVersion, ...(aid ? {assignmentId: aid} : {})}, signal}), conflict: false};
  } catch (error) {
    const cursor = error instanceof ApiError && error.code === 'CURSOR_CONFLICT' ? decodeStudyCursor(error.data) : undefined;
    if (cursor) return {cursor, conflict: true};
    throw error;
  }
}
