import {legacyGuestResponse} from './guest-fixture';
import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {await connectDatabase(); app = await createApp();});
afterAll(disconnectDatabase);
it('limits quizzes by owner with a Vietnamese JSON error, without locking another learner on the same IP', async () => {
  const tokens = [];
  for (let i = 0; i < 2; i++) {
    const response = await legacyGuestResponse();
    tokens.push(`Bearer ${response.body.data.tokens.accessToken}`);
  }
  const quiz = (token: string) => request(app).post('/api/v1/learning/topics/000000000000000000000001/quiz').set('Authorization', token).send({format: 'CAMERA'});
  for (let i = 0; i < 15; i++) await quiz(tokens[0]).expect(404);
  const limited = await quiz(tokens[0]).expect(429);
  expect(limited.body).toMatchObject({success: false, error: {code: 'TOO_MANY_REQUESTS'}});
  expect(limited.body.error.message).toContain('Vui lòng');
  await quiz(tokens[1]).expect(404);
}, 60000);

it.each([{path: 'queue', limit: 60}, {path: 'start', limit: 15}])('limits review $path by owner with Retry-After', async ({path, limit}) => {
  const tokens = [];
  for (let i = 0; i < 2; i++) {
    const response = await legacyGuestResponse();
    tokens.push(`Bearer ${response.body.data.tokens.accessToken}`);
  }
  // Invalid input still consumes the budget, without doing queue/transaction work.
  const call = (token: string) => path === 'queue'
    ? request(app).get('/api/v1/learning/review/queue?invalid=1').set('Authorization', token)
    : request(app).post('/api/v1/learning/review/start').set('Authorization', token).send({format: 'CAMERA'});
  for (let i = 0; i < limit; i++) await call(tokens[0]).expect(400);
  const limited = await call(tokens[0]).expect(429);
  expect(limited.type).toMatch(/json/);
  expect(limited.body).toMatchObject({success: false, error: {code: 'TOO_MANY_REQUESTS'}});
  expect(limited.body.error.message).toContain('Vui lòng');
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  await call(tokens[1]).expect(400);
  const otherPath = path === 'queue'
    ? request(app).post('/api/v1/learning/review/start').set('Authorization', tokens[0]).send({})
    : request(app).get('/api/v1/learning/review/queue?invalid=1').set('Authorization', tokens[0]);
  await otherPath.expect(400);
}, 60000);
