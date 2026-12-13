import {TeacherApplication} from '../models/TeacherApplication.model';
import {AppError} from '../common/errors/AppError';

/** Provision only this feature before ingress; request-time checks never perform DDL. */
export async function ensureTeacherApplicationIndexes({provision = false} = {}) {
  if (provision) {
    try {await TeacherApplication.createCollection();} catch (error) {if ((error as {code?: number}).code !== 48) throw error;}
    await TeacherApplication.createIndexes();
  }
  const indexes = await TeacherApplication.collection.indexes().catch(() => []);
  if (!indexes.some(index => JSON.stringify(index.key) === JSON.stringify({userId: 1}) && index.unique === true && !index.sparse && !index.partialFilterExpression)) {
    throw new AppError('Đăng ký giáo viên chưa sẵn sàng. Vui lòng thử lại sau.', 503, 'TEACHER_INDEXES_NOT_READY');
  }
}
