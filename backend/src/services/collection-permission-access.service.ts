import {ClientSession, Types} from 'mongoose';
import {SignCollection} from '../models/SignCollection.model';
import {CollectionTeachingGrant, CollectionGrantKind} from '../models/CollectionTeachingGrant.model';
import {User, AccountStatus} from '../models/User.model';
import {missing} from './user-data.service';

/** Resolve old copies of copies too; a missing original never becomes an owned teaching set. */
export async function originalCollection(id: Types.ObjectId | string, session?: ClientSession) {
  const seen = new Set<string>();
  for (let depth = 0; depth < 100; depth++) {
    if (seen.has(String(id))) throw missing();
    seen.add(String(id));
    const row = await SignCollection.findById(id).select('+shareToken').session(session ?? null).lean();
    if (!row) throw missing();
    if (!row.importedFrom) return row;
    id = row.importedFrom;
  }
  throw missing();
}
export async function collectionPermission(userId: Types.ObjectId, collection: Awaited<ReturnType<typeof originalCollection>>, kind: CollectionGrantKind, session?: ClientSession) {
  if (collection.userId.equals(userId)) return true;
  if (!collection.shareToken || collection.moderationState === 'BLOCKED' || !await User.exists({_id: collection.userId,
    status: AccountStatus.ACTIVE, isGuest: false, deletionPendingAt: {$exists: false}}).session(session ?? null)) return false;
  if (kind === 'LEARN' ? collection.allowSaveForLearning : collection.allowTeaching) return true;
  return !!await CollectionTeachingGrant.exists({collectionId: collection._id, ownerId: collection.userId, teacherId: userId,
    kind, status: 'APPROVED', shareToken: collection.shareToken}).session(session ?? null);
}
