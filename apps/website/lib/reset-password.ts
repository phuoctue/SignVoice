import enAuth from "../messages/en/auth.ts";
import viAuth from "../messages/vi/auth.ts";
import type { Locale } from "./i18n/types.ts";

const authCopy = { vi: viAuth, en: enAuth } as const;

export const resetPasswordPath = "/dat-lai-mat-khau";

// The emailed token lives only in the URL fragment so it never reaches HTTP logs.
export function resetToken(hash: string) {
  return /^#token=([a-f0-9]{64})$/.exec(hash)?.[1];
}

export function validateNewPassword(password: string, confirmation: string, locale: Locale = "vi") {
  const copy = authCopy[locale];
  const errors: { password?: string; confirmation?: string } = {};
  if (password.length < 8 || password.length > 128 || !/[a-z]/i.test(password) || !/[0-9]/.test(password)) {
    errors.password = copy.validationPasswordPolicy;
  }
  if (!confirmation || confirmation !== password) errors.confirmation = copy.resetConfirmationMismatch;
  return errors;
}

export function resetMessage(status: number, code = "", retryAfter?: string | null, locale: Locale = "vi") {
  const copy = authCopy[locale];
  if (status === 429 || code === "TOO_MANY_REQUESTS") {
    const seconds = retryAfter && /^\d{1,6}$/.test(retryAfter) ? Number(retryAfter) : 0;
    return seconds > 0
      ? copy.errorTooManyRequestsRetry.replace("{seconds}", String(seconds))
      : copy.errorTooManyRequests;
  }
  if (status === 400 || status === 401 || status === 410) return copy.resetExpiredOrUsed;
  return copy.resetFallbackError;
}
