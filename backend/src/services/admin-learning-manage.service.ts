import mongoose, {ClientSession, Types} from 'mongoose';
import {User} from '../models/User.model';
import {Category} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress} from '../models/Learning.model';
import {LearningEvent} from '../models/LearningEvent.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {PracticeSession} from '../models/PracticeSession.model';
import {ScoringReport} from '../models/ScoringReport.model';
import {SentenceProgress, SentenceExercise} from '../models/SentenceProgress.model';
import {RewardEvaluation, RewardGrant} from '../models/Reward.model';
import {AuditAction, AuditLog} from '../models/AuditLog.model';
import {LearningAdminBackup} from '../models/LearningAdminBackup.model';
import {AppError} from '../common/errors/AppError';
import {learnerFilter, resetAdminLearningCache} from './admin-learning.service';
import {resetAdminLearningV2Cache} from './admin-learning-v2.service';
import {userTransaction} from './user-data.service';

const budget = 5000, maxDocs = 10000, maxBytes = 8 * 1024 * 1024;
const stores = Object.fromEntries([TopicEnrollment, WordProgress, LearningEvent, ReviewQuiz, PracticeSession,
  SentenceProgress, SentenceExercise, ScoringReport, RewardEvaluation, RewardGrant].map(model => [model.collection.name, model.collection]));
