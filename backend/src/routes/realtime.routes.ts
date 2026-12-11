import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {revalidateAuthentication, requireAuth, requirePermanentAccount} from '../common/middlewares/auth.middleware';
import {openRealtime} from '../services/realtime.service';
import {getTokenExpiration} from '../utils/jwt.util';

const router = Router();
router.get('/', requireAuth, requirePermanentAccount, rateLimit({windowMs: 60000, limit: 30,
  keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false}), (req, res) => {
  if (Object.keys(req.query).length) {res.status(400).json({success: false, error: {code: 'VALIDATION_ERROR', message: 'Không hỗ trợ tham số kết nối.'}}); return;}
  openRealtime(String(req.user!.id), req.user!.permissions.includes('teachers:review'), res, () => new Promise(resolve => {
    void revalidateAuthentication(req, res, error => resolve(error || req.user?.isGuest ? null : req.user!.permissions.includes('teachers:review')));
  }), +(getTokenExpiration(req.headers.authorization!.trim().split(/\s+/)[1]) ?? new Date(0)));
});
export default router;
