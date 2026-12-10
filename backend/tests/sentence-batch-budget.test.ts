import {legacyGuestResponse} from './guest-fixture';
import {beforeAll, afterAll, it, expect} from 'vitest';
import mongoose, {Types} from 'mongoose';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {WordProgress} from '../src/models/Learning.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceProgress} from '../src/models/SentenceProgress.model';
import {sentenceReviewDue} from '../src/services/sentence-learning.service';
let userId: Types.ObjectId;
beforeAll(async () => {
  await connectDatabase(); const app = await createApp();
  // Automatic index DDL can retry transactions and inflate the measured reads.
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  const guest = await legacyGuestResponse();
  userId = new Types.ObjectId(guest.body.data.user.id);
  const topics = await Category.create(Array.from({length: 8}, (_, i) => ({name: `Batch ${i}`, slug: `batch-${i}`, status: 'ACTIVE'})));
  for (const [i, topic] of topics.entries()) {
    const word = await DictionaryEntry.create({word: `Word ${i}`, definition: 'Fixture', categoryId: topic._id,
      createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.test/word.mp4'});
    await WordProgress.create({userId, topicId: topic._id, entryId: word._id, stage: 'REMEMBERED'});
    const unit = await SentenceUnit.create({topicId: topic._id, order: 1, title: 'Fixture', vietnameseMeaning: `Private topic meaning ${i}`,
      constituentEntryIds: [word._id], contentVersion: 21, type: 'SENTENCE', status: 'PUBLISHED', reviewStatus: 'OWNER_APPROVED', license: 'MIT', videoUrl: 'https://example.test/sentence.mp4'});
    await SentenceProgress.create(Array.from({length: 21}, (_, version) => ({userId, unitId: unit._id, contentVersion: version + 1,
      unlockedAt: new Date(), firstTryCorrect: 1, stage: 'REVIEW'})));
  }
});
afterAll(async () => {mongoose.set('debug', false); await disconnectDatabase();});
it('batches due sentence hydration across topics while keeping distractors within their own topic', async () => {
  const reads = new Map<string, number>();
  let progressFilter: Record<string, unknown> = {};
  mongoose.set('debug', (collection: string, method: string, filter: Record<string, unknown>) => {
    if (method === 'find') reads.set(collection, (reads.get(collection) ?? 0) + 1);
    if (method === 'find' && collection === 'sentence_progress') progressFilter = filter;
  });
  const result = await sentenceReviewDue(userId);
  mongoose.set('debug', false);
  expect(result.summary.due).toBe(8);
  expect(result.units).toHaveLength(8);
  expect(result.units.every(unit => !unit.locked && !unit.availableExerciseTypes.includes('WATCH_AND_PICK_MEANING'))).toBe(true);
  expect(reads.get('dictionary_entries')).toBe(1);
  expect(reads.get('learning_word_progress')).toBe(1);
  expect(reads.get('sentence_progress')).toBe(1);
  const plan = await SentenceProgress.find(progressFilter).explain('executionStats');
  expect(plan.executionStats.totalDocsExamined).toBeLessThanOrEqual(8);
});
