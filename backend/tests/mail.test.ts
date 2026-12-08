import { afterEach, describe, expect, it, vi } from 'vitest';
import nodemailer from 'nodemailer';
import { env } from '../src/config/env';
import { assertMailConfigured, sendPasswordResetEmail } from '../src/services/mail.service';

const previous = { ...env };
afterEach(()=>{
  Object.assign(env, previous);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('disabled mail', () => {
  it.each(['', 'fixture-secret'])('fails closed without network access even with saved credentials (%s)', async secret => {
    Object.assign(env, {
      MAIL_PROVIDER: 'none', BREVO_API_KEY: secret, MAIL_FROM_EMAIL: 'sender@example.com',
      SMTP_HOST: 'smtp.example.com', SMTP_USER: 'sender@example.com', SMTP_PASS: secret,
      SMTP_FROM: 'sender@example.com', PASSWORD_RESET_ORIGIN: 'invalid-origin',
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const smtp = vi.spyOn(nodemailer, 'createTransport');
    const unavailable = { statusCode: 503, message: 'Chức năng gửi email tạm thời chưa khả dụng. Vui lòng thử lại sau.' };
    expect(() => assertMailConfigured()).toThrow(expect.objectContaining(unavailable));
    await expect(sendPasswordResetEmail('recipient@example.com', 'a'.repeat(64))).rejects.toMatchObject(unavailable);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(smtp).not.toHaveBeenCalled();
  });
});

describe('Gmail SMTP configuration',()=>{
  it.each([[465,true],[587,false]] as const)('uses TLS correctly on port %i and creates a fragment reset link',async(port,secure)=>{
    env.SMTP_USER='sender@gmail.com';env.SMTP_PASS='abcd efgh ijkl mnop';env.SMTP_FROM='SignVoice <sender@gmail.com>';
    env.SMTP_PORT=port;env.SMTP_SECURE=secure;env.PASSWORD_RESET_ORIGIN='https://public.conveyor.cloud';
    const sendMail = vi.fn().mockResolvedValue({});
    const create = vi.spyOn(nodemailer,'createTransport').mockReturnValue({sendMail} as any);
    const token='a'.repeat(64);
    await sendPasswordResetEmail('recipient@example.com',token);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({host:'smtp.gmail.com',port,secure,requireTLS:!secure,auth:{user:'sender@gmail.com',pass:'abcdefghijklmnop'},
      connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true}));
    const message = sendMail.mock.calls[0][0];
    expect(message.to).toBe('recipient@example.com');
    const links = (message.text.match(/https:\/\/[^\s]+/g) as string[]).map(link => new URL(link));
    expect(links).toHaveLength(2);
    const native = links.find(url => url.pathname === '/auth/reset-password')!;
    const browser = links.find(url => url.pathname === '/')!;
    for (const url of [native, browser]) {
      expect(url.origin).toBe('https://public.conveyor.cloud');
      expect(url.search).toBe('');
      expect(message.html).toContain(`href="${url.toString()}"`);
    }
    expect(native.hash).toBe(`#token=${token}`);
    expect(browser.hash).toBe(`#/reset-password?token=${token}`);
    expect(message.text).toContain('15 phút');
    expect(message.html).toContain('15 phút');
  });

  it('rejects missing credentials or a mismatched secure port',()=>{
    env.SMTP_PASS='';expect(()=>assertMailConfigured()).toThrow();
    env.SMTP_USER='sender@gmail.com';env.SMTP_PASS='valid';env.SMTP_FROM='sender@gmail.com';
    env.SMTP_PORT=587;env.SMTP_SECURE=true;expect(()=>assertMailConfigured()).toThrow();
  });
});
