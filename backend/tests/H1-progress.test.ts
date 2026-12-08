import {afterAll, beforeAll, afterEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment} from '../src/models/Learning.model';
import {SentenceProgress} from '../src/models/SentenceProgress.model';
import {AppError} from '../src/common/errors/AppError';
import * as sentences from '../src/services/sentence-learning.service';
import {guestGrantBody} from './guest-fixture';

let app: Awaited<ReturnType<typeof createApp>>, auth: string;
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const guest = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth = `Bearer ${guest.body.data.tokens.accessToken}`;
  const userId = new Types.ObjectId(guest.body.data.user.id);
  const topic = await Category.create({name: 'H1 progress', slug: 'h1-progress', status: 'ACTIVE'});
  await DictionaryEntry.create({word: 'Xin chào', definition: 'Lời chào', videoUrl: 'https://example.com/h1.mp4', categoryId: topic._id, createdBy: userId, status: 'PUBLISHED'});
  await TopicEnrollment.create({userId, topicId: topic._id});
});
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectDatabase);

it.each([429, 503])('keeps topics available when sentence review fails with %i', async status => {
  vi.spyOn(sentences, 'sentenceReviewCount').mockRejectedValue(new AppError('Busy', status, 'SENTENCE_REVIEW_BUSY'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const response = await request(app).get('/api/v1/learning/progress').set('Authorization', auth).expect(200);
  expect(response.body.data.items).toHaveLength(1);
  expect(response.body.data.summary).toMatchObject({total: 1, sentenceReview: null});
  expect(response.body.data.degraded).toBe(true);
});

it('keeps the existing summary when sentence review succeeds', async () => {
  vi.spyOn(sentences, 'sentenceReviewCount').mockResolvedValue(3);
  const response = await request(app).get('/api/v1/learning/progress').set('Authorization', auth).expect(200);
  expect(response.body.data.summary.sentenceReview).toBe(3);
  expect(response.body.data.degraded).not.toBe(true);
});

it('degrades when the sentence aggregate actually exceeds its database time budget', async () => {
  vi.spyOn(SentenceProgress, 'aggregate').mockReturnValue({option: () => Promise.reject({code: 50})} as never);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const response = await request(app).get('/api/v1/learning/progress').set('Authorization', auth).expect(200);
  expect(response.body.data.summary.sentenceReview).toBeNull();
  expect(response.body.data.degraded).toBe(true);
  expect(response.body.data.items).toHaveLength(1);
});

it('throttles repeated degraded-progress warnings and reports the total occurrences', async () => {
  vi.spyOn(sentences, 'sentenceReviewCount').mockRejectedValue(new AppError('Busy', 503, 'H1_LOG_BURST'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  for (let i = 0; i < 3; i++) {
    const response = await request(app).get('/api/v1/learning/progress').set('Authorization', auth).expect(200);
    expect(response.body.data).toMatchObject({degraded: true, summary: {total: 1, sentenceReview: null}});
    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.pagination.total).toBe(1);
  }
  expect(warn).toHaveBeenCalledTimes(1);
  clock.mockReturnValue(Date.now() + 60000);
  await request(app).get('/api/v1/learning/progress').set('Authorization', auth).expect(200);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenLastCalledWith(expect.objectContaining({reason: 'SENTENCE_REVIEW_UNAVAILABLE', code: 'H1_LOG_BURST', count: 4}));
});
