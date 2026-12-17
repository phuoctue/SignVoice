import {Router, Request, Response, NextFunction} from 'express';
import {Types} from 'mongoose';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {requireAuth, requirePermanentAccount, requirePermission} from '../common/middlewares/auth.middleware';
import {AppError} from '../common/errors/AppError';
import {env} from '../config/env';
import vocab from '../config/demo-vocab.json';
import {DemoRecording, ensureDemoTakeIndex} from '../models/DemoRecording.model';

const router = Router();
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
const words = vocab as string[];
const MAX_BYTES = 8 * 1024 * 1024;
const savedOnly = {driveFileId: {$type: 'string' as const, $ne: ''}};
const bodySchema = z.object({
  takeId: z.string().uuid().transform(value => value.toLowerCase()),
  word: z.enum(words as [string, ...string[]]),
  mimeType: z.enum(['video/webm', 'video/mp4']),
  durationMs: z.number().int().min(500).max(15000),
  video: z.string().max(Math.ceil(MAX_BYTES / 3) * 4).regex(/^[A-Za-z0-9+/]+={0,2}$/),
}).strict();

/** Calls the owner's Apps Script web app; it answers JSON after a Google redirect. */
async function drive(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (env.DEMO_UPLOADS_PAUSED) {
    throw new AppError('Quay demo đang tạm dừng lưu video để tiết kiệm băng thông máy chủ.', 503, 'DEMO_PAUSED');
  }
  if (!env.DEMO_DRIVE_URL || !env.DEMO_DRIVE_SECRET) {
    throw new AppError('Chưa cấu hình nơi lưu video Quay demo.', 503, 'DEMO_STORAGE_UNAVAILABLE');
  }
  let result: Record<string, unknown> | null = null;
  try {
    const response = await fetch(env.DEMO_DRIVE_URL, {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({...payload, secret: env.DEMO_DRIVE_SECRET}), signal: AbortSignal.timeout(60000)});
    result = await response.json() as Record<string, unknown>;
  } catch {
    result = null;
  }
  if (!result || (result.ok !== true && !(payload.action === 'sample' && result.ok === false && result.missing === true))) throw new AppError('Không lưu được lên Google Drive, thử lại sau.', 502, 'DEMO_STORAGE_FAILED');
  return result;
}

function isVideo(bytes: Buffer, mimeType: string) {
  return mimeType === 'video/webm' ? bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    : bytes.subarray(4, 8).toString('latin1') === 'ftyp';
}

router.use(requireAuth, requirePermanentAccount, requirePermission('demo:record'), (req, _res, next) => {
  const email = req.authenticatedUser?.email?.toLowerCase();
  next(email && env.DEMO_RECORDERS.has(email) ? undefined
    : new AppError('Email này chưa được cấu hình thư mục Google Drive cho Quay demo. Nhờ chủ dự án thêm email của bạn.', 403, 'DEMO_NOT_ALLOWED'));
});

async function counts(userId: Types.ObjectId) {
  const rows = await DemoRecording.aggregate<{_id: string; n: number}>([
    {$match: {userId, deletedAt: null, ...savedOnly, word: {$in: words}}}, {$group: {_id: '$word', n: {$sum: 1}}}]);
  return Object.fromEntries(rows.map(row => [row._id, row.n]));
}

router.get('/', wrap(async (req, res) => {
  const userId = req.user!.id;
  const recent = await DemoRecording.find({userId, deletedAt: null, ...savedOnly, word: {$in: words}}).sort({createdAt: -1}).limit(10)
    .select('word sizeBytes durationMs createdAt').lean();
  res.json({success: true, data: {words, person: env.DEMO_RECORDERS.get(req.authenticatedUser!.email!.toLowerCase()), counts: await counts(userId), configured: Boolean(env.DEMO_DRIVE_URL && env.DEMO_DRIVE_SECRET) && !env.DEMO_UPLOADS_PAUSED, paused: env.DEMO_UPLOADS_PAUSED,
    recent: recent.map(r => ({id: String(r._id), word: r.word, sizeBytes: r.sizeBytes, durationMs: r.durationMs, createdAt: r.createdAt}))}});
}));

router.get('/takes', wrap(async (req, res) => {
  const word = z.enum(words as [string, ...string[]]).safeParse(req.query.word);
  if (!word.success) throw new AppError('Từ không hợp lệ.', 400, 'INVALID_DEMO_RECORDING');
  const takes = await DemoRecording.find({userId: req.user!.id, word: word.data, deletedAt: null, ...savedOnly})
    .sort({createdAt: -1, _id: -1}).limit(50).select('createdAt durationMs sizeBytes').lean();
  res.json({success: true, data: {takes: takes.map(take => ({id: String(take._id), createdAt: take.createdAt, durationMs: take.durationMs, sizeBytes: take.sizeBytes}))}});
}));

router.get('/:id/video', rateLimit({windowMs: 60000, limit: 60, keyGenerator: req => String(req.user!.id),
  standardHeaders: true, legacyHeaders: false}), wrap(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/i).safeParse(req.params.id);
  if (!id.success) throw new AppError('Mã lần quay không hợp lệ.', 400, 'INVALID_DEMO_RECORDING');
  const doc = await DemoRecording.findOne({_id: id.data, userId: req.user!.id, deletedAt: null, ...savedOnly});
  if (!doc) throw new AppError('Không tìm thấy lần quay.', 404, 'DEMO_RECORDING_NOT_FOUND');
  const {mimeType, data} = await drive({action: 'get', id: doc.driveFileId});
  if ((mimeType !== 'video/mp4' && mimeType !== 'video/webm') || typeof data !== 'string' ||
      !data.length || data.length > Math.ceil(MAX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new AppError('Video không hợp lệ.', 502, 'DEMO_STORAGE_FAILED');
  }
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > MAX_BYTES || !isVideo(bytes, mimeType)) throw new AppError('Video không hợp lệ.', 502, 'DEMO_STORAGE_FAILED');
  res.set({'Content-Type': mimeType, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff'}).send(bytes);
}));

