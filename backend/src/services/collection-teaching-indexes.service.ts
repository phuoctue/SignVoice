import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {AppError} from '../common/errors/AppError';
import {migrateCollectionPermissions} from './collection-permissions.service';

export async function ensureCollectionTeachingIndexes({provision = false} = {}) {
  if (provision) {
    try {await CollectionTeachingGrant.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
    await migrateCollectionPermissions();
    await CollectionTeachingGrant.createIndexes();
    const legacy = (await CollectionTeachingGrant.collection.indexes()).find(index => JSON.stringify(index.key) === JSON.stringify({collectionId: 1, teacherId: 1}));
    if (legacy?.name) await CollectionTeachingGrant.collection.dropIndex(legacy.name);
  }
  const indexes = await CollectionTeachingGrant.collection.indexes().catch(() => []);
  if (indexes.some(index => JSON.stringify(index.key) === JSON.stringify({collectionId: 1, teacherId: 1})) || !indexes.some(index => JSON.stringify(index.key) === JSON.stringify({collectionId: 1, teacherId: 1, kind: 1}) && index.unique === true && !index.sparse && !index.partialFilterExpression)) {
    throw new AppError('Xin phép dạy chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'COLLECTION_TEACHING_INDEXES_NOT_READY');
  }
}
