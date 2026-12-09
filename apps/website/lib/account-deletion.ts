import {record} from './auth-session.ts';

export const deletionChangedEvent = 'signvoice:account-deletion';
export function decodeDeletion(value: unknown) {
  const row = record(value);
  if (!row || !['NONE', 'PENDING', 'CANCELLED', 'PURGE_FAILED'].includes(String(row.status))) return;
  const pending = row.status === 'PENDING' || row.status === 'PURGE_FAILED';
  if (pending && (typeof row.scheduledPurgeAt !== 'string' || !Number.isFinite(Date.parse(row.scheduledPurgeAt)) ||
    typeof row.remainingSeconds !== 'number' || !Number.isFinite(row.remainingSeconds) || row.remainingSeconds < 0)) return;
  return {pending, status: String(row.status), scheduledPurgeAt: pending ? String(row.scheduledPurgeAt) : null,
    remainingDays: pending ? Math.ceil(Number(row.remainingSeconds) / 86400) : 0};
}
export function deletionMessage(value: NonNullable<ReturnType<typeof decodeDeletion>>) {
  if (!value.pending || !value.scheduledPurgeAt) return '';
  const date = new Date(value.scheduledPurgeAt).toLocaleString('vi-VN', {timeZone: 'Asia/Ho_Chi_Minh'});
  return `Tài khoản sẽ bị xóa vĩnh viễn vào ${date} (còn ${value.remainingDays} ngày). Bạn chỉ có thể xem dữ liệu hoặc hủy yêu cầu.`;
}
