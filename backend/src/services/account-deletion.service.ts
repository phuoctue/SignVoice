import { administratorTransaction } from './administrator-transaction.service';
import { Types, ClientSession } from 'mongoose';
import { User, AuthSession, AuditLog } from '../models';
import { AccountStatus } from '../models/User.model';
import { AppError } from '../common/errors/AppError';
import { clearOwnedData, provePassword } from './user-data.service';
import {removeOwnedAvatars} from './avatar-media.service';

/** Self-service delete: mark the account DELETED and keep all data; an administrator may reopen it. */
export async function deleteOwnAccount(userId: Types.ObjectId, currentPassword?: string): Promise<void> {
  await administratorTransaction(async session => {
    await User.updateOne({_id: userId}, {$inc: {dataVersion: 1}}, {session});
    const user = await User.findById(userId).select('+passwordHash').session(session);
    if (!user) throw new AppError('Không tìm thấy tài khoản.', 404, 'NOT_FOUND');
    await provePassword(user, currentPassword);
    await User.updateOne({_id: userId}, {$set: {status: AccountStatus.DELETED}}, {session});
    // Tokens stop working; learning data stays in the database.
    await AuthSession.collection.deleteMany({userId}, {session});
  });
}

/** Administrator delete: permanently remove the account and its data from the database. */
export async function purgeAccount(userId: Types.ObjectId, session: ClientSession): Promise<void> {
  await clearOwnedData(userId, session, true);
  await User.deleteOne({_id: userId}, {session});
  await AuthSession.collection.deleteMany({userId}, {session});
  await AuditLog.deleteMany({$or: [{userId}, {resourceType: 'User', resourceId: userId}]}, {session});
}
export async function removeAccountAvatars(userId: Types.ObjectId): Promise<void> {
  await removeOwnedAvatars(userId.toString()).catch(() => console.warn('Avatar cleanup deferred after account deletion.'));
}
