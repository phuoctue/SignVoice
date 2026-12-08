import { nextRoute } from "./legacy-routes.ts";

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

export function validateAuth(mode: AuthMode, input: FormInput) {
  const trimmedEmail = input.email.trim();
  const email = trimmedEmail.toLowerCase();
  const errors: FieldErrors = {};
  if (!email) errors.email = "Vui lòng nhập email.";
  else if (!emailPattern.test(trimmedEmail)) errors.email = "Email không đúng định dạng.";

  const { password } = input;
  if (mode !== "forgot" && !password) errors.password = "Vui lòng nhập mật khẩu.";
  const displayName = input.displayName.trim();
  if (mode === "register") {
    if (password && (password.length < 8 || password.length > 128 || !/[a-z]/i.test(password) || !/[0-9]/.test(password))) {
      errors.password = "Mật khẩu cần từ 8 đến 128 ký tự, có ít nhất một chữ cái (A–Z) và một chữ số.";
    }
    if (displayName.length < 2 || displayName.length > 50) errors.displayName = "Tên hiển thị cần từ 2 đến 50 ký tự.";
    if (!input.confirmation || input.confirmation !== password) errors.confirmation = "Vui lòng nhập lại đúng mật khẩu.";
    if (!input.accepted) errors.accepted = "Vui lòng đồng ý với điều khoản để tiếp tục.";
  }
  if (Object.keys(errors).length) return { errors };
  if (mode === "register") return { body: { email, password, displayName, requireLogin: true } };
  if (mode === "login") return { body: { email, password } };
  return { body: { email } };
}

const appPaths = new Set([
  "/app",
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
  return appPaths.has(value) || appDetails.test(value) ? value : nextRoute(value);
}

export const sessionExpired = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";

/** Fixed texts selected by the login page's reason parameter. */
export const authNotices = {
  "account-deleted": "Tài khoản đã được đóng. Dữ liệu vẫn được giữ.",
  expired: sessionExpired,
  "guest-expired": "Phiên đăng nhập đã hết hạn. Với tài khoản khách, dữ liệu có thể vẫn còn, nhưng không thể xác minh quyền để giữ hoặc xóa dữ liệu lúc này. Vui lòng đăng nhập lại.",
  "guest-discarded": "Đã xóa dữ liệu khách theo xác nhận của máy chủ.",
  "guest-discard-unknown": "Chưa xác nhận được việc xóa dữ liệu. Mất phiên không chứng minh dữ liệu đã được xóa.",
  "guest-replace-unknown": "Chưa xác nhận được lượt mới. Không thể kết luận dữ liệu khách cũ đã bị xóa.",
  "guest-converted": "Chuyển tài khoản thành công. Đăng nhập bằng email vừa tạo để tiếp tục.",
  "guest-convert-unknown": "Nếu bạn đã tạo tài khoản, hãy đăng nhập bằng email này.",
  registered: "Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.",
} as const;
export type AuthNotice = keyof typeof authNotices;

export function authNotice(reason: unknown): string | undefined {
  if (typeof reason === "string" && Object.hasOwn(authNotices, reason)) return authNotices[reason as AuthNotice];
}

export const oauthReturnKey = "signvoice.next-oauth-return";

export function authUrl(mode: AuthMode, returnTo: unknown, reason?: AuthNotice) {
  const destination = safeReturn(returnTo);
  const query = new URLSearchParams();
  if (destination) query.set("returnTo", destination);
  if (reason && mode === "login") query.set("reason", reason);
  return authPaths[mode] + (query.size ? `?${query}` : "");
}

export function signedInDestination(returnTo: unknown) {
  return safeReturn(returnTo) ?? "/app";
}

const messages: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: "Email hoặc mật khẩu không đúng.",
  AUTH_EMAIL_ALREADY_EXISTS: "Email này đã được sử dụng.",
  USER_DISABLED: "Tài khoản hiện không thể đăng nhập.",
  VALIDATION_ERROR: "Vui lòng kiểm tra lại thông tin đã nhập.",
  OAUTH_CANCELLED: "Bạn đã hủy đăng nhập. Có thể thử lại hoặc dùng email.",
  OAUTH_ACCOUNT_COLLISION: "Email này đã có tài khoản. Hãy đăng nhập bằng phương thức đã đăng ký. Liên kết tài khoản cần xác minh riêng.",
  OAUTH_STATE_INVALID: "Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng bắt đầu lại.",
  GUEST_TRIAL_COOLDOWN: "Thiết bị này chưa đến thời điểm được dùng thử lại.",
  GUEST_GRANT_STALE: "Trạng thái dùng thử đã thay đổi. Vui lòng xác nhận lại.",
  GUEST_GRANT_ALREADY_COMMITTED: "Yêu cầu dùng thử trước đó đã được ghi nhận. Hãy kiểm tra trạng thái trước khi tiếp tục.",
  GUEST_GRANTS_PAUSED: "Tính năng dùng thử đang tạm dừng. Vui lòng thử lại sau.",
};

export function authMessage(mode: AuthMode | "guest" | "oauth", status: number, code = "", retryAfter?: string | null) {
  if (status === 429 || code === "TOO_MANY_REQUESTS") {
    const seconds = retryAfter && /^\d{1,6}$/.test(retryAfter) ? Number(retryAfter) : 0;
    return seconds > 0 ? `Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${seconds} giây.`
      : "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.";
  }
  if (status === 423 || code === "AUTH_ACCOUNT_LOCKED" || code === "ACCOUNT_LOCKED") {
    return "Tài khoản tạm thời bị khóa. Vui lòng thử lại sau.";
  }
  if (Object.hasOwn(messages, code)) return messages[code];
  if (mode === "login" && status === 400 && code === "BAD_REQUEST") {
    return "Tài khoản này chưa có mật khẩu. Hãy thử đăng nhập bằng Google hoặc Facebook.";
  }
  if (mode === "login" && status === 401) return messages.AUTH_INVALID_CREDENTIALS;
  return {
    login: "Không thể đăng nhập. Vui lòng thử lại.",
    register: "Không thể tạo tài khoản. Vui lòng thử lại.",
    forgot: "Không thể gửi yêu cầu đặt lại mật khẩu. Vui lòng thử lại.",
    guest: "Chưa xác nhận được lượt thử. Hãy kiểm tra kết nối và thử lại cùng yêu cầu.",
    oauth: "Không hoàn tất được đăng nhập Google/Facebook. Vui lòng thử lại.",
  }[mode];
}
