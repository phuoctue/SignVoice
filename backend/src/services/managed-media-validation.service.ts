import {stat} from 'node:fs/promises';
import path from 'node:path';
import {AppError} from '../common/errors/AppError';

const root = path.resolve(__dirname, '../../../.runtime/sign-library-media');
/** Check managed files directly: drafts are intentionally unavailable over public HTTP. */
export async function validateManagedMedia(body: {videoUrl?: unknown; thumbnailUrl?: unknown; imageUrls?: unknown}) {
  for (const value of [body.videoUrl, body.thumbnailUrl, ...(Array.isArray(body.imageUrls) ? body.imageUrls : [])]) {
    if (typeof value !== 'string' || !value) continue;
    const url = new URL(value, 'http://localhost');
    const ownHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      [process.env.PUBLIC_ORIGIN, process.env.WEB_ORIGIN].filter(Boolean).some(origin => url.origin === new URL(origin!).origin);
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
}
