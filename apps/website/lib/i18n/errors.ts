import vi from "../../messages/vi/errors.ts";
import en from "../../messages/en/errors.ts";
import type { Locale } from "./types.ts";

const codes: Record<string, keyof typeof vi> = {
  AUTH_TOKEN_EXPIRED: "expired", TOKEN_EXPIRED: "expired", AUTH_REQUIRED: "expired",
  AUTH_SESSION_INVALID: "expired", AUTH_TOKEN_INVALID: "expired", AUTH_TOKEN_MISSING: "expired",
  AUTH_FORBIDDEN: "forbidden", AUTH_GUEST_RESTRICTED: "guestRestricted", ACCOUNT_DELETION_PENDING: "deletionPending",
  FORBIDDEN: "forbidden", PERMISSION_DENIED: "forbidden", VALIDATION_ERROR: "validation",
  NOT_FOUND: "notFound", PASSWORD_PROOF_INVALID: "password", AUTH_INVALID_CREDENTIALS: "password",
  AUTH_EMAIL_ALREADY_EXISTS: "emailExists", REAUTH_REQUIRED: "reauth", AUTH_REAUTHENTICATION_REQUIRED: "reauth",
  RATE_LIMITED: "rateLimit", TOO_MANY_REQUESTS: "rateLimit",
};

/** Never display unknown server messages, which can contain internal details. */
export function appErrorMessage(error: unknown, locale: Locale = "vi") {
  const copy = locale === "en" ? en : vi;
  const row = error && typeof error === "object" ? error as { code?: unknown; status?: unknown; name?: unknown } : {};
  if (typeof row.code === "string" && Object.hasOwn(codes, row.code)) return copy[codes[row.code]];
  if (row.status === 401) return copy.expired;
  if (row.status === 403) return copy.forbidden;
  if (row.status === 404) return copy.notFound;
  if (row.status === 429) return copy.rateLimit;
  if (typeof row.status === "number" && row.status >= 500 || row.name === "TimeoutError") return copy.busy;
  if (error instanceof TypeError) return copy.offline;
  return copy.generic;
}
