import { randomInt, randomUUID } from 'node:crypto';
import { ClientSession, Types } from 'mongoose';
import { AppError } from '../common/errors/AppError';
import { Category } from '../models/Category.model';
import { DictionaryEntry } from '../models/DictionaryEntry.model';
import { WordProgress } from '../models/Learning.model';
import { SentenceUnit } from '../models/SentenceUnit.model';
import { SentenceExercise, SentenceProgress } from '../models/SentenceProgress.model';
import { userTransaction } from './user-data.service';
import { FIRST_REMEMBER_STEP, nextReviewAt, stepAfterCorrect, stepAfterWrong } from './learning-schedule.service';
import {sentencePublicationFilter as visible} from './sentence-publication.service';

const fail = (code: string, status = 409) => new AppError('Bài học câu chưa khả dụng hoặc dữ liệu không hợp lệ.', status, code);
export function sentenceThreshold(total: number, remembered: number) {
  return total > 0 && remembered >= Math.ceil(total * .8);
}
function shuffle<T>(rows: T[]): T[] {
  for (let i = rows.length - 1; i > 0; i--) { const j = randomInt(i + 1); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  return rows;
}
function orderingApproved(unit: InstanceType<typeof SentenceUnit>) {
  const ids = unit.constituentEntryIds.map(String);
  return new Set(ids).size === ids.length && unit.orderable && unit.orderReviewStatus === 'OWNER_APPROVED' && unit.allowedOrderings.length > 0 &&
    unit.allowedOrderings.every(row => row.length === ids.length && [...row].sort().join() === [...ids].sort().join());
}
async function topicAvailable(topicId: Types.ObjectId, session: ClientSession) {
  if (!await Category.exists({ _id: topicId, status: 'ACTIVE' }).session(session)) throw fail('TOPIC_NOT_FOUND', 404);
}
async function access(userId: Types.ObjectId, unit: InstanceType<typeof SentenceUnit>, session: ClientSession) {
  await topicAvailable(unit.topicId, session);
  const ids = [...new Set(unit.constituentEntryIds.map(String))];
  const count = await DictionaryEntry.countDocuments({ _id: { $in: ids }, status: 'PUBLISHED' }).session(session);
  const remembered = await WordProgress.countDocuments({ userId, entryId: { $in: ids }, stage: { $in: ['REMEMBERED', 'REVIEW'] } }).session(session);
  const filter = { userId, unitId: unit._id, contentVersion: unit.contentVersion };
  let progress = await SentenceProgress.findOne(filter).session(session);
  const available = count === ids.length && ids.length > 0;
  if (available && !progress && sentenceThreshold(ids.length, remembered)) {
    progress = await SentenceProgress.findOneAndUpdate(filter, { $setOnInsert: { ...filter, unlockedAt: new Date() } }, { upsert: true, new: true, session });
  }
  return { locked: !available || !progress, reason: !available ? 'CONTENT_UNAVAILABLE' : !progress ? 'WORDS_REQUIRED' : null,
    required: ids.length, remembered, threshold: Math.ceil(ids.length * .8), progress };
}
export async function sentenceTopics(userId: Types.ObjectId, topicId: Types.ObjectId) {
  return userTransaction(userId, async session => {
    await topicAvailable(topicId, session);
    const units = await SentenceUnit.find({ ...visible, topicId }).select('+allowedOrderings').sort({ order: 1, _id: 1 }).session(session);
    const result = [];
    for (const unit of units) {
      const state = await access(userId, unit, session);
      const p = state.progress;
      result.push({ id: String(unit._id), topicId: String(unit.topicId), order: unit.order,
        title: `Bài học câu ${unit.order}`, type: unit.type, contentVersion: unit.contentVersion,
        reviewStatus: unit.reviewStatus, source: unit.source, attribution: unit.attribution, license: unit.license,
        locked: state.locked, lockReason: state.reason,
        unlock: { required: state.required, remembered: state.remembered, threshold: state.threshold },
        availableExerciseTypes: state.locked ? [] : [
          ...(new Set(units.filter(u => u.vietnameseMeaning !== unit.vietnameseMeaning).map(u => u.vietnameseMeaning)).size >= 3 ? ['WATCH_AND_PICK_MEANING'] : []),
          ...(orderingApproved(unit) ? ['ARRANGE_SIGNS'] : []),
        ],
        progress: p ? { seen: p.seen, meaningCorrect: p.meaningCorrect, orderCorrect: p.orderCorrect,
          attempts: p.attempts, firstTryCorrect: p.firstTryCorrect, nextReviewAt: p.nextReviewAt } : null,
        ...(!state.locked ? { videoUrl: unit.videoUrl } : {}) });
    }
    return { units: result, summary: { total: result.length, unlocked: result.filter(u => !u.locked).length,
      seen: result.filter(u => u.progress?.seen).length, meaningCorrect: result.filter(u => u.progress?.meaningCorrect).length } };
  });
}
export async function startSentenceExercise(userId: Types.ObjectId, id: Types.ObjectId, type: 'WATCH_AND_PICK_MEANING' | 'ARRANGE_SIGNS') {
  return userTransaction(userId, async session => {
    const unit = await SentenceUnit.findOne({ _id: id, ...visible }).select('+allowedOrderings').session(session);
    if (!unit) throw fail('SENTENCE_NOT_FOUND', 404);
    const state = await access(userId, unit, session);
    if (state.locked) throw fail(state.reason!);
    if (type === 'ARRANGE_SIGNS' && !orderingApproved(unit)) throw fail('ORDER_NOT_APPROVED');
    const pending = await SentenceExercise.findOne({userId, unitId: id, contentVersion: unit.contentVersion, type,
      answeredAt: {$exists: false}, expiresAt: {$gt: new Date()}}).sort({createdAt: 1, _id: 1}).session(session);
    if (pending) return {exerciseId: String(pending._id), unitId: String(id), contentVersion: pending.contentVersion,
      type, videoUrl: unit.videoUrl, options: pending.options.map(o => ({id: o.id, text: o.text})), expiresAt: pending.expiresAt};
    const options: { id: string; text: string }[] = [];
    let correctOptionId = '';
    let orderings: string[][] = [];
    if (type === 'WATCH_AND_PICK_MEANING') {
      const others = await SentenceUnit.find({ ...visible, topicId: unit.topicId, _id: { $ne: id } }).session(session);
      const meanings = shuffle([...new Set(others.map(x => x.vietnameseMeaning))].filter(x => x !== unit.vietnameseMeaning));
      if (meanings.length < 3) throw fail('INSUFFICIENT_DISTRACTORS');
      for (const text of [unit.vietnameseMeaning, ...meanings.slice(0, 3)]) options.push({ id: randomUUID(), text });
      correctOptionId = options[0].id;
      shuffle(options);
    } else {
      const ids = unit.constituentEntryIds.map(String);
      orderings = unit.allowedOrderings ?? [];
      if (!orderingApproved(unit)) throw fail('ORDER_NOT_APPROVED');
      const words = await DictionaryEntry.find({ _id: { $in: ids }, status: 'PUBLISHED' }).session(session);
      options.push(...shuffle(words.map(word => ({ id: String(word._id), text: word.word }))));
    }
    const now = new Date();
    const [exercise] = await SentenceExercise.create([{ userId, unitId: id, contentVersion: unit.contentVersion, type, options,
      correctOptionId, allowedOrderings: orderings, expiresAt: new Date(+now + 30 * 60000), purgeAt: new Date(+now + 7 * 86400000) }], { session });
    await SentenceProgress.updateOne({ _id: state.progress!._id }, { $set: { seen: true } }, { session });
    return { exerciseId: String(exercise._id), unitId: String(id), contentVersion: unit.contentVersion,
      type, videoUrl: unit.videoUrl, options, expiresAt: exercise.expiresAt };
  });
}
export interface SentenceAnswer { exerciseId: string; choiceId?: string; entryIds?: string[] }
export async function answerSentence(userId: Types.ObjectId, id: Types.ObjectId, body: SentenceAnswer) {
  return userTransaction(userId, async session => {
    const exercise = await SentenceExercise.findOne({ _id: body.exerciseId, userId, unitId: id })
      .select('+correctOptionId +allowedOrderings').session(session);
    if (!exercise) throw fail('EXERCISE_NOT_FOUND', 404);
    const submission = JSON.stringify({ choiceId: body.choiceId, entryIds: body.entryIds });
    if (exercise.answeredAt) {
      if (exercise.submission !== submission) throw fail('ANSWER_ALREADY_SUBMITTED');
      return { correct: exercise.correct, firstTry: true, replayed: true };
    }
    if (exercise.expiresAt <= new Date()) throw fail('EXERCISE_EXPIRED');
    const unit = await SentenceUnit.findOne({ _id: id, ...visible, contentVersion: exercise.contentVersion }).session(session);
    if (!unit) throw fail('CONTENT_CHANGED');
    const state = await access(userId, unit, session);
    if (state.locked) throw fail(state.reason!);
    let correct: boolean;
    if (exercise.type === 'WATCH_AND_PICK_MEANING') {
      if (!body.choiceId || body.entryIds || !exercise.options.some(o => o.id === body.choiceId)) throw fail('INVALID_SENTENCE_ANSWER', 400);
      correct = body.choiceId === exercise.correctOptionId;
    } else {
      const expected = exercise.options.map(o => o.id).sort().join();
      if (body.choiceId || !body.entryIds || [...body.entryIds].sort().join() !== expected) throw fail('INVALID_SENTENCE_ANSWER', 400);
      correct = exercise.allowedOrderings.some(row => row.join() === body.entryIds!.join());
    }
    const p = state.progress!;
    const reviewStep = correct ? (p.firstTryCorrect > 0 ? stepAfterCorrect(p.reviewStep) : FIRST_REMEMBER_STEP) : stepAfterWrong(p.reviewStep);
    await SentenceProgress.updateOne({ _id: p._id }, { $inc: { attempts: 1, firstTryCorrect: correct ? 1 : 0 },
      $set: { seen: true, [exercise.type === 'WATCH_AND_PICK_MEANING' ? 'meaningCorrect' : 'orderCorrect']: correct,
        reviewStep, nextReviewAt: nextReviewAt(reviewStep) } }, { session });
    await SentenceExercise.updateOne({ _id: exercise._id }, { $set: { submission, correct, answeredAt: new Date() } }, { session });
    // Constituent SRS hook: intentionally never promote/demote every word from a sentence result.
    return { correct, firstTry: true, replayed: false, vietnameseMeaning: unit.vietnameseMeaning,
      signGloss: unit.signGloss?.trim() || 'Chưa có mô tả ký hiệu.' };
  });
}
