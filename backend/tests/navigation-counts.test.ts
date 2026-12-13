import {afterAll, beforeAll, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {legacyGuestResponse} from './guest-fixture';
import {User} from '../src/models/User.model';
import {Role} from '../src/models/Role.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {CollectionReport, SignCollection} from '../src/models/SignCollection.model';
import {CollectionTeachingGrant} from '../src/models/CollectionTeachingGrant.model';
import {Classroom, ClassMembership, ClassInvitation} from '../src/models/Class.model';
import {classConsentVersion} from '../src/services/class-policy';
import {countClassRequests, countClassInvitations} from '../src/services/navigation-counts.service';

let app: Awaited<ReturnType<typeof createApp>>;
const url = '/api/v1/users/navigation-counts';
async function account(permissions: string[] = []) {
  const actor = (await legacyGuestResponse()).body.data;
  const role = await Role.create({name: 'Badge test', key: `BADGE_${new Types.ObjectId()}`, permissions});
  await User.updateOne({_id: actor.user.id}, {$set: {isGuest: false, customRoleId: role._id}});
  return {id: new Types.ObjectId(actor.user.id), auth: `Bearer ${actor.tokens.accessToken}`, role};
}
const read = (auth: string) => request(app).get(url).set('Authorization', auth);
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([DictionaryEntry.init(), TeacherApplication.init(), CollectionReport.init(), SignCollection.init(), CollectionTeachingGrant.init(),
    Classroom.init(), ClassMembership.init(), ClassInvitation.init()]);
});
afterAll(disconnectDatabase);

it('requires authentication and never returns management keys to a regular owner', async () => {
  await request(app).get(url).expect(401);
  const owner = await account(), other = await account();
  await CollectionTeachingGrant.create([
    {collectionId: new Types.ObjectId(), ownerId: owner.id, teacherId: other.id, shareToken: 'test'},
    {collectionId: new Types.ObjectId(), ownerId: other.id, teacherId: owner.id, shareToken: 'other'},
    {collectionId: new Types.ObjectId(), ownerId: owner.id, teacherId: other.id, shareToken: 'done', status: 'APPROVED'},
  ]);
  const response = await read(owner.auth).expect(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body.data).toEqual({collectionRequests: 1, classInvitations: 0});
});

it('omits sections for read-only staff and for missing read or management access', async () => {
  for (const permissions of [
    ['staff:access', 'dictionary:read', 'collections:read'],
    ['dictionary:write', 'collections:moderate'],
    ['collections:read', 'collections:moderate'],
  ]) {
    const actor = await account(permissions);
    expect((await read(actor.auth).expect(200)).body.data).toEqual({collectionRequests: 0, classInvitations: 0});
  }
});

it('counts only editable content and drops keys immediately after permission revocation', async () => {
  const actor = await account(['dictionary:read', 'dictionary:write']);
  await DictionaryEntry.collection.insertMany([
    {word: 'Own draft', status: 'DRAFT', createdBy: actor.id, contentSource: 'HUMAN', contentReview: {needsReview: true}},
    {word: 'Other draft', status: 'DRAFT', createdBy: new Types.ObjectId(), contentReview: {needsReview: true}},
    {word: 'Published', status: 'PUBLISHED', createdBy: actor.id, contentReview: {needsReview: true}},
    {word: 'Reviewed', status: 'DRAFT', createdBy: actor.id, contentReview: {needsReview: false}},
  ]);
  expect((await read(actor.auth).expect(200)).body.data).toEqual({contentReview: 1, collectionRequests: 0, classInvitations: 0});
  await Role.updateOne({_id: actor.role._id}, {$set: {permissions: ['dictionary:read']}});
  expect((await read(actor.auth).expect(200)).body.data).not.toHaveProperty('contentReview');
});

it('counts actionable reports and review requests, excluding inaccessible private collections', async () => {
  const actor = await account(['staff:access', 'collections:read', 'collections:moderate']);
  const collection = await SignCollection.create({userId: actor.id, name: 'Reported', discoverable: true, reviewRequestedAt: new Date()});
  await SignCollection.create({userId: actor.id, name: 'Private', reviewRequestedAt: new Date()});
  await CollectionReport.create([
    {collectionId: collection._id, userId: new Types.ObjectId(), category: 'OTHER'},
    {collectionId: collection._id, userId: new Types.ObjectId(), category: 'SPAM', status: 'RESOLVED'},
  ]);
  expect((await read(actor.auth).expect(200)).body.data).toEqual({collections: 2, collectionRequests: 0, classInvitations: 0});
});

