import {it, expect, vi} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {ensureSentenceIndexes} from '../src/services/sentence-indexes.service';
vi.mock('../src/config/database', () => ({isDatabaseReady: () => true,
  getDatabaseInfo: () => ({connected: true, name: 'disposable-health'})}));
vi.mock('../src/services/sentence-indexes.service', () => ({ensureSentenceIndexes: vi.fn()}));
it('keeps liveness independent of readiness and prevents stale health caching', async () => {
  const app = await createApp();
  vi.mocked(ensureSentenceIndexes).mockRejectedValueOnce(new Error('required index unavailable'));
  await request(app).get('/health/ready').expect(503).expect('Cache-Control', 'no-store');
  await request(app).get('/health/live').expect(200).expect('Cache-Control', 'no-store');
  await request(app).get('/health/ready').expect(200).expect('Cache-Control', 'no-store');
});
