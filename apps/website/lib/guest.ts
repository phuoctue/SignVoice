import { record } from "./auth-session.ts";
import { lazyDateFormat } from "./lazy-date-format.ts";

export const guestConsent = "Bạn được dùng thử 10 phút. Đóng ứng dụng không làm dừng hay đặt lại thời gian. Dữ liệu khách được giữ 7 ngày; muốn giữ lâu hơn, hãy tạo tài khoản. Mỗi thiết bị được thử lại sau 24 giờ.";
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
  const startedAt = iso(row?.startedAt);
  const expiresAt = iso(row?.expiresAt);
  const dataRetainedUntil = iso(row?.dataRetainedUntil);
  const nextTrialAvailableAt = iso(row?.nextTrialAvailableAt);
  const version = row?.dataVersion;
  if (!dataState || !serverNow || startedAt === undefined || expiresAt === undefined || dataRetainedUntil === undefined ||
      nextTrialAvailableAt === undefined || !Array.isArray(row?.allowedActions)) return;
  return {
    dataState, startedAt, dataRetainedUntil, nextTrialAvailableAt,
    serverNow: Date.parse(serverNow),
    remainingMs: dataState === "trial_active" && expiresAt ? Math.max(0, Date.parse(expiresAt) - Date.parse(serverNow)) : 0,
    dataVersion: typeof version === "number" && Number.isSafeInteger(version) && version >= 0 ? version : null,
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

/** Takes the faster of the two clocks, so a changed or sleeping clock can only end the trial sooner on screen. */
export function elapsedMs(since: { monotonic: number; wall: number }, monotonic: number, wall: number) {
  return Math.max(0, monotonic - since.monotonic, wall - since.wall);
}

const id = "[a-fA-F\\d]{24}";
const publicPaths = new RegExp(`^/app/(?:ho-so(?:/chuyen-tai-khoan)?|tu-dien(?:/(?:kham-pha|${id}|chu-de/${id}|bo-suu-tap/(?:kham-pha|chia-se/[a-f\\d]{32})))?)$`);
const trialPaths = new RegExp(`^/app(?:/(?:giao-tiep(?:/(?:ky-hieu-thanh-giong-noi|giong-noi-thanh-ky-hieu))?|ho-so/(?:giong-doc|giao-dien)|tu-dien/(?:dang-hoc|lich-su-hoc-tap|tien-do|on-tap(?:/${id})?)))?$`);

/** Unlisted screens need a permanent account. The API enforces the same rules. */
export function guestAccess(path: string, study: boolean): "public" | "trial" | "account" {
  if (study && path.startsWith("/app/tu-dien/chu-de/")) return "trial";
  if (publicPaths.test(path)) return "public";
  return trialPaths.test(path) ? "trial" : "account";
}

const dateFormat = lazyDateFormat({
  hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric", hourCycle: "h23",
});

export function guestDate(value: string | null | undefined) {
  if (!value) return "chưa xác định từ máy chủ";
  const parts = Object.fromEntries(dateFormat().formatToParts(new Date(value)).map((part) => [part.type, part.value]));
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`;
}

export function guestClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
