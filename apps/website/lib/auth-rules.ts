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

const destinations = new Set(["/dashboard", "/profile", "/dictionary", "/learn", "/collections"]);
const appReturns = new Map([
  ["/app", "/dashboard"],
  ["/app/tu-dien", "/dictionary"],
  ["/app/tu-dien/kham-pha", "/dictionary/browse"],
]);

export function sharedCollectionReturn(value: unknown): value is string {
  return typeof value === "string" && value.length === 52 && /^\/collections\/shared\/[a-f0-9]{32}$/.test(value);
}

export function dictionaryEntryReturn(value: unknown): value is string {
  return typeof value === "string" && value.length === 37 && /^\/app\/tu-dien\/[a-fA-F0-9]{24}$/.test(value);
}

export function safeReturn(value: unknown): string | undefined {
  return (typeof value === "string" && (destinations.has(value) || appReturns.has(value))) ||
    sharedCollectionReturn(value) || dictionaryEntryReturn(value) ? value : undefined;
}

export const sessionExpired = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
export const oauthReturnKey = "signvoice.next-oauth-return";

export function authUrl(mode: AuthMode, returnTo: unknown, expired = false) {
  const destination = safeReturn(returnTo);
  const query = new URLSearchParams();
  if (destination) query.set("returnTo", destination);
  if (expired && mode === "login") query.set("reason", "expired");
  return authPaths[mode] + (query.size ? `?${query}` : "");
}

function legacyReturnPath(returnTo: unknown) {
  const destination = safeReturn(returnTo);
  if (!destination) return;
  return appReturns.get(destination) ??
    (dictionaryEntryReturn(destination) ? `/dictionary/${destination.slice(13)}` : destination);
}

export function legacyDestination(returnTo: unknown) {
  return `/legacy-web#${legacyReturnPath(returnTo) ?? "/dashboard"}`;
}

export function legacyAuth(mode: "login" | "register", returnTo?: string) {
  const legacyReturn = legacyReturnPath(returnTo);
  const query = legacyReturn ? `?${new URLSearchParams({ returnTo: legacyReturn })}` : "";
  return `/legacy-web#/${mode}${query}`;
}

export function signedInDestination(returnTo: unknown) {
  const destination = safeReturn(returnTo);
  if (destination === undefined || destination === "/dashboard") return "/app";
  return appReturns.has(destination) || dictionaryEntryReturn(destination)
    ? destination : legacyDestination(destination);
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
