import {beforeAll, afterAll, afterEach, it, expect, vi} from 'vitest';
import {Aggregate, Types, mongo} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {WordProgress, TopicEnrollment} from '../src/models/Learning.model';
import {topicProgressSummary} from '../src/services/learning.service';

let topicId: Types.ObjectId;
beforeAll(async () => {
  await connectDatabase();
  await Promise.all([Category.init(), DictionaryEntry.init(), WordProgress.init(), TopicEnrollment.init()]);
  topicId = (await Category.create({name: 'Ngân sách', slug: `budget-${Date.now()}`}))._id;
});
afterEach(() => {vi.restoreAllMocks();});
afterAll(async () => {await disconnectDatabase();});
it('cancels a stalled aggregate and releases the summary slot with the same 503', async () => {
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(function(this: Aggregate<unknown[]>) {
    const signal = this.options.signal as AbortSignal | undefined;
    return new Promise((_, reject) => {
      if (!signal) return reject(new Error('No cancellation deadline'));
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
    });
  });
  const user = new Types.ObjectId();
  await expect(topicProgressSummary(user)).rejects.toMatchObject({statusCode: 503, code: 'PROGRESS_SUMMARY_TIMEOUT'});
  expect((await topicProgressSummary(user)).items).toHaveLength(1);
});
it('F7 rejects oversized word batches with 503 instead of returning partial counts', async () => {
  const oversized = {option: () => Promise.resolve([{_id: topicId, entryIds: Array.from({length: 20001}, () => new Types.ObjectId())}])};
  vi.spyOn(DictionaryEntry, 'aggregate').mockReturnValueOnce(oversized as unknown as ReturnType<typeof DictionaryEntry.aggregate>);
  const progress = vi.spyOn(WordProgress, 'find');
  await expect(topicProgressSummary(new Types.ObjectId(), 1, 50)).rejects.toMatchObject({statusCode: 503, code: 'PROGRESS_SUMMARY_TOO_LARGE'});
  expect(progress).not.toHaveBeenCalled();
});
it('F7 maps database time-budget exhaustion to a friendly 503 and releases the user budget', async () => {
  const user = new Types.ObjectId();
  vi.spyOn(Aggregate.prototype, 'exec').mockRejectedValueOnce(new mongo.MongoServerError({code: 50, message: 'operation exceeded time limit'}));
  await expect(topicProgressSummary(user, 1, 200)).rejects.toMatchObject({statusCode: 503, code: 'PROGRESS_SUMMARY_TIMEOUT'});
  expect((await topicProgressSummary(user, 1, 200)).items).toHaveLength(1);
});
it('F7 attaches an execution deadline to every aggregation and caps requested pages without rejecting legacy 200', async () => {
  const original = Aggregate.prototype.exec;
  const options: Record<string, unknown>[] = [];
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementation(function(this: Aggregate<unknown[]>) {
    options.push({...this.options});
    return original.call(this);
  });
  const result = await topicProgressSummary(new Types.ObjectId(), 1, 200);
  expect(result.pagination.pageSize).toBeLessThanOrEqual(50);
  expect(options.length).toBeGreaterThan(0);
  expect(options.every(o => typeof o.maxTimeMS === 'number' && o.maxTimeMS > 0 && o.maxTimeMS <= 1500)).toBe(true);
});
it('F7 permits one in-flight summary per user and rejects overlap with 429 before DB work', async () => {
  const original = Aggregate.prototype.exec;
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(resolve => {release = resolve;});
  const started = new Promise<void>(resolve => {entered = resolve;});
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(async function(this: Aggregate<unknown[]>) {entered(); await gate; return original.call(this);});
  const user = new Types.ObjectId(), first = topicProgressSummary(user, 1, 25);
  await started;
  try {await expect(topicProgressSummary(user, 1, 25)).rejects.toMatchObject({statusCode: 429, code: 'PROGRESS_SUMMARY_BUSY'});}
  finally {release(); await first;}
  expect((await topicProgressSummary(user, 1, 25)).items).toHaveLength(1);
});
it('F7 caps cross-user in-flight summaries at four', async () => {
  const original = Aggregate.prototype.exec;
  let release!: () => void, entered!: () => void, calls = 0;
  const gate = new Promise<void>(resolve => {release = resolve;});
  const started = new Promise<void>(resolve => {entered = resolve;});
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementation(async function(this: Aggregate<unknown[]>) {
    if (++calls <= 4) {if (calls === 4) entered(); await gate;}
    return original.call(this);
  });
  const pending = Array.from({length: 4}, () => topicProgressSummary(new Types.ObjectId(), 1, 25));
  await started;
  try {await expect(topicProgressSummary(new Types.ObjectId(), 1, 25)).rejects.toMatchObject({statusCode: 429, code: 'PROGRESS_SUMMARY_BUSY'});}
  finally {release(); await Promise.all(pending);}
});
