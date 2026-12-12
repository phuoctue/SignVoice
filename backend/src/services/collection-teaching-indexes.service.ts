import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {AppError} from '../common/errors/AppError';

export async function ensureCollectionTeachingIndexes({provision = false} = {}) {
  if (provision) {
    try {await CollectionTeachingGrant.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
    await CollectionTeachingGrant.createIndexes();
  }
  const indexes = await CollectionTeachingGrant.collection.indexes().catch(() => []);
  if (!indexes.some(index => JSON.stringify(index.key) === JSON.stringify({collectionId: 1, teacherId: 1}) && index.unique === true && !index.sparse && !index.partialFilterExpression)) {
    throw new AppError('Xin phép dạy chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'COLLECTION_TEACHING_INDEXES_NOT_READY');
  }
}
