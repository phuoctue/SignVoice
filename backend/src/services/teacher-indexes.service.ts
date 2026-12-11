import {TeacherApplication} from '../models/TeacherApplication.model';
import {AppError} from '../common/errors/AppError';

/** Production indexes are owner-managed; a missing ownership index must never admit a write. */
export async function ensureTeacherApplicationIndexes() {
  const indexes = await TeacherApplication.collection.indexes().catch(() => []);
  if (!indexes.some(index => JSON.stringify(index.key) === JSON.stringify({userId: 1}) && index.unique === true && !index.sparse && !index.partialFilterExpression)) {
    throw new AppError('Đăng ký giáo viên chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'TEACHER_INDEXES_NOT_READY');
  }
}