it('excludes self-approval, includes only pending teacher applications and caps at 100', async () => {
  const actor = await account(['teachers:review']);
  const form = {displayName: 'Teacher', organisation: 'School', role: 'TEACHER'};
  await TeacherApplication.create([{...form, userId: actor.id}, {...form, userId: new Types.ObjectId(), status: 'APPROVED'}]);
  expect((await read(actor.auth).expect(200)).body.data).toEqual({teachers: 0, collectionRequests: 0, classInvitations: 0});
  await TeacherApplication.insertMany(Array.from({length: 105}, () => ({...form, userId: new Types.ObjectId()})));
  expect((await read(actor.auth).expect(200)).body.data).toEqual({teachers: 100, collectionRequests: 0, classInvitations: 0});
});

it('retains the pending teacher badge when the unrelated teaching-grant index is missing', async () => {
  const actor = await account(['teachers:review']);
  await TeacherApplication.deleteMany({});
  await TeacherApplication.create({userId: new Types.ObjectId(), displayName: 'Pending', organisation: 'School', role: 'TEACHER'});
  await CollectionTeachingGrant.collection.dropIndex('ownerId_1_collectionId_1__id_1');
  try {
    const data = (await read(actor.auth).expect(200)).body.data;
    expect(data.teachers).toBe(1);
    expect(data).not.toHaveProperty('collectionRequests');
  } finally {await CollectionTeachingGrant.createIndexes();}
});

