import {afterAll, afterEach, beforeAll, expect, it, vi} from 'vitest';
import {Aggregate, Types, mongo} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {WordProgress} from '../src/models/Learning.model';
import {reviewDayBudget, reviewQueue} from '../src/services/learning-review-queue.service';

beforeAll(connectDatabase);
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectDatabase);

it('cancels a stalled day-budget read with 503 and allows the next read', async () => {
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(function(this: Aggregate<unknown[]>) {
    const signal = this.options.signal as AbortSignal | undefined;
    if (!signal) return Promise.reject(new Error('Missing cancellation deadline'));
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}));
  });
  const user = new Types.ObjectId();
  await expect(reviewDayBudget(user)).rejects.toMatchObject({statusCode: 503, code: 'REVIEW_QUEUE_UNAVAILABLE'});
  vi.restoreAllMocks();
  expect((await reviewDayBudget(user)).reviewedToday).toBe(0);
});

it('maps a server-side day-budget timeout to a retryable 503', async () => {
  vi.spyOn(ReviewQuiz, 'aggregate').mockImplementationOnce(() => {
    throw new mongo.MongoServerError({code: 50, message: 'private query'});
  });
  await expect(reviewDayBudget(new Types.ObjectId())).rejects.toMatchObject({statusCode: 503, code: 'REVIEW_QUEUE_UNAVAILABLE'});
});

it('cancels stalled word selection while preserving the partial queue contract', async () => {
  const original = Aggregate.prototype.exec;
  let aborted = false;
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementation(function(this: Aggregate<unknown[]>) {
    if (this.model().modelName !== WordProgress.modelName) return original.call(this);
    const signal = this.options.signal as AbortSignal | undefined;
    if (!signal) return Promise.reject(new Error('Missing word deadline'));
    return new Promise((_, reject) => signal.addEventListener('abort', () => {aborted = true; reject(signal.reason);}, {once: true}));
  });
  const user = new Types.ObjectId();
  expect(await reviewQueue(user)).toMatchObject({degraded: true, counts: {words: null, sentences: 0}});
  expect(aborted).toBe(true);
  vi.restoreAllMocks();
  expect(await reviewQueue(user)).toMatchObject({degraded: false, counts: {words: 0, sentences: 0}});
});
