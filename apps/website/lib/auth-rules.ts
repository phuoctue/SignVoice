import enAuth from "../messages/en/auth.ts";
import viAuth from "../messages/vi/auth.ts";
import { localePath, pathLocale, unprefixedPath, type Locale } from "./i18n/types.ts";
import { nextRoute } from "./legacy-routes.ts";

const authCopy = { vi: viAuth, en: enAuth } as const;

export const authPaths = {
  login: "/dang-nhap",
  register: "/dang-ky",
  forgot: "/quen-mat-khau",
} as const;
export type AuthMode = keyof typeof authPaths;

type FormInput = {
  email: string;
  password: string;
  displayName: string;
  confirmation: string;
  accepted: boolean;
};
export type FieldErrors = Partial<Record<keyof FormInput, string>>;

// Keep in sync with the email schema in backend/src/validation/auth.validation.ts.
const emailPattern = /^(?!\.)(?!.*\.\.)[A-Z0-9_'+.-]*[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;

export function validateAuth(mode: AuthMode, input: FormInput, locale: Locale = "vi") {
  const copy = authCopy[locale];
  const trimmedEmail = input.email.trim();
  const email = trimmedEmail.toLowerCase();
  const errors: FieldErrors = {};
  if (!email) errors.email = copy.validationEmailRequired;
  else if (!emailPattern.test(trimmedEmail)) errors.email = copy.validationEmailInvalid;

  const { password } = input;
  if (mode !== "forgot" && !password) errors.password = copy.validationPasswordRequired;
  const displayName = input.displayName.trim();
  if (mode === "register") {
    if (password && (password.length < 8 || password.length > 128 || !/[a-z]/i.test(password) || !/[0-9]/.test(password))) {
      errors.password = copy.validationPasswordPolicy;
    }
    if (displayName.length < 2 || displayName.length > 50) errors.displayName = copy.validationDisplayNameLength;
    if (!input.confirmation || input.confirmation !== password) errors.confirmation = copy.validationConfirmationMismatch;
    if (!input.accepted) errors.accepted = copy.validationAcceptTerms;
  }
  if (Object.keys(errors).length) return { errors };
  if (mode === "register") return { body: { email, password, displayName, requireLogin: true } };
  if (mode === "login") return { body: { email, password } };
  return { body: { email } };
}

const appPaths = new Set([
  "/app",
  "/app/phan-thuong",
  "/app/tu-dien/so-loi",
  "/app/tu-dien/on-tap/hom-nay",
  "/app/tu-dien/on-tap/cau",
  "/app/quan-tri/phan-thuong",
  "/app/quan-tri/hoc-tap",
  "/app/giao-tiep",
  "/app/giao-tiep/ky-hieu-thanh-giong-noi",
  "/app/giao-tiep/giong-noi-thanh-ky-hieu",
  "/app/hoi-thoai",
  "/app/quay-demo",
  "/app/tu-dien",
  "/app/tu-dien/kham-pha",
  "/app/tu-dien/dang-hoc",
  "/app/tu-dien/lich-su-hoc-tap",
  "/app/tu-dien/tien-do",
  "/app/tu-dien/bo-suu-tap",
  "/app/tu-dien/bo-suu-tap/kham-pha",
  "/app/tu-dien/yeu-thich",
  "/app/tu-dien/on-tap",
  "/app/ho-so",
  "/app/ho-so/giao-vien",
  "/app/ho-so/chuyen-tai-khoan",
  "/app/ho-so/chinh-sua",
  "/app/ho-so/mat-khau",
  "/app/ho-so/quyen-rieng-tu",
  "/app/ho-so/giong-doc",
  "/app/ho-so/giao-dien",
  "/app/ho-so/dong-bo",
  "/app/ho-so/lich-hoc",
  "/app/ho-so/thong-tin",
  "/app/thong-bao",
  "/app/quan-tri",
  "/app/quan-tri/duyet-noi-dung",
  "/app/quan-tri/noi-dung",
  "/app/quan-tri/nguoi-dung",
  "/app/quan-tri/tai-khoan",
  "/app/quan-tri/vai-tro",
  "/app/quan-tri/tu-dien",
  "/app/quan-tri/danh-muc",
  "/app/quan-tri/phien-dang-nhap",
  "/app/quan-tri/bo-suu-tap",
]);

const id = "[a-fA-F0-9]{24}";
const appDetails = new RegExp(`^/app/(?:quan-tri/(?:bo-suu-tap|noi-dung|nguoi-dung)/${id}|hoi-thoai/${id}|tu-dien/(?:${id}|chu-de/${id}(?:\\?study=1)?|` +
  `lich-su-hoc-tap\\?entryId=${id}|on-tap/${id}|bo-suu-tap/(?:them/${id}|chia-se/[a-f0-9]{32}|${id}(?:/them|/tu-rieng)?)))$`);

/** Returns an allowlisted Next path. Routes from Flutter links become their Next screen. */
export function safeReturn(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  const path = unprefixedPath(value);
  const profileSection = /^\/app\/ho-so\?muc=(?:ho-so|phan-thuong|giong-doc|giao-dien|lich-hoc|dong-bo|quyen-rieng-tu|thong-tin|mat-khau|chinh-sua)$/;
  const classroomReturn = /^\/app\/(?:lop-cua-toi(?:\?code=[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-?[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4})?|giao-vien\/hoc-sinh(?:\?class=[a-fA-F0-9]{24})?)$/;
  const allowed = appPaths.has(path) || appDetails.test(path) || profileSection.test(path) || classroomReturn.test(path) ? path : nextRoute(path);
  return allowed ? localePath(allowed, pathLocale(value)) : undefined;
}

export const sessionExpired = viAuth.noticeExpired;

/** Fixed texts selected by the login page's reason parameter. */
export const authNotices = {
  "account-deleted": viAuth.noticeAccountDeleted,
  expired: sessionExpired,
  registered: viAuth.noticeRegistered,
} as const;
export type AuthNotice = keyof typeof authNotices;

const noticeKeys: Record<AuthNotice, "noticeAccountDeleted" | "noticeExpired" | "noticeRegistered"> = {
  "account-deleted": "noticeAccountDeleted",
  expired: "noticeExpired",
  registered: "noticeRegistered",
};

export function authNotice(reason: unknown, locale: Locale = "vi"): string | undefined {
  if (typeof reason === "string" && Object.hasOwn(noticeKeys, reason)) {
    return authCopy[locale][noticeKeys[reason as AuthNotice]];
  }
}

export const oauthReturnKey = "signvoice.next-oauth-return";

export function authUrl(mode: AuthMode, returnTo: unknown, reason?: AuthNotice) {
  const destination = safeReturn(returnTo);
  const query = new URLSearchParams();
  if (destination) query.set("returnTo", destination);
  if (reason && mode === "login") query.set("reason", reason);
  return localePath(authPaths[mode], destination ? pathLocale(destination) : "vi") + (query.size ? `?${query}` : "");
}

export function signedInDestination(returnTo: unknown, locale: Locale = "vi") {
  return localePath(safeReturn(returnTo) ?? "/app", locale);
}

const errorKeys = {
  AUTH_INVALID_CREDENTIALS: "errorInvalidCredentials",
  AUTH_EMAIL_ALREADY_EXISTS: "errorEmailExists",
  USER_DISABLED: "errorUserDisabled",
  VALIDATION_ERROR: "errorValidation",
  OAUTH_CANCELLED: "errorOAuthCancelled",
  OAUTH_ACCOUNT_COLLISION: "errorOAuthAccountCollision",
  OAUTH_STATE_INVALID: "errorOAuthStateInvalid",
  OAUTH_CODE_INVALID: "errorOAuthStateInvalid",
  OAUTH_SESSION_MISSING: "errorOAuthStateInvalid",
  OAUTH_IDENTITY_INVALID: "errorOAuthIdentityInvalid",
  OAUTH_DISABLED: "errorOAuthDisabled",
} as const;

export function authMessage(mode: AuthMode | "oauth", status: number, code = "", retryAfter?: string | null, locale: Locale = "vi") {
  const copy = authCopy[locale];
  if (code === "NETWORK_ERROR") return copy.errorNetwork;
  if (status === 429 || code === "TOO_MANY_REQUESTS") {
    const seconds = retryAfter && /^\d{1,6}$/.test(retryAfter) ? Number(retryAfter) : 0;
    return seconds > 0
      ? copy.errorTooManyRequestsRetry.replace("{seconds}", String(seconds))
      : copy.errorTooManyRequests;
  }
  if (status === 423 || code === "AUTH_ACCOUNT_LOCKED" || code === "ACCOUNT_LOCKED") {
    return copy.errorAccountLocked;
  }
  if (Object.hasOwn(errorKeys, code)) return copy[errorKeys[code as keyof typeof errorKeys]];
  if (mode === "login" && status === 400 && code === "BAD_REQUEST") {
    return copy.errorPasswordlessLogin;
  }
  if (mode === "login" && status === 401) return copy.errorInvalidCredentials;
  return {
    login: copy.errorLoginFallback,
    register: copy.errorRegisterFallback,
    forgot: copy.errorForgotFallback,
    oauth: copy.errorOAuthFallback,
  }[mode];
}
