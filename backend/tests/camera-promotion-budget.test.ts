import {legacyGuestResponse} from './guest-fixture';
import {beforeAll, afterAll, it, expect} from 'vitest';
import mongoose, {Types} from 'mongoose';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment} from '../src/models/Learning.model';
let app: Awaited<ReturnType<typeof createApp>>, token: string, topicId: Types.ObjectId, words: Types.ObjectId[];
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  // Automatic index DDL can retry transactions and inflate the measured reads.
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  const guest = await legacyGuestResponse();
  token = `Bearer ${guest.body.data.tokens.accessToken}`;
  const userId = new Types.ObjectId(guest.body.data.user.id);
  topicId = (await Category.create({name: 'Promotion budget', slug: 'promotion-budget', status: 'ACTIVE'}))._id;
  words = (await DictionaryEntry.create(Array.from({length: 10}, (_, i) => ({word: `Word ${i}`, definition: `Meaning ${i}`,
    categoryId: topicId, createdBy: userId, status: 'PUBLISHED', videoUrl: `https://example.test/${i}.mp4`})))).map(w => w._id);
  await TopicEnrollment.create({userId, topicId});
});
afterAll(async () => {mongoose.set('debug', false); await disconnectDatabase();});
it('promotes ten first-try words with one shared topic prefix read, without weakening camera checks', async () => {
  let dictionaryReads = 0, progressReads = 0;
  mongoose.set('debug', (collection: string, method: string) => {
    if (method !== 'find') return;
    if (collection === 'dictionary_entries') dictionaryReads++;
    if (collection === 'learning_word_progress') progressReads++;
  });
  const response = await request(app).post(`/api/v1/learning/topics/${topicId}/practice-results`).set('Authorization', token)
    .send({practiceId: 'promotion_budget', results: words.flatMap(id => ['WORD_TO_VIDEO', 'VIDEO_TO_MEANING']
      .map(direction => ({entryId: String(id), direction, correct: true, attempts: 1})))}).expect(200);
  mongoose.set('debug', false);
  expect(response.body.data.updated).toHaveLength(10);
  expect(response.body.data.updated.every((row: {promoted: boolean}) => row.promoted)).toBe(true);
  expect(dictionaryReads).toBeLessThanOrEqual(2);
  expect(progressReads).toBeLessThanOrEqual(2);
});
