import {beforeAll, afterAll, afterEach, it, expect, vi} from 'vitest';
import request from 'supertest';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {AccountDeletionRequest, AccountDeletionTombstone} from '../src/models/AccountDeletion.model';
import {sweepAccountDeletions} from '../src/services/account-deletion-request.service';
import {authClock} from '../src/services/auth-clock';

let app: Awaited<ReturnType<typeof createApp>>;
const form = {displayName: 'Nguyễn An', organisation: 'Hoa Mai', role: 'TEACHER', message: 'Lời nhắn riêng tư', isDeaf: true};
async function account() {
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false}});
  return {id: actor.user.id, auth: `Bearer ${actor.tokens.accessToken}`};
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([AccountDeletionRequest.init(), AccountDeletionTombstone.init()]);
});
afterAll(disconnectDatabase);
afterEach(() => vi.restoreAllMocks());

it.each(['REJECTED', 'REVOKED'])('blocks %s resubmission before the cooldown and allows it exactly at 24 hours', async status => {
  const actor = await account(), reviewedAt = new Date('2026-12-10T00:00:00Z');
  const row = await TeacherApplication.create({...form, userId: actor.id, status, reviewedAt, version: 2});
  const clock = vi.spyOn(authClock, 'now').mockReturnValue(new Date(+reviewedAt + 86400000 - 1));
  const denied = await request(app).post('/api/v1/teachers/apply').set('Authorization', actor.auth).send(form).expect(409);
  expect(denied.body.error.code).toBe('TEACHER_REAPPLY_COOLDOWN');
  expect(denied.body.error.message).toContain('Vui lòng chờ');
  expect((await TeacherApplication.findById(row.id))!.version).toBe(2);
  expect(await AuditLog.countDocuments({resourceType: 'TeacherApplication', resourceId: row._id})).toBe(0);
  clock.mockReturnValue(new Date(+reviewedAt + 86400000));
  const allowed = await request(app).post('/api/v1/teachers/apply').set('Authorization', actor.auth).send(form).expect(200);
  expect(allowed.body.data).toMatchObject({status: 'PENDING', version: 3, reviewedAt: null});
  expect(await AuditLog.countDocuments({resourceType: 'TeacherApplication', resourceId: row._id, action: 'TEACHER_APPLY'})).toBe(1);
});
it('uses the last update as the cooldown origin for a rejected legacy application with no review date', async () => {
  const actor = await account();
  const row = await TeacherApplication.create({...form, userId: actor.id, status: 'REJECTED'});
  vi.spyOn(authClock, 'now').mockReturnValue(new Date(+row.updatedAt + 1000));
  await request(app).post('/api/v1/teachers/apply').set('Authorization', actor.auth).send(form).expect(409);
  expect((await TeacherApplication.findById(row.id))!.status).toBe('REJECTED');
});
it('exports only the owned application with its private fields and omits owner/reviewer identity', async () => {
  const owner = await account(), other = await account();
  await TeacherApplication.create([{...form, userId: owner.id, status: 'APPROVED', reviewedBy: other.id},
    {...form, userId: other.id, message: 'FOREIGN_TEACHER_PRIVATE'}]);
  const result = await request(app).get('/api/v1/users/data/export').set('Authorization', owner.auth).expect(200);
  expect(result.body.data.teacherApplications).toHaveLength(1);
  expect(result.body.data.teacherApplications[0]).toMatchObject({displayName: form.displayName, message: form.message, isDeaf: true, status: 'APPROVED'});
  expect(result.body.data.teacherApplications[0]).not.toHaveProperty('userId');
  expect(result.body.data.teacherApplications[0]).not.toHaveProperty('reviewedBy');
  expect(result.text).not.toContain('FOREIGN_TEACHER_PRIVATE');
});
it('purges application-target audits written by another admin, preserves foreign data and detaches a deleted reviewer', async () => {
  const owner = await account(), other = await account(), now = new Date();
  const [owned, foreign] = await TeacherApplication.create([
    {...form, userId: owner.id, status: 'APPROVED', reviewedBy: other.id},
    {...form, userId: other.id, status: 'APPROVED', reviewedBy: owner.id},
  ]);
  const [targetAudit, foreignAudit] = await AuditLog.create([
    {userId: other.id, action: 'TEACHER_APPROVE', resourceType: 'TeacherApplication', resourceId: owned._id},
    {userId: other.id, action: 'TEACHER_APPLY', resourceType: 'TeacherApplication', resourceId: foreign._id},
  ]);
  await User.updateOne({_id: owner.id}, {$set: {deletionPendingAt: now}});
  await AccountDeletionRequest.create({userId: owner.id, status: 'PENDING', requestedAt: new Date(+now - 8 * 86400000), scheduledPurgeAt: new Date(+now - 1000)});
  expect(await sweepAccountDeletions()).toMatchObject({purged: 1, failed: 0});
  expect(await User.exists({_id: owner.id})).toBeNull();
  expect(await TeacherApplication.exists({_id: owned._id})).toBeNull();
  expect(await AuditLog.exists({_id: targetAudit._id})).toBeNull();
  expect(await AuditLog.exists({_id: foreignAudit._id})).not.toBeNull();
  expect((await TeacherApplication.findById(foreign._id))!.reviewedBy).toBeNull();
});
