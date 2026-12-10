import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { createApp } from '../src/app';
import { safePublicReturn, servePublicInformation } from '../src/public-information';

afterEach(() => vi.unstubAllEnvs());

describe('Public privacy information', () => {
  it('serves English legal chrome by URL while preserving the Vietnamese legal body', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'support@example.com');
    const app = express();
    servePublicInformation(app);
    for (const [path, title] of [['/privacy', 'Privacy policy'], ['/data-deletion', 'Data deletion']]) {
      const viPage = await request(app).get(path).set('Cookie', 'signvoice-locale=en').expect(200);
      const enPage = await request(app).get(`/en${path}`).set('Cookie', 'signvoice-locale=vi').expect(200);
      expect(viPage.text).toContain('<html lang="vi">');
      expect(enPage.text).toContain('<html lang="en">');
      expect(enPage.text).toContain(`<title>${title} · SignVoice</title>`);
      expect(enPage.text).toContain(`<h1 id="page-title">${title}</h1>`);
      expect(enPage.text).toContain('Legal text is currently available in Vietnamese');
      expect(enPage.text).toContain('class="doc-main" lang="vi"');
      expect(enPage.text).toContain('href="/en/privacy"');
      expect(enPage.text).toContain('href="/en/data-deletion"');
      expect(enPage.text).toContain('href="/en/tu-dien"');
      const legalBody = (html: string) => html.split('<div class="doc-main" lang="vi">')[1]?.split('\n    </div>')[0];
      expect(legalBody(enPage.text)).toBeTruthy();
      expect(legalBody(enPage.text)).toBe(legalBody(viPage.text));
      for (const page of [viPage, enPage]) {
        expect(page.headers['x-robots-tag']).toBe('noindex, nofollow');
        expect(page.text).toContain('<meta name="robots" content="noindex, nofollow">');
      }
    }
    const from = '/app/ho-so?muc=quyen-rieng-tu';
    const enReturn = await request(app).get(`/en/privacy?from=${encodeURIComponent(from)}`).expect(200);
    expect(enReturn.text).toContain(`href="${from}"`);
    expect(enReturn.text).toContain('Back to settings');
    expect(enReturn.text).toContain(`href="/en/data-deletion?from=${encodeURIComponent(from)}"`);
    const unsafe = await request(app).get('/en/privacy?from=https://evil.example').expect(200);
    expect(unsafe.text).not.toContain('Back to settings');
  });

  it('marks missing operator/contact configuration as a draft with 503 on both pages', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', '');
    vi.stubEnv('SUPPORT_EMAIL', '');
    const app = express();
    servePublicInformation(app);
    for (const path of ['/privacy', '/data-deletion', '/en/privacy', '/en/data-deletion']) {
      const response = await request(app).get(path).expect(503);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).toContain('<script src="/public-assets/learning-session.js" defer></script>');
      expect(response.text).toContain('BẢN NHÁP');
      expect(response.text).toContain('role="alert"');
    }
  });

  it('returns 503 when SUPPORT_EMAIL is invalid', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'not-an-email');
    const app = express();
    servePublicInformation(app);
    await request(app).get('/privacy').expect(503);
    await request(app).get('/data-deletion').expect(503);
    await request(app).get('/en/privacy').expect(503);
    await request(app).get('/en/data-deletion').expect(503);
  });

  it('serves public readable HTML without login, matches brand design, and escapes operator information', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', '<script>alert(1)</script>');
    vi.stubEnv('SUPPORT_EMAIL', 'support@example.com');
    const app = express();
    servePublicInformation(app);
    for (const path of ['/privacy', '/data-deletion']) {
      const response = await request(app).get(path).expect(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.text).toContain('<script src="/public-assets/learning-session.js" defer></script>');
      expect(response.text).not.toContain('<script>');
      expect(response.text).toContain('&lt;script&gt;');
      expect(response.text).toContain('support@example.com');
      expect(response.text).not.toContain('Quay lại Cài đặt');
      // Brand assets, navigation, accessibility landmarks, and last updated date
      expect(response.text).toContain('/website-assets/signvoice-mark.svg');
      expect(response.text).toContain('/website-assets/be-vietnam-pro-400.woff2');
      expect(response.text).toContain('/website-assets/be-vietnam-pro-600.woff2');
      expect(response.text).toContain('/website-assets/be-vietnam-pro-800.woff2');
      expect(response.text).toContain('prefers-color-scheme: dark');
      expect(response.text).toContain('href="#noi-dung"');
      expect(response.text).toContain('Trang chủ');
      expect(response.text).toContain('Từ điển');
      expect(response.text).toContain('Quyền riêng tư');
      expect(response.text).toContain('Xóa dữ liệu');
      expect(response.text).toContain('Tóm tắt nhanh');
      expect(response.text).toContain('Mục lục');
      expect(response.text).toContain('09/12/2026');
    }
    const privacy = await request(app).get('/privacy').expect(200);
    expect(privacy.text).toContain('href="/privacy" aria-current="page"');
    const deletion = await request(app).get('/data-deletion').expect(200);
    expect(deletion.text).toContain('href="/data-deletion" aria-current="page"');
  });

  it('renders and propagates safe /app/ho-so return links and shows back link for signed-in visitors', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'support@example.com');
    const app = express();
    app.use(cookieParser());
    servePublicInformation(app);

    const from = '/app/ho-so?muc=quyen-rieng-tu';
    const encoded = encodeURIComponent(from);
    const privacy = await request(app).get(`/privacy?from=${encoded}`).expect(200);
    expect(privacy.text).toContain(`href="${from}"`);
    expect(privacy.text).toContain('Quay lại Cài đặt');
    expect(privacy.text).toContain(`href="/data-deletion?from=${encoded}"`);

    const deletion = await request(app).get(`/data-deletion?from=${encoded}`).expect(200);
    expect(deletion.text).toContain(`href="${from}"`);
    expect(deletion.text).toContain(`href="/privacy?from=${encoded}"`);
  });

  it('reflects accurate 2026-12-09 privacy disclosures, processors, backups, and permanent deletion', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'privacy@example.test');
    const app = express();
    servePublicInformation(app);

    const privacy = await request(app).get('/privacy').expect(200);
    expect(privacy.text).toContain('Render (Singapore)');
    expect(privacy.text).toContain('MongoDB Atlas');
    expect(privacy.text).toContain('Cloudflare');
    expect(privacy.text).toContain('Brevo');
    expect(privacy.text).toContain('Google Sign-In');
    expect(privacy.text).toContain('có thể có bản sao lưu mã hóa lưu tối đa 30 ngày');
    expect(privacy.text).toContain('Không cung cấp đăng nhập Facebook');
    expect(privacy.text).toContain('Không còn chế độ dùng thử cho khách');
    expect(privacy.text).toContain('Không lưu bản ghi camera hay microphone');
    expect(privacy.text).toContain('dịch vụ AI camera phía máy chủ hiện đang tắt');
    expect(privacy.text).toContain('Xuất dữ liệu cá nhân');
    expect(privacy.text).toContain('opaque IDs/hashes');
    expect(privacy.text).not.toContain('Conveyor');
    expect(privacy.text).not.toContain('Meta xử lý đăng nhập');

    for (const path of ['/privacy', '/data-deletion']) {
      const response = await request(app).get(path).expect(200);
      expect(response.text).not.toContain('Đóng tài khoản');
      expect(response.text).not.toContain('quản trị viên có thể mở lại');
      expect(response.text).toContain('yêu cầu xóa vĩnh viễn');
      expect(response.text).toContain('Xóa vĩnh viễn tài khoản');
      expect(response.text).toContain('href="mailto:privacy@example.test"');
      expect(response.text).toContain('7 ngày chờ');
      expect(response.text).toContain('Hủy yêu cầu');
      expect(response.text).toContain('10 phút');
    }

    const deletion = await request(app).get('/data-deletion').expect(200);
    expect(deletion.text).toContain('Lộ trình xóa vĩnh viễn 7 ngày');
    expect(deletion.text).toContain('Hướng dẫn từng bước trên Web');
    expect(deletion.text).toContain('Hướng dẫn từng bước trên ứng dụng Android');
    expect(deletion.text).toContain('href="/dang-nhap"');
    expect(deletion.text).toContain('xác minh quyền sở hữu');
    expect(deletion.text).toContain('Không gửi mật khẩu, mã OTP hoặc access token');
    expect(deletion.text).not.toContain('Facebook');
  });

  it('preserves Express Helmet CSP headers unchanged on /privacy and /data-deletion', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'privacy@example.test');
    const app = await createApp();
    const baseline = await request(app).get('/health/live').expect(200);
    for (const path of ['/privacy', '/data-deletion', '/en/privacy', '/en/data-deletion']) {
      const res = await request(app).get(path).expect(200);
      expect(res.headers['content-security-policy']).toBe(baseline.headers['content-security-policy']);
      expect(res.headers['content-security-policy']).toContain("font-src 'self' data:");
      expect(res.headers['content-security-policy']).toContain("style-src 'self' 'unsafe-inline'");
    }
  });

  it('rejects open redirects, traversal, schemes, non-settings paths, and XSS in ?from=', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'support@example.com');
    const app = express();
    servePublicInformation(app);

    const invalid = [
      'https://evil.example/app/ho-so',
      '//evil.example/app/ho-so',
      'javascript:alert(1)',
      '/app/ho-so/../tu-dien',
      '/app/ho-so/..',
      '/app/ho-so//evil',
      '/app/ho-so\\evil',
      '/app/tu-dien',
      '/app/ho-so?next=https://evil.example',
      '/app/ho-so?muc=quyen-rieng-tu&evil=1',
      '/app/ho-so"><script>alert(1)</script>',
      '/app/ho-so%2f..%2f',
      `/app/ho-so?muc=${'a'.repeat(130)}`,
    ];
    for (const bad of invalid) {
      expect(safePublicReturn(bad), bad).toBe('');
      const res = await request(app).get(`/privacy?from=${encodeURIComponent(bad)}`).expect(200);
      expect(res.text).not.toContain('Quay lại Cài đặt');
      expect(res.text).not.toContain('<script>');
    }
    const multi = await request(app).get('/privacy?from=/app/ho-so&from=/app/ho-so').expect(200);
    expect(multi.text).not.toContain('Quay lại Cài đặt');
  });
});
