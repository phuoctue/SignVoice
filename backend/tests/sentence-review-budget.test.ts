import {afterAll, afterEach, beforeAll, expect, it, vi} from 'vitest';
import {Aggregate, PipelineStage, Types, mongo} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceProgress} from '../src/models/SentenceProgress.model';
import {sentenceReviewCount, sentenceReviewDue} from '../src/services/sentence-learning.service';

const userId = new Types.ObjectId();
beforeAll(async () => {
  await connectDatabase();
  await Promise.all([DictionaryEntry.init(), SentenceProgress.init()]);
  const topic = await Category.create({name: 'Query budget', slug: `budget-${Date.now()}`, status: 'ACTIVE'});
  const words = await DictionaryEntry.insertMany(Array.from({length: 2002}, (_, i) => ({word: `Word ${i}`,
    definition: 'Fixture', categoryId: topic._id, createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.org/word.mp4'})));
  const units = await SentenceUnit.create(Array.from({length: 9}, (_, i) => ({topicId: topic._id, order: i + 1,
    title: 'Fixture', vietnameseMeaning: `Meaning ${i}`, constituentEntryIds: words.slice(0, 2).map(w => w._id),
    type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'PUBLISHED', license: 'MIT', videoUrl: 'https://example.org/sentence.mp4'})));
  await SentenceProgress.create(units.map(u => ({userId, unitId: u._id, contentVersion: 1,
    unlockedAt: new Date(), firstTryCorrect: 1, stage: 'REVIEW'})));
}, 90000);
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectDatabase);
it('cancels a stalled sentence read and releases its slot with the same 503', async () => {
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(function(this: Aggregate<unknown[]>) {
    const signal = this.options.signal as AbortSignal | undefined;
    return new Promise((_, reject) => {
      if (!signal) return reject(new Error('No cancellation deadline'));
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
    });
  });
  await expect(sentenceReviewCount(userId)).rejects.toMatchObject({statusCode: 503, code: 'SENTENCE_REVIEW_TIMEOUT'});
  expect(await sentenceReviewCount(userId)).toBe(9);
});

it('examines constituent IDs rather than all published words for each due sentence', async () => {
  let pipeline: PipelineStage[] = [];
  const original = Aggregate.prototype.exec;
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(function(this: Aggregate<unknown[]>) {
    pipeline = this.pipeline();
    return original.call(this);
  });
  expect(await sentenceReviewCount(userId)).toBe(9);
  const plan = await SentenceProgress.collection.aggregate(pipeline).explain('executionStats');
  const lookup = plan.stages.find((s: Record<string, any>) => s.$lookup?.from === DictionaryEntry.collection.name);
  expect(lookup).toBeDefined();
  expect(lookup.totalDocsExamined).toBeLessThanOrEqual(18);
  expect(lookup.indexesUsed).toContain('_id_');
});

it.each([sentenceReviewCount, sentenceReviewDue])('bounds aggregate time and maps deadline exhaustion to 503 (%#)', async run => {
  let options: Record<string, unknown> = {};
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(function(this: Aggregate<unknown[]>) {
    options = this.options;
    return Promise.reject(new mongo.MongoServerError({code: 50, message: 'operation exceeded time limit'}));
  });
  await expect(run(userId)).rejects.toMatchObject({statusCode: 503, code: 'SENTENCE_REVIEW_TIMEOUT'});
  expect(options.maxTimeMS).toBeGreaterThan(0);
  expect(options.maxTimeMS).toBeLessThanOrEqual(1500);
  expect(await sentenceReviewCount(userId)).toBe(9);
});

it('shares one in-flight budget per user across count and due, then releases it', async () => {
  let release!: () => void, entered!: () => void;
  const gate = new Promise<void>(r => {release = r;});
  const started = new Promise<void>(r => {entered = r;});
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementationOnce(async () => {entered(); await gate; return [];});
  const first = sentenceReviewCount(userId);
  await started;
  // Observe settlement without hanging when the guard is missing.
  const overlap = await sentenceReviewDue(userId).then(() => null, e => e);
  release(); await first;
  expect(overlap).toMatchObject({statusCode: 429, code: 'SENTENCE_REVIEW_BUSY'});
  expect(await sentenceReviewCount(userId)).toBe(9);
});

it('rejects a fifth concurrent user before starting more database work', async () => {
  let release!: () => void, entered!: () => void, calls = 0;
  const gate = new Promise<void>(r => {release = r;});
  const started = new Promise<void>(r => {entered = r;});
  vi.spyOn(Aggregate.prototype, 'exec').mockImplementation(async () => {
    if (++calls <= 4) {if (calls === 4) entered(); await gate;}
    return [];
  });
  const pending = Array.from({length: 4}, () => sentenceReviewCount(new Types.ObjectId()));
  await started;
  const overlap = await sentenceReviewCount(new Types.ObjectId()).then(() => null, e => e);
  release(); await Promise.all(pending);
  expect(overlap).toMatchObject({statusCode: 429, code: 'SENTENCE_REVIEW_BUSY'});
});
