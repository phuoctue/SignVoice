import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import nodemailer from 'nodemailer';
import { env } from '../src/config/env';
import { assertMailConfigured, sendPasswordResetEmail } from '../src/services/mail.service';

const previous = { ...env };
const token = 'a'.repeat(64);

beforeEach(() => {
  Object.assign(env, {
    MAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'fixture-brevo-secret',
    MAIL_FROM_EMAIL: 'no-reply@signvoice.id.vn', MAIL_FROM_NAME: 'SignVoice',
    SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: '',
    PASSWORD_RESET_ORIGIN: 'https://signvoice.id.vn',
  });
});

afterEach(() => {
  Object.assign(env, previous);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Brevo HTTPS delivery', () => {
  it('sends both reset links through the authenticated API without SMTP', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: 'fixture-id' }), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const smtp = vi.spyOn(nodemailer, 'createTransport');
    await expect(sendPasswordResetEmail('recipient@example.com', token)).resolves.toBeUndefined();
    expect(smtp).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(options).toMatchObject({ method: 'POST', redirect: 'error', headers: {
      'api-key': 'fixture-brevo-secret', 'Content-Type': 'application/json',
    } });
    const payload = JSON.parse(options.body);
    expect(payload.sender).toEqual({ email: 'no-reply@signvoice.id.vn', name: 'SignVoice' });
    expect(payload.to).toEqual([{ email: 'recipient@example.com' }]);
    expect(payload.subject).toBe('Đặt lại mật khẩu SignVoice');
    for (const link of [
      `https://signvoice.id.vn/auth/reset-password#token=${token}`,
      `https://signvoice.id.vn/#/reset-password?token=${token}`,
    ]) {
      expect(payload.textContent).toContain(link);
      expect(payload.htmlContent).toContain(`href="${link}"`);
    }
    expect(options.signal.aborted).toBe(false);
  });

  it.each(['fallback@signvoice.id.vn', 'Legacy SignVoice <fallback@signvoice.id.vn>'])(
    'uses SMTP_FROM as a sender fallback: %s', async from => {
      env.MAIL_FROM_EMAIL = ''; env.MAIL_FROM_NAME = ''; env.SMTP_FROM = from;
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
      vi.stubGlobal('fetch', fetchMock);
      await sendPasswordResetEmail('recipient@example.com', token);
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).sender).toEqual({
        email: 'fallback@signvoice.id.vn', ...(from.includes('<') ? { name: 'Legacy SignVoice' } : {}),
      });
    });

  it.each([401, 429, 500])('rejects HTTP %i without retries or exposing response content', async status => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('fixture-brevo-secret private-body ' + token, { status }));
    vi.stubGlobal('fetch', fetchMock);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = await sendPasswordResetEmail('recipient@example.com', token).catch(error => error);
    expect(error).toMatchObject({ statusCode: 503, code: 'INTERNAL_SERVER_ERROR' });
    expect(String(error)).not.toMatch(/fixture-brevo-secret|private-body|a{64}/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it('aborts a stalled request at 10 seconds without retrying', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const sending = sendPasswordResetEmail('recipient@example.com', token);
    const outcome = expect(sending).rejects.toMatchObject({ statusCode: 503 });
    await vi.advanceTimersByTimeAsync(9999);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { BREVO_API_KEY: '' }, { BREVO_API_KEY: '   ' },
    { MAIL_FROM_EMAIL: '' }, { MAIL_FROM_EMAIL: 'bad-sender' },
    { MAIL_PROVIDER: 'unknown' },
  ])('fails closed before delivery for invalid configuration: %j', async overrides => {
    Object.assign(env, overrides);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(() => assertMailConfigured()).toThrow();
    await expect(sendPasswordResetEmail('recipient@example.com', token)).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
