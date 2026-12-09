import {beforeAll, afterAll, expect, it} from 'vitest';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {registerUser} from '../src/services/auth.service';
import {authorizeAiTicket} from '../src/services/guest-trial.service';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';

let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {await connectDatabase(); app = await createApp();});
afterAll(disconnectDatabase);

it.each([
  ['post', '/api/v1/auth/guest'],
  ['get', '/api/v1/guest-trial/status'],
  ['post', '/api/v1/guest-trial/start'],
  ['post', '/api/v1/guest-data/discard'],
] as const)('removes %s %s', async (method, path) => {
  const response = await request(app)[method](path).send({});
  expect(response.status).toBe(404);
});

it.each(['/api/v1/ai/stream-ticket', '/api/v1/guest-trial/ai-ticket'])('issues registered-account AI tickets at %s', async path => {
  const account = await registerUser({email: `stream-removal-${path.includes('guest-trial')}@example.test`, password: 'Fixture2026!', displayName: 'Stream'});
  await request(app).post(path).send({}).expect(401);
  const response = await request(app).post(path)
    .set('Authorization', `Bearer ${account.tokens.accessToken}`).send({}).expect(200);
  expect(await authorizeAiTicket(response.body.data.ticket)).toEqual({expiresAt: undefined});
});

it('keeps generic account/data deletion closed to a legacy guest', async () => {
  const account = (await legacyGuestResponse()).body.data;
  for (const path of ['/api/v1/users/data', '/api/v1/users/account']) {
    await request(app).delete(path).set('Authorization', `Bearer ${account.tokens.accessToken}`)
      .send({confirm: true}).expect(403);
    expect(await User.exists({_id: account.user.id})).not.toBeNull();
  }
});