router.get('/samples/:index', rateLimit({windowMs: 60000, limit: 120, keyGenerator: req => String(req.user!.id),
  standardHeaders: true, legacyHeaders: false}), wrap(async (req, res) => {
  const word = z.enum(words as [string, ...string[]]).safeParse(req.query.word);
  const index = z.enum(['1', '2', '3']).safeParse(req.params.index);
  if (!word.success || !index.success) throw new AppError('Từ hoặc số mẫu không hợp lệ.', 400, 'INVALID_DEMO_SAMPLE');
  const sample = await drive({action: 'sample', word: word.data, index: Number(index.data)});
  if (sample.missing === true) throw new AppError('Chưa có video mẫu cho từ này.', 404, 'DEMO_SAMPLE_NOT_FOUND');
  const {mimeType, data} = sample;
  if ((mimeType !== 'video/mp4' && mimeType !== 'video/webm') || typeof data !== 'string' ||
      !data.length || data.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    throw new AppError('Video mẫu không hợp lệ.', 502, 'DEMO_STORAGE_FAILED');
  }
  const bytes = Buffer.from(data, 'base64');
  if (!isVideo(bytes, mimeType)) throw new AppError('Video mẫu không hợp lệ.', 502, 'DEMO_STORAGE_FAILED');
  res.set({'Content-Type': mimeType, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff'}).send(bytes);
}));

router.post('/', rateLimit({windowMs: 60000, limit: 20, keyGenerator: req => String(req.user!.id),
  // Replaying/polling an existing take must not consume the new-recording allowance.
  skip: async req => {
    const takeId = bodySchema.shape.takeId.safeParse(req.body?.takeId);
    return takeId.success && Boolean(await DemoRecording.exists({userId: req.user!.id, takeId: takeId.data}));
  },
  standardHeaders: true, legacyHeaders: false}), wrap(async (req, res) => {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) throw new AppError('Dữ liệu video chưa hợp lệ.', 400, 'INVALID_DEMO_RECORDING');
  const body = parsed.data, bytes = Buffer.from(body.video, 'base64');
  if (bytes.length > MAX_BYTES) throw new AppError('Video quá lớn.', 413, 'DEMO_RECORDING_TOO_LARGE');
  if (!isVideo(bytes, body.mimeType)) throw new AppError('File không phải video hợp lệ.', 400, 'INVALID_DEMO_RECORDING');
  const userId = req.user!.id, user = req.authenticatedUser!;
  await ensureDemoTakeIndex();
  const replay = async () => {
    const existing = await DemoRecording.findOne({userId, takeId: body.takeId});
    if (!existing) return false;
    if (!existing.driveFileId) {
      res.set('Retry-After', '2');
      throw new AppError('Bản quay đang được lưu, vui lòng chờ.', 409, 'DEMO_RECORDING_SAVING');
    }
    res.status(201).json({success: true, data: {id: String(existing._id), word: existing.word, counts: await counts(userId)}});
    return true;
  };
  if (await replay()) return;
  if (await DemoRecording.countDocuments({userId, createdAt: {$gte: new Date(Date.now() - 86400000)}}) >= 3000) {
    throw new AppError('Bạn đã quay đủ 3000 lần trong 24 giờ.', 429, 'DEMO_DAILY_LIMIT');
  }
  let doc;
  try {
    doc = await DemoRecording.create({userId, takeId: body.takeId, word: body.word, mimeType: body.mimeType,
      sizeBytes: bytes.length, durationMs: body.durationMs});
  } catch (error) {
    if ((error as {code?: number}).code === 11000 && await replay()) return;
    throw error;
  }
  let saved: Record<string, unknown>;
  try {
    saved = await drive({action: 'save', person: env.DEMO_RECORDERS.get(user.email!.toLowerCase()),
      word: body.word, name: `${body.takeId}.${body.mimeType === 'video/webm' ? 'webm' : 'mp4'}`, mimeType: body.mimeType, data: body.video});
    if (typeof saved.id !== 'string' || !saved.id) throw new AppError('Không lưu được lên Google Drive, thử lại sau.', 502, 'DEMO_STORAGE_FAILED');
  } catch (error) {
    await DemoRecording.deleteOne({_id: doc._id, driveFileId: ''});
    throw error;
  }
  doc.driveFileId = saved.id as string;
  await doc.save();
  res.status(201).json({success: true, data: {id: String(doc._id), word: body.word, counts: await counts(userId)}});
}));

router.delete('/:id', wrap(async (req, res) => {
  const id = z.string().regex(/^[a-f0-9]{24}$/i).safeParse(req.params.id);
  if (!id.success) throw new AppError('Mã lần quay không hợp lệ.', 400, 'INVALID_DEMO_RECORDING');
  const userId = req.user!.id;
  const doc = await DemoRecording.findOne({_id: id.data, userId, deletedAt: null, ...savedOnly});
  if (!doc) throw new AppError('Không tìm thấy lần quay.', 404, 'DEMO_RECORDING_NOT_FOUND');
  await drive({action: 'trash', id: doc.driveFileId});   // Drive trash keeps it restorable for 30 days
  doc.deletedAt = new Date(); await doc.save();
  res.json({success: true, data: {counts: await counts(userId)}});
}));

export default router;
