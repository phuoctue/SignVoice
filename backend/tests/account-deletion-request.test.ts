import {legacyGuestResponse} from './guest-fixture';
import {beforeAll, afterAll, describe, it, expect, vi} from 'vitest';
import mongoose, {Types} from 'mongoose';
import request from 'supertest';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User, AuthSession, DictionaryEntry, Category, Favorite, RewardVoucher, AuditLog} from '../src/models';
import * as avatarMedia from '../src/services/avatar-media.service';
import {AccountDeletionRequest, AccountDeletionTombstone} from '../src/models/AccountDeletion.model';
import {deletionOwnedCollections, sweepAccountDeletions} from '../src/services/account-deletion-request.service';
import {administratorTransaction} from '../src/services/administrator-transaction.service';

let app: Awaited<ReturnType<typeof createApp>>;
const password = 'Deletion2026!';
let sequence = 0;
beforeAll(async () => {await connectDatabase(); app = await createApp(); await Promise.all([AccountDeletionRequest.init(), AccountDeletionTombstone.init()]);});
afterAll(disconnectDatabase);
async function account() {
  const result = await request(app).post('/api/v1/auth/register').send({
    email: `purge-${Date.now()}-${sequence++}@example.com`, password, displayName: 'Deletion test',
  }).expect(201);
  return {data: result.body.data, auth: `Bearer ${result.body.data.tokens.accessToken}`};
}
describe('permanent account deletion', () => {
  it('rolls back administrator writes when the purge deadline expires before commit', async () => {
    const collection = mongoose.connection.db!.collection('purge_deadline_fixture');
    const id = new Types.ObjectId();
    await expect(administratorTransaction(async session => {
      await collection.insertOne({_id: id}, {session});
      await new Promise(resolve => setTimeout(resolve, 1100));
    }, {deadline: Date.now() + 1000, maxCommitTimeMS: 1000})).rejects.toThrow();
    expect(await collection.findOne({_id: id})).toBeNull();
  });
  it('requires password proof, schedules seven days, is idempotent and cancels the write lock', async () => {
    const {auth} = await account();
    const path = '/api/v1/users/me/deletion-request';
    await request(app).get(path).expect(401);
    const denied = await request(app).post(path).set('Authorization', auth).send({currentPassword: 'incorrect'}).expect(401);
    expect(denied.body.error.code).toBe('REAUTH_REQUIRED');
    const first = await request(app).post(path).set('Authorization', auth).send({currentPassword: password}).expect(200);
    expect(first.body.data.status).toBe('PENDING');
    expect(+new Date(first.body.data.scheduledPurgeAt) - +new Date(first.body.data.requestedAt)).toBe(7 * 86400000);
    const repeated = await request(app).post(path).set('Authorization', auth).send({currentPassword: password}).expect(200);
    expect(repeated.body.data.requestedAt).toBe(first.body.data.requestedAt);
    await request(app).patch('/api/v1/users/settings').set('Authorization', auth).send({theme: 'DARK'}).expect(423);
    await request(app).get(path).set('Authorization', auth).expect(200);
    const cancelled = await request(app).delete(path).set('Authorization', auth).expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
    await request(app).patch('/api/v1/users/settings').set('Authorization', auth).send({theme: 'DARK'}).expect(200);
  });
  it('uses the current OAuth session login time, never its recent usage or another login', async () => {
    const {auth, data} = await account();
    await User.updateOne({_id: data.user.id}, {$set: {accountType: 'GOOGLE', googleProvider: {providerId: data.user.id}}, $unset: {passwordHash: 1}});
    const path = '/api/v1/users/me/deletion-request';
    for (const authenticatedAt of [new Date(Date.now() - 600001), null, new Date(Date.now() + 60000)]) {
      await AuthSession.updateMany({userId: data.user.id}, authenticatedAt ? {$set: {authenticatedAt}} : {$unset: {authenticatedAt: 1}});
      const result = await request(app).post(path).set('Authorization', auth).send({}).expect(401);
      expect(result.body.error.code).toBe('REAUTH_REQUIRED');
    }
    await AuthSession.updateMany({userId: data.user.id}, {$set: {authenticatedAt: new Date()}});
    await request(app).post(path).set('Authorization', auth).send({}).expect(200);
    await request(app).delete(path).set('Authorization', auth).expect(200);
  });
  it('denies guests and cannot target another account through body or query values', async () => {
    const owner = await account(), other = await account();
    const path = '/api/v1/users/me/deletion-request';
    const guest = await legacyGuestResponse();
    await request(app).post(path).set('Authorization', `Bearer ${guest.body.data.tokens.accessToken}`).send({}).expect(403);
    await request(app).post(path).set('Authorization', other.auth).send({userId: owner.data.user.id, currentPassword: password}).expect(400);
    const scheduled = await Promise.all([1, 2].map(() => request(app).post(path).set('Authorization', owner.auth).send({currentPassword: password}).expect(200)));
    expect(scheduled[0].body.data.requestedAt).toBe(scheduled[1].body.data.requestedAt);
    await request(app).delete(`${path}?userId=${owner.data.user.id}`).set('Authorization', other.auth).send({userId: owner.data.user.id}).expect(200);
    expect((await AccountDeletionRequest.findOne({userId: owner.data.user.id}))!.status).toBe('PENDING');
    expect((await request(app).get(`${path}?userId=${owner.data.user.id}`).set('Authorization', other.auth)).body.data.status).toBe('NONE');
    await request(app).delete(path).set('Authorization', owner.auth).expect(200);
  });
  it('revokes other session chains but permits current refresh and a new login with cancellation', async () => {
    const {auth, data} = await account();
    const login = () => request(app).post('/api/v1/auth/login').send({email: data.user.email, password}).expect(200);
    const other = await login();
    await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', auth).send({currentPassword: password}).expect(200);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${other.body.data.tokens.accessToken}`).expect(401);
    await request(app).post('/api/v1/auth/refresh').send({refreshToken: other.body.data.tokens.refreshToken}).expect(401);
    await request(app).post('/api/v1/auth/refresh').send({refreshToken: data.tokens.refreshToken}).expect(200);
    const fresh = await login();
    const freshAuth = `Bearer ${fresh.body.data.tokens.accessToken}`;
    await request(app).get('/api/v1/users/me/deletion-request').set('Authorization', freshAuth).expect(200);
    await request(app).post('/api/v1/conversations').set('Authorization', freshAuth).send({content: 'blocked'}).expect(423);
    await request(app).delete('/api/v1/users/me/deletion-request').set('Authorization', freshAuth).expect(200);
  });
  it('fails closed when a required index is absent without changing the account', async () => {
    const {auth, data} = await account();
    await AccountDeletionRequest.collection.dropIndex('account_deletion_user_unique');
    try {
      const result = await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', auth).send({currentPassword: password}).expect(503);
      expect(result.body.error.code).toBe('ACCOUNT_DELETION_INDEXES_REQUIRED');
      expect((await User.findById(data.user.id))!.deletionPendingAt).toBeUndefined();
    } finally {await AccountDeletionRequest.createIndexes();}
  });
  it('sweeps only due owners, deletes all private collections and backups, detaches public content and keeps an anonymous tombstone', async () => {
    const {auth, data} = await account(), other = await account();
    const userId = new Types.ObjectId(data.user.id), otherId = new Types.ObjectId(other.data.user.id);
    const category = await Category.create({name: 'Purge public category', slug: `purge-${sequence++}`});
    const entry = await DictionaryEntry.create({word: 'Keep public', definition: 'Published content', videoUrl: 'https://example.test/sign.mp4', categoryId: category._id, createdBy: userId, status: 'PUBLISHED'});
    await Favorite.create([{userId, entryId: entry._id}, {userId: otherId, entryId: entry._id}]);
    await DictionaryEntry.updateOne({_id: entry._id}, {$set: {favoriteCount: 2}});
    const voucher = await RewardVoucher.create({definitionId: new Types.ObjectId(), code: 'spent-code', codeHash: 'spent-hash', allocatedTo: userId});
    await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', auth).send({currentPassword: password}).expect(200);
    const names = deletionOwnedCollections();
    expect(names).toEqual(expect.arrayContaining(['auth_sessions', 'session_chains', 'user_settings', 'favorites',
      'conversations', 'search_history', 'learning_enrollments', 'learning_word_progress', 'learning_personal_words',
      'learning_review_quizzes', 'learning_events', 'learning_practice_sessions', 'sentence_progress', 'sentence_exercises',
      'notification_devices', 'user_notifications', 'learning_sign_collections', 'learning_sign_notes',
      'scoringreports', 'reward_grants', 'reward_evaluations', 'learning_admin_backups', 'class_memberships', 'class_invitations', 'assignment_progress']));
    // Raw records exercise every ownership boundary without needing unrelated feature fixtures.
    const inserted: Record<string, Types.ObjectId> = {};
    for (const name of names) {
      if (['auth_sessions', 'session_chains', 'user_settings', 'reward_evaluations'].includes(name)) continue;
      const collection = mongoose.connection.db!.collection(name);
      await collection.insertOne({userId, fixture: 'purge-owner', token: `owner-${userId}-${name}`});
      inserted[name] = (await collection.insertOne({userId: otherId, fixture: 'other-owner', token: `other-${otherId}-${name}`})).insertedId;
    }
    expect((await sweepAccountDeletions()).purged).toBe(0);
    await AccountDeletionRequest.updateOne({userId}, {$set: {scheduledPurgeAt: new Date(0)}});
    const result = await sweepAccountDeletions();
    expect(result.purged).toBe(1);
    for (const name of names) {
      const collection = mongoose.connection.db!.collection(name);
      expect(await collection.countDocuments({userId}), name).toBe(0);
      if (inserted[name]) expect(await collection.findOne({_id: inserted[name]}), name).not.toBeNull();
    }
    expect(await User.findById(userId)).toBeNull();
    expect(await User.findById(otherId)).not.toBeNull();
    expect((await DictionaryEntry.findById(entry._id))!.createdBy).toBeNull();
    const publicEntry = (await DictionaryEntry.findById(entry._id))!;
    expect(publicEntry.favoriteCount).toBe(1);
    publicEntry.definition = 'Still editable after author purge';
    await publicEntry.save();
    expect(String((await RewardVoucher.findById(voucher._id))!.allocatedTo)).toBe('000000000000000000000000');
    const tombstone = await AccountDeletionTombstone.findOne({}).lean();
    expect(tombstone!.hashedUserId).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(tombstone)).not.toContain(String(userId));
    expect(await AccountDeletionRequest.exists({userId})).toBeNull();
    expect((await sweepAccountDeletions()).purged).toBe(0);
  });
  it('rolls back a failed purge and retries PURGE_FAILED safely', async () => {
    const {auth, data} = await account();
    await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', auth).send({currentPassword: password}).expect(200);
    await AccountDeletionRequest.updateOne({userId: data.user.id}, {$set: {scheduledPurgeAt: new Date(0)}});
    const failure = vi.spyOn(AccountDeletionTombstone, 'create').mockRejectedValueOnce(new Error('isolated persistence failure'));
    try {expect((await sweepAccountDeletions()).failed).toBe(1);} finally {failure.mockRestore();}
    expect(await User.findById(data.user.id)).not.toBeNull();
    expect((await AccountDeletionRequest.findOne({userId: data.user.id}))!.status).toBe('PURGE_FAILED');
    expect((await sweepAccountDeletions()).purged).toBe(1);
    expect(await User.findById(data.user.id)).toBeNull();
  });
  it('denies non-admin sweep/list, protects the last admin and rejects the legacy destructive action', async () => {
    const {auth, data} = await account();
    await request(app).post('/api/v1/admin/account-deletions/sweep').set('Authorization', auth).send({}).expect(403);
    await request(app).get('/api/v1/admin/account-deletions').set('Authorization', auth).expect(403);
    const legacy = await request(app).delete('/api/v1/users/account').set('Authorization', auth).send({confirm: true, currentPassword: password}).expect(410);
    expect(legacy.body.error.code).toBe('USE_DELETION_REQUEST');
    await User.updateOne({_id: data.user.id}, {$set: {role: 'ADMIN'}});
    const denied = await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', auth).send({currentPassword: password}).expect(409);
    expect(denied.body.error.code).toBe('LAST_ADMIN_REQUIRED');
    await request(app).get('/api/v1/admin/account-deletions?status=PENDING').set('Authorization', auth).expect(200);
    await request(app).post('/api/v1/admin/account-deletions/sweep').set('Authorization', auth).send({}).expect(200);
  });
  it('does not let twenty repeatedly failing requests starve a later due account', async () => {
    const target = await account(), targetId = new Types.ObjectId(target.data.user.id);
    await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', target.auth).send({currentPassword: password}).expect(200);
    await AccountDeletionRequest.updateOne({userId: targetId}, {$set: {scheduledPurgeAt: new Date(1000)}});
    const failedIds = Array.from({length: 20}, () => new Types.ObjectId());
    await User.create(failedIds.map(_id => ({_id, email: `${_id}@batch.invalid`, displayName: 'Purge batch fixture',
      accountType: 'LOCAL', passwordHash: 'unused-by-sweep', deletionPendingAt: new Date(0)})));
    await AccountDeletionRequest.create(failedIds.map(userId => ({userId, requestedAt: new Date(0), scheduledPurgeAt: new Date(0),
      status: 'PURGE_FAILED', lastAttemptAt: new Date(Date.now() - 60000)})));
    const remove = avatarMedia.removeOwnedAvatars;
    const failure = vi.spyOn(avatarMedia, 'removeOwnedAvatars').mockImplementation(async id => {
      if (failedIds.some(userId => String(userId) === id)) throw new Error('isolated unavailable media');
      await remove(id);
    });
    try {
      const result = await sweepAccountDeletions();
      expect(result.purged).toBe(1);
      expect(result.considered).toBeLessThanOrEqual(20);
      expect(await User.findById(targetId)).toBeNull();
      expect(await User.countDocuments({_id: {$in: failedIds}})).toBe(20);
    } finally {
      failure.mockRestore();
      await AccountDeletionRequest.deleteMany({userId: {$in: [...failedIds, targetId]}});
      await User.deleteMany({_id: {$in: failedIds}});
      await AuditLog.deleteMany({userId: {$in: failedIds}});
      await User.updateOne({_id: targetId}, {$unset: {deletionPendingAt: 1}});
    }
  }, 90000);
  it('finishes owned-data cleanup and removes a due request after an administrator already removed the user', async () => {
    const target = await account(), userId = new Types.ObjectId(target.data.user.id);
    await request(app).post('/api/v1/users/me/deletion-request').set('Authorization', target.auth).send({currentPassword: password}).expect(200);
    await AccountDeletionRequest.updateOne({userId}, {$set: {scheduledPurgeAt: new Date(0)}});
    const backups = mongoose.connection.db!.collection('learning_admin_backups');
    await backups.insertOne({userId, snapshots: {private: 'must not restore'}});
    await User.deleteOne({_id: userId});
    const tombstones = await AccountDeletionTombstone.countDocuments();
    const result = await sweepAccountDeletions();
    expect(result.purged).toBe(1);
    expect(await backups.countDocuments({userId})).toBe(0);
    expect(await AuthSession.countDocuments({userId})).toBe(0);
    expect(await AccountDeletionRequest.exists({userId})).toBeNull();
    expect(await AccountDeletionTombstone.countDocuments()).toBe(tombstones + 1);
  });
});
