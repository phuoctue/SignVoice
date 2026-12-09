import {Router, Request, Response, NextFunction} from 'express';
import {Types} from 'mongoose';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {requireAuth, requireRole} from '../common/middlewares/auth.middleware';
import {UserRole} from '../models/User.model';
import {AppError} from '../common/errors/AppError';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {CAMERA_REASONS} from '../models/Learning.model';
import {ScoringReport} from '../models/ScoringReport.model';
import {userTransaction} from '../services/user-data.service';

const router = Router();
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const version = z.string().regex(/^[A-Za-z0-9._:+-]{1,64}$/);
const bodySchema = z.object({entryId: id, templateHash: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  templateId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  templateVersion: version, verdict: z.enum(['PASS', 'FAIL', 'BYPASS']),
  score: z.number().finite().min(0).max(1), quality: z.number().finite().min(0).max(1),
  reasons: z.array(z.enum(CAMERA_REASONS)).max(20), client: z.enum(['web', 'app']), appVersion: version}).strict()
  .refine(body => body.templateHash !== null || (body.verdict === 'BYPASS' && body.templateVersion === 'none' && !body.templateId));
function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('Dữ liệu báo cáo chưa hợp lệ.', 400, 'INVALID_SCORING_REPORT');
  return result.data;
}
router.use(requireAuth);
router.post('/', rateLimit({windowMs: 60000, limit: 60, keyGenerator: req => String(req.user!.id),
  standardHeaders: true, legacyHeaders: false}), wrap(async (req, res) => {
  if (Buffer.byteLength(JSON.stringify(req.body) ?? '') > 4096) throw new AppError('Báo cáo quá lớn.', 413, 'REPORT_TOO_LARGE');
  const body = parse(bodySchema, req.body);
  parse(z.object({}).strict(), req.query);
  const entry = await DictionaryEntry.findOne({_id: body.entryId, status: EntryStatus.PUBLISHED}).select('videoUrl').lean();
  if (!entry) throw new AppError('Từ không còn khả dụng.', 404, 'WORD_NOT_FOUND');
  // The checksum identifies the captured revision; the media id binds it to a published word.
  if (body.templateHash !== null && !entry.videoUrl.endsWith(`/sign-media/${body.templateId ?? body.templateHash}.mp4`)) {
    throw new AppError('Mẫu không thuộc từ này.', 400, 'INVALID_SCORING_REPORT');
  }
  const userId = req.user!.id, day = new Date().toISOString().slice(0, 10);
  const duplicate = await userTransaction(userId, async session => {
    // One report per user, word and day: the revision fields are client-supplied diagnostics and must not widen the key.
    const key = {userId, entryId: body.entryId, day};
    if (await ScoringReport.exists(key).session(session)) return true;
    if (await ScoringReport.countDocuments({userId, day}).session(session) >= 20) {
      throw new AppError('Bạn đã gửi đủ 20 báo cáo hôm nay. Cảm ơn bạn!', 429, 'SCORING_REPORT_DAILY_LIMIT');
    }
    await ScoringReport.create([{...body, userId, day}], {session});
    return false;
  });
  return res.status(duplicate ? 200 : 201).json({success: true, data: {received: true, duplicate}});
}));
router.use('/admin', requireRole(UserRole.ADMIN));
router.get('/admin', wrap(async (req, res) => {
  const query = parse(z.object({page: z.coerce.number().int().min(1).max(10000).default(1),
    status: z.enum(['OPEN', 'RESOLVED']).default('OPEN')}).strict(), req.query);
  const result = await ScoringReport.aggregate([
    {$match: {resolvedAt: query.status === 'OPEN' ? null : {$ne: null}}},
    {$group: {_id: '$entryId', reporters: {$addToSet: '$userId'}, lastSeen: {$max: '$createdAt'}, avgScore: {$avg: '$score'}}},
    {$set: {count: {$size: '$reporters'}}},
    {$sort: {count: -1, avgScore: 1, lastSeen: -1, _id: 1}},
    {$facet: {items: [{$skip: (query.page - 1) * 20}, {$limit: 20},
      {$lookup: {from: DictionaryEntry.collection.name, localField: '_id', foreignField: '_id', as: 'entry'}},
      {$project: {_id: 0, entryId: {$toString: '$_id'}, word: {$ifNull: [{$arrayElemAt: ['$entry.word', 0]}, 'Từ đã xóa']},
        count: 1, lastSeen: 1, avgScore: 1, priority: {$literal: 'NEEDS_RE_RECORD'}}}], total: [{$count: 'count'}]}},
  ]);
  return res.json({success: true, data: {items: result[0].items, total: result[0].total[0]?.count ?? 0, page: query.page}});
}));
router.patch('/admin/:entryId/resolve', wrap(async (req, res) => {
  const entryId = parse(id, req.params.entryId);
  const {through} = parse(z.object({through: z.iso.datetime()}).strict(), req.body);
  if (+new Date(through) > Date.now()) throw new AppError('Mốc thời gian chưa hợp lệ.', 400, 'INVALID_SCORING_REPORT');
  const result = await ScoringReport.updateMany({entryId: new Types.ObjectId(entryId), resolvedAt: null,
    createdAt: {$lte: new Date(through)}}, {$set: {resolvedAt: new Date()}});
  return res.json({success: true, data: {resolved: result.modifiedCount}});
}));
export default router;
