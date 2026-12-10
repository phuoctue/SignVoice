import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { AppError } from '../common/errors/AppError';
import { ErrorCodes } from '../common/errors/errorCodes';

const mailUnavailable = () => new AppError('Chức năng gửi email tạm thời chưa khả dụng. Vui lòng thử lại sau.', 503, ErrorCodes.INTERNAL_SERVER_ERROR);

function brevoSender() {
  const fallback = /^(.*?)\s*<([^<>]+)>$/.exec(env.SMTP_FROM.trim());
  return {
    email: (env.MAIL_FROM_EMAIL || fallback?.[2] || env.SMTP_FROM).trim(),
    name: (env.MAIL_FROM_NAME || fallback?.[1] || '').trim().replace(/^"(.*)"$/, '$1') || undefined,
  };
}

export function assertMailConfigured(): void {
  if (env.MAIL_PROVIDER === 'none') throw mailUnavailable();
  if (env.MAIL_PROVIDER === 'brevo') {
    if (!env.BREVO_API_KEY.trim() || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(brevoSender().email)) throw mailUnavailable();
  } else if (env.MAIL_PROVIDER !== 'smtp' || !env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.SMTP_FROM ||
      !Number.isInteger(env.SMTP_PORT) || env.SMTP_PORT < 1 || env.SMTP_PORT > 65535 ||
      (env.SMTP_PORT === 465 && !env.SMTP_SECURE) || (env.SMTP_PORT === 587 && env.SMTP_SECURE)) {
    throw mailUnavailable();
  }
  const origin = new URL(env.PASSWORD_RESET_ORIGIN);
  if ((origin.protocol !== 'https:' && origin.protocol !== 'http:') ||
      (env.isProduction && origin.protocol !== 'https:') || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash) {
    throw mailUnavailable();
  }
}

export function createMailTransport() {
  assertMailConfigured();
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    requireTLS: !env.SMTP_SECURE,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS.replace(/\s/g, '') },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

export async function sendPasswordResetEmail(email: string, token: string, language = 'vi'): Promise<void> {
  assertMailConfigured();
  const resetUrl = new URL(env.PASSWORD_RESET_ORIGIN);
  // The token is in the fragment, so HTTP requests and referrers do not expose it.
  resetUrl.hash = `/reset-password?token=${token}`;
  const link = resetUrl.toString();
  const appUrl = new URL('/auth/reset-password', env.PASSWORD_RESET_ORIGIN);
  appUrl.hash = 'token=' + token;
  const nativeLink = appUrl.toString();
  const en = language === 'en';
  const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character]!));
  const message = {
    from: env.SMTP_FROM,
    to: email,
    subject: en ? 'Reset your SignVoice password' : 'Đặt lại mật khẩu SignVoice',
    text: en ? `You requested a SignVoice password reset.\n\nOpen the Android app or continue in your browser:\n${nativeLink}\n\nDirect browser link:\n${link}\n\nThis link can be used once and expires in 15 minutes. If you did not request this, ignore this email.`
      : `Bạn đã yêu cầu đặt lại mật khẩu SignVoice.\n\nMở ứng dụng Android hoặc tiếp tục trên trình duyệt:\n${nativeLink}\n\nLiên kết trình duyệt trực tiếp:\n${link}\n\nLiên kết chỉ dùng được một lần và hết hạn sau 15 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.`,
    html: en ? `<p>You requested a SignVoice password reset.</p><p><a href="${escapeHtml(nativeLink)}">Reset password — open SignVoice</a></p><p><a href="${escapeHtml(link)}">Continue in your browser</a></p><p>This link expires in 15 minutes and can be used once. If you did not request this, ignore this email.</p>`
      : `<p>Bạn đã yêu cầu đặt lại mật khẩu SignVoice.</p><p><a href="${escapeHtml(nativeLink)}">Đặt lại mật khẩu — mở SignVoice</a></p><p><a href="${escapeHtml(link)}">Tiếp tục trên trình duyệt</a></p><p>Liên kết có hiệu lực 15 phút, chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
  };
  if (env.MAIL_PROVIDER === 'smtp') {
    await createMailTransport().sendMail(message);
    return;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', redirect: 'error',
      headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: brevoSender(), to: [{ email }], subject: message.subject,
        textContent: message.text, htmlContent: message.html }),
      signal: controller.signal,
    });
    // Discard provider content: it may contain credentials or reset links.
    await response.body?.cancel();
    if (!response.ok) throw mailUnavailable();
  } catch {
    throw mailUnavailable();
  } finally {
    clearTimeout(timeout);
  }
}
