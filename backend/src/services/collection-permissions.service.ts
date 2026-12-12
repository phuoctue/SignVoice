import {Types} from 'mongoose';
import {SignCollection} from '../models/SignCollection.model';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {User} from '../models/User.model';
import {AppError} from '../common/errors/AppError';
import {ownedCollection, collectionDto, listCollections} from './sign-collection.service';
import {userTransaction} from './user-data.service';
import {collectionPermission, originalCollection} from './collection-permission-access.service';
import {endGrantedPresentations} from './collection-teaching-lifecycle.service';
import {publishRealtime} from './realtime.service';

export async function updateCollectionPermissions(userId: Types.ObjectId, id: Types.ObjectId, input: {allowSaveForLearning?: boolean; allowTeaching?: boolean}) {
  const result = await userTransaction(userId, async session => {
    const row = await ownedCollection(userId, id, session);
    if (row.importedFrom) throw new AppError('Chỉ chủ bộ gốc được đặt quyền chia sẻ.', 403, 'COLLECTION_COPY_RESHARE');
    await SignCollection.updateOne({_id: id, userId}, {$set: input, $inc: {moderationVersion: 1}}, {session});
    return {previous: row, collection: collectionDto({...row, ...input})};
  });
  // Existing LEARN copies remain usable; only automatic TEACH access is withdrawn.
  if (result.previous.allowTeaching && input.allowTeaching === false) {
    const approved = await CollectionTeachingGrant.find({collectionId: id, ownerId: userId, kind: 'TEACH', status: 'APPROVED', shareToken: result.previous.shareToken}).select('teacherId').lean();
    await endGrantedPresentations(String(id), undefined, [String(userId), ...approved.map(row => String(row.teacherId))]);
  }
  const copies = await SignCollection.find({importedFrom: id}).select('userId').lean();
  const grants = await CollectionTeachingGrant.find({collectionId: id}).select('teacherId').lean();
  for (const recipient of new Set([String(userId), ...copies.map(row => String(row.userId)), ...grants.map(row => String(row.teacherId))])) publishRealtime(recipient, 'collection-teaching');
  return result.collection;
}

/** Filter before pagination so forbidden saved copies never appear in teacher lists. */
export async function ownedTeachingCollections(userId: Types.ObjectId, page: number) {
  const rows = await SignCollection.find({userId}).select('_id importedFrom').lean();
  const excluded: Types.ObjectId[] = [];
  for (const row of rows) if (row.importedFrom) {
    try {if (!await collectionPermission(userId, await originalCollection(row._id), 'TEACH')) excluded.push(row._id);}
    catch (error) {if (!(error instanceof AppError && error.statusCode === 404)) throw error; excluded.push(row._id);}
  }
  return listCollections(userId, page, '', excluded);
}

/** Idempotent migration, called during startup before ingress. Never infer ownership from a name. */
export async function migrateCollectionPermissions() {
  await CollectionTeachingGrant.collection.updateMany({kind: {$exists: false}}, {$set: {kind: 'TEACH'}});
  let attributed = 0, unresolved = 0;
  for await (const row of SignCollection.find({importedFrom: {$exists: true}, importedOwnerId: {$exists: false}}).cursor()) {
    try {
      const original = await originalCollection(row._id);
      const owner = await User.findById(original.userId).select('displayName').lean();
      await SignCollection.updateOne({_id: row._id, importedFrom: row.importedFrom}, {$set: {importedOwnerId: original.userId,
        importedOwnerName: owner?.displayName || 'Chủ bộ', discoverable: false, publishedAt: null}, $unset: {shareToken: 1}});
      attributed++;
    } catch (error) {if (!(error instanceof AppError && error.statusCode === 404)) throw error; unresolved++;}
  }
  return {attributed, unresolved};
}
