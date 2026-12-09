import mongoose, { ClientSession, mongo } from 'mongoose';
import { AccountStatus, UserRole, User } from '../models/User.model';
import { Role } from '../models/Role.model';
import { AppError } from '../common/errors/AppError';

async function activeAdministrators(session: ClientSession, signal?: AbortSignal) {
  const roles = await Role.find({permissions: 'admin:access'}).distinct('_id').session(session).setOptions({signal});
  return User.countDocuments({status: AccountStatus.ACTIVE, deletionPendingAt: {$exists: false}, $or: [
    {customRoleId: {$in: roles}}, {role: UserRole.ADMIN, customRoleId: null},
  ]}).session(session).setOptions({signal});
}
/** Shared by self deletion and administrative role/account mutations. */
export async function administratorTransaction<T>(operation: (session: ClientSession) => Promise<T>, options?: mongo.TransactionOptions & {deadline?: number}): Promise<T> {
  const {deadline, ...transactionOptions} = options ?? {};
  const signal = deadline ? AbortSignal.timeout(Math.max(1, deadline - Date.now())) : undefined;
  const checkDeadline = () => {
    if (deadline && Date.now() >= deadline) throw new Error('Administrator transaction deadline exhausted');
    signal?.throwIfAborted();
  };
  checkDeadline();
  const locks = mongoose.connection.db!.collection<{_id: string; version: number}>('account_operation_locks');
  try { await locks.updateOne({_id: 'administrators'}, {$setOnInsert: {version: 0}}, {upsert: true, maxTimeMS: deadline ? Math.max(1, deadline - Date.now()) : undefined}); }
  catch (error: unknown) { if ((error as {code?: unknown}).code !== 11000) throw error; }
  return mongoose.connection.transaction(async session => {
    checkDeadline();
    await locks.updateOne({_id: 'administrators'}, {$inc: {version: 1}}, {session, maxTimeMS: deadline ? Math.max(1, deadline - Date.now()) : undefined});
    const before = await activeAdministrators(session, signal);
    const result = await operation(session);
    checkDeadline();
    if (before > 0 && await activeAdministrators(session, signal) === 0) {
      throw new AppError('Không thể xóa, khóa hoặc hạ quyền quản trị viên hoạt động cuối cùng.', 409, 'LAST_ADMIN_REQUIRED');
    }
    checkDeadline();
    return result;
  }, transactionOptions);
}
