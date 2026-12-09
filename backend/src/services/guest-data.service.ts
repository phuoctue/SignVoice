import {ClientSession} from 'mongoose';
import {User} from '../models/User.model';
import {AuthSession, SessionStatus} from '../models/AuthSession.model';
import {SessionChain} from '../models/SessionChain.model';
import {AppError} from '../common/errors/AppError';
import {userEpochFilter} from './session-fence.service';
import {tombstoneChain} from './session-chain.service';
import {clearOwnedData} from './user-data.service';
import {authClock} from './auth-clock';
import {AuditLog} from '../models/AuditLog.model';
import {GuestTrial} from '../models/GuestTrial.model';
import {GuestMediaCleanup} from '../models/GuestMediaCleanup.model';
import {ownedAvatarPath} from './avatar-media.service';

const stale = () => new AppError('Guest data changed. Please confirm again.', 409, 'GUEST_DATA_CHANGED');
// Historical rows without the field use the existing schema's version-zero default.
export const guestDataVersionFilter = (version: number) => ({dataVersion: version === 0 ? {$in: [0, null]} : version});
/** Routine expiry holds the User/version lock before this primitive. */
export async function deleteGuestOwnedData(user: Pick<import('../models/User.model').IUser, '_id' | 'guestTrialId'>,
  expectedDataVersion: number, epoch: number, session: ClientSession) {
  const userId = user._id;
  if (user.guestTrialId) {
    // A disappearing binding must never make another legacy guest's anchor look proven.
    await GuestTrial.collection.updateOne({_id: user.guestTrialId, lastGrantRequestHash: {$exists: false},
      legacyFallbackDisabledAt: {$exists: false}}, {$set: {legacyFallbackDisabledAt: authClock.now()}}, {session});
  }
  await clearOwnedData(userId, session, true);
  await AuditLog.deleteMany({$or: [{userId}, {resourceType: 'User', resourceId: userId}]}, {session});
  await GuestMediaCleanup.create([{_id: String(userId), paths: [ownedAvatarPath(String(userId))], createdAt: authClock.now()}], {session});
  const roots = await SessionChain.find({userId}).session(session);
  for (const root of roots) await tombstoneChain(userId, root.chainId, session);
  await AuthSession.updateMany({userId, status: SessionStatus.ACTIVE}, {$set: {status: SessionStatus.REVOKED, revokedAt: authClock.now()}}, {session});
  const deleted = await User.deleteOne({_id: userId, isGuest: true, guestConvertedAt: {$exists: false},
    dataVersion: expectedDataVersion + 1, ...userEpochFilter(epoch)}, {session});
  if (!deleted.deletedCount) throw stale();
}
