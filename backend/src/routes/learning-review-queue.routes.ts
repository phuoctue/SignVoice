import {Router, Request, Response, NextFunction} from 'express';
import {z} from 'zod';
import {AppError} from '../common/errors/AppError';
import {reviewQueue, startQueueReview} from '../services/learning-review-queue.service';
const router = Router();
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
router.get('/queue', wrap(async (req, res) => {
  if (Object.keys(req.query).length) throw new AppError('Hàng đợi không nhận bộ lọc.', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await reviewQueue(req.user!.id)});
}));
router.post('/start', wrap(async (req, res) => {
  const parsed = z.object({format: z.enum(['VIDEO_CHOICE', 'RECALL']), minutes: z.union([z.literal(5), z.literal(10), z.literal(15)])}).strict().safeParse(req.body);
  if (!parsed.success) throw new AppError('Hãy chọn dạng ôn và thời lượng 5, 10 hoặc 15 phút.', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await startQueueReview(req.user!.id, parsed.data)});
}));
export default router;
