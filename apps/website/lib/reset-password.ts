export const resetPasswordPath = "/dat-lai-mat-khau";

// The emailed token lives only in the URL fragment so it never reaches HTTP logs.
export function resetToken(hash: string) {
  return /^#token=([a-f0-9]{64})$/.exec(hash)?.[1];
}

export function validateNewPassword(password: string, confirmation: string) {
  const errors: { password?: string; confirmation?: string } = {};
  if (password.length < 8 || password.length > 128 || !/[a-z]/i.test(password) || !/[0-9]/.test(password)) {
    errors.password = "Mật khẩu cần từ 8 đến 128 ký tự, có ít nhất một chữ cái (A–Z) và một chữ số.";
  }
  if (!confirmation || confirmation !== password) errors.confirmation = "Mật khẩu nhập lại không khớp.";
  return errors;
}

export function resetMessage(status: number, code = "", retryAfter?: string | null) {
  if (status === 429 || code === "TOO_MANY_REQUESTS") {
    const seconds = retryAfter && /^\d{1,6}$/.test(retryAfter) ? Number(retryAfter) : 0;
    return seconds > 0 ? `Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${seconds} giây.`
      : "Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.";
  }
  if (status === 400 || status === 401 || status === 410) return "Liên kết đã hết hạn hoặc đã được dùng. Vui lòng yêu cầu liên kết mới.";
  return "Không thể đổi mật khẩu. Vui lòng thử lại.";
}
