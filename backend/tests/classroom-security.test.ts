import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {Classroom, ClassMembership, ClassInvitation} from '../src/models/Class.model';
import {classConsentVersion} from '../src/services/class-policy';
import {sweepClassrooms} from '../src/services/class-lifecycle.service';
import {clearOwnedData} from '../src/services/user-data.service';
import {WordProgress} from '../src/models/Learning.model';
import {UserNotification} from '../src/models/Notification.model';
import {AuditLog, AuditAction} from '../src/models/AuditLog.model';
import {authClock} from '../src/services/auth-clock';
import {teacherReapplyCooldownMs} from '../src/services/teacher-application.service';

let app: Awaited<ReturnType<typeof createApp>>;
type Actor = {id: string; token: string};
const headers = (actor: Actor) => ({Authorization: `Bearer ${actor.token}`});
async function actor(teacher = false): Promise<Actor> {
  const data = (await legacyGuestResponse()).body.data;
  await User.updateOne({_id: data.user.id}, {$set: {isGuest: false}});
  if (teacher) await TeacherApplication.create({userId: data.user.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  return {id: data.user.id, token: data.tokens.accessToken};
}
async function fixture(mode = 'OPEN') {
  const owner = await actor(true);
  const data = (await request(app).post('/api/v1/classes').set(headers(owner)).send({name: 'Class', joinMode: mode}).expect(201)).body.data;
  return {owner, id: data.class.id as string, code: data.joinCode as string};
}
const join = (code: string) => ({code, classAlias: 'Alias', consentVersion: classConsentVersion, eligibilityConfirmed: true});
beforeAll(async () => {
  process.env.CLASS_JOIN_CODE_PEPPER = 'isolated-security-pepper-at-least-32-chars';
  await connectDatabase(); app = await createApp();
});
afterAll(disconnectDatabase);
it('serializes the last ACTIVE seat across different joining accounts', async () => {
  const {owner, id, code} = await fixture();
  const first = await actor(), second = await actor();
  await Classroom.updateOne({_id: id}, {$set: {memberCount: 59}});
  const results = await Promise.all([first, second].map(user => request(app).post('/api/v1/classes/join').set(headers(user)).send(join(code))));
  expect(results.map(row => row.status).sort()).toEqual([201, 409]);
  expect((await Classroom.findById(id))!.memberCount).toBe(60);
  const roster = (await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data;
  expect(roster.items).toHaveLength(1);
});
it('serializes approvals into the last seat and preserves the losing pending request', async () => {
  const {owner, id, code} = await fixture('APPROVE');
  for (let i = 0; i < 2; i++) await request(app).post('/api/v1/classes/join').set(headers(await actor())).send(join(code)).expect(201);
  const members = await ClassMembership.find({classId: id, role: 'STUDENT'});
  await Classroom.updateOne({_id: id}, {$set: {memberCount: 59}});
  const results = await Promise.all(members.map(member => request(app).post(`/api/v1/classes/${id}/members/${member.id}/approve`).set(headers(owner)).send({})));
  expect(results.map(row => row.status).sort()).toEqual([200, 409]);
  const row = await Classroom.findById(id);
  expect([row!.memberCount, row!.pendingCount]).toEqual([60, 1]);
});
it('keeps the PENDING cap independent and does not renew pending expiry on retry', async () => {
  const {owner, id, code} = await fixture('APPROVE'), student = await actor(), next = await actor();
  await Classroom.updateOne({_id: id}, {$set: {pendingCount: 29, memberCount: 60}});
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  const before = await ClassMembership.findOne({classId: id, userId: student.id});
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(200);
  expect(+(await ClassMembership.findById(before!._id))!.pendingExpiresAt!).toBe(+before!.pendingExpiresAt!);
  const full = await request(app).post('/api/v1/classes/join').set(headers(next)).send(join(code)).expect(409);
  expect(full.body.error.code).toBe('CLASS_PENDING_LIMIT');
  await ClassMembership.updateOne({_id: before!._id}, {$set: {pendingExpiresAt: new Date(0)}});
  await request(app).post(`/api/v1/classes/${id}/members/${before!.id}/approve`).set(headers(owner)).send({}).expect(409);
  await sweepClassrooms(); await sweepClassrooms();
  expect((await Classroom.findById(id))!.pendingCount).toBe(29);
  expect(await ClassMembership.exists({_id: before!._id})).toBeNull();
});
it('hides expired consent, inactive students and all rows after archive', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  await ClassMembership.updateOne({classId: id, userId: student.id}, {$set: {consentVersion: 'old'}});
  expect((await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data.items).toHaveLength(0);
  await request(app).post(`/api/v1/classes/${id}/consent`).set(headers(student)).send({consentVersion: classConsentVersion, eligibilityConfirmed: true}).expect(200);
  await User.updateOne({_id: student.id}, {$set: {deletionPendingAt: new Date()}});
  expect((await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data.items).toHaveLength(0);
  await request(app).post(`/api/v1/classes/${id}/archive`).set(headers(owner)).send({}).expect(200);
  expect((await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner))).body.data.items).toHaveLength(0);
  const deadline = (await Classroom.findById(id))!.retentionUntil;
  await request(app).post(`/api/v1/classes/${id}/archive`).set(headers(owner)).send({}).expect(200);
  expect(+(await Classroom.findById(id))!.retentionUntil!).toBe(+deadline!);
});
it('limits only invalid-code guesses and fails closed when pepper or unique indexes are missing', async () => {
  const {code} = await fixture(), student = await actor();
  for (let i = 0; i < 5; i++) await request(app).post('/api/v1/classes/join').set(headers(student)).send({...join(code), consentVersion: 'old'}).expect(409);
  for (let i = 0; i < 5; i++) await request(app).post('/api/v1/classes/join/preview').set(headers(student)).send({code: 'ZZZZ-ZZZZ'}).expect(404);
  await request(app).post('/api/v1/classes/join/preview').set(headers(student)).send({code}).expect(429).expect('Retry-After', /\d+/);
  const other = await actor(), pepper = process.env.CLASS_JOIN_CODE_PEPPER;
  delete process.env.CLASS_JOIN_CODE_PEPPER;
  try {await request(app).post('/api/v1/classes/join/preview').set(headers(other)).send({code}).expect(503);} finally {process.env.CLASS_JOIN_CODE_PEPPER = pepper;}
  await ClassMembership.collection.dropIndex('classId_1_userId_1');
  try {await request(app).get('/api/v1/me/classes').set(headers(other)).expect(503);} finally {await ClassMembership.createIndexes();}
});
it('exports only owned classroom data and keeps personal mastery on leave/removal/account detach', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  const personal = await WordProgress.collection.insertOne({userId: new mongoose.Types.ObjectId(student.id), entryId: new mongoose.Types.ObjectId(), stage: 'REMEMBERED'});
  const exported = (await request(app).get('/api/v1/me/classes/export').set(headers(student)).expect(200)).body.data;
  expect(Object.keys(exported).sort()).toEqual(['assignmentProgress', 'assignmentsCreated', 'classInvitations', 'classMemberships', 'classesOwned', 'exportVersion', 'exportedAt', 'teacherProfile']);
  expect(exported.classMemberships).toHaveLength(1); expect(exported.classesOwned).toHaveLength(0);
  const full = (await request(app).get('/api/v1/users/data/export').set(headers(student)).expect(200)).body.data;
  expect(full.profile.id).toBe(student.id); expect(full).toHaveProperty('settings');
  expect(full.classMemberships).toEqual(exported.classMemberships);
  expect(JSON.stringify(exported)).not.toMatch(/joinCodeHash|teacherNote|teacherDisplayName|ownerUserId/);
  const member = await ClassMembership.findOne({classId: id, userId: student.id});
  await request(app).delete(`/api/v1/classes/${id}/members/${member!.id}`).set(headers(owner)).send({}).expect(200);
  const marker = await ClassMembership.findById(member!._id).lean();
  expect(Object.keys(marker!).sort()).toEqual(['_id', 'classId', 'state', 'userId']);
  expect(await WordProgress.collection.findOne({_id: personal.insertedId})).toBeTruthy();
  await mongoose.connection.transaction(session => clearOwnedData(new mongoose.Types.ObjectId(owner.id), session, true));
  const archived = await Classroom.findById(id);
  expect(String(archived!.ownerUserId)).toBe('000000000000000000000000');
  expect(archived!.status).toBe('ARCHIVED');
  expect(await WordProgress.collection.findOne({_id: personal.insertedId})).toBeTruthy();
});
it('keeps invitation receipts identical at capacity without exposing account existence', async () => {
  const {owner, id} = await fixture(), student = await actor();
  await User.updateOne({_id: student.id}, {$set: {email: 'invite-capacity@example.test'}});
  await ClassInvitation.insertMany(Array.from({length: 30}, () => ({classId: id, userId: new mongoose.Types.ObjectId(), invitedBy: owner.id, expiresAt: new Date(Date.now() + 86400000)})));
  const valid = await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: 'invite-capacity@example.test'}).expect(202);
  const missing = await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: 'not-registered@example.test'}).expect(202);
  expect(valid.body).toEqual(missing.body);
  expect(await ClassInvitation.countDocuments({classId: id})).toBe(30);
});
it('paginates My classes without losing memberships beyond the first page', async () => {
  const {owner, id} = await fixture(), student = await actor();
  const next = await Classroom.create({ownerUserId: owner.id, name: 'Second', consentVersion: classConsentVersion});
  for (const classId of [id, next.id]) await ClassMembership.create({classId, userId: student.id, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Alias', consentVersion: classConsentVersion, consentAt: new Date(), eligibilityConfirmedAt: new Date(), joinedAt: new Date()});
  const first = (await request(app).get('/api/v1/me/classes?limit=1').set(headers(student)).expect(200)).body.data;
  expect(first.items).toHaveLength(1); expect(first.nextCursor).toMatch(/^[a-f\d]{24}$/);
  const second = (await request(app).get(`/api/v1/me/classes?limit=1&cursor=${first.nextCursor}`).set(headers(student)).expect(200)).body.data;
  expect(second.items).toHaveLength(1); expect(second.nextCursor).toBeNull();
  expect(first.items[0].classId).not.toBe(second.items[0].classId);
});
it('keeps revoked classrooms suspended through reapplication until explicit approval', async () => {
  const {owner, id, code} = await fixture(), student = await actor(), admin = await actor();
  await User.updateOne({_id: admin.id}, {$set: {role: 'ADMIN'}});
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  const second = (await request(app).post('/api/v1/classes').set(headers(owner)).send({name: 'Second'}).expect(201)).body.data.class.id;
  const profile = await TeacherApplication.findOne({userId: owner.id});
  const manage = `/api/v1/admin/teachers/${profile!.id}`;
  await request(app).post(`${manage}/revoke`).set(headers(admin)).send({version: profile!.version, reason: 'Reverify'}).expect(200);
  await TeacherApplication.updateOne({_id: profile!._id}, {$set: {reviewedAt: new Date(Date.now() - teacherReapplyCooldownMs - 1000)}});
  const clock = vi.spyOn(authClock, 'now').mockReturnValue(new Date());
  try {
    await request(app).post('/api/v1/teachers/apply').set(headers(owner)).send({displayName: 'Teacher', organisation: 'School', role: 'TEACHER'}).expect(200);
    expect((await request(app).get('/api/v1/auth/me').set(headers(owner))).body.data.permissions).not.toContain('teacher:use');
    for (const classId of [id, second]) {
      for (const suffix of ['', '/members']) expect((await request(app).get(`/api/v1/classes/${classId}${suffix}`).set(headers(owner)).expect(403)).body.error.code).toBe('TEACHER_SUSPENDED');
      await request(app).post(`/api/v1/classes/${classId}/join-code`).set(headers(owner)).send({}).expect(403);
    }
    const member = await ClassMembership.findOne({classId: id, userId: student.id});
    await request(app).delete(`/api/v1/classes/${id}/members/${member!.id}`).set(headers(owner)).send({}).expect(403);
    await request(app).get('/api/v1/classes').set(headers(owner)).expect(403);
    expect((await request(app).get('/api/v1/me/classes').set(headers(student))).body.data.items[0].suspended).toBe(true);
    const reapplied = await TeacherApplication.findById(profile!._id);
    await request(app).post(`${manage}/approve`).set(headers(admin)).send({version: reapplied!.version}).expect(200);
    await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner)).expect(200);
    expect((await request(app).get('/api/v1/auth/me').set(headers(owner))).body.data.permissions).toContain('teacher:use');
    expect((await Classroom.findById(id))!.joinCodeHash).toBeNull();
  } finally {clock.mockRestore();}
});
it('keeps the initial pending teacher draft exception available', async () => {
  const owner = await actor(), student = await actor();
  await TeacherApplication.create({userId: owner.id, displayName: 'Draft teacher', organisation: 'School', role: 'TEACHER'});
  const data = (await request(app).post('/api/v1/classes').set(headers(owner)).send({name: 'Draft', joinMode: 'OPEN'}).expect(201)).body.data;
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(data.joinCode)).expect(201);
  await request(app).get(`/api/v1/classes/${data.class.id}/members`).set(headers(owner)).expect(200);
  await ClassMembership.updateOne({classId: data.class.id, userId: student.id}, {$set: {consentVersion: 'old'}});
  const mine = (await request(app).get('/api/v1/me/classes').set(headers(student)).expect(200)).body.data.items;
  expect(data.class.joinMode).toBe('OPEN');
  expect(mine).toEqual([expect.objectContaining({classId: data.class.id, teacherVerified: false, suspended: false, consentCurrent: false})]);
  await request(app).post(`/api/v1/classes/${data.class.id}/consent`).set(headers(student)).send({consentVersion: classConsentVersion, eligibilityConfirmed: true}).expect(200);
  expect((await ClassMembership.findOne({classId: data.class.id, userId: student.id}))!.state).toBe('ACTIVE');
  await request(app).post('/api/v1/classes').set(headers(owner)).send({name: 'Extra draft'}).expect(409);
});
it.each(['missing', 'wrong-user', 'wrong-role', 'inactive'])('fails closed for %s owner teacher binding in listings, codes and invitation acceptance', async mismatch => {
  const {owner, id, code} = await fixture(), student = await actor();
  await User.updateOne({_id: student.id}, {$set: {email: `binding-${mismatch}@example.test`}});
  await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: `binding-${mismatch}@example.test`}).expect(202);
  const invite = await ClassInvitation.findOne({classId: id, userId: student.id});
  const filter = {classId: id, userId: owner.id};
  if (mismatch === 'missing') await ClassMembership.deleteOne(filter);
  else await ClassMembership.updateOne(filter, {$set: mismatch === 'wrong-user' ? {userId: student.id} : mismatch === 'wrong-role' ? {role: 'STUDENT'} : {state: 'PENDING'}});
  expect((await request(app).get('/api/v1/classes?limit=1').set(headers(owner)).expect(200)).body.data).toEqual({items: [], nextCursor: null});
  for (const suffix of ['/preview', '']) await request(app).post(`/api/v1/classes/join${suffix}`).set(headers(student)).send(suffix ? {code} : join(code)).expect(404);
  await request(app).post(`/api/v1/class-invitations/${invite!.id}/accept`).set(headers(student)).send(join(code)).expect(422);
  const {code: ignored, ...consent} = join(code);
  await request(app).post(`/api/v1/class-invitations/${invite!.id}/accept`).set(headers(student)).send(consent).expect(404);
  expect((await Classroom.findById(id))!.memberCount).toBe(0);
});
it('rejects a mismatched teacher row from My classes, both exports and every student mutation', async () => {
  const {owner, id} = await fixture(), other = await actor(true);
  await ClassMembership.updateOne({classId: id, userId: owner.id}, {$set: {userId: other.id}});
  const before = await ClassMembership.find({classId: id}).lean();
  expect((await request(app).get('/api/v1/me/classes').set(headers(other)).expect(200)).body.data.items).toEqual([]);
  for (const path of ['/api/v1/me/classes/export', '/api/v1/users/data/export']) {
    const exported = (await request(app).get(path).set(headers(other)).expect(200)).body.data;
    expect(exported.classMemberships).toEqual([]);
    expect(exported.classesOwned).toEqual([]);
    expect(JSON.stringify(exported)).not.toContain(id);
  }
  await request(app).patch(`/api/v1/classes/${id}/membership`).set(headers(other)).send({classAlias: 'Changed'}).expect(403);
  await request(app).post(`/api/v1/classes/${id}/consent`).set(headers(other)).send({consentVersion: classConsentVersion, eligibilityConfirmed: true}).expect(403);
  await request(app).delete(`/api/v1/classes/${id}/membership`).set(headers(other)).send({}).expect(403);
  expect(await ClassMembership.find({classId: id}).lean()).toEqual(before);
  const row = await Classroom.findById(id);
  expect([row!.memberCount, row!.pendingCount]).toEqual([0, 0]);
});
it('exports only ACTIVE owner teacher bindings while preserving student rows and minimal removed markers', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  for (const state of ['ACTIVE', 'PENDING', 'REMOVED']) {
    await ClassMembership.updateOne({classId: id, userId: owner.id}, {$set: {state}});
    for (const path of ['/api/v1/me/classes/export', '/api/v1/users/data/export']) {
      const exported = (await request(app).get(path).set(headers(owner)).expect(200)).body.data;
      expect(exported.classesOwned).toHaveLength(1);
      expect(exported.classesOwned[0].classId).toBe(id);
      if (state === 'ACTIVE') expect(exported.classMemberships).toEqual([expect.objectContaining({classId: id, className: 'Class', role: 'TEACHER', state})]);
      else expect(exported.classMemberships).toEqual([]);
      const studentExport = (await request(app).get(path).set(headers(student)).expect(200)).body.data;
      expect(studentExport.classMemberships).toEqual([expect.objectContaining({classId: id, className: 'Class', role: 'STUDENT', state: 'ACTIVE'})]);
    }
  }
  await ClassMembership.collection.replaceOne({classId: new mongoose.Types.ObjectId(id), userId: new mongoose.Types.ObjectId(student.id)}, {classId: new mongoose.Types.ObjectId(id), userId: new mongoose.Types.ObjectId(student.id), state: 'REMOVED'});
  for (const path of ['/api/v1/me/classes/export', '/api/v1/users/data/export']) {
    const exported = (await request(app).get(path).set(headers(student)).expect(200)).body.data;
    expect(exported.classMemberships).toEqual([{classId: id, state: 'REMOVED'}]);
  }
});
it.each(['PENDING', 'REMOVED', 'wrong-owner'])('filters a mixed export batch with a %s teacher binding and missing classrooms', async binding => {
  const {owner, id} = await fixture(), foreign = await fixture();
  const invalid = await Classroom.create({ownerUserId: binding === 'wrong-owner' ? foreign.owner.id : owner.id, name: 'Invalid binding', consentVersion: classConsentVersion});
  const missingTeacher = new mongoose.Types.ObjectId(), missingStudent = new mongoose.Types.ObjectId(), missingRemoved = new mongoose.Types.ObjectId();
  const removedClass = await Classroom.create({ownerUserId: foreign.owner.id, name: 'Removed class name', consentVersion: classConsentVersion});
  await ClassMembership.deleteOne({classId: id, userId: owner.id});
  // Keep rejected rows before and between allowed rows in the same ten-row export batch.
  await ClassMembership.insertMany([
    {classId: missingTeacher, userId: owner.id, role: 'TEACHER', state: 'ACTIVE', classAlias: 'Missing teacher alias'},
    {classId: foreign.id, userId: owner.id, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Own student alias', teacherNote: 'Private teacher note', teacherDisplayName: 'Private teacher name'},
    {classId: invalid._id, userId: owner.id, role: 'TEACHER', state: binding === 'wrong-owner' ? 'ACTIVE' : binding, classAlias: 'Invalid teacher alias'},
    {classId: missingStudent, userId: owner.id, role: 'STUDENT', state: 'PENDING', classAlias: 'Own orphan alias'},
    {classId: removedClass._id, userId: owner.id, state: 'REMOVED'},
    {classId: missingRemoved, userId: owner.id, state: 'REMOVED'},
    {classId: id, userId: owner.id, role: 'TEACHER', state: 'ACTIVE'},
    {classId: id, userId: foreign.owner.id, role: 'STUDENT', state: 'ACTIVE', classAlias: 'Foreign student alias'},
  ]);
  const expected = [
    {classId: foreign.id, className: 'Class', role: 'STUDENT', state: 'ACTIVE', classAlias: 'Own student alias'},
    {classId: String(missingStudent), className: '', role: 'STUDENT', state: 'PENDING', classAlias: 'Own orphan alias'},
    {classId: String(removedClass._id), state: 'REMOVED'},
    {classId: String(missingRemoved), state: 'REMOVED'},
    {classId: id, className: 'Class', role: 'TEACHER', state: 'ACTIVE'},
  ];
  for (const path of ['/api/v1/me/classes/export', '/api/v1/users/data/export']) {
    const response = await request(app).get(path).set(headers(owner)).expect(200);
    const exported = response.body.data;
    expect(exported.classMemberships).toHaveLength(expected.length);
    expect(exported.classMemberships).toEqual(expect.arrayContaining(expected));
    const ownedIds = binding === 'wrong-owner' ? [id] : [id, String(invalid._id)];
    expect(exported.classesOwned.map((row: {classId: string}) => row.classId).sort()).toEqual(ownedIds.sort());
    expect(exported.classInvitations).toEqual([]);
    for (const row of exported.classMemberships) {
      if (row.state === 'REMOVED') expect(Object.keys(row).sort()).toEqual(['classId', 'state']);
    }
    expect(JSON.stringify({classMemberships: exported.classMemberships, classesOwned: exported.classesOwned})).not.toMatch(/teacherNote|teacherDisplayName|joinCodeHash|ownerUserId|userId|_id|Private teacher|Foreign student alias|Invalid teacher alias|Missing teacher alias|Removed class name/);
    if (path.endsWith('/users/data/export')) expect(exported.profile.id).toBe(owner.id);
  }
});
it.each(['REVOKED', 'REJECTED', 'PENDING'] as const)('omits teacher entries without usable teacher permission (%s)', async status => {
  const {owner, id} = await fixture();
  await TeacherApplication.updateOne({userId: owner.id}, {$set: {status, classroomAccessSuspended: true}});
  expect((await request(app).get('/api/v1/me/classes').set(headers(owner)).expect(200)).body.data.items).toEqual([]);
  expect(await ClassMembership.exists({classId: id, userId: owner.id})).toBeTruthy();
});
it('preserves genuine students and withdrawal after teacher suspension', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  await TeacherApplication.updateOne({userId: owner.id}, {$set: {status: 'REVOKED', classroomAccessSuspended: true}});
  const items = (await request(app).get('/api/v1/me/classes').set(headers(student)).expect(200)).body.data.items;
  expect(items).toHaveLength(1); expect(items[0].suspended).toBe(true);
  await request(app).delete(`/api/v1/classes/${id}/membership`).set(headers(student)).send({}).expect(200);
  await request(app).delete(`/api/v1/classes/${id}/membership`).set(headers(student)).send({}).expect(200);
  expect(await ClassMembership.exists({classId: id, userId: student.id})).toBeNull();
  expect((await Classroom.findById(id))!.memberCount).toBe(0);
});
it('isolates all member management actions between two approved owners and classes', async () => {
  const classes = [await fixture('APPROVE'), await fixture('APPROVE')];
  for (const row of classes) {
    for (const state of ['PENDING', 'ACTIVE', 'REMOVED']) {
      const student = await actor();
      await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(row.code)).expect(201);
      const member = await ClassMembership.findOne({classId: row.id, userId: student.id});
      if (state === 'ACTIVE') await request(app).post(`/api/v1/classes/${row.id}/members/${member!.id}/approve`).set(headers(row.owner)).send({}).expect(200);
      if (state === 'REMOVED') await request(app).delete(`/api/v1/classes/${row.id}/members/${member!.id}`).set(headers(row.owner)).send({}).expect(200);
    }
  }
  const snapshot = async () => Promise.all(classes.map(async row => ({
    members: await ClassMembership.find({classId: row.id}).sort({_id: 1}).lean(),
    counters: await Classroom.findById(row.id).select('memberCount pendingCount').lean(),
    active: (await request(app).get(`/api/v1/classes/${row.id}/members`).set(headers(row.owner)).expect(200)).body.data,
    pending: (await request(app).get(`/api/v1/classes/${row.id}/members?state=PENDING`).set(headers(row.owner)).expect(200)).body.data,
  })));
  const before = await snapshot();
  for (const [index, local] of classes.entries()) {
    const foreign = before[1 - index].members;
    for (const action of ['approve', 'reject', 'remove', 'edit', 'restore']) {
      const member = foreign.find(row => (action === 'restore' || row.role === 'STUDENT') && row.state === (action === 'restore' ? 'REMOVED' : action === 'remove' || action === 'edit' ? 'ACTIVE' : 'PENDING'))!;
      const path = `/api/v1/classes/${local.id}/members/${member._id}`;
      if (action === 'remove') await request(app).delete(path).set(headers(local.owner)).send({}).expect(404);
      else if (action === 'edit') await request(app).patch(path).set(headers(local.owner)).send({displayName: 'Changed', note: 'Changed'}).expect(404);
      else await request(app).post(`${path}/${action}`).set(headers(local.owner)).send({}).expect(404);
    }
  }
  expect(await snapshot()).toEqual(before);
});
it('recovers two removed students by reinvitation without restoring identity data or consent', async () => {
  const {owner, id, code} = await fixture('APPROVE');
  const students: Actor[] = [];
  for (let i = 0; i < 2; i++) {
    const student = await actor(), email = `reinvite-${i}@example.test`;
    students.push(student);
    await User.updateOne({_id: student.id}, {$set: {email}});
    await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
    const member = await ClassMembership.findOne({classId: id, userId: student.id});
    await request(app).delete(`/api/v1/classes/${id}/members/${member!.id}`).set(headers(owner)).send({}).expect(200);
  }
  await request(app).get(`/api/v1/classes/${id}/members`).set(headers(owner)).expect(200);
  for (let i = 0; i < 2; i++) {
    await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: `reinvite-${i}@example.test`}).expect(202);
  }
  expect(await ClassMembership.countDocuments({classId: id, role: 'STUDENT'})).toBe(0);
  expect(await ClassMembership.countDocuments({classId: id, state: 'REMOVED'})).toBe(0);
  expect(await ClassInvitation.countDocuments({classId: id})).toBe(2);
  expect((await Classroom.findById(id))!.pendingCount).toBe(0);
  expect(await AuditLog.countDocuments({resourceId: id, action: AuditAction.CLASS_MEMBER_RESTORE})).toBe(2);
  const invite = await ClassInvitation.findOne({classId: id, userId: students[0].id});
  await request(app).post(`/api/v1/class-invitations/${invite!.id}/accept`).set(headers(students[0])).send({}).expect(422);
  await request(app).post(`/api/v1/class-invitations/${invite!.id}/accept`).set(headers(students[0])).send({classAlias: 'Fresh alias', consentVersion: classConsentVersion, eligibilityConfirmed: true}).expect(201);
  const fresh = await ClassMembership.findOne({classId: id, userId: students[0].id});
  expect(fresh!.state).toBe('PENDING'); expect(fresh!.classAlias).toBe('Fresh alias');
  expect(fresh!.teacherNote).toBeUndefined();
});
it('limits approval and removal notices to 30 days and invitations to seven', async () => {
  const {owner, id, code} = await fixture('APPROVE'), student = await actor();
  await User.updateOne({_id: student.id}, {$set: {email: 'retention@example.test'}});
  const now = new Date(), clock = vi.spyOn(authClock, 'now').mockReturnValue(now);
  try {
    await request(app).post(`/api/v1/classes/${id}/invitations`).set(headers(owner)).send({identifier: 'retention@example.test'}).expect(202);
    expect(+(await UserNotification.findOne({userId: student.id, kind: 'CLASS_INVITATION'}))!.expiresAt!).toBe(+now + 7 * 86400000);
    await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
    const member = await ClassMembership.findOne({classId: id, userId: student.id});
    await request(app).post(`/api/v1/classes/${id}/members/${member!.id}/approve`).set(headers(owner)).send({}).expect(200);
    expect(+(await UserNotification.findOne({userId: student.id, kind: 'CLASS_JOIN_APPROVED'}))!.expiresAt!).toBe(+now + 30 * 86400000);
    await request(app).delete(`/api/v1/classes/${id}/members/${member!.id}`).set(headers(owner)).send({}).expect(200);
    expect(+(await UserNotification.findOne({userId: student.id, kind: 'CLASS_MEMBER_REMOVED'}))!.expiresAt!).toBe(+now + 30 * 86400000);
  } finally {clock.mockRestore();}
});
it('bounds transaction work when an expired pending membership is write-locked', async () => {
  const {id, code} = await fixture('APPROVE'), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  const member = await ClassMembership.findOneAndUpdate({classId: id, userId: student.id}, {$set: {pendingExpiresAt: new Date(0)}}, {new: true});
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    await ClassMembership.updateOne({_id: member!._id}, {$set: {classAlias: 'Locked'}}, {session});
    const start = Date.now();
    await expect(sweepClassrooms(new Date(), start + 150)).rejects.toThrow();
    expect(Date.now() - start).toBeLessThan(1500);
    expect((await Classroom.findById(id))!.pendingCount).toBe(1);
    expect(await ClassMembership.exists({_id: member!._id})).toBeTruthy();
  } finally {await session.abortTransaction(); await session.endSession();}
  await sweepClassrooms();
  expect((await Classroom.findById(id))!.pendingCount).toBe(0);
});
it('interrupts a stalled commit within the sweep deadline and rolls back its pending deletion', async () => {
  const {id, code} = await fixture('APPROVE'), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  await ClassMembership.updateOne({classId: id, userId: student.id}, {$set: {pendingExpiresAt: new Date(0)}});
  const command = vi.spyOn(mongoose.mongo.Admin.prototype, 'command').mockImplementationOnce(async (_command, options) => {
    expect(_command.commitTransaction).toBe(1);
    expect(_command.maxTimeMS).toBeGreaterThan(0);
    const signal = options!.signal!;
    await new Promise((_resolve, reject) => {
      signal.throwIfAborted();
      signal.addEventListener('abort', () => reject(signal.reason), {once: true});
    });
    throw new Error('Unreachable');
  });
  const start = Date.now();
  try {await expect(sweepClassrooms(new Date(), start + 500)).rejects.toThrow();}
  finally {command.mockRestore();}
  expect(Date.now() - start).toBeLessThan(1500);
  expect((await Classroom.findById(id))!.pendingCount).toBe(1);
  expect(await ClassMembership.exists({classId: id, userId: student.id})).toBeTruthy();
  await sweepClassrooms();
  expect((await Classroom.findById(id))!.pendingCount).toBe(0);
});
it('atomically audits count-only archive purges and stays idempotent after a failed attempt', async () => {
  const {owner, id, code} = await fixture(), student = await actor();
  await request(app).post('/api/v1/classes/join').set(headers(student)).send(join(code)).expect(201);
  await request(app).post(`/api/v1/classes/${id}/archive`).set(headers(owner)).send({}).expect(200);
  await Classroom.updateOne({_id: id}, {$set: {retentionUntil: new Date(0)}});
  await ClassInvitation.create({classId: id, userId: student.id, invitedBy: owner.id, expiresAt: new Date(Date.now() + 86400000)});
  await UserNotification.create({userId: student.id, key: `CLASS:${id}:fixture`, kind: 'CLASS_INVITATION', title: 'Private alias', body: 'private@example.test', route: '/app/lop-cua-toi', expiresAt: new Date(Date.now() + 86400000)});
  const before = await AuditLog.countDocuments({action: AuditAction.CLASS_DATA_PURGE});
  const audit = vi.spyOn(mongoose.mongo.Db.prototype, 'command').mockRejectedValueOnce(new Error('Audit unavailable'));
  try {await expect(sweepClassrooms()).rejects.toThrow('Audit unavailable');} finally {audit.mockRestore();}
  expect(await Classroom.exists({_id: id})).toBeTruthy();
  expect(await ClassMembership.countDocuments({classId: id})).toBe(2);
  expect(await AuditLog.countDocuments({action: AuditAction.CLASS_DATA_PURGE})).toBe(before);
  await sweepClassrooms(); await sweepClassrooms();
  const logs = await AuditLog.find({action: AuditAction.CLASS_DATA_PURGE}).sort({_id: -1});
  expect(logs).toHaveLength(before + 1);
  expect(logs[0].details).toEqual({classes: 1, memberships: 2, invitations: 1, notifications: 1, assignments: 0, assignmentProgress: 0});
  expect(logs[0].resourceId).toBeUndefined(); expect(logs[0].userId).toBeUndefined();
  expect(await Classroom.exists({_id: id})).toBeNull();
  expect(await ClassMembership.countDocuments({classId: id})).toBe(0);
  expect(await ClassInvitation.countDocuments({classId: id})).toBe(0);
  expect(await UserNotification.countDocuments({key: `CLASS:${id}:fixture`})).toBe(0);
});
