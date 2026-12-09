import {randomBytes} from 'node:crypto';
import {ClientSession, Types} from 'mongoose';
import jwt from 'jsonwebtoken';
import {AuthSession, SessionStatus} from '../models/AuthSession.model';
import {AppError} from '../common/errors/AppError';
import {env} from '../config/env';
import {assertSessionEpoch, loadSessionUser} from './session-fence.service';
import {assertSessionChain} from './session-chain.service';
import {authClock} from './auth-clock';

import {guestTrialStatus} from './guest-retention.service';
export {guestTrialStatus} from './guest-retention.service';
export async function assertGuestDataRetained(userId: Types.ObjectId, transaction?: ClientSession) {
  const status = await guestTrialStatus(userId, transaction);
  if (status.dataState === 'expired') throw new AppError('Đã hết thời hạn giữ dữ liệu khách.', 403, 'GUEST_DATA_EXPIRED');
  return status;
}
export async function assertTrialActive(userId: Types.ObjectId, transaction?: ClientSession) {
  const status = await guestTrialStatus(userId, transaction);
  if (status.state === 'expired') throw new AppError('Đã hết 10 phút dùng thử. Vui lòng đăng nhập hoặc tạo tài khoản để tiếp tục.', 403, 'GUEST_TRIAL_EXPIRED');
  return status.expiresAt;
}
export async function createAiTicket(userId: Types.ObjectId, sessionId: Types.ObjectId) {
  await assertTrialActive(userId);
  const session = await AuthSession.findById(sessionId);
  if (!session?.isValid() || !session.userId.equals(userId)) throw new AppError('Phiên không còn hợp lệ.', 401, 'AUTH_SESSION_INVALID');
  const user = await loadSessionUser(userId);
  if (!user?.isActive() || session.passwordVersion !== user.passwordVersion) throw new AppError('Phiên không còn hợp lệ.', 401, 'AUTH_SESSION_INVALID');
  assertSessionEpoch(session, user);
  await assertSessionChain(session);
  return jwt.sign({purpose: 'ai_stream', userId: String(userId), family: session.sessionFamily, iat: Math.floor(+authClock.now() / 1000)}, env.JWT_ACCESS_SECRET,
    {expiresIn: '30s', jwtid: randomBytes(16).toString('hex'), algorithm: 'HS256'});
}
export async function authorizeAiTicket(ticket: string) {
  let payload;
  try {
    payload = jwt.verify(ticket, env.JWT_ACCESS_SECRET, {algorithms: ['HS256'], clockTimestamp: Math.floor(+authClock.now() / 1000)}) as jwt.JwtPayload;
    if (payload.purpose !== 'ai_stream' || !Types.ObjectId.isValid(payload.userId) || typeof payload.family !== 'string') throw new Error();
  } catch { throw new AppError('Kết nối AI cần phiên hợp lệ.', 401, 'AI_TICKET_INVALID'); }
  const userId = new Types.ObjectId(payload.userId);
  const session = await AuthSession.findOne({userId, sessionFamily: payload.family, status: SessionStatus.ACTIVE, expiresAt: {$gt: authClock.now()}});
  if (!session) throw new AppError('Phiên không còn hợp lệ.', 401, 'AUTH_SESSION_INVALID');
  const user = await loadSessionUser(userId);
  if (!user || !user.isActive() || session.passwordVersion !== user.passwordVersion) throw new AppError('Phiên không còn hợp lệ.', 401, 'AUTH_SESSION_INVALID');
  assertSessionEpoch(session, user);
  await assertSessionChain(session);
  return {expiresAt: await assertTrialActive(userId)};
}
