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
  ["/app/giao-tiep", "/communicate"],
  ["/app/giao-tiep/ky-hieu-thanh-giong-noi", "/sign-to-speech"],
  ["/app/giao-tiep/giong-noi-thanh-ky-hieu", "/speech-to-sign"],
  ["/app/hoi-thoai", "/history"],
  ["/app/tu-dien", "/dictionary"],
  ["/app/tu-dien/kham-pha", "/dictionary/browse"],
  ["/app/tu-dien/dang-hoc", "/learn?tab=1"],
  ["/app/tu-dien/lich-su-hoc-tap", "/learn/history"],
  ["/app/tu-dien/tien-do", "/learn/insights"],
  ["/app/tu-dien/bo-suu-tap", "/learn?tab=2"],
  ["/app/tu-dien/bo-suu-tap/kham-pha", "/collections/discover"],
  ["/app/tu-dien/yeu-thich", "/favorites"],
  ["/app/tu-dien/on-tap", "/learn?tab=1"],
  ["/app/ho-so", "/profile"],
  ["/app/ho-so/chuyen-tai-khoan", "/register"],
  ["/app/ho-so/chinh-sua", "/profile/edit"],
  ["/app/ho-so/mat-khau", "/change-password"],
  ["/app/ho-so/quyen-rieng-tu", "/S30"],
  ["/app/ho-so/giong-doc", "/S27"],
  ["/app/ho-so/giao-dien", "/S28"],
  ["/app/ho-so/dong-bo", "/S29"],
  ["/app/ho-so/lich-hoc", "/study-reminder"],
  ["/app/ho-so/thong-tin", "/S31"],
  ["/app/thong-bao", "/notifications"],
  ["/app/quan-tri", "/admin"],
  ["/app/quan-tri/noi-dung", "/staff/content"],
  ["/app/quan-tri/nguoi-dung", "/staff/users"],
  ["/app/quan-tri/tai-khoan", "/admin/users"],
  ["/app/quan-tri/vai-tro", "/admin/roles"],
  ["/app/quan-tri/tu-dien", "/admin/dictionary"],
  ["/app/quan-tri/danh-muc", "/admin/categories"],
  ["/app/quan-tri/phien-dang-nhap", "/admin/sessions"],
  ["/app/quan-tri/bo-suu-tap", "/admin/collections"],
]);

function learningReturn(value: unknown) {
  if (typeof value !== "string") return;
  const adminCollection = /^\/app\/quan-tri\/bo-suu-tap\/([a-fA-F0-9]{24})$/.exec(value);
  if (adminCollection?.[0] === value) return `/admin/collections/${adminCollection[1]}`;
  const staff = /^\/app\/quan-tri\/(noi-dung|nguoi-dung)\/([a-fA-F0-9]{24})$/.exec(value);
  if (staff?.[0] === value) return `/staff/${staff[1] === "noi-dung" ? "content" : "users"}/${staff[2]}`;
  const conversation = /^\/app\/hoi-thoai\/([a-fA-F0-9]{24})$/.exec(value);
  if (conversation?.[0] === value) return `/conversations/${conversation[1]}`;
  const topic = /^\/app\/tu-dien\/chu-de\/([a-fA-F0-9]{24})(\?study=1)?$/.exec(value);
  if (topic?.[0] === value) return `/learn/topic/${topic[1]}${topic[2] ?? ""}`;
  const history = /^\/app\/tu-dien\/lich-su-hoc-tap\?entryId=([a-fA-F0-9]{24})$/.exec(value);
  if (history?.[0] === value) return `/learn/history?entryId=${history[1]}`;
  const save = /^\/app\/tu-dien\/bo-suu-tap\/them\/([a-fA-F0-9]{24})$/.exec(value);
  if (save?.[0] === value) return `/collections/save/${save[1]}`;
  const shared = /^\/app\/tu-dien\/bo-suu-tap\/chia-se\/([a-f0-9]{32})$/.exec(value);
  if (shared?.[0] === value) return `/collections/shared/${shared[1]}`;
  const collection = /^\/app\/tu-dien\/bo-suu-tap\/([a-fA-F0-9]{24})(\/them|\/tu-rieng)?$/.exec(value);
  if (collection?.[0] === value) {
    return `/collections/${collection[1]}${collection[2] === "/them" ? "/add" : collection[2] === "/tu-rieng" ? "/personal" : ""}`;
  }
  const review = /^\/app\/tu-dien\/on-tap\/([a-fA-F0-9]{24})$/.exec(value);
  if (review?.[0] === value) return `/learn/quiz/${review[1]}`;
}

export function sharedCollectionReturn(value: unknown): value is string {
  return typeof value === "string" && value.length === 52 && /^\/collections\/shared\/[a-f0-9]{32}$/.test(value);
}

export function dictionaryEntryReturn(value: unknown): value is string {
  return typeof value === "string" && value.length === 37 && /^\/app\/tu-dien\/[a-fA-F0-9]{24}$/.test(value);
}

export function safeReturn(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  if (destinations.has(value) || appReturns.has(value) || sharedCollectionReturn(value) ||
      dictionaryEntryReturn(value) || learningReturn(value)) return value;
}

export const sessionExpired = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";

/** Fixed texts selected by the login page's reason parameter. */
export const authNotices = {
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

function legacyReturnPath(returnTo: unknown) {
  const destination = safeReturn(returnTo);
  if (!destination) return;
  return appReturns.get(destination) ??
    (dictionaryEntryReturn(destination) ? `/dictionary/${destination.slice(13)}` : learningReturn(destination) ?? destination);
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
  return appReturns.has(destination) || dictionaryEntryReturn(destination) || learningReturn(destination)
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
