import {Types} from 'mongoose';
import {User, AccountType, UserRole} from '../src/models/User.model';
import {loginOAuthUser} from '../src/services/auth.service';

/** Historical records for retention/conversion/denial tests; no public guest creation API remains. */
export async function createGuestAccount(meta: {ipAddress?: string; userAgent?: string} = {}, guestTrialId?: Types.ObjectId,
  _transaction?: unknown, guestGrantedAt?: Date) {
  const user = await User.create({displayName: 'Legacy fixture', accountType: AccountType.GUEST,
    role: UserRole.USER, isGuest: true, sessionRevocationEpoch: 0, guestTrialId, guestGrantedAt});
  return loginOAuthUser(user, meta);
}

export async function legacyGuestResponse() {
  const data = await createGuestAccount({}, undefined, undefined, new Date());
  return {body: {success: true, data}, status: 201};
}
