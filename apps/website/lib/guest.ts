import { record } from "./auth-session.ts";

export const guestLoginNotice = "Dữ liệu khách KHÔNG được chuyển sang tài khoản có sẵn. Đăng nhập có thể khiến bạn không thể quay lại dữ liệu khách này. Đăng ký tài khoản mới để giữ dữ liệu; bỏ dữ liệu cần xác nhận riêng.";
export const guestDeniedEvent = "signvoice:guest-denied";

const dataStates = ["trial_active", "retained", "expired", "legacy_unknown"] as const;

function iso(value: unknown) {
  if (value === undefined || value === null) return null;
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : undefined;
}

/** Every deadline comes from the server; the browser clock is never compared with them. */
export function decodeGuestTrial(value: unknown) {
  const row = record(value);
  const dataState = dataStates.find((state) => state === row?.dataState);
  const serverNow = iso(row?.serverNow);
  const dataRetainedUntil = iso(row?.dataRetainedUntil);
  if (!dataState || !serverNow || dataRetainedUntil === undefined || !Array.isArray(row?.allowedActions)) return;
  return {
    dataState, dataRetainedUntil,
    serverNow: Date.parse(serverNow),
    actions: row.allowedActions.filter((action): action is string => typeof action === "string"),
  };
}
export type GuestTrial = NonNullable<ReturnType<typeof decodeGuestTrial>>;

/** The sooner of the server data deadline and the legacy session cutoff. */
export function conversionDeadline(trial: GuestTrial | undefined, cutoff: string | null) {
  const data = trial?.dataRetainedUntil ?? null;
  if (!data || !cutoff) return data ?? cutoff;
  return Date.parse(cutoff) < Date.parse(data) ? cutoff : data;
}

const id = "[a-fA-F\\d]{24}";
const publicPaths = new RegExp(`^/app/(?:ho-so/chuyen-tai-khoan|tu-dien(?:/(?:kham-pha|${id}|chu-de/${id}|bo-suu-tap/(?:kham-pha|chia-se/[a-f\\d]{32})))?)$`);

/** Unlisted screens need a permanent account. The API enforces the same rules. */
export function guestAccess(path: string, study: boolean): "public" | "account" {
  if (study && path.startsWith("/app/tu-dien/chu-de/")) return "account";
  if (publicPaths.test(path)) return "public";
  return "account";
}
