import { Router, Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../common/middlewares/auth.middleware';
import { requireActiveTrial } from '../common/middlewares/guest-trial.middleware';
import { AppError } from '../common/errors/AppError';
import { objectId } from '../services/learning.service';
import { answerSentence, sentenceTopics, sentenceReviewDue, startSentenceExercise, reviewSentenceCamera, sentenceCameraReviewSchema } from '../services/sentence-learning.service';

const router = Router();
// Scope middleware to these paths so unrelated learning endpoints keep their existing policy.
router.use(['/topics/:id/sentences', '/sentences/:id'], requireAuth, requireActiveTrial,
  (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(next); };
const limiter = rateLimit({ windowMs: 60000, limit: 30, keyGenerator: req => String(req.user!.id),
  message: {success: false, error: {code: 'TOO_MANY_REQUESTS', message: 'Bạn thao tác bài học câu quá nhanh. Vui lòng thử lại sau.'}} });
const oid = z.string().regex(/^[a-f0-9]{24}$/i);
function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('Dữ liệu bài học câu không hợp lệ.', 400, 'INVALID_SENTENCE_INPUT');
  return result.data;
}
router.get('/sentences/review-due', limiter, wrap(async (req, res) => {
  const query = parse(z.object({limit: z.coerce.number().int().min(1).max(100).default(30), topicId: oid.optional()}).strict(), req.query);
  return res.json({success: true, data: await sentenceReviewDue(req.user!.id, query.limit, query.topicId ? objectId(query.topicId) : undefined)});
}));
router.get('/sentences/camera-review-due', limiter, wrap(async (req, res) => {
  const query = parse(z.object({limit: z.coerce.number().int().min(1).max(100).default(30), topicId: oid.optional()}).strict(), req.query);
  return res.json({success: true, data: await sentenceReviewDue(req.user!.id, query.limit, query.topicId ? objectId(query.topicId) : undefined, {camera: true})});
}));
router.get('/topics/:id/sentences/camera', wrap(async (req, res) => {
  const query = parse(z.object({assignmentId: oid.optional()}).strict(), req.query);
  return res.json({success: true, data: await sentenceTopics(req.user!.id, objectId(req.params.id), undefined, {camera: true, assignmentId: query.assignmentId})});
}));
router.post('/sentences/:id/camera-review', limiter, wrap(async (req, res) => {
  return res.json({success: true, data: await reviewSentenceCamera(req.user!.id, objectId(req.params.id), parse(sentenceCameraReviewSchema, req.body))});
}));
router.get('/topics/:id/sentences', wrap(async (req, res) => {
  const query = parse(z.object({assignmentId: oid.optional()}).strict(), req.query);
  return res.json({ success: true, data: await sentenceTopics(req.user!.id, objectId(req.params.id), undefined, {assignmentId: query.assignmentId}) });
}));
router.get('/topics/:id/sentences/summary', wrap(async (req, res) => {
  const query = parse(z.object({assignmentId: oid.optional()}).strict(), req.query);
  return res.json({ success: true, data: (await sentenceTopics(req.user!.id, objectId(req.params.id), undefined, {assignmentId: query.assignmentId})).summary });
}));
router.post('/sentences/:id/exercises', limiter, wrap(async (req, res) => {
  const body = parse(z.object({ type: z.enum(['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS']), mode: z.enum(['LEARN', 'REVIEW']).default('LEARN'), assignmentId: oid.optional() }).strict(), req.body);
  return res.status(201).json({ success: true, data: await startSentenceExercise(req.user!.id, objectId(req.params.id), body.type, body.mode, body.assignmentId) });
}));
router.post('/sentences/:id/answer', limiter, wrap(async (req, res) => {
  const body = parse(z.object({ exerciseId: oid, choiceId: z.string().uuid().optional(), entryIds: z.array(oid).min(1).max(50).optional(), assignmentId: oid.transform(s => s.toLowerCase()).optional() }).strict(), req.body);
  return res.json({ success: true, data: await answerSentence(req.user!.id, objectId(req.params.id), body) });
}));
export default router;
