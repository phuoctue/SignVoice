import { Router, Request } from 'express';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DictionaryEntry, EntryStatus } from '../models/DictionaryEntry.model';
import { gzipSignTemplate, readSignTemplate, withSignTemplates } from '../services/sign-template.service';
import { SentenceUnit } from '../models/SentenceUnit.model';
import { sentencePublicationFilter } from '../services/sentence-publication.service';
import {brotliCompress, gzip as compressGzip, constants} from 'node:zlib';
import {promisify} from 'node:util';

// Dataset and review folders are never web roots. Only linked published media is served.
const mediaRoot = path.resolve(__dirname, '../../../.runtime/sign-library-media');
export function createSignMediaRouter(root = mediaRoot) {
const router = Router();
// Cache URL resolution, never publication permission: every request still checks PUBLISHED.
const resolvedUrls = new Map<string, string[]>();
const candidatesFor = (req: Request, filename: string) => {
  const mediaPath = `/sign-media/${filename}`;
  return [...new Set([mediaPath, `${req.protocol}://${req.get('host')}${mediaPath}`,
    ...(process.env.PUBLIC_ORIGIN ? [process.env.PUBLIC_ORIGIN.replace(/\/$/, '') + mediaPath] : []),
    ...(resolvedUrls.get(filename) ?? [])])];
};
const rememberUrls = (filename: string, urls: string[]) => {
  if (!urls.length) return;
  if (resolvedUrls.size >= 10000 && !resolvedUrls.has(filename)) resolvedUrls.delete(resolvedUrls.keys().next().value!);
  resolvedUrls.set(filename, urls);
};
router.get('/tpl/:file', async (req, res, next) => {
  try {
    const match = /^([a-f0-9]{64})\.json$/.exec(req.params.file);
    if (!match) { res.sendStatus(404); return; }
    const mediaId = match[1];
    const filename = `${mediaId}.mp4`;
    let entry = await DictionaryEntry.findOne({status: EntryStatus.PUBLISHED,
      videoUrl: {$in: candidatesFor(req, filename)}}).select('_id videoUrl').lean();
    if (!entry) entry = await DictionaryEntry.findOne({status: EntryStatus.PUBLISHED,
      videoUrl: new RegExp(`/sign-media/${mediaId}\\.mp4$`)}).select('_id videoUrl').lean();
    if (entry?.videoUrl) rememberUrls(filename, [entry.videoUrl]);
    const template = entry ? await withSignTemplates([`/sign-media/${mediaId}.mp4`], () => readSignTemplate(mediaId)) : null;
    if (!template) { res.sendStatus(404); return; }
    const encoding = req.acceptsEncodings('br', 'gzip', 'identity');
    const compressed = encoding === 'br'
      ? await promisify(brotliCompress)(template.bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 4}})
      : encoding === 'gzip' ? await gzipSignTemplate(template) ?? await promisify(compressGzip)(template.bytes) : null;
    res.vary('Accept-Encoding');
    res.type('application/json');
    res.setHeader('Cache-Control', 'public, max-age=86400, must-revalidate');
    const hash = compressed ? createHash('sha256').update(compressed).digest('hex') : template.hash;
    res.setHeader('ETag', `"${template.version}-${hash}"`);
    if (compressed && typeof encoding === 'string') res.setHeader('Content-Encoding', encoding);
    res.send(compressed ?? template.bytes);
  } catch (error) { next(error); }
});
router.get('/license/:name', (req, res, next) => {
  if (!['apache-2.0', 'cc-by-4.0'].includes(req.params.name)) { res.sendStatus(404); return; }
  res.type('text/plain').sendFile(`LICENSE-${req.params.name}.txt`, { root, dotfiles: 'deny' }, error => {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') res.sendStatus(404);
    else if (error) next(error);
  });
});
router.get('/:file', async (req, res, next) => {
  try {
    const filename = req.params.file;
    if (!/^[a-f0-9]{64}(?:-[1-5])?\.(?:mp4|jpg)$/.test(filename)) {
      res.sendStatus(404); return;
    }
    const mediaPath = `/sign-media/${filename}`;
    const candidates = candidatesFor(req, filename);
    // Existing poster frames inherit publication from their exact source video.
    const videoFile = /^([a-f0-9]{64})-[1-5]\.jpg$/.exec(filename)?.[1];
    const videoCandidates = videoFile ? candidatesFor(req, `${videoFile}.mp4`) : [];
    const started = performance.now();
    let entry = await DictionaryEntry.findOne({ status: EntryStatus.PUBLISHED, $or: [
      {videoUrl: {$in: [...candidates, ...videoCandidates]}}, {thumbnailUrl: {$in: candidates}}, {imageUrls: {$in: candidates}},
    ] }).select('_id videoUrl thumbnailUrl imageUrls').lean();
    if (!entry) {
      const suffix = new RegExp(`/sign-media/${filename.replace('.', '\\.')}$`);
      entry = await DictionaryEntry.findOne({status: EntryStatus.PUBLISHED, $or: [
        {videoUrl: suffix}, {thumbnailUrl: suffix}, {imageUrls: suffix},
        ...(videoFile ? [{videoUrl: new RegExp(`/sign-media/${videoFile}\\.mp4$`)}] : []),
      ]}).select('_id videoUrl thumbnailUrl imageUrls').lean();
    }
    const sentence = !entry && /^[a-f0-9]{64}\.mp4$/.test(filename)
      ? await SentenceUnit.findOne({...sentencePublicationFilter, mediaId: filename.slice(0, 64),
        videoUrl: new RegExp(`/sign-media/${filename.replace('.', '\\.')}$`)}).select('_id videoUrl').lean()
      : null;
    if (!entry && !sentence) { res.sendStatus(404); return; }
    const urls = (entry ? [entry.videoUrl, entry.thumbnailUrl, ...(entry.imageUrls ?? [])] : [sentence!.videoUrl])
      .filter((url): url is string => typeof url === 'string' && url.endsWith(mediaPath));
    rememberUrls(filename, urls);
    if (videoFile && entry?.videoUrl?.endsWith(`/sign-media/${videoFile}.mp4`)) {
      rememberUrls(`${videoFile}.mp4`, [entry.videoUrl]);
    }
    res.setHeader('Server-Timing', `media_lookup;dur=${(performance.now() - started).toFixed(1)}`);
    res.setHeader('Cache-Control', sentence ? 'public, max-age=300, must-revalidate' : 'public, max-age=86400, immutable, must-revalidate');
    res.sendFile(filename, { root, dotfiles: 'deny', maxAge: '1d', acceptRanges: true }, error => {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') res.set('Cache-Control', 'no-store').sendStatus(404);
      else if (error) next(error);
    });
  } catch (error) { next(error); }
});
return router;
}
export default createSignMediaRouter();
