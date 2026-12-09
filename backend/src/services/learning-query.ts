import {Types} from 'mongoose';
import {AppError} from '../common/errors/AppError';

export const LEARNING_READ_OPTIONS = {maxTimeMS: 1500};
export const MAX_PRACTICE_WORDS = 60;
export function historyPage(page: number, pageSize: number) {
  if (!Number.isInteger(page) || page < 1 || page > 10000 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    throw new AppError('Trang chưa hợp lệ.', 400, 'INVALID_LEARNING_INPUT');
  }
  return {skip: (page - 1) * pageSize, limit: pageSize};
}
type HistoryPosition = {_id: Types.ObjectId; createdAt: Date};
export const encodeHistoryCursor = (row: HistoryPosition) => Buffer.from(JSON.stringify([row.createdAt.toISOString(), String(row._id)])).toString('base64url');
export function decodeHistoryCursor(cursor?: string): HistoryPosition | undefined {
  if (cursor === undefined || cursor === 'start') return;
  try {
    if (cursor.length > 200 || !/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error();
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== 'string' || typeof value[1] !== 'string' ||
      !/^[a-f0-9]{24}$/.test(value[1]) || new Date(value[0]).toISOString() !== value[0]) throw new Error();
    return {createdAt: new Date(value[0]), _id: new Types.ObjectId(value[1])};
  } catch {throw new AppError('Con trỏ lịch sử chưa hợp lệ.', 400, 'INVALID_LEARNING_INPUT');}
}
export const historyBefore = (position?: HistoryPosition) => position ? {$or: [
  {createdAt: {$lt: position.createdAt}}, {createdAt: position.createdAt, _id: {$lt: position._id}},
]} : {};
