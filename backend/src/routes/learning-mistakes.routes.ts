import {Router, Request, Response, NextFunction} from 'express';
import {z} from 'zod';
import {AppError} from '../common/errors/AppError';
import {learningMistakes, startMistakesPractice} from '../services/learning-mistakes.service';
import {sentenceMistakes} from '../services/sentence-mistakes.service';
const router = Router();
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
router.get('/sentences', wrap(async (req, res) => {
  const query = z.object({page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20)}).strict().safeParse(req.query);
  if (!query.success) throw new AppError('Trang hoặc số câu mỗi trang chưa hợp lệ (tối đa 50).', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await sentenceMistakes(req.user!.id, query.data.page, query.data.pageSize)});
}));
router.get('/', wrap(async (req, res) => {
  const query = z.object({page: z.coerce.number().int().min(1).max(10000).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20)}).strict().safeParse(req.query);
  if (!query.success) throw new AppError('Trang hoặc số từ mỗi trang chưa hợp lệ (tối đa 50).', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await learningMistakes(req.user!.id, query.data.page, query.data.pageSize)});
}));
router.post('/practice', wrap(async (req, res) => {
  const body = z.object({entryIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i).toLowerCase()).min(1).max(20).optional(),
    limit: z.number().int().min(1).max(20).default(10)}).strict().safeParse(req.body);
  if (!body.success || body.data.entryIds && new Set(body.data.entryIds).size > body.data.limit)
    throw new AppError('Chọn tối đa 20 từ và không vượt số từ của phiên.', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await startMistakesPractice(req.user!.id, body.data)});
}));
export default router;