type Filter = Record<string, unknown>;
type Actor = {id: Types.ObjectId; role?: string; ip?: string; userAgent?: string};
export type LearningReset = {scope: 'ALL' | 'TOPIC'; topicId?: string; includeRewards: boolean; confirmEmail: string};
export type LearningWordPatch = {stage: 'LEARNING' | 'REVIEW' | 'REMEMBERED'; reviewStep?: number; nextReviewAt?: Date | null};
const missing = () => new AppError('Không tìm thấy học viên hoặc nội dung học.', 404, 'NOT_FOUND');
const tooLarge = () => new AppError('Dữ liệu vượt giới hạn sao lưu an toàn (10.000 dòng / 8 MiB). Hãy chọn từng chủ đề hoặc liên hệ vận hành.', 413, 'LEARNING_BACKUP_TOO_LARGE');
const invalidate = () => {resetAdminLearningCache(); resetAdminLearningV2Cache();};
async function target(userId: Types.ObjectId, session?: ClientSession) {
  const user = await User.findOne({_id: userId, ...learnerFilter}).select('email').session(session ?? null).maxTimeMS(budget).lean();
  if (!user) throw missing();
  return user;
}
async function topic(topicId: Types.ObjectId, session?: ClientSession) {
  if (!await Category.exists({_id: topicId}).session(session ?? null).maxTimeMS(budget)) throw missing();
}
async function audit(userId: Types.ObjectId, actor: Actor, action: AuditAction, details: Record<string, unknown>, session: ClientSession) {
  await AuditLog.create([{userId: actor.id, actorRole: actor.role, action, resourceType: 'User', resourceId: userId,
    details, ipAddress: actor.ip, userAgent: actor.userAgent, success: true}], {session});
}
async function resetFilters(userId: Types.ObjectId, input: LearningReset, session: ClientSession) {
  if (input.scope === 'ALL') return Object.fromEntries(Object.keys(stores)
    .filter(name => name !== RewardGrant.collection.name || input.includeRewards).map(name => [name, {userId}])) as Record<string, Filter>;
  const topicId = new Types.ObjectId(input.topicId!);
  await topic(topicId, session);
  const entries = await DictionaryEntry.find({categoryId: topicId}).select('_id').limit(maxDocs + 1).session(session).maxTimeMS(budget).lean();
  if (entries.length > maxDocs) throw tooLarge();
  const ids = entries.map(row => row._id), strings = ids.map(String);
  return {
    [TopicEnrollment.collection.name]: {userId, topicId},
    [WordProgress.collection.name]: {userId, $or: [{topicId}, {entryId: {$in: ids}}]},
    [LearningEvent.collection.name]: {userId, kind: {$ne: 'SENTENCE_REVIEWED'}, $or: [{topicId}, {entryId: {$in: ids}}]},
    // Mixed attempts are indivisible receipts: invalidate the entire attempt, never other owners.
    [ReviewQuiz.collection.name]: {userId, $or: [{topicId}, {'questions.entryId': {$in: strings}}]},
    [PracticeSession.collection.name]: {userId, $or: [{topicId}, {'questions.targetEntryId': {$in: ids}}]},
    [ScoringReport.collection.name]: {userId, entryId: {$in: ids}},
  };
}
export async function resetStudentLearning(userId: Types.ObjectId, input: LearningReset, actor: Actor) {
  await LearningAdminBackup.init();
  const indexes = await LearningAdminBackup.collection.listIndexes().toArray();
  if (!indexes.some(index => index.name === 'learning_admin_backup_ttl' && index.expireAfterSeconds === 0 &&
    index.key.expiresAt === 1 && Object.keys(index.key).length === 1)) {
    throw new AppError('Chưa cấu hình chỉ mục TTL sao lưu học tập. Liên hệ vận hành.', 503, 'LEARNING_BACKUP_NOT_READY');
  }
  const result = await userTransaction(userId, async session => {
    const user = await target(userId, session);
    if (!user.email || input.confirmEmail !== user.email) throw new AppError('Email xác nhận không khớp học viên.', 400, 'CONFIRM_EMAIL_MISMATCH');
    const filters = await resetFilters(userId, input, session);
    const snapshots: Record<string, mongoose.mongo.Document[]> = {}, counts: Record<string, number> = {};
    let total = 0;
    for (const [name, filter] of Object.entries(filters)) {
      const rows = await stores[name].find(filter, {session, maxTimeMS: budget, limit: maxDocs + 1}).toArray();
      total += rows.length;
      if (total > maxDocs) throw tooLarge();
      snapshots[name] = rows; counts[name] = rows.length;
      if (mongoose.mongo.BSON.calculateObjectSize({snapshots}) > maxBytes) throw tooLarge();
    }
    const createdAt = new Date(), expiresAt = new Date(+createdAt + 30 * 86400000);
    const [backup] = await LearningAdminBackup.create([{userId, actorId: actor.id, scope: input.scope, topicId: input.topicId,
      includeRewards: input.includeRewards, snapshots, filters, counts, createdAt, expiresAt}], {session});
    for (const [name, filter] of Object.entries(filters)) await stores[name].deleteMany(filter, {session, maxTimeMS: budget});
    // Consumed voucher allocations and global grant counters remain spent, even when earned grants are removed.
    await audit(userId, actor, AuditAction.LEARNING_STUDENT_RESET, {backupId: String(backup._id), scope: input.scope,
      topicId: input.topicId, includeRewards: input.includeRewards, counts}, session);
    return {backupId: String(backup._id), expiresAt, counts};
  });
  invalidate(); return result;
}
export async function restoreStudentLearning(userId: Types.ObjectId, backupId: Types.ObjectId, actor: Actor) {
  const result = await userTransaction(userId, async session => {
    await target(userId, session);
    const backup = await LearningAdminBackup.findOne({_id: backupId, userId, expiresAt: {$gt: new Date()}})
      .select('+snapshots +filters').session(session).maxTimeMS(budget).lean();
    if (!backup) throw missing();
    if (backup.restoredAt) return {backupId: String(backupId), alreadyRestored: true, counts: backup.counts};
    const filters = backup.filters as Record<string, Filter>, snapshots = backup.snapshots as Record<string, mongoose.mongo.Document[]>;
    // Conservative guard: any progress in the affected scope blocks the whole restore. No partial overwrite.
    for (const [name, filter] of Object.entries(filters)) {
      if (!stores[name] || String(filter.userId) !== String(userId)) throw missing();
      if (await stores[name].findOne(filter, {session, maxTimeMS: budget, projection: {_id: 1}})) {
        throw new AppError('Học viên đã có dữ liệu mới trong phạm vi này. Không thể khôi phục đè.', 409, 'LEARNING_RESTORE_CONFLICT');
      }
    }
    for (const [name, rows] of Object.entries(snapshots)) if (rows.length) await stores[name].insertMany(rows, {session});
    await LearningAdminBackup.updateOne({_id: backupId, userId}, {$set: {restoredAt: new Date()}}, {session}).maxTimeMS(budget);
    await audit(userId, actor, AuditAction.LEARNING_STUDENT_RESTORE, {backupId: String(backupId), counts: backup.counts}, session);
    return {backupId: String(backupId), alreadyRestored: false, counts: backup.counts};
  });
  invalidate(); return result;
}
export async function upsertStudentWord(userId: Types.ObjectId, entryId: Types.ObjectId, patch: LearningWordPatch, actor: Actor) {
  const result = await userTransaction(userId, async session => {
    await target(userId, session);
    const entry = await DictionaryEntry.findOne({_id: entryId, status: EntryStatus.PUBLISHED}).select('categoryId').session(session).maxTimeMS(budget).lean();
    if (!entry) throw missing();
    await topic(entry.categoryId, session);
    const before = await WordProgress.findOne({userId, entryId}).session(session).maxTimeMS(budget).lean();
    const after = await WordProgress.findOneAndUpdate({userId, entryId}, {$set: {topicId: entry.categoryId, stage: patch.stage,
      reviewStep: patch.reviewStep ?? 0, nextReviewAt: patch.nextReviewAt ?? null, reviewedAt: null}},
    {session, upsert: true, returnDocument: 'after', runValidators: true}).maxTimeMS(budget).lean();
    await audit(userId, actor, AuditAction.LEARNING_WORD_UPSERT, {entryId: String(entryId), before, after}, session);
    return {entryId: String(entryId), stage: after!.stage, reviewStep: after!.reviewStep, nextReviewAt: after!.nextReviewAt};
  });
  invalidate(); return result;
}
export async function deleteStudentWord(userId: Types.ObjectId, entryId: Types.ObjectId, actor: Actor) {
  const result = await userTransaction(userId, async session => {
    await target(userId, session);
    const before = await WordProgress.findOneAndDelete({userId, entryId}, {session}).maxTimeMS(budget).lean();
    const pendingQuizzes = await ReviewQuiz.deleteMany({userId, status: 'DRAFT', 'questions.entryId': String(entryId)}, {session}).maxTimeMS(budget);
    const pendingPractice = await PracticeSession.deleteMany({userId, status: 'OPEN', 'questions.targetEntryId': entryId}, {session}).maxTimeMS(budget);
    await audit(userId, actor, AuditAction.LEARNING_WORD_DELETE, {entryId: String(entryId), before, pendingQuizzes: pendingQuizzes.deletedCount,
      pendingPractice: pendingPractice.deletedCount}, session);
    return {deleted: before ? 1 : 0};
  });
  invalidate(); return result;
}
export async function setStudentEnrollment(userId: Types.ObjectId, topicId: Types.ObjectId, enrolled: boolean, actor: Actor) {
  const result = await userTransaction(userId, async session => {
    await target(userId, session); await topic(topicId, session);
    if (enrolled) await TopicEnrollment.updateOne({userId, topicId}, {$setOnInsert: {userId, topicId}}, {upsert: true, session}).maxTimeMS(budget);
    else await TopicEnrollment.deleteOne({userId, topicId}, {session}).maxTimeMS(budget);
    await audit(userId, actor, AuditAction.LEARNING_ENROLLMENT_UPDATE, {topicId: String(topicId), enrolled}, session);
    return {topicId: String(topicId), enrolled};
  });
  invalidate(); return result;
}
export async function studentTopicWords(userId: Types.ObjectId, topicId: Types.ObjectId, page: number, limit: number) {
  await target(userId); await topic(topicId);
  const filter = {categoryId: topicId, status: EntryStatus.PUBLISHED};
  const [entries, total] = await Promise.all([
    DictionaryEntry.find(filter).select('word').sort({_id: 1}).skip((page - 1) * limit).limit(limit).maxTimeMS(budget).lean(),
    DictionaryEntry.countDocuments(filter).maxTimeMS(budget),
  ]);
  const progress = await WordProgress.find({userId, entryId: {$in: entries.map(row => row._id)}}).maxTimeMS(budget).lean();
  const byId = new Map(progress.map(row => [String(row.entryId), row]));
  return {items: entries.map(entry => {const row = byId.get(String(entry._id)); return {entryId: String(entry._id), word: entry.word,
    stage: row?.stage ?? null, reviewStep: row?.reviewStep ?? 0, nextReviewAt: row?.nextReviewAt ?? null};}), total, page, limit};
}
