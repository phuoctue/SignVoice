import {Router, Request, Response, NextFunction} from 'express';
import {Types} from 'mongoose';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {requirePermission, requireRole} from '../common/middlewares/auth.middleware';
import {UserRole} from '../models/User.model';
import {validate} from '../common/middlewares/validate.middleware';
import * as service from '../services/admin-learning-manage.service';

const router = Router();
const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Mã không hợp lệ.');
const user = z.object({userId: id}), word = user.extend({entryId: id}), topic = user.extend({topicId: id});
const empty = z.object({}).strict().default({});
const reset = z.object({params: user, body: z.object({scope: z.enum(['ALL', 'TOPIC']), topicId: id.optional(),
  includeRewards: z.boolean().default(false), confirmEmail: z.string().email().max(254)}).strict()
  .refine(body => body.scope === 'TOPIC' ? !!body.topicId && !body.includeRewards : !body.topicId,
    'Chọn chủ đề cho TOPIC; phần thưởng chỉ áp dụng khi xóa ALL.')});
const patch = z.object({params: word, body: z.object({stage: z.enum(['LEARNING', 'REVIEW', 'REMEMBERED']),
  reviewStep: z.number().int().min(0).max(4).optional(), nextReviewAt: z.string().datetime({offset: true})
    .transform(value => new Date(value)).nullable().optional()}).strict()});
const limit = rateLimit({windowMs: 60000, limit: 60, keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false,
  message: {success: false, error: {code: 'RATE_LIMITED', message: 'Quá nhiều thao tác. Vui lòng chờ một phút.'}}});
const wrap = (work: (req: Request) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store');
  void work(req).then(data => res.json({success: true, data})).catch(next);
};
const oid = (value: string) => new Types.ObjectId(value);
const actor = (req: Request) => ({id: req.user!.id as Types.ObjectId, role: req.user!.role, ip: req.ip, userAgent: req.get('user-agent')});
router.get('/students/:userId/topics/:topicId/words', requirePermission('learning:read'), validate(z.object({params: topic,
  query: z.object({page: z.coerce.number().int().min(1).max(100000).default(1), limit: z.coerce.number().int().min(1).max(50).default(20)}).strict()})),
wrap(req => service.studentTopicWords(oid(req.params.userId), oid(req.params.topicId), Number(req.query.page), Number(req.query.limit))));
router.use('/students', requireRole(UserRole.ADMIN), requirePermission('learning:write'), limit);
router.post('/students/:userId/reset', validate(reset), wrap(req => service.resetStudentLearning(oid(req.params.userId), req.body, actor(req))));
router.post('/students/:userId/restore/:backupId', validate(z.object({params: user.extend({backupId: id}), body: empty})),
  wrap(req => service.restoreStudentLearning(oid(req.params.userId), oid(req.params.backupId), actor(req))));
router.put('/students/:userId/words/:entryId', validate(patch), wrap(req => service.upsertStudentWord(oid(req.params.userId), oid(req.params.entryId), req.body, actor(req))));
router.delete('/students/:userId/words/:entryId', validate(z.object({params: word, body: empty})), wrap(req => service.deleteStudentWord(oid(req.params.userId), oid(req.params.entryId), actor(req))));
for (const enrolled of [true, false]) router[enrolled ? 'post' : 'delete']('/students/:userId/topics/:topicId/enroll', validate(z.object({params: topic, body: empty})),
  wrap(req => service.setStudentEnrollment(oid(req.params.userId), oid(req.params.topicId), enrolled, actor(req))));
export default router;
