import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {gunzip} from 'node:zlib';
import {promisify} from 'node:util';
import {lstat, readFile} from 'node:fs/promises';
import {AsyncLocalStorage} from 'node:async_hooks';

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
type TemplateArtifact = {status: TemplateStatus; version: string; bytes: Buffer; hash: string; file: string};
const preparedTemplates = new AsyncLocalStorage<Map<string, TemplateArtifact | null>>();
let lastWarningAt = 0;
function templateUnavailable() {
  if (Date.now() - lastWarningAt > 15000) {
    lastWarningAt = Date.now();
    console.warn('Camera template artifact unavailable; learning continues without that template.');
  }
}
async function asyncStamp(file: string, maxBytes: number) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error('Invalid template artifact');
  return `${file}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}

/** Request-local public artifact snapshot. No synchronous disk calls in learning DTO loops. */
export async function withSignTemplates<T>(videoUrls: unknown[], operation: () => T | Promise<T>): Promise<T> {
  const root = signTemplateRoot();
  const ids = [...new Set(videoUrls.flatMap(url => typeof url === 'string' ? /\/sign-media\/([a-f0-9]{64})\.mp4$/.exec(url)?.[1] ?? [] : []))];
  const prepared = new Map<string, TemplateArtifact | null>();
  let media: Record<string, ManifestRecord> = {};
  if (ids.length) {
    try {
      const file = path.join(root, 'manifest.json'), stamp = await asyncStamp(file, 32 * 1024 * 1024);
      if (manifestCache?.stamp !== stamp) {
        const parsed = JSON.parse(await readFile(file, 'utf8'));
        if (parsed.version !== 1 || !parsed.media || typeof parsed.media !== 'object' || Array.isArray(parsed.media)) throw new Error('Invalid manifest');
        manifestCache = {stamp, media: parsed.media};
      }
      media = manifestCache.media;
    } catch {templateUnavailable();}
  }
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(ids.length, 8)}, async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++], file = path.join(root, `${id}.json`), record = media[id];
      prepared.set(file, null);
      if (!record || record.processed !== true || !allowedTemplateStatuses().includes(record.status as TemplateStatus) ||
          record.templateFile !== `${id}.json` || !/^[a-f0-9]{64}$/.test(record.templateSha256 ?? '')) continue;
      try {
        const stamp = `${await asyncStamp(file, 256 * 1024)}:${record.templateSha256}`;
        let cached = templates.get(file);
        if (cached?.stamp !== stamp) {
          const bytes = await readFile(file);
          if (bytes.length > 256 * 1024 || sha256(bytes) !== record.templateSha256) throw new Error('Invalid template checksum');
          const parsed = JSON.parse(bytes.toString('utf8'));
          if (parsed.version !== 1 || parsed.mediaId !== id) throw new Error('Invalid template');
          cached = {stamp, bytes, version: String(parsed.version)};
          if (templates.size >= 128) templates.delete(templates.keys().next().value!);
          templates.set(file, cached);
        }
        prepared.set(file, {status: record.status as TemplateStatus, version: cached.version, bytes: cached.bytes, hash: record.templateSha256!, file});
      } catch {templateUnavailable();}
    }
  }));
  return preparedTemplates.run(prepared, operation);
}

/** Local registry/cache never substitutes for the route's live PUBLISHED check. */
export function readSignTemplate(mediaId: string, root = signTemplateRoot()): TemplateArtifact | null {
  if (!/^[a-f0-9]{64}$/.test(mediaId)) return null;
  const prepared = preparedTemplates.getStore(), filename = path.join(root, `${mediaId}.json`);
  if (prepared?.has(filename)) return prepared.get(filename)!;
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
  return template ? { status: template.status, url: `/sign-media/tpl/${mediaId}.json`, version: template.version, hash: template.hash } : null;
}

export async function gzipSignTemplate(template: NonNullable<ReturnType<typeof readSignTemplate>>) {
  try {
    await asyncStamp(`${template.file}.gz`, 256 * 1024);
    const bytes = await readFile(`${template.file}.gz`);
    if (bytes.length <= 256 * 1024 && sha256(await promisify(gunzip)(bytes, {maxOutputLength: 256 * 1024})) === template.hash) return bytes;
  } catch { /* A missing or stale optional gzip must not replace the verified JSON. */ }
  return null;
}
