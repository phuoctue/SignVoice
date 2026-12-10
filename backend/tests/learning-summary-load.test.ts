import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import mongoose, {Aggregate, Query, Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {WordProgress, TopicEnrollment} from '../src/models/Learning.model';
import {topicProgressSummary} from '../src/services/learning.service';

const userId = new Types.ObjectId(), parentId = new Types.ObjectId();
const children = Array.from({length: 200}, () => new Types.ObjectId());
let entryIds: Types.ObjectId[];
function usedIndex(value: unknown): {indexName: string; keyPattern: Record<string, number>} | undefined {
  if (!value || typeof value !== 'object') return;
  const node = value as Record<string, unknown>;
  if (typeof node.indexName === 'string' && node.keyPattern && typeof node.keyPattern === 'object') {
    return {indexName: node.indexName, keyPattern: node.keyPattern as Record<string, number>};
  }
  for (const child of Object.values(node)) {const found = usedIndex(child); if (found) return found;}
}
beforeAll(async () => {
  await connectDatabase();
  await Promise.all([Category.init(), DictionaryEntry.init(), WordProgress.init(), TopicEnrollment.init()]);
  await Category.collection.insertMany([{_id: parentId, name: 'Tổng hợp', slug: `load-${parentId}`, status: 'ACTIVE', sortOrder: 0},
    ...children.map((_id, i) => ({_id, parentId, name: `Chủ đề ${i}`, slug: `load-${parentId}-${i}`, status: 'ACTIVE', sortOrder: i}))]);
  const entries = children.flatMap(categoryId => Array.from({length: 100}, (_, j) => ({_id: new Types.ObjectId(), categoryId,
    status: 'PUBLISHED', word: `Từ ${j}`, definition: 'Kiểm thử', createdBy: userId, videoUrl: 'https://example.test/a.mp4'})));
  await DictionaryEntry.collection.insertMany(entries);
  entryIds = entries.map(entry => entry._id);
  await WordProgress.collection.insertMany(entries.map((entry, i) => ({userId, entryId: entry._id, topicId: entry.categoryId,
    stage: i % 4 === 0 ? 'LEARNING' : i % 4 === 3 ? 'REVIEW' : 'REMEMBERED',
    nextReviewAt: i % 4 === 2 ? new Date(0) : new Date(Date.now() + 86400000)})));
  await TopicEnrollment.collection.insertMany(children.map(topicId => ({userId, topicId})));
}, 90000);
afterAll(async () => {await disconnectDatabase();});
it('F7 reads all 200 children / 20000 words through bounded batch queries', async () => {
  // Benchmark query work under contention; learning-summary-budget.test.ts covers the real deadline.
  const now = performance.now.bind(performance), originalTimeout = AbortSignal.timeout.bind(AbortSignal);
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now() / 20);
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => originalTimeout(ms * 20));
  const originalQuery = Query.prototype.exec, originalAggregate = Aggregate.prototype.exec;
  const queries = vi.spyOn(Query.prototype, 'exec').mockImplementation(function(this: Query<unknown, unknown>) {
    if (typeof this.getOptions().maxTimeMS === 'number') this.maxTimeMS(this.getOptions().maxTimeMS! * 20);
    return originalQuery.call(this);
  } as typeof Query.prototype.exec);
  const aggregates = vi.spyOn(Aggregate.prototype, 'exec').mockImplementation(function(this: Aggregate<unknown[]>) {
    if (typeof this.options.maxTimeMS === 'number') this.option({maxTimeMS: this.options.maxTimeMS * 20});
    return originalAggregate.call(this);
  });
  try {
  for (const requested of [200, 25, 200]) {
  const started = now(), queryCount = queries.mock.calls.length, aggregateCount = aggregates.mock.calls.length;
  let page = 1, pages = 1, actualPageSize = 0;
  const all: Awaited<ReturnType<typeof topicProgressSummary>>['items'] = [];
  do {
    const result = await topicProgressSummary(userId, page, requested, parentId);
    all.push(...result.items); pages = result.pagination.pages; actualPageSize = result.pagination.pageSize; page++;
  } while (page <= pages);
  const milliseconds = now() - started;
  const measurement = {children: 200, words: 20000, progress: 20000, requestedPageSize: requested, actualPageSize, pages, returned: all.length, milliseconds};
  console.log('SUMMARY_BENCH', JSON.stringify(measurement));
  expect(all).toHaveLength(200);
  expect(new Set(all.map(row => String(row.topic._id))).size).toBe(200);
  for (const row of all) expect(row.summary).toEqual({total: 100, unseen: 0, learning: 25, remembered: 25, review: 50});
  expect(actualPageSize).toBe(Math.min(requested, 50));
  expect(pages).toBe(Math.ceil(200 / actualPageSize));
  expect(queries.mock.calls.length - queryCount).toBe(3 * pages);
  expect(aggregates.mock.calls.length - aggregateCount).toBe(2 * pages);
  }
  } finally {clock.mockRestore(); timeout.mockRestore(); queries.mockRestore(); aggregates.mockRestore();}
}, 120000);
it('F7 reads a bounded page of progress without repeated cursor round trips', async () => {
  const db = mongoose.connection.db!;
  await db.command({profile: 2});
  try {
    const result = await topicProgressSummary(userId, 1, 50, parentId);
    expect(result.items).toHaveLength(50);
    expect(result.items.every(row => row.summary.total === 100 && row.summary.review === 50)).toBe(true);
    const reads = await db.collection('system.profile').find({
      ns: `${db.databaseName}.${WordProgress.collection.name}`, op: 'getmore',
    }).project({op: 1}).toArray();
    const commands = reads.map(row => row.op);
    console.log('SUMMARY_WIRE', JSON.stringify(commands));
    expect(commands).toEqual([]);
  } finally {
    await db.command({profile: 0});
  }
}, 10000);
it('F7 retains indexed batch access and isolates summaries from other users', async () => {
  const other = await topicProgressSummary(new Types.ObjectId(), 1, 200, parentId);
  expect(other.items).toHaveLength(50);
  expect(other.items.every(row => !row.enrolled && row.summary.unseen === 100 && row.summary.remembered === 0)).toBe(true);
  const dictionary = await DictionaryEntry.aggregate([
    {$match: {categoryId: {$in: children.slice(0, 50)}, status: 'PUBLISHED'}},
    {$limit: 20001}, {$group: {_id: '$categoryId', entryIds: {$push: '$_id'}}},
  ]).explain('executionStats');
  const progress = await WordProgress.find({userId, entryId: {$in: entryIds.slice(0, 5000)}}).select('entryId stage nextReviewAt -_id').explain('executionStats');
  const cursor = dictionary.stages?.find((stage: Record<string, unknown>) => stage.$cursor)?.$cursor ?? dictionary;
  const dictionaryIndex = usedIndex(cursor.queryPlanner.winningPlan), progressIndex = usedIndex(progress.queryPlanner.winningPlan);
  expect(dictionaryIndex?.keyPattern).toMatchObject({categoryId: 1, status: 1});
  expect(progressIndex?.keyPattern).toMatchObject({userId: 1, entryId: 1});
  const stats = (execution: Record<string, number>) => ({keys: execution.totalKeysExamined, documents: execution.totalDocsExamined, milliseconds: execution.executionTimeMillis});
  console.log('SUMMARY_INDEXES', JSON.stringify({dictionary: {...dictionaryIndex, ...stats(cursor.executionStats)}, progress: {...progressIndex, ...stats(progress.executionStats)}}));
}, 10000);
