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
  await Promise.all([DictionaryEntry.init(), TeacherApplication.init(), CollectionReport.init(), SignCollection.init(), CollectionTeachingGrant.init()]);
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
  expect(response.body.data).toEqual({collectionRequests: 1});
});

it('omits sections for read-only staff and for missing read or management access', async () => {
  for (const permissions of [
    ['staff:access', 'dictionary:read', 'collections:read'],
    ['dictionary:write', 'collections:moderate'],
    ['collections:read', 'collections:moderate'],
  ]) {
    const actor = await account(permissions);
    expect((await read(actor.auth).expect(200)).body.data).toEqual({collectionRequests: 0});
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
  expect((await read(actor.auth).expect(200)).body.data).toEqual({contentReview: 1, collectionRequests: 0});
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
  expect((await read(actor.auth).expect(200)).body.data).toEqual({collections: 2, collectionRequests: 0});
});

it('excludes self-approval, includes only pending teacher applications and caps at 100', async () => {
  const actor = await account(['teachers:review']);
  const form = {displayName: 'Teacher', organisation: 'School', role: 'TEACHER'};
  await TeacherApplication.create([{...form, userId: actor.id}, {...form, userId: new Types.ObjectId(), status: 'APPROVED'}]);
  expect((await read(actor.auth).expect(200)).body.data).toEqual({teachers: 0, collectionRequests: 0});
  await TeacherApplication.insertMany(Array.from({length: 105}, () => ({...form, userId: new Types.ObjectId()})));
  expect((await read(actor.auth).expect(200)).body.data).toEqual({teachers: 100, collectionRequests: 0});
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
