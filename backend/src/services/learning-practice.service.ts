import { Types } from 'mongoose';
import { AppError } from '../common/errors/AppError';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import { TopicEnrollment, WordProgress } from '../models/Learning.model';
import { LearningEvent } from '../models/LearningEvent.model';
import { topicOrFail } from './learning.service';
import { userTransaction } from './user-data.service';
import { FIRST_REMEMBER_STEP, PracticeRow, isReviewDue, nextReviewAt, practicePassedByEntry, practicePromotes } from './learning-schedule.service';
import { assertCameraProgress, withCameraProgressBatch } from './camera-practice.service';
import {PracticeSession} from '../models/PracticeSession.model';
import {learningAnomaly} from './learning-attempt-guards';

export interface PracticeUpdate { entryId: string; stage: string; nextReviewAt: Date | null; promoted: boolean }

/** Owner-scoped: only words of an enrolled, active topic; idempotent per (user, practiceId, entry). */
export async function recordPracticeResults(userId: Types.ObjectId, topicId: Types.ObjectId, practiceId: string | undefined, rows: PracticeRow[], assignmentId?: string) {
  const bound = practiceId && /^[a-f0-9]{24}$/i.test(practiceId) ? await PracticeSession.findOne({_id: practiceId, userId, topicId}).lean() : null;
  if (assignmentId || bound?.assignmentId) {
    if (!bound?.assignmentId || assignmentId && String(bound.assignmentId) !== assignmentId) throw new AppError('Không tìm thấy bài tập.', 404, 'NOT_FOUND');
    const {completePracticeSession} = await import('./practice-session.service');
    const result = await completePracticeSession(userId, bound._id, false, assignmentId);
    return {updated: result.updated, replayed: bound.status === 'COMPLETED'};
  }
  const topic = await topicOrFail(topicId);
  const submittedByEntry = practicePassedByEntry(rows);
  const ids = [...submittedByEntry.keys()].map(id => new Types.ObjectId(id));
  const entries = await DictionaryEntry.find({ _id: { $in: ids }, categoryId: topicId, status: EntryStatus.PUBLISHED }).select('word videoUrl').lean();
  if (entries.length !== ids.length) throw new AppError('Từ không thuộc chủ đề hoặc không còn khả dụng.', 400, 'INVALID_PRACTICE_ENTRY');
  const words = new Map(entries.map(entry => [String(entry._id), entry.word]));
  return userTransaction(userId, session => withCameraProgressBatch(async () => {
    if (!await TopicEnrollment.exists({ userId, topicId }).session(session)) throw new AppError('Hãy bắt đầu học chủ đề trước.', 409, 'NOT_ENROLLED');
    const stored = practiceId && /^[a-f0-9]{24}$/i.test(practiceId)
      ? await PracticeSession.findOne({_id: new Types.ObjectId(practiceId), userId, topicId}).session(session).lean() : null;
    const replayed = stored?.status === 'COMPLETED' || !!practiceId && !!await LearningEvent.exists({ userId, kind: 'PRACTICE', practiceId }).session(session);
    if (replayed) learningAnomaly(userId, 'PRACTICE_RESULTS', 'COMPLETED_SESSION_REPLAY');
    let boundedRows = rows;
    if (stored && !replayed) {
      if (stored.status !== 'OPEN' || stored.expiresAt <= new Date()) throw new AppError('Phiên luyện tập đã hết hạn.', 410, 'PRACTICE_SESSION_EXPIRED');
      const questions = stored.questions.filter(q => q.direction !== 'CAMERA');
      if (rows.some(row => !questions.some(q => String(q.targetEntryId) === row.entryId && q.direction === row.direction))) {
        learningAnomaly(userId, 'PRACTICE_RESULTS', 'QUESTION_OUTSIDE_SESSION');
        throw new AppError('Kết quả chưa khớp câu hỏi của phiên luyện tập.', 400, 'INVALID_PRACTICE_QUESTION');
      }
      // Use all snapshotted directions for each submitted word, including unanswered questions.
      boundedRows = questions.filter(q => submittedByEntry.has(String(q.targetEntryId))).map(q => ({
        entryId: String(q.targetEntryId), direction: q.direction as PracticeRow['direction'],
        correct: q.attempts[0]?.correct ?? false, attempts: Math.max(1, Math.min(q.attempts.length, questions.length)),
      }));
      learningAnomaly(userId, 'PRACTICE_RESULTS', 'SERVER_SESSION_RESULTS_USED');
    } else if (!stored) {
      // Legacy offline clients have no snapshot; bound retries by their distinct submitted questions.
      const questionCount = new Set(rows.map(row => `${row.entryId}:${row.direction}`)).size;
      const unique = new Map<string, PracticeRow>();
      for (const row of rows) {
        const key = `${row.entryId}:${row.direction}`, previous = unique.get(key);
        const attempts = Math.min(row.attempts, questionCount);
        const correct = row.correct && attempts > 0 && !(row.attempts > 1 && attempts === 1);
        if (previous || attempts !== row.attempts) learningAnomaly(userId, 'PRACTICE_RESULTS', 'DUPLICATE_OR_EXCESS_ATTEMPTS');
        unique.set(key, {...row, correct: correct && (previous?.correct ?? true), attempts: Math.max(attempts, previous?.attempts || 0)});
      }
      boundedRows = [...unique.values()];
    }
    const passedByEntry = practicePassedByEntry(boundedRows);
    const progress = new Map((await WordProgress.find({ userId, entryId: { $in: ids } }).session(session).lean()).map(row => [String(row.entryId), row]));
    const now = new Date();
    const updated: PracticeUpdate[] = [];
    const writes: Parameters<typeof WordProgress.bulkWrite>[0] = [];
    const events: Record<string, unknown>[] = [];
    for (const [entryId, passed] of passedByEntry) {
      const previous = progress.get(entryId);
      const promoted = !replayed && practicePromotes(previous, passed);
      if (promoted) await assertCameraProgress(userId, topicId, new Types.ObjectId(entryId), previous, entries.find(entry => String(entry._id) === entryId), session);
      const next = promoted ? nextReviewAt(FIRST_REMEMBER_STEP, now) : previous?.nextReviewAt ?? null;
      const stage = promoted ? 'REMEMBERED' : isReviewDue(previous, now) ? 'REVIEW' : previous?.stage ?? 'LEARNING';
      updated.push({ entryId, stage, nextReviewAt: next, promoted });
      if (replayed) continue;
      if (promoted) writes.push({ updateOne: { filter: { userId, entryId: new Types.ObjectId(entryId) },
        update: { $set: { topicId, stage: 'REMEMBERED', reviewedAt: now, nextReviewAt: next, reviewStep: FIRST_REMEMBER_STEP } }, upsert: true } });
      events.push({ userId, topicId, entryId, word: words.get(entryId) || '', topicName: topic.name, kind: 'PRACTICE',
        stage, score: passed ? 10 : 0, applied: promoted, firstLearning: promoted && !previous,
        ...(practiceId ? { practiceId } : {}) });
    }
    if (writes.length) await WordProgress.bulkWrite(writes, { session });
    if (events.length) await LearningEvent.insertMany(events, { session });
    const newlyRemembered = updated.filter(row => row.promoted && progress.get(row.entryId)?.stage !== 'REMEMBERED').map(row => new Types.ObjectId(row.entryId));
    if (newlyRemembered.length) await (await import('./assignment-context.service')).recordAssignmentCompletion(userId, newlyRemembered, session);
    return { updated, replayed };
  }));
}
