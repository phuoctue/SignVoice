import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {requireAuth, requirePermanentAccount, requirePermission} from '../common/middlewares/auth.middleware';
import {validate} from '../common/middlewares/validate.middleware';
import {idParams} from '../validation/user-data.validation';
import {TeacherApplication, teacherRoles, teacherStatuses} from '../models/TeacherApplication.model';
import {applyForTeacher, reviewTeacher, listTeacherApplications, teacherApplicationDto} from '../services/teacher-application.service';

const router = Router();
const limit = (count: number, windowMs = 60000) => rateLimit({windowMs, limit: count, keyGenerator: req => String(req.user!.id),
  standardHeaders: 'draft-8', legacyHeaders: false,
  message: {success: false, error: {code: 'TEACHER_RATE_LIMITED', message: 'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.'}}});
const readLimit = limit(120), writeLimit = limit(30), applyLimit = limit(5, 3600000);
// Scoped prefixes leave public routers mounted after this router accessible.
router.use(['/teachers', '/admin/teachers'], requireAuth, requirePermanentAccount);
router.use('/admin/teachers', requirePermission('teachers:review'));
const text = (max: number) => z.string().trim().min(1).max(max).refine(value => !/\p{Cc}/u.test(value));
const empty = z.object({}).strict();
router.post('/teachers/apply', applyLimit, validate(z.object({query: empty, body: z.object({
  displayName: text(80), organisation: text(120), role: z.enum(teacherRoles), isDeaf: z.boolean().optional(),
  message: z.string().trim().max(500).optional(),
}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await applyForTeacher(req)});} catch (error) {next(error);}
});
router.get('/teachers/me', readLimit, validate(z.object({query: empty})), async (req, res, next) => {
  try {
    const row = await TeacherApplication.findOne({userId: req.user!.id});
    res.json({success: true, data: row ? teacherApplicationDto(row) : null});
  } catch (error) {next(error);}
});
router.get('/admin/teachers', readLimit, validate(z.object({query: z.object({status: z.enum(teacherStatuses).optional(),
  cursor: z.string().regex(/^[a-f\d]{24}$/i).optional(), limit: z.coerce.number().int().min(1).max(50).default(30)}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await listTeacherApplications(req.query.status as typeof teacherStatuses[number] | undefined, req.query.cursor as string | undefined, Number(req.query.limit))});} catch (error) {next(error);}
});
for (const action of ['approve', 'reject', 'revoke', 'reset-cooldown'] as const) {
  router.post(`/admin/teachers/:id/${action}`, writeLimit, validate(z.object({params: idParams, query: empty,
    body: z.object({version: z.number().int().min(1), reason: action === 'approve' || action === 'reset-cooldown' ? text(300).optional() : text(300)}).strict()})), async (req, res, next) => {
    try {res.json({success: true, data: await reviewTeacher(req, action)});} catch (error) {next(error);}
  });
}
export default router;
