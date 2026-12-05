import {stat} from 'node:fs/promises';
import path from 'node:path';
import {AppError} from '../common/errors/AppError';

const root = path.resolve(__dirname, '../../../.runtime/sign-library-media');
function managedHost(url: URL) {
  // Only deployment configuration establishes trust; spoofed Host/Forwarded headers cannot expand it.
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      [process.env.PUBLIC_BASE_URL, process.env.RENDER_EXTERNAL_URL, process.env.PUBLIC_ORIGIN, process.env.WEB_ORIGIN].filter(Boolean).some(origin => url.hostname === new URL(origin!).hostname);
}
// Operator-owned HTTPS hosts only; never follow a redirect to an untrusted host.
async function validateKnownVideo(value: unknown) {
  if (typeof value !== 'string' || !value) return;
  const url = new URL(value, 'http://localhost');
  const hosts = (process.env.MEDIA_VIDEO_PROBE_HOSTS ?? '').split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
  if (!hosts.includes(url.hostname)) return;
  const invalid = () => new AppError('Video không tải được, kiểm tra lại đường dẫn', 422, 'VIDEO_UNAVAILABLE');
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^[a-z][a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname) || url.hostname.endsWith('.localhost')) throw invalid();
  try {
    const response = await fetch(url.href, {method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(2500)});
    await response.body?.cancel();
    if (!response.ok || !/^video\//i.test(response.headers.get('content-type') ?? '')) throw invalid();
  } catch { throw invalid(); }
}
/** Check managed files directly: drafts are intentionally unavailable over public HTTP. */
export async function validateManagedMedia(body: {videoUrl?: unknown; thumbnailUrl?: unknown; imageUrls?: unknown}) {
  for (const value of [body.videoUrl, body.thumbnailUrl, ...(Array.isArray(body.imageUrls) ? body.imageUrls : [])]) {
    if (typeof value !== 'string' || !value) continue;
    const url = new URL(value, 'http://localhost');
    // Root-relative managed references use the same local store validation.
    const ownHost = value.startsWith('/sign-media/') || managedHost(url);
    if (!ownHost) continue;
    if (!url.pathname.startsWith('/sign-media/')) {
      throw new AppError('Đường dẫn media nội bộ không hợp lệ. Hãy chọn ảnh/video trong kho media.', 400, 'MANAGED_MEDIA_INVALID');
    }
    const filename = url.pathname.slice('/sign-media/'.length);
    const invalid = () => new AppError('Tài nguyên media không tồn tại hoặc không khả dụng. Hãy chọn lại ảnh/video.', 422, 'MANAGED_MEDIA_NOT_FOUND');
    if (!/^[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg)$/.test(filename)) throw invalid();
    try {
      const file = await stat(path.join(root, filename));
      if (!file.isFile() || file.size === 0) throw invalid();
    } catch { throw invalid(); }
  }
  const video = typeof body.videoUrl === 'string' ? new URL(body.videoUrl, 'http://localhost') : null;
  if (video && !managedHost(video)) await validateKnownVideo(body.videoUrl);
}
