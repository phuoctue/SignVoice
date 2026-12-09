import {Router, RequestHandler} from 'express';
import {requireAuth} from '../common/middlewares/auth.middleware';
import {createAiTicket} from '../services/guest-trial.service';
import {z} from 'zod';
import {validate} from '../common/middlewares/validate.middleware';

const router = Router();
const issueTicket: RequestHandler[] = [requireAuth, validate(z.object({body: z.object({}).strict().default({})})), async (req, res, next) => {
  try {res.setHeader('Cache-Control', 'no-store'); res.json({success: true, data: {ticket: await createAiTicket(req.user!.id, req.sessionId!)}});}
  catch (error) {next(error);}
}];
router.post('/stream-ticket', ...issueTicket);
// Installed permanent-account clients still use this shared ticket path.
export const legacyAiTicketRoutes = Router();
legacyAiTicketRoutes.post('/ai-ticket', ...issueTicket);
export default router;
