import {Request, Response, NextFunction} from 'express';
import {assertGuestDataRetained, assertTrialActive} from '../../services/guest-trial.service';
import {AppError} from '../errors/AppError';

/** Applied by requireAuth so new private route groups cannot omit the guest fence. */
export async function enforceGuestAccess(req: Request): Promise<void> {
  if (!req.user?.isGuest) return;
  const path = (req.baseUrl + req.path).toLowerCase().replace(/\/+$/, '');
  const operation = req.method + ' ' + path;
  if (req.method === 'DELETE' && ['/api/v1/users/account', '/api/v1/users/data'].includes(path)) {
    throw new AppError('Đăng nhập bằng tài khoản cá nhân để thực hiện thao tác này.', 403, 'AUTH_FORBIDDEN');
  }
  if (['GET /api/v1/auth/me', 'POST /api/v1/auth/refresh', 'POST /api/v1/auth/logout'].includes(operation)) return;
  if (operation === 'POST /api/v1/auth/convert-guest') {
    await assertGuestDataRetained(req.user.id);
    return;
  }
  await assertTrialActive(req.user.id);
}
export async function requireActiveTrial(req: Request, _res: Response, next: NextFunction) {
  try { await assertTrialActive(req.user!.id); next(); } catch (error) { next(error); }
}