it('counts only actionable, owned classroom work and removes it after access revocation', async () => {
  const teacher = await account(), student = await account(), other = await account();
  await TeacherApplication.create({userId: teacher.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const classroom = await Classroom.create({ownerUserId: teacher.id, name: 'Class', consentVersion: classConsentVersion});
  const tomorrow = new Date(Date.now() + 86400000);
  await ClassMembership.create([
    {classId: classroom._id, userId: teacher.id, role: 'TEACHER', state: 'ACTIVE'},
    {classId: classroom._id, userId: student.id, role: 'STUDENT', state: 'PENDING', classAlias: 'Student', consentVersion: classConsentVersion, consentAt: new Date(), eligibilityConfirmedAt: new Date(), pendingExpiresAt: tomorrow},
    {classId: classroom._id, userId: other.id, role: 'STUDENT', state: 'PENDING', classAlias: 'Expired', consentVersion: classConsentVersion, consentAt: new Date(), eligibilityConfirmedAt: new Date(), pendingExpiresAt: new Date(0)},
  ]);
  await ClassInvitation.create([{classId: classroom._id, userId: student.id, invitedBy: teacher.id, expiresAt: tomorrow},
    {classId: new Types.ObjectId(), userId: student.id, invitedBy: teacher.id, expiresAt: tomorrow}]);
  expect((await read(teacher.auth).expect(200)).body.data.classRequests).toBe(1);
  expect((await read(student.auth).expect(200)).body.data.classInvitations).toBe(1);
  expect((await read(other.auth).expect(200)).body.data).not.toHaveProperty('classRequests');
  await ClassMembership.updateOne({classId: classroom._id, userId: teacher.id}, {$set: {state: 'REMOVED'}});
  expect((await read(teacher.auth).expect(200)).body.data.classRequests).toBe(0);
  expect((await read(student.auth).expect(200)).body.data.classInvitations).toBe(0);
  await TeacherApplication.updateOne({userId: teacher.id}, {$set: {status: 'REVOKED', classroomAccessSuspended: true}});
  expect((await read(teacher.auth).expect(200)).body.data).not.toHaveProperty('classRequests');
});

it('counts OPEN reports through the partial index without scanning closed history', async () => {
  const actor = await account(['staff:access', 'collections:read', 'collections:moderate']);
  await CollectionReport.deleteMany({});
  await SignCollection.deleteMany({});
  await CollectionReport.collection.insertMany(Array.from({length: 10000}, () => ({
    collectionId: new Types.ObjectId(), userId: actor.id, category: 'OTHER', status: 'RESOLVED',
  })));
  const countSpy = vi.spyOn(CollectionReport, 'countDocuments');
  try {
    for (const open of [0, 1, 105]) {
      await CollectionReport.deleteMany({status: 'OPEN'});
      if (open) await CollectionReport.collection.insertMany(Array.from({length: open}, () => ({
        collectionId: new Types.ObjectId(), userId: actor.id, category: 'OTHER', status: 'OPEN',
      })));
      countSpy.mockClear();
      expect((await read(actor.auth).expect(200)).body.data.collections).toBe(Math.min(open, 100));
      expect(countSpy).toHaveBeenCalledExactlyOnceWith({status: 'OPEN'});
      const query = countSpy.mock.results[0].value;
      expect(query.getOptions().hint).toEqual({collectionId: 1, userId: 1});
      expect(query.getOptions().limit).toBe(100);
      const plan = await CollectionReport.collection.aggregate([
        {$match: query.getFilter()}, {$limit: query.getOptions().limit}, {$count: 'count'},
      ], {hint: query.getOptions().hint}).explain('executionStats');
      const cursor = plan.stages?.find((stage: Record<string, unknown>) => stage.$cursor)?.$cursor ?? plan;
      expect(cursor.executionStats.totalDocsExamined).toBeLessThanOrEqual(Math.min(open, 100));
      expect(cursor.executionStats.totalKeysExamined).toBeLessThanOrEqual(Math.min(open, 100));
      expect(JSON.stringify(cursor.queryPlanner.winningPlan)).toContain('collectionId_1_userId_1');
    }
  } finally {countSpy.mockRestore();}
});

it('uses two deadline-bounded aggregates for many empty classes, invalid invitations and 100+ eligible rows', async () => {
  const teacher = await account(), recipient = await account();
  await TeacherApplication.create({userId: teacher.id, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const tomorrow = new Date(Date.now() + 86400000);
  const classes = await Classroom.insertMany(Array.from({length: 245}, (_, index) => ({
    ownerUserId: teacher.id, name: `Class ${index}`, consentVersion: classConsentVersion,
  })));
  await ClassMembership.insertMany(classes.map(row => ({classId: row._id, userId: teacher.id, role: 'TEACHER', state: 'ACTIVE'})));
  // Missing users and expired/unsigned requests precede the valid students.
  const students = Array.from({length: 105}, () => new Types.ObjectId());
  await User.collection.insertMany(students.map(_id => ({_id, status: 'ACTIVE', isGuest: false})));
  const pending = {role: 'STUDENT', state: 'PENDING', classAlias: 'Student', consentVersion: classConsentVersion,
    consentAt: new Date(), eligibilityConfirmedAt: new Date(), pendingExpiresAt: tomorrow};
  await ClassMembership.insertMany([
    ...Array.from({length: 110}, () => ({...pending, classId: classes[140]._id, userId: new Types.ObjectId()})),
    ...students.map(userId => ({...pending, classId: classes[140]._id, userId})),
    {...pending, classId: classes[0]._id, userId: recipient.id, consentVersion: 'obsolete'},
    {...pending, classId: classes[1]._id, userId: recipient.id, classAlias: ''},
    {...pending, classId: classes[2]._id, userId: recipient.id, pendingExpiresAt: new Date(0)},
  ]);
  await ClassInvitation.insertMany([
    ...Array.from({length: 110}, () => ({classId: new Types.ObjectId(), userId: recipient.id, invitedBy: teacher.id, expiresAt: tomorrow})),
    ...classes.slice(140).map(row => ({classId: row._id, userId: recipient.id, invitedBy: teacher.id, expiresAt: tomorrow})),
  ]);
  const requests = vi.spyOn(Classroom, 'aggregate'), invitations = vi.spyOn(ClassInvitation, 'aggregate');
  const find = vi.spyOn(ClassMembership, 'find'), userFind = vi.spyOn(User, 'find'), profile = vi.spyOn(TeacherApplication, 'findOne');
  try {
    expect(await countClassRequests(teacher.id)).toBe(100);
    expect(await countClassInvitations(recipient.id)).toBe(100);
    expect(requests).toHaveBeenCalledTimes(1);
    expect(invitations).toHaveBeenCalledTimes(1);
    expect(find).not.toHaveBeenCalled(); expect(userFind).not.toHaveBeenCalled(); expect(profile).not.toHaveBeenCalled();
    for (const spy of [requests, invitations]) {
      const aggregate = spy.mock.results[0].value;
      expect(aggregate.options.maxTimeMS).toBe(3000);
      expect(aggregate.pipeline().slice(-2)).toEqual([{$limit: 100}, {$count: 'count'}]);
      const plan = await aggregate.explain('executionStats');
      expect(JSON.stringify(plan)).toContain('IXSCAN');
      const lookups = plan.stages.filter((stage: Record<string, unknown>) => stage.$lookup);
      expect(lookups.length).toBeGreaterThan(0);
      for (const lookup of lookups) {
        expect(lookup.collectionScans).toBe(0);
        expect(lookup.indexesUsed.length).toBeGreaterThan(0);
      }
    }
    expect(requests.mock.results[0].value.options.hint).toEqual({ownerUserId: 1, status: 1});
    expect(invitations.mock.results[0].value.options.hint).toEqual({userId: 1, expiresAt: 1});
    await User.updateOne({_id: teacher.id}, {$set: {deletionPendingAt: new Date()}});
    expect(await countClassRequests(teacher.id)).toBe(0);
    expect(await countClassInvitations(recipient.id)).toBe(0);
  } finally {vi.restoreAllMocks();}
});
