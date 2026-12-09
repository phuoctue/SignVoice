import {afterAll, beforeAll, expect, it} from 'vitest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {learningHistory} from '../src/services/learning-history.service';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);
it('measures a 10k-event history with bounded response sizes', async () => {
  await LearningEvent.init();
  const userId = new Types.ObjectId(), topicId = new Types.ObjectId(), entryId = new Types.ObjectId();
  await LearningEvent.collection.insertMany(Array.from({length: 10000}, (_, i) => ({userId, topicId, entryId,
    kind: 'SELF_RATED', word: `Word ${i}`, topicName: 'Benchmark', createdAt: new Date(1700000000000 + i * 1000)})));
  const durations: number[] = [];
  for (let i = 0; i < 21; i++) {
    const start = performance.now();
    const result = await learningHistory(userId, 1, '', undefined, 20);
    const elapsed = performance.now() - start;
    if (i) durations.push(elapsed);
    expect(result.items).toHaveLength(20);
    expect(result.pagination.total).toBe(10000);
  }
  durations.sort((a, b) => a - b);
  const plan = await LearningEvent.collection.find({userId}).sort({createdAt: -1, _id: -1}).limit(21).explain('executionStats');
  expect(plan.executionStats.totalDocsExamined).toBeLessThanOrEqual(21);
  console.log('PERF1_HISTORY_10K ' + JSON.stringify({samples: durations.length, medianMs: durations[10], p95Ms: durations[18],
    itemBranchDocsExamined: plan.executionStats.totalDocsExamined, itemBranchKeysExamined: plan.executionStats.totalKeysExamined}));
}, 60000);
