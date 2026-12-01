import { Types } from 'mongoose';
import { AppError } from '../common/errors/AppError';
import { DictionaryEntry } from '../models/DictionaryEntry.model';
import { TopicEnrollment, WordProgress } from '../models/Learning.model';
import { LearningEvent } from '../models/LearningEvent.model';
import { topicOrFail } from './learning.service';
import { userTransaction } from './user-data.service';
import { FIRST_REMEMBER_STEP, PracticeRow, isReviewDue, nextReviewAt, practicePassedByEntry, practicePromotes } from './learning-schedule.service';
import { assertCameraProgress, withCameraProgressBatch } from './camera-practice.service';

export interface PracticeUpdate { entryId: string; stage: string; nextReviewAt: Date | null; promoted: boolean }

/** Owner-scoped: only words of an enrolled, active topic; idempotent per (user, practiceId, entry). */
export async function recordPracticeResults(userId: Types.ObjectId, topicId: Types.ObjectId, practiceId: string | undefined, rows: PracticeRow[]) {
  const topic = await topicOrFail(topicId);
  const passedByEntry = practicePassedByEntry(rows);
  const ids = [...passedByEntry.keys()].map(id => new Types.ObjectId(id));
  const entries = await DictionaryEntry.find({ _id: { $in: ids }, categoryId: topicId, status: 'PUBLISHED' }).select('word videoUrl').lean();
  if (entries.length !== ids.length) throw new AppError('Từ không thuộc chủ đề hoặc không còn khả dụng.', 400, 'INVALID_PRACTICE_ENTRY');
  const words = new Map(entries.map(entry => [String(entry._id), entry.word]));
  return userTransaction(userId, session => withCameraProgressBatch(async () => {
    if (!await TopicEnrollment.exists({ userId, topicId }).session(session)) throw new AppError('Hãy bắt đầu học chủ đề trước.', 409, 'NOT_ENROLLED');
    const replayed = !!practiceId && !!await LearningEvent.exists({ userId, kind: 'PRACTICE', practiceId }).session(session);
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
    return { updated, replayed };
  }));
}
