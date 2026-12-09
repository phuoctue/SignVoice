import {randomUUID} from 'node:crypto';
import {beforeAll, afterAll, afterEach, it, expect, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {AuthSession} from '../src/models/AuthSession.model';
import {GuestCleanupControl} from '../src/models/GuestCleanupControl.model';
import {SentenceProgress, SentenceExercise} from '../src/models/SentenceProgress.model';
import {createGuestAccount} from '../src/services/auth.service';
import {clearOwnedData, userTransaction} from '../src/services/user-data.service';
import {discardGuest} from '../src/services/guest-data.service';
import {runGuestCleanup} from '../src/services/guest-cleanup.service';
import {hashToken} from '../src/utils/jwt.util';

let app: Awaited<ReturnType<typeof createApp>>;
let otherId: Types.ObjectId;
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([SentenceProgress.init(), SentenceExercise.init()]);
  otherId = (await permanent()).id;
  await seed(otherId);
}, 90000);
afterEach(() => {vi.restoreAllMocks(); vi.unstubAllEnvs();});
afterAll(async () => {await disconnectDatabase();});
async function permanent() {
  const r = await request(app).post('/api/v1/auth/register').send({email: `${randomUUID()}@example.test`, password: 'Sentence2026!', displayName: 'Câu kiểm thử'}).expect(201);
  return {id: new Types.ObjectId(r.body.data.user.id), auth: `Bearer ${r.body.data.tokens.accessToken}`};
}
async function seed(userId: Types.ObjectId) {
  const unitId = new Types.ObjectId();
  await SentenceProgress.create([1, 2].map(contentVersion => ({userId, unitId, contentVersion, unlockedAt: new Date(), seen: true, stage: 'REVIEW', firstTryCorrect: 1, reviewStep: 3, nextReviewAt: new Date()})));
  await SentenceExercise.create({userId, unitId, contentVersion: 1, type: 'WATCH_AND_PICK_MEANING', options: [],
    expiresAt: new Date(Date.now() + 60000), purgeAt: new Date(Date.now() + 86400000)});
}
async function assertDeleted(userId: Types.ObjectId) {
  expect(await SentenceProgress.countDocuments({userId})).toBe(0);
  expect(await SentenceExercise.countDocuments({userId})).toBe(0);
  expect(await SentenceProgress.countDocuments({userId: otherId})).toBe(2);
  expect(await SentenceExercise.countDocuments({userId: otherId})).toBe(1);
}
async function guest() {
  const a = await createGuestAccount({});
  const id = new Types.ObjectId(a.user.id);
  await User.collection.updateOne({_id: id}, {$set: {guestGrantedAt: new Date(Date.now() - 8 * 86400000)}});
  const session = await AuthSession.findOne({tokenHash: hashToken(a.tokens.accessToken)});
  await seed(id);
  return {id, sessionId: session!._id};
}
it('resets sentence progress across all versions and receipts through DELETE users/data', async () => {
  const a = await permanent(); await seed(a.id);
  await request(app).delete('/api/v1/users/data').set('Authorization', a.auth).send({confirm: true}).expect(200);
  await assertDeleted(a.id); expect(await User.exists({_id: a.id})).not.toBeNull();
});
it('keeps sentence progress and receipts on administrator closure and removes them on administrator purge', async () => {
  const a = await permanent(); await seed(a.id);
  await request(app).delete('/api/v1/users/account').set('Authorization', a.auth).send({confirm: true, currentPassword: 'Sentence2026!'}).expect(410);
  const admin=await permanent();
  await User.updateOne({_id:admin.id},{$set:{role:'ADMIN'}});
  await request(app).patch(`/api/v1/admin/users/${a.id}`).set('Authorization',admin.auth).send({status:'DELETED'}).expect(200);
  expect((await User.findById(a.id))!.status).toBe('DELETED');
  expect(await SentenceProgress.countDocuments({userId:a.id})).toBe(2);
  expect(await SentenceExercise.countDocuments({userId:a.id})).toBe(1);
  await request(app).get('/api/v1/auth/me').set('Authorization',a.auth).expect(401);
  await request(app).delete(`/api/v1/admin/users/${a.id}`).set('Authorization',admin.auth).expect(200);
  await assertDeleted(a.id); expect(await User.exists({_id: a.id})).toBeNull();
});
it('rolls back all sentence deletion if receipt storage fails', async () => {
  const a = await permanent(); await seed(a.id);
  vi.spyOn(SentenceExercise.collection, 'deleteMany').mockRejectedValueOnce(new Error('sentence receipt deletion failed'));
  await expect(userTransaction(a.id, session => clearOwnedData(a.id, session))).rejects.toThrow('sentence receipt deletion failed');
  expect(await SentenceProgress.countDocuments({userId: a.id})).toBe(2);
  expect(await SentenceExercise.countDocuments({userId: a.id})).toBe(1);
});
it('clears sentence data during authenticated guest discard', async () => {
  const a = await guest();
  await discardGuest(a.id, a.sessionId, 0);
  await assertDeleted(a.id); expect(await User.exists({_id: a.id})).toBeNull();
});
it('clears sentence data through routine expired guest cleanup', async () => {
  const a = await guest();
  vi.stubEnv('GUEST_SYNTHETIC_REGISTRY_FILE', ''); delete process.env.GUEST_SYNTHETIC_REGISTRY_FILE;
  await GuestCleanupControl.create({_id: 'guest-cleanup', paused: false, reason: 'sentence test', changedAt: new Date(), changedBy: 'test', version: 1});
  const result = await runGuestCleanup({enabled: true});
  expect(result.deleted).toBe(1); expect(result.failed).toBe(0);
  await assertDeleted(a.id); expect(await User.exists({_id: a.id})).toBeNull();
});
