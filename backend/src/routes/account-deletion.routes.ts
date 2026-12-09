import {Router} from 'express';
import {z} from 'zod';
import {rateLimit} from 'express-rate-limit';
import {requireAuth, requirePermanentAccount, requireRole, requirePermission} from '../common/middlewares/auth.middleware';
import {validate} from '../common/middlewares/validate.middleware';
import {AccountDeletionRequest, deletionStatuses} from '../models/AccountDeletion.model';
import {UserRole} from '../models/User.model';
import {cancelAccountDeletion, getDeletionStatus, requestAccountDeletion, sweepAccountDeletions} from '../services/account-deletion-request.service';

export const accountDeletionRouter = Router();
accountDeletionRouter.use(requireAuth, requirePermanentAccount);
const deletionProofLimiter = rateLimit({windowMs: 10 * 60000, limit: 10,
  keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false,
  message: {success: false, error: {code: 'TOO_MANY_REQUESTS', message: 'Bạn đã thử xác thực quá nhiều lần. Vui lòng thử lại sau 10 phút.'}}});
accountDeletionRouter.get('/', async (req, res, next) => {
  try {res.json({success: true, data: await getDeletionStatus(req.user!.id)});} catch (error) {next(error);}
});
accountDeletionRouter.post('/', deletionProofLimiter, validate(z.object({body: z.object({currentPassword: z.string().max(128).optional()}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await requestAccountDeletion(req.user!.id, req.sessionId!, req.body.currentPassword)});} catch (error) {next(error);}
});
accountDeletionRouter.delete('/', async (req, res, next) => {
  try {res.json({success: true, data: await cancelAccountDeletion(req.user!.id)});} catch (error) {next(error);}
});

export const adminAccountDeletionRouter = Router();
adminAccountDeletionRouter.use(requireAuth, requireRole(UserRole.ADMIN), requirePermission('admin:access'));
adminAccountDeletionRouter.get('/', validate(z.object({query: z.object({status: z.enum(deletionStatuses).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)}).strict()})), async (req, res, next) => {
  try {
    const {status, limit} = req.query as {status?: typeof deletionStatuses[number]; limit?: string};
    const items = await AccountDeletionRequest.find(status ? {status} : {}).sort({scheduledPurgeAt: 1, _id: 1}).limit(Number(limit)).lean();
    res.json({success: true, data: {items}});
  } catch (error) {next(error);}
});
adminAccountDeletionRouter.post('/sweep', validate(z.object({body: z.object({}).strict()})), async (_req, res, next) => {
  try {res.json({success: true, data: await sweepAccountDeletions()});} catch (error) {next(error);}
});
