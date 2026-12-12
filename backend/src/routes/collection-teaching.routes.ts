import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {Types} from 'mongoose';
import {requireAuth, requirePermanentAccount, requirePermission} from '../common/middlewares/auth.middleware';
import {validate} from '../common/middlewares/validate.middleware';
import {requestTeaching, reviewTeaching, teachingStatus, teachingRequests, teachingLesson, grantedCollections} from '../services/collection-teaching.service';

const router = Router(), empty = z.object({}).strict();
const params = z.object({id: z.string().regex(/^[a-f\d]{24}$/i)}).strict();
const codeParams = z.object({code: z.string().regex(/^[a-f\d]{32}$/)}).strict();
const pageQuery = z.object({page: z.coerce.number().int().min(1).max(10000).default(1)}).strict();
const limit = (count: number, windowMs = 60000) => rateLimit({windowMs, limit: count, keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false});
const read = limit(120), write = limit(30), apply = limit(10, 3600000);
router.use(requireAuth, requirePermanentAccount);
router.use((_req, res, next) => {res.setHeader('Cache-Control', 'no-store'); next();});
router.get('/granted', requirePermission('teacher:use'), read, validate(z.object({query: pageQuery})), async (req, res, next) => {
  try {res.json({success: true, data: await grantedCollections(req.user!.id, Number(req.query.page))});} catch (error) {next(error);}
});
router.get('/shared/:code', read, validate(z.object({params: codeParams, query: z.object({kind: z.enum(['LEARN', 'TEACH']).default('TEACH')}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await teachingStatus(req.user!.id, req.params.code, req.query.kind as 'LEARN' | 'TEACH')});} catch (error) {next(error);}
});
router.post('/shared/:code/request', apply, validate(z.object({params: codeParams, query: empty,
  body: z.object({kind: z.enum(['LEARN', 'TEACH']).default('TEACH'), message: z.string().trim().max(500).refine(value => !/\p{Cc}/u.test(value)).optional()}).strict()})), (req, res, next) => {
  if (req.body.kind === 'TEACH') return requirePermission('teacher:use')(req, res, next);
  next();
}, async (req, res, next) => {
  try {res.json({success: true, data: await requestTeaching(req)});} catch (error) {next(error);}
});
router.get('/:id/requests', read, validate(z.object({params, query: pageQuery.extend({kind: z.enum(['LEARN', 'TEACH']).optional()})})), async (req, res, next) => {
  try {res.json({success: true, data: await teachingRequests(req.user!.id, new Types.ObjectId(req.params.id), Number(req.query.page), req.query.kind as 'LEARN' | 'TEACH' | undefined)});} catch (error) {next(error);}
});
router.get('/:id/lesson', requirePermission('teacher:use'), read, validate(z.object({params, query: pageQuery})), async (req, res, next) => {
  try {res.json({success: true, data: await teachingLesson(req.user!.id, req.params.id, Number(req.query.page))});} catch (error) {next(error);}
});
for (const action of ['approve', 'reject', 'revoke'] as const) router.post(`/requests/:id/${action}`, write, validate(z.object({params, query: empty,
  body: z.object({version: z.number().int().min(1)}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await reviewTeaching(req, action)});} catch (error) {next(error);}
});
export default router;
