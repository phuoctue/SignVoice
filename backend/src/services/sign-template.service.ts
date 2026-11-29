import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

type TemplateStatus = 'READY' | 'NEEDS_REVIEW';
export function allowedTemplateStatuses(): TemplateStatus[] {
  return [...new Set((process.env.CAMERA_TEMPLATE_STATUSES?.trim() || 'READY').split(',')
    .map(value => value.trim()).filter((value): value is TemplateStatus => value === 'READY' || value === 'NEEDS_REVIEW'))];
}
export function signTemplateRoot() {
  return path.resolve(process.env.CAMERA_TEMPLATE_DIR || path.resolve(__dirname, '../../../.runtime/sign-templates'));
}
function fileStamp(file: string, maxBytes: number) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error('Invalid template artifact');
  return `${file}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}
interface ManifestRecord { status?: string; processed?: boolean; templateFile?: string; templateSha256?: string }
let manifestCache: { stamp: string; media: Record<string, ManifestRecord> } | undefined;
const templates = new Map<string, { stamp: string; bytes: Buffer; version: string }>();
function manifest(root: string) {
  const file = path.join(root, 'manifest.json');
  const stamp = fileStamp(file, 32 * 1024 * 1024);
  if (manifestCache?.stamp !== stamp) {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (parsed.version !== 1 || !parsed.media || typeof parsed.media !== 'object' || Array.isArray(parsed.media)) return null;
    manifestCache = { stamp, media: parsed.media };
  }
  return manifestCache.media;
}
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** Local registry/cache never substitutes for the route's live PUBLISHED check. */
export function readSignTemplate(mediaId: string, root = signTemplateRoot()) {
  if (!/^[a-f0-9]{64}$/.test(mediaId)) return null;
  try {
    const record = manifest(root)?.[mediaId];
    if (!record || record.processed !== true || !allowedTemplateStatuses().includes(record.status as TemplateStatus) ||
      record.templateFile !== `${mediaId}.json` || !/^[a-f0-9]{64}$/.test(record.templateSha256 ?? '')) return null;
    const file = path.join(root, `${mediaId}.json`);
    const stamp = `${fileStamp(file, 256 * 1024)}:${record.templateSha256}`;
    let cached = templates.get(file);
    if (cached?.stamp !== stamp) {
      const bytes = readFileSync(file);
      if (sha256(bytes) !== record.templateSha256) return null;
      const template = JSON.parse(bytes.toString('utf8'));
      if (template.version !== 1 || template.mediaId !== mediaId) return null;
      cached = { stamp, bytes, version: String(template.version) };
      if (templates.size >= 128) templates.delete(templates.keys().next().value!);
      templates.set(file, cached);
    }
    return { status: record.status as TemplateStatus, version: cached.version, bytes: cached.bytes,
      hash: record.templateSha256!, file };
  } catch { return null; }
}

export function signTemplateForVideo(videoUrl: unknown) {
  const mediaId = typeof videoUrl === 'string' ? /\/sign-media\/([a-f0-9]{64})\.mp4$/.exec(videoUrl)?.[1] : undefined;
  const template = mediaId ? readSignTemplate(mediaId) : null;
  return template ? { status: template.status, url: `/sign-media/tpl/${mediaId}.json`, version: template.version } : null;
}

export function gzipSignTemplate(template: NonNullable<ReturnType<typeof readSignTemplate>>) {
  try {
    fileStamp(`${template.file}.gz`, 256 * 1024);
    const bytes = readFileSync(`${template.file}.gz`);
    if (sha256(gunzipSync(bytes, { maxOutputLength: 256 * 1024 })) === template.hash) return bytes;
  } catch { /* A missing or stale optional gzip must not replace the verified JSON. */ }
  return null;
}
