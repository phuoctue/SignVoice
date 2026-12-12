import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {Types} from 'mongoose';
import {requireAuth, requirePermanentAccount, requirePermission} from '../common/middlewares/auth.middleware';
import {validate} from '../common/middlewares/validate.middleware';
import {updateCollectionPermissions, ownedTeachingCollections} from '../services/collection-permissions.service';

const router = Router(), empty = z.object({}).strict();
const limit = (count: number) => rateLimit({windowMs: 60000, limit: count, keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false});
router.use(requireAuth, requirePermanentAccount, (_req, res, next) => {res.setHeader('Cache-Control', 'no-store'); next();});
router.get('/owned', requirePermission('teacher:use'), limit(120), validate(z.object({query: z.object({page: z.coerce.number().int().min(1).max(10000).default(1)}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await ownedTeachingCollections(req.user!.id, Number(req.query.page))});} catch (error) {next(error);}
});
router.patch('/:id/permissions', limit(30), validate(z.object({params: z.object({id: z.string().regex(/^[a-f\d]{24}$/i)}).strict(), query: empty,
  body: z.object({allowSaveForLearning: z.boolean().optional(), allowTeaching: z.boolean().optional()}).strict().refine(body => Object.keys(body).length > 0)})), async (req, res, next) => {
  try {res.json({success: true, data: await updateCollectionPermissions(req.user!.id, new Types.ObjectId(req.params.id), req.body)});} catch (error) {next(error);}
});
export default router;
