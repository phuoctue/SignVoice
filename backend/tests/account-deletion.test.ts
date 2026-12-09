import {randomUUID} from 'node:crypto';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User, UserSettings, AuthSession, Conversation, Favorite, SearchHistory, AuditLog } from '../src/models';

let app: Awaited<ReturnType<typeof createApp>>;
const users: string[] = [];
beforeAll(async () => {
  await connectDatabase();
  await User.init();
  app = await createApp();
});
afterAll(async () => {
  vi.restoreAllMocks();
  await User.deleteMany({ _id: { $in: users } });
  for (const model of [UserSettings, AuthSession, Conversation, Favorite, SearchHistory, AuditLog]) {
    await model.collection.deleteMany({ userId: { $in: users.map(id => new User({ _id: id })._id) } });
  }
  await disconnectDatabase();
});
async function permanent() {
  const r = await request(app).post('/api/v1/auth/register').send({email: randomUUID() + '@example.test', password: 'Delete2026!', displayName: 'Permanent'}).expect(201);
  users.push(r.body.data.user.id);
  return r.body.data;
}
describe('Account deletion', () => {
  it('requires authentication', async () => {
    await request(app).delete('/api/v1/users/account').expect(401);
  });
  it('retires self-close without changing either account, data or current sessions', async () => {
    const a = await permanent(), b = await permanent();
    const userId = new User({ _id: a.user.id })._id;
    await Conversation.create({ userId, messages: [{ role: 'USER', content: 'private text' }] });
    await request(app).delete('/api/v1/users/account')
      .set('Authorization', `Bearer ${a.tokens.accessToken}`).send({ confirm: true, currentPassword: 'Delete2026!' }).expect(410);
    expect((await User.findById(a.user.id))!.status).toBe('ACTIVE');
    expect(await User.exists({ _id: b.user.id })).not.toBeNull();
    expect(await Conversation.countDocuments({ userId })).toBe(1);
    expect(await AuthSession.collection.countDocuments({ userId })).toBeGreaterThan(0);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${a.tokens.accessToken}`).expect(200);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${b.tokens.accessToken}`).expect(200);
  });
  it('keeps administrator close/reopen, retained data and session revocation working', async () => {
    const a = await permanent(), admin = await permanent();
    const userId = new User({_id: a.user.id})._id;
    await Conversation.create({userId, messages: [{role: 'USER', content: 'retained text'}]});
    await User.updateOne({_id: admin.user.id}, {$set: {role: 'ADMIN'}});
    const authorization = `Bearer ${admin.tokens.accessToken}`;
    await request(app).patch(`/api/v1/admin/users/${userId}`).set('Authorization', authorization).send({status: 'DELETED'}).expect(200);
    expect((await User.findById(userId))!.status).toBe('DELETED');
    expect(await Conversation.countDocuments({userId})).toBe(1);
    expect(await AuthSession.countDocuments({userId, status: 'ACTIVE'})).toBe(0);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${a.tokens.accessToken}`).expect(401);
    await request(app).patch(`/api/v1/admin/users/${userId}`).set('Authorization', authorization).send({status: 'ACTIVE'}).expect(200);
    const fresh = await request(app).post('/api/v1/auth/login').send({email: a.user.email, password: 'Delete2026!'}).expect(200);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${fresh.body.data.tokens.accessToken}`).expect(200);
    expect(await Conversation.countDocuments({userId})).toBe(1);
  });
});
