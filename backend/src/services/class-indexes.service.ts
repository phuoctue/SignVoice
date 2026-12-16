import {Classroom, ClassMembership, ClassInvitation, Assignment, AssignmentProgress} from '../models/Class.model';
import {AppError} from '../common/errors/AppError';

/** No DDL on requests: startup provisions only this feature's declared indexes. */
export async function ensureClassroomIndexes({provision = false} = {}) {
  for (const model of [Classroom, ClassMembership, ClassInvitation, Assignment, AssignmentProgress]) {
    if (provision) {
      try {await model.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
      await model.createIndexes();
    }
    const indexes = await model.collection.indexes().catch(() => []);
    for (const [key, options] of model.schema.indexes()) {
      const match = indexes.find(index => JSON.stringify(index.key) === JSON.stringify(key));
      if (!match || Boolean(match.unique) !== Boolean(options.unique) || Boolean(match.sparse) ||
          match.expireAfterSeconds !== options.expireAfterSeconds ||
          JSON.stringify(match.partialFilterExpression) !== JSON.stringify(options.partialFilterExpression)) {
        throw new AppError('Lớp học chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'CLASS_INDEXES_NOT_READY');
      }
    }
  }
}
