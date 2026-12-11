import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {UserNotification} from '../src/models/Notification.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {assertCanGrant, builtInPermissions} from '../src/services/authorization.service';
import {createServer} from 'node:http';

let app: Awaited<ReturnType<typeof createApp>>;
const form = {displayName: 'An', organisation: 'Hoa Mai', role: 'TEACHER'};
async function account(role = 'USER') {
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false, role}});
  return {id: actor.user.id, auth: `Bearer ${actor.tokens.accessToken}`};
}
beforeAll(async () => {await connectDatabase(); app = await createApp();});
afterAll(disconnectDatabase);
it('protects SSE authentication and streams committed review events to the owner and reviewers', async () => {
  await request(app).get('/api/v1/realtime').expect(401);
  const guest = (await legacyGuestResponse()).body.data;
  await request(app).get('/api/v1/realtime').set('Authorization', `Bearer ${guest.tokens.accessToken}`).expect(403);
  const owner = await account(), staff = await account('STAFF');
  await request(app).get('/api/v1/realtime?userId=other').set('Authorization', owner.auth).expect(400);
  const row = await TeacherApplication.create({...form, userId: owner.id});
  const server = createServer(app), controller = new AbortController();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as {port: number}).port}/api/v1/realtime`;
  try {
    const streams = await Promise.all([owner, staff].map(actor => fetch(url, {headers: {Authorization: actor.auth}, signal: controller.signal})));
    const readers = streams.map(stream => stream.body!.getReader());
    await Promise.all(readers.map(reader => reader.read()));
    await request(app).post(`/api/v1/admin/teachers/${row.id}/approve`).set('Authorization', staff.auth).send({version: 1}).expect(200);
    const ownerEvent = new TextDecoder().decode((await readers[0].read()).value);
    expect(ownerEvent).toContain('event: notification');
    expect(ownerEvent).not.toContain(owner.id);
    expect(new TextDecoder().decode((await readers[1].read()).value)).toContain('event: teacher-review');
    expect(await UserNotification.countDocuments({userId: owner.id, kind: 'TEACHER'})).toBe(1);
  } finally {
    controller.abort(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
it('staff reviews with a scoped permission and cannot self approve or grant unrelated account privileges', async () => {
  const staff = await account('STAFF'), member = await account();
  await request(app).get('/api/v1/admin/teachers').set('Authorization', staff.auth).expect(200);
  const row = await TeacherApplication.create({...form, userId: member.id});
  await request(app).post(`/api/v1/admin/teachers/${row.id}/approve`).set('Authorization', staff.auth).send({version: 1}).expect(200);
  const own = await TeacherApplication.create({...form, userId: staff.id});
  await request(app).post(`/api/v1/admin/teachers/${own.id}/approve`).set('Authorization', staff.auth).send({version: 1}).expect(403);
  expect(() => assertCanGrant(builtInPermissions.ADMIN, [...builtInPermissions.STAFF, 'teacher:use'])).not.toThrow();
  expect(() => assertCanGrant(builtInPermissions.STAFF, ['users:write'])).toThrow();
  expect(() => assertCanGrant([], ['teachers:review'])).toThrow();
  await request(app).get('/api/v1/admin/users').set('Authorization', staff.auth).expect(403);
});
it('writes Vietnamese notices for each review and audits reset while preserving review evidence', async () => {
  const admin = await account('ADMIN'), member = await account();
  let row = (await request(app).post('/api/v1/teachers/apply').set('Authorization', member.auth).send(form).expect(200)).body.data;
  for (const action of ['approve', 'revoke', 'reset-cooldown', 'approve'] as const) {
    row = (await request(app).post(`/api/v1/admin/teachers/${row.id}/${action}`).set('Authorization', admin.auth)
      .send({version: row.version, ...(action === 'revoke' ? {reason: 'Cần bổ sung'} : {})}).expect(200)).body.data;
    if (action === 'reset-cooldown') {
      expect(row.retryAt).toBeNull(); expect(row.reviewReason).toBe('Cần bổ sung'); expect(row.reviewedAt).toBeTruthy();
      expect(await AuditLog.countDocuments({resourceId: row.id, action: 'TEACHER_RESET_COOLDOWN'})).toBe(1);
    }
  }
  const notices = await UserNotification.find({userId: member.id, kind: 'TEACHER'}).sort({createdAt: 1}).lean();
  expect(notices).toHaveLength(4);
  expect(notices[0].route).toBe('/app/giao-vien');
  expect(notices[1].body).toContain('Cần bổ sung');
  expect(notices[2].route).toBe('/app/ho-so/giao-vien');
  expect(notices[2].title).toContain('gửi lại');
});
it('staff can reset a rejection for immediate resubmission; stale versions and ordinary users cannot reset', async () => {
  const staff = await account('STAFF'), member = await account();
  const row = await TeacherApplication.create({...form, userId: member.id});
  await request(app).post(`/api/v1/admin/teachers/${row.id}/reject`).set('Authorization', staff.auth).send({version: 1, reason: 'Bổ sung trường'}).expect(200);
  expect((await UserNotification.findOne({userId: member.id}))!.title).toContain('từ chối');
  await request(app).post('/api/v1/teachers/apply').set('Authorization', member.auth).send(form).expect(409);
  const path = `/api/v1/admin/teachers/${row.id}/reset-cooldown`;
  await request(app).post(path).set('Authorization', member.auth).send({version: 2}).expect(403);
  await request(app).post(path).set('Authorization', staff.auth).send({version: 1}).expect(409);
  await request(app).post(path).set('Authorization', staff.auth).send({version: 2}).expect(200);
  await request(app).post('/api/v1/teachers/apply').set('Authorization', member.auth).send(form).expect(200);
});
