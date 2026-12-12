import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import {requireAuth, requirePermanentAccount, requirePermission} from '../common/middlewares/auth.middleware';
import {validate} from '../common/middlewares/validate.middleware';
import {createPresentation, updatePresentation, openPresentation} from '../services/presentation-live.service';

const empty = z.object({}).strict();
const code = z.string().regex(/^[a-f0-9]{32}$/);
const state = z.object({position: z.number().int().min(1).max(200), hidden: z.boolean()}).strict();
export const presentationRouter = Router();
presentationRouter.use(requireAuth, requirePermanentAccount, requirePermission('teacher:use'), rateLimit({windowMs: 60000, limit: 180,
  keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false}));
presentationRouter.post('/', rateLimit({windowMs: 60000, limit: 10, keyGenerator: req => String(req.user!.id)}), validate(z.object({query: empty,
  body: state.extend({collectionId: z.string().regex(/^[a-f\d]{24}$/i), quiz: z.boolean()}).strict()})), async (req, res, next) => {
  try {const {collectionId, ...input} = req.body; res.status(201).json({success: true, data: await createPresentation(req.user!.id, collectionId, input)});} catch (error) {next(error);}
});
presentationRouter.patch('/:id', validate(z.object({params: z.object({id: code}), query: empty, body: state})), async (req, res, next) => {
  try {res.json({success: true, data: await updatePresentation(req.user!.id, req.params.id, req.body)});} catch (error) {next(error);}
});
presentationRouter.delete('/:id', validate(z.object({params: z.object({id: code}), query: empty})), async (req, res, next) => {
  try {await updatePresentation(req.user!.id, req.params.id); res.sendStatus(204);} catch (error) {next(error);}
});
export const publicPresentationRouter = Router();
publicPresentationRouter.get('/:code/presentations/:id/events', rateLimit({windowMs: 60000, limit: 120,
  standardHeaders: 'draft-8', legacyHeaders: false}), validate(z.object({params: z.object({code, id: code}), query: empty})), async (req, res, next) => {
  try {await openPresentation(req.params.code, req.params.id, req.ip || req.socket.remoteAddress || 'unknown', res);} catch (error) {next(error);}
});
