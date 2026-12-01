import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {guestGrantBody} from './guest-fixture';
let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {await connectDatabase(); app = await createApp();});
afterAll(disconnectDatabase);
it('limits quizzes by owner with a Vietnamese JSON error, without locking another learner on the same IP', async () => {
  const tokens = [];
  for (let i = 0; i < 2; i++) {
    const response = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
    tokens.push(`Bearer ${response.body.data.tokens.accessToken}`);
  }
  const quiz = (token: string) => request(app).post('/api/v1/learning/topics/000000000000000000000001/quiz').set('Authorization', token).send({format: 'CAMERA'});
  for (let i = 0; i < 15; i++) await quiz(tokens[0]).expect(404);
  const limited = await quiz(tokens[0]).expect(429);
  expect(limited.body).toMatchObject({success: false, error: {code: 'TOO_MANY_REQUESTS'}});
  expect(limited.body.error.message).toContain('Vui lòng');
  await quiz(tokens[1]).expect(404);
}, 60000);
