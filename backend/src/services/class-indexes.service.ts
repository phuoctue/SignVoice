import {Classroom, ClassMembership, ClassInvitation, Assignment, AssignmentProgress} from '../models/Class.model';
import {AppError} from '../common/errors/AppError';
import {PracticeSession} from '../models/PracticeSession.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';

const notReady = () => new AppError('Lớp học chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'CLASS_INDEXES_NOT_READY');
type Index = {key: object; unique?: unknown; sparse?: boolean; expireAfterSeconds?: number; partialFilterExpression?: object};
const matches = (index: Index, key: object, options: Omit<Index, 'key'>) => JSON.stringify(index.key) === JSON.stringify(key) &&
  Boolean(index.unique) === Boolean(options.unique) && !index.sparse && index.expireAfterSeconds === options.expireAfterSeconds &&
  JSON.stringify(index.partialFilterExpression) === JSON.stringify(options.partialFilterExpression);

/** No DDL on requests. Startup creates context indexes before retiring only the two known legacy scopes. */
export async function ensureClassroomIndexes({provision = false} = {}) {
  for (const model of [Classroom, ClassMembership, ClassInvitation, Assignment, AssignmentProgress, PracticeSession, ReviewQuiz]) {
    if (provision) {
      try {await model.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
      await model.createIndexes();
    }
    const legacy = model === PracticeSession ? {key: {userId: 1, topicId: 1, page: 1}, partialFilterExpression: {status: 'OPEN'}} :
      model === ReviewQuiz ? {key: {userId: 1, topicId: 1}, partialFilterExpression: {status: 'DRAFT', topicId: {$exists: true}}} : null;
    let indexes = await model.collection.indexes().catch(() => []);
    if (legacy) {
      for (const index of indexes) {
        if (JSON.stringify(index.key) !== JSON.stringify(legacy.key)) continue;
        if (!provision || !matches(index, legacy.key, {unique: true, partialFilterExpression: legacy.partialFilterExpression})) throw notReady();
        // createIndexes above must succeed first; no documents are modified by this rollout.
        await model.collection.dropIndex(index.name!);
        indexes = indexes.filter(row => row.name !== index.name);
      }
    }
    for (const [key, options] of model.schema.indexes()) {
      const match = indexes.find(index => JSON.stringify(index.key) === JSON.stringify(key));
      if (!match || !matches(match, key, options)) throw notReady();
    }
  }
}
