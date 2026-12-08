import {afterEach, expect, it, vi} from 'vitest';
import {env} from '../src/config/env';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {ensureLearningIndexes} from '../src/services/learning-indexes.service';

vi.mock('../src/config/env', () => ({env: {isProduction: true}}));
vi.mock('../src/models/ReviewQuiz.model', () => ({ReviewQuiz: {
  init: vi.fn(), collection: {indexes: vi.fn(), dropIndex: vi.fn()},
}}));
vi.mock('../src/models/SignCollection.model', () => ({
  SignCollection: {init: vi.fn()}, SignNote: {init: vi.fn()}, CollectionReport: {init: vi.fn()},
}));
vi.mock('../src/models/Learning.model', () => ({PersonalWord: {init: vi.fn()}}));
afterEach(() => vi.clearAllMocks());
it('production with a legacy unique draft index fails before dropping protection', async () => {
  env.isProduction = true;
  vi.mocked(ReviewQuiz.collection.indexes).mockResolvedValueOnce([{
    name: 'userId_1_topicId_1', unique: true, key: {userId: 1, topicId: 1}, partialFilterExpression: {status: 'DRAFT'},
  }]);
  await expect(ensureLearningIndexes()).rejects.toThrow('LEARNING_LEGACY_INDEX_REQUIRES_OWNER_MIGRATION');
  expect(ReviewQuiz.collection.dropIndex).not.toHaveBeenCalled();
});
it('production with no legacy index does not mutate indexes', async () => {
  vi.mocked(ReviewQuiz.collection.indexes).mockResolvedValueOnce([{name: '_id_', key: {_id: 1}}]);
  await expect(ensureLearningIndexes()).resolves.toBeUndefined();
  expect(ReviewQuiz.collection.dropIndex).not.toHaveBeenCalled();
});
