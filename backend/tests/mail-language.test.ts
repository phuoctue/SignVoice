import {afterEach, expect, it, vi} from 'vitest';
import nodemailer from 'nodemailer';
import {env} from '../src/config/env';
import {sendPasswordResetEmail} from '../src/services/mail.service';
const previous = {...env};
afterEach(() => {Object.assign(env, previous); vi.restoreAllMocks(); vi.unstubAllGlobals();});
it.each(['smtp', 'brevo'])('renders VI/EN reset email safely through a fixture %s sink', async provider => {
  Object.assign(env, {MAIL_PROVIDER: provider, SMTP_HOST: 'smtp.example.test', SMTP_PORT: 587, SMTP_SECURE: false,
    SMTP_USER: 'fixture', SMTP_PASS: 'fixture', SMTP_FROM: 'sender@example.test', MAIL_FROM_EMAIL: 'sender@example.test', BREVO_API_KEY: 'fixture', PASSWORD_RESET_ORIGIN: 'https://signvoice.example.test'});
  const messages: {subject: string; text: string; html: string}[] = [];
  vi.spyOn(nodemailer, 'createTransport').mockReturnValue({sendMail: async (message: any) => {messages.push(message);}} as any);
  vi.stubGlobal('fetch', async (_url: string, options: any) => {
    const message = JSON.parse(options.body); messages.push({subject: message.subject, text: message.textContent, html: message.htmlContent}); return new Response(null, {status: 201});
  });
  for (const language of ['vi', 'en', undefined, 'fr']) {
    await sendPasswordResetEmail('recipient@example.test', 'a'.repeat(64), language);
    const message = messages.at(-1)!;
    expect(message.subject).toBe(language === 'en' ? 'Reset your SignVoice password' : 'Đặt lại mật khẩu SignVoice');
    expect(message.text).toContain(language === 'en' ? '15 minutes' : '15 phút');
    for (const link of message.text.match(/https:\/\/[^\s]+/g)!) {
      const url = new URL(link); expect(url.search).toBe(''); expect(url.hash).toContain('a'.repeat(64));
      expect(message.html).toContain(`href="${link}"`);
    }
  }
  await sendPasswordResetEmail('recipient@example.test', 'a&b', 'en');
  expect(messages.at(-1)!.html).toContain('token=a&amp;b');
  expect(messages.at(-1)!.html).not.toContain('token=a&b');
});
