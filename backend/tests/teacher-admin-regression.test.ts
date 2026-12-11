import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {AuditLog} from '../src/models/AuditLog.model';

let app: Awaited<ReturnType<typeof createApp>>, admin: string, adminId: string;
const form = {displayName: 'Giáo viên', organisation: 'Trường Hoa Mai', role: 'TEACHER'};
const users = '/api/v1/admin/users';
async function account(role = 'USER') {
  const actor = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false, role, accountType: 'LOCAL', email: `${actor.user.id}@example.com`}});
  return {id: actor.user.id as string, auth: `Bearer ${actor.tokens.accessToken}`};
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const actor = await account('ADMIN'); admin = actor.auth; adminId = actor.id;
});
afterAll(disconnectDatabase);

it.each(['patch', 'suspend', 'activate', 'password', 'delete'] as const)('allows an unapproved admin to %s an approved teacher (reviewer probe)', async action => {
  const actor = await account();
  await TeacherApplication.create({...form, userId: actor.id, status: 'APPROVED'});
  expect((await request(app).get('/api/v1/auth/me').set('Authorization', admin).expect(200)).body.data.permissions).not.toContain('teacher:use');
  const path = `${users}/${actor.id}`;
  if (action === 'patch') {
    await request(app).patch(path).set('Authorization', admin).send({displayName: 'Đã cập nhật'}).expect(200);
    expect((await User.findById(actor.id))!.displayName).toBe('Đã cập nhật');
  } else if (action === 'delete') {
    await request(app).delete(path).set('Authorization', admin).expect(200);
    expect(await User.exists({_id: actor.id})).toBeNull();
    expect(await TeacherApplication.exists({userId: actor.id})).toBeNull();
  } else {
    await request(app).post(`${path}/${action}`).set('Authorization', admin).send(action === 'password' ? {newPassword: 'ResetTeacher2026!'} : {reason: 'Kiểm tra tài khoản'}).expect(200);
    if (action === 'password') {
      expect((await User.findById(actor.id))!.passwordVersion).toBe(1);
      await request(app).post('/api/v1/auth/login').send({email: `${actor.id}@example.com`, password: 'ResetTeacher2026!'}).expect(200);
    } else expect((await User.findById(actor.id))!.status).toBe(action === 'suspend' ? 'SUSPENDED' : 'ACTIVE');
  }
});
it('reactivates a suspended teacher and keeps approval effective after activation', async () => {
  const actor = await account();
  await TeacherApplication.create({...form, userId: actor.id, status: 'APPROVED'});
  await User.updateOne({_id: actor.id}, {$set: {status: 'SUSPENDED'}});
  await request(app).post(`${users}/${actor.id}/activate`).set('Authorization', admin).expect(200);
  expect((await request(app).get('/api/v1/auth/me').set('Authorization', actor.auth).expect(200)).body.data.permissions).toContain('teacher:use');
});
it('creates and assigns ADMIN without granting teacher access and keeps its role option available', async () => {
  const created = await request(app).post(users).set('Authorization', admin).send({email: 'new-admin-teacher-regression@example.com', password: 'AdminTeacher2026!', displayName: 'New admin', role: 'ADMIN'}).expect(201);
  expect(created.body.data.role).toBe('ADMIN');
  const actor = await account();
  await request(app).patch(`${users}/${actor.id}`).set('Authorization', admin).send({role: 'ADMIN'}).expect(200);
  expect((await request(app).get('/api/v1/auth/me').set('Authorization', actor.auth).expect(200)).body.data.permissions).not.toContain('teacher:use');
  for (const path of ['/api/v1/admin/roles', `${users}/role-options`]) {
    const roles = (await request(app).get(path).set('Authorization', admin).expect(200)).body.data;
    const builtIn = roles.find((row: {key: string}) => row.key === 'ADMIN');
    expect(builtIn).toBeDefined(); expect(builtIn.permissions).not.toContain('teacher:use');
  }
});
it('manages and assigns legacy roles with teacher:use without granting derived access', async () => {
  const role = new Role({name: 'Legacy teacher', key: 'LEGACY_TEACHER'});
  await Role.collection.insertOne({...role.toObject(), permissions: ['teacher:use', 'dictionary:read']});
  const actor = await account();
  const options = (await request(app).get(`${users}/role-options`).set('Authorization', admin).expect(200)).body.data;
  expect(options.some((row: {_id: string}) => row._id === role.id)).toBe(true);
  await request(app).patch(`${users}/${actor.id}`).set('Authorization', admin).send({customRoleId: role.id}).expect(200);
  expect((await request(app).get('/api/v1/auth/me').set('Authorization', actor.auth).expect(200)).body.data.permissions).toEqual(['dictionary:read']);
  await request(app).post(users).set('Authorization', admin).send({email: 'legacy-teacher-role@example.com', password: 'LegacyTeacher2026!', displayName: 'Legacy role', customRoleId: role.id}).expect(201);
  await request(app).patch(`/api/v1/admin/roles/${role.id}`).set('Authorization', admin).send({name: 'Renamed legacy'}).expect(200);
  await request(app).post('/api/v1/admin/roles').set('Authorization', admin).send({name: 'No teacher grant', key: 'NO_TEACHER_GRANT', permissions: ['teacher:use']}).expect(400);
  await request(app).patch(`/api/v1/admin/roles/${role.id}`).set('Authorization', admin).send({permissions: ['teacher:use']}).expect(400);
});
it('forbids admin self-approval without changing the application or its audit history', async () => {
  const row = await TeacherApplication.create({...form, userId: adminId});
  const response = await request(app).post(`/api/v1/admin/teachers/${row.id}/approve`).set('Authorization', admin).send({version: 1}).expect(403);
  expect(response.body.error.code).toBe('TEACHER_SELF_APPROVAL_FORBIDDEN');
  expect((await TeacherApplication.findById(row.id))!.status).toBe('PENDING');
  expect(await AuditLog.countDocuments({resourceType: 'TeacherApplication', resourceId: row._id})).toBe(0);
});
