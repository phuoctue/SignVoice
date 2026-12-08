import {Router, Request, Response, NextFunction} from 'express';
import {z} from 'zod';
import {Types} from 'mongoose';
import {requirePermission} from '../common/middlewares/auth.middleware';
import {AppError} from '../common/errors/AppError';
import {adminHardWords, adminLearningExport, adminTopicFunnel} from '../services/admin-learning-v2.service';
const router = Router();
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
const id = z.string().regex(/^[a-f0-9]{24}$/i);
function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('Bộ lọc hoặc phân trang chưa hợp lệ (tối đa 50 dòng mỗi trang).', 400, 'INVALID_LEARNING_INPUT');
  return result.data;
}
router.get('/topics/:id/funnel', requirePermission('learning:read'), wrap(async (req, res) => {
  const topicId = new Types.ObjectId(parse(id, req.params.id)); parse(z.object({}).strict(), req.query);
  res.set('Cache-Control', 'no-store'); return res.json({success: true, data: await adminTopicFunnel(topicId)});
}));
router.get('/hard-words', requirePermission('learning:read'), wrap(async (req, res) => {
  const query = parse(z.object({topicId: id.optional(), page: z.coerce.number().int().min(1).max(10000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20)}).strict(), req.query);
  res.set('Cache-Control', 'no-store');
  return res.json({success: true, data: await adminHardWords(query.page, query.pageSize, query.topicId ? new Types.ObjectId(query.topicId) : undefined)});
}));
router.get('/export', requirePermission('learning:read'), wrap(async (req, res) => {
  const query = parse(z.object({type: z.enum(['funnel', 'hard-words', 'learners'])}).strict(), req.query);
  const csv = await adminLearningExport(query.type);
  return res.set({'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="hoc-tap-${query.type}.csv"`,
    'Cache-Control': 'no-store'}).send(csv);
}));
export default router;
