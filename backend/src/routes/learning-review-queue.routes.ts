import {Router, Request, Response, NextFunction} from 'express';
import {z} from 'zod';
import {rateLimit} from 'express-rate-limit';
import {AppError} from '../common/errors/AppError';
import {reviewQueue, startQueueReview} from '../services/learning-review-queue.service';
const router = Router();
const reviewLimit = (limit: number) => rateLimit({windowMs: 60000, limit,
  keyGenerator: req => String(req.user!.id), standardHeaders: true, legacyHeaders: false,
  message: {success: false, error: {code: 'TOO_MANY_REQUESTS', message: 'Bạn đã tải ôn tập quá nhanh. Vui lòng thử lại sau.'}}});
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {void fn(req, res).catch(next);};
router.get('/queue', reviewLimit(60), wrap(async (req, res) => {
  if (Object.keys(req.query).length) throw new AppError('Hàng đợi không nhận bộ lọc.', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await reviewQueue(req.user!.id)});
}));
router.post('/start', reviewLimit(15), wrap(async (req, res) => {
  const parsed = z.object({format: z.enum(['VIDEO_CHOICE', 'RECALL', 'CAMERA']), minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]), includeSentences: z.boolean().optional()}).strict().safeParse(req.body);
  if (!parsed.success) throw new AppError('Hãy chọn dạng ôn và thời lượng 5, 10 hoặc 15 phút.', 400, 'INVALID_LEARNING_INPUT');
  return res.json({success: true, data: await startQueueReview(req.user!.id, parsed.data)});
}));
export default router;
