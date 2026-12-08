import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { safePublicReturn, servePublicInformation } from '../src/public-information';

afterEach(() => vi.unstubAllEnvs());
describe('Public privacy information', () => {
  it('marks missing operator/contact configuration as a draft', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', ''); vi.stubEnv('SUPPORT_EMAIL', '');
    const app = express(); servePublicInformation(app);
    const response = await request(app).get('/privacy').expect(503);
    expect(response.text).toContain('<script src="/public-assets/learning-session.js" defer></script>');
    expect(response.text).toContain('BẢN NHÁP');
  });
  it('serves public readable HTML without login and escapes operator information', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', '<script>alert(1)</script>');
    vi.stubEnv('SUPPORT_EMAIL', 'support@example.com');
    const app = express(); servePublicInformation(app);
    for (const path of ['/privacy', '/data-deletion']) {
      const response = await request(app).get(path).expect(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.text).toContain('<script src="/public-assets/learning-session.js" defer></script>');
      expect(response.text).not.toContain('<script>');
      expect(response.text).toContain('&lt;script&gt;');
      expect(response.text).toContain('support@example.com');
      expect(response.text).not.toContain('Quay lại Cài đặt');
    }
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
  it('distinguishes account closure from a verified permanent deletion request', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'privacy@example.test');
    const app = express(); servePublicInformation(app);
    for (const path of ['/privacy', '/data-deletion']) {
      const response = await request(app).get(path).expect(200);
      expect(response.text).toContain('Dữ liệu vẫn được giữ');
      expect(response.text).toContain('quản trị viên có thể mở lại');
      expect(response.text).toContain('yêu cầu xóa vĩnh viễn');
      expect(response.text).toContain('href="mailto:privacy@example.test"');
      expect(response.text).toContain('Thời hạn lưu dữ liệu và bản sao lưu chưa được người vận hành xác nhận');
      expect(response.text).not.toContain('xác nhận xóa vĩnh viễn');
      expect(response.text).not.toContain('được xóa khỏi database đang hoạt động');
    }
    const deletion = await request(app).get('/data-deletion').expect(200);
    expect(deletion.text).toContain('xác minh quyền sở hữu');
    expect(deletion.text).toContain('Không gửi mật khẩu, mã OTP hoặc access token');
  });
  it('rejects open redirects, traversal, schemes, non-settings paths, and XSS in ?from=', async () => {
    vi.stubEnv('PRIVACY_OPERATOR_NAME', 'SignVoice');
    vi.stubEnv('SUPPORT_EMAIL', 'support@example.com');
    const app = express(); servePublicInformation(app);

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
