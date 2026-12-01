import {beforeAll, beforeEach, afterAll, it, expect} from 'vitest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import request from 'supertest';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {WordProgress, TopicEnrollment} from '../src/models/Learning.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceExercise, SentenceProgress} from '../src/models/SentenceProgress.model';
import {startSentenceExercise, answerSentence, sentenceTopics} from '../src/services/sentence-learning.service';
import {guestGrantBody} from './guest-fixture';

let userId: Types.ObjectId, topicId: Types.ObjectId, unitId: Types.ObjectId, ids: Types.ObjectId[];
beforeAll(async () => {
  await connectDatabase(); const app = await createApp();
  await Promise.all([SentenceUnit.init(), SentenceExercise.init(), SentenceProgress.init(), WordProgress.init()]);
  const guest = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  userId = new Types.ObjectId(guest.body.data.user.id);
  topicId = (await Category.create({name: 'Câu rà soát', slug: `review-${Date.now()}`, status: 'ACTIVE'}))._id;
  ids = (await DictionaryEntry.create(['A', 'B'].map(word => ({word, definition: 'Định nghĩa kiểm thử', categoryId: topicId,
    createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.org/sign.mp4'})))).map(w => w._id);
  await WordProgress.create(ids.map(entryId => ({userId, topicId, entryId, stage: 'REMEMBERED'})));
  const units = await SentenceUnit.create(Array.from({length: 9}, (_, i) => ({topicId, order: i + 1, title: `Câu ${i}`, vietnameseMeaning: `Nghĩa ${i}`,
    constituentEntryIds: ids, type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'PUBLISHED', license: 'MIT', videoUrl: 'https://example.org/sentence.mp4'})));
  unitId = units[0]._id;
}, 90000);
beforeEach(async () => {
  await SentenceExercise.deleteMany({}); await SentenceProgress.deleteMany({}); await TopicEnrollment.deleteMany({});
  await SentenceUnit.updateOne({_id: unitId}, {$set: {constituentEntryIds: ids, orderable: true, orderReviewStatus: 'OWNER_APPROVED', allowedOrderings: [ids.map(String)]}});
});
afterAll(async () => {await disconnectDatabase();});
it.each(['', '   ', null])('F6 emits a safe nonempty gloss for optional gloss %s', async signGloss => {
  await SentenceUnit.updateOne({_id: unitId}, {$set: {signGloss}});
  const start = await startSentenceExercise(userId, unitId, 'WATCH_AND_PICK_MEANING');
  const stored = await SentenceExercise.findById(start.exerciseId).select('+correctOptionId');
  const result = await answerSentence(userId, unitId, {exerciseId: start.exerciseId, choiceId: stored!.correctOptionId});
  expect(result.correct).toBe(true);
  expect(result.signGloss).toBeTypeOf('string');
  expect(result.signGloss!.trim().length).toBeGreaterThan(0);
});
it('F1 reuses the identical pending receipt/options even with nine meanings and concurrent starts', async () => {
  const starts = await Promise.all(Array.from({length: 6}, () => startSentenceExercise(userId, unitId, 'WATCH_AND_PICK_MEANING')));
  expect(new Set(starts.map(e => e.exerciseId)).size).toBe(1);
  for (const e of starts) {expect(e).toEqual(starts[0]); expect(e).not.toHaveProperty('correctOptionId');}
  expect(await SentenceExercise.countDocuments({userId, unitId})).toBe(1);
  await SentenceExercise.updateOne({_id: starts[0].exerciseId}, {$set: {expiresAt: new Date(0)}});
  expect((await startSentenceExercise(userId, unitId, 'WATCH_AND_PICK_MEANING')).exerciseId).not.toBe(starts[0].exerciseId);
});
it.each(['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS'] as const)('F4 retains success history through a wrong then correct %s review: 4 -> 2 -> 3', async type => {
  const first = await startSentenceExercise(userId, unitId, type);
  const correctBody = async (exerciseId: string) => {
    const row = await SentenceExercise.findById(exerciseId).select('+correctOptionId');
    return type === 'WATCH_AND_PICK_MEANING' ? {exerciseId, choiceId: row!.correctOptionId} : {exerciseId, entryIds: ids.map(String)};
  };
  await answerSentence(userId, unitId, await correctBody(first.exerciseId));
  expect((await SentenceProgress.findOne({userId, unitId}))!.reviewStep).toBe(1);
  await SentenceProgress.updateOne({userId, unitId}, {$set: {reviewStep: 4, nextReviewAt: new Date(0)}});
  const second = await startSentenceExercise(userId, unitId, type, 'REVIEW');
  const correct = await correctBody(second.exerciseId);
  const wrong = type === 'WATCH_AND_PICK_MEANING' ? {exerciseId: second.exerciseId, choiceId: second.options.find(o => o.id !== correct.choiceId)!.id} :
    {exerciseId: second.exerciseId, entryIds: [...ids].reverse().map(String)};
  await answerSentence(userId, unitId, wrong);
  expect((await SentenceProgress.findOne({userId, unitId}))!.reviewStep).toBe(2);
  const third = await startSentenceExercise(userId, unitId, type, 'REVIEW');
  await answerSentence(userId, unitId, await correctBody(third.exerciseId));
  expect((await SentenceProgress.findOne({userId, unitId}))!.reviewStep).toBe(3);
});
it('F5 suppresses duplicate-sign ordering while unlocking against a unique set', async () => {
  const repeated = [String(ids[0]), String(ids[1]), String(ids[0])];
  await SentenceUnit.updateOne({_id: unitId}, {$set: {constituentEntryIds: repeated, allowedOrderings: [repeated]}});
  const unit = (await sentenceTopics(userId, topicId)).units.find(u => u.id === String(unitId))!;
  expect(unit.unlock.required).toBe(2); expect(unit.locked).toBe(false);
  expect(unit.availableExerciseTypes).not.toContain('ARRANGE_SIGNS');
  await expect(startSentenceExercise(userId, unitId, 'ARRANGE_SIGNS')).rejects.toMatchObject({code: 'ORDER_NOT_APPROVED'});
});
it('documents the compatible enrollment exception: sufficient word progress permits sentences before enrollment and after leaving', async () => {
  expect(await TopicEnrollment.exists({userId, topicId})).toBeNull();
  const start = await startSentenceExercise(userId, unitId, 'WATCH_AND_PICK_MEANING');
  await TopicEnrollment.create({userId, topicId}); await TopicEnrollment.deleteMany({userId, topicId});
  const row = await SentenceExercise.findById(start.exerciseId).select('+correctOptionId');
  expect((await answerSentence(userId, unitId, {exerciseId: start.exerciseId, choiceId: row!.correctOptionId})).correct).toBe(true);
});

it('resumes a stale review with the same options after another exercise regresses progress', async () => {
  await SentenceProgress.create({userId, unitId, contentVersion: 1, unlockedAt: new Date(), firstTryCorrect: 1, reviewStep: 4, nextReviewAt: new Date(0)});
  const meaning = await startSentenceExercise(userId, unitId, 'WATCH_AND_PICK_MEANING', 'REVIEW');
  const ordering = await startSentenceExercise(userId, unitId, 'ARRANGE_SIGNS', 'REVIEW');
  const stored = await SentenceExercise.findById(meaning.exerciseId).select('+correctOptionId');
  await answerSentence(userId, unitId, {exerciseId: meaning.exerciseId, choiceId: meaning.options.find(o => o.id !== stored!.correctOptionId)!.id});
  await expect(answerSentence(userId, unitId, {exerciseId: ordering.exerciseId, entryIds: ids.map(String)})).rejects.toMatchObject({code: 'SENTENCE_NOT_DUE'});
  const resumed = await startSentenceExercise(userId, unitId, 'ARRANGE_SIGNS', 'REVIEW');
  expect(resumed).toEqual(ordering);
  await answerSentence(userId, unitId, {exerciseId: resumed.exerciseId, entryIds: ids.map(String)});
  expect((await SentenceProgress.findOne({userId, unitId}))!.reviewStep).toBe(3);
});
