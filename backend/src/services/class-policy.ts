import {createHmac, randomInt} from 'node:crypto';
import {z} from 'zod';
import {AppError} from '../common/errors/AppError';

export const classConsentVersion = '2026-12-16';
export const classConsent = {
  version: classConsentVersion,
  shows: ['DISPLAY_NAME', 'COMPLETION_PERCENT', 'SIGNS_MEMORISED', 'HARD_WORDS', 'CSV_EXPORT', 'PRIOR_ASSIGNED_ITEM_PROGRESS', 'ASSIGNMENT_START_COMPLETE_TIME', 'ASSIGNMENT_ACTIVE_TIME_ESTIMATE', 'ASSIGNMENT_ACCURACY'],
  neverShows: ['EMAIL', 'CAMERA_VIDEO', 'CAMERA_IMAGES', 'ACTIVITY_OUTSIDE_ASSIGNMENTS', 'LAST_ACTIVITY_OUTSIDE_ASSIGNMENTS', 'UNASSIGNED_ITEM_PROGRESS', 'OTHER_CLASSES'],
};
export const classText = (max: number) => z.string().trim().min(1).max(max).refine(value => !/\p{Cc}/u.test(value));
export const classAlias = classText(40).refine(value => !/@|http/i.test(value));
export const codeAlphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const normalizeClassCode = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();
export function classCodeHash(code: string) {
  const pepper = process.env.CLASS_JOIN_CODE_PEPPER;
  if (!pepper || pepper.length < 32) throw new AppError('Lớp học chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'CLASSROOM_NOT_READY');
  return createHmac('sha256', pepper).update(normalizeClassCode(code)).digest('hex');
}
export function generateClassCode() {
  const code = Array.from({length: 8}, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}
export function confirmClassConsent(body: {consentVersion: string; eligibilityConfirmed: boolean}) {
  if (body.eligibilityConfirmed !== true) throw new AppError('Vui lòng xác nhận bạn từ 16 tuổi hoặc là học viên trung tâm.', 422, 'ELIGIBILITY_CONFIRMATION_REQUIRED');
  if (body.consentVersion !== classConsentVersion) throw new AppError('Nội dung đồng ý đã thay đổi. Vui lòng xem lại.', 409, 'CONSENT_VERSION_MISMATCH');
}
export const invalidClassCode = () => new AppError('Mã lớp không hợp lệ hoặc đã hết hạn.', 404, 'CLASS_CODE_INVALID');
export const disabledClassCodes = {joinCodeHash: null, joinCodeExpiresAt: null, previousJoinCodeHash: null, previousJoinCodeExpiresAt: null};
