import {legacyGuestResponse} from './guest-fixture';
import {beforeAll, afterAll, beforeEach, afterEach, it, expect, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import * as rewards from '../src/services/rewards.service';

let app: Awaited<ReturnType<typeof createApp>>, auth: string, other: string, userId: Types.ObjectId;
let topicId: Types.ObjectId, ids: Types.ObjectId[];
const url = () => `/api/v1/learning/topics/${topicId}/cursor`;
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await TopicEnrollment.init();
  const a = await legacyGuestResponse();
  const b = await legacyGuestResponse();
  auth = `Bearer ${a.body.data.tokens.accessToken}`; other = `Bearer ${b.body.data.tokens.accessToken}`;
  userId = new Types.ObjectId(a.body.data.user.id);
});
beforeEach(async () => {
  const topic = await Category.create({name: `Cursor ${new Types.ObjectId()}`, slug: `cursor-${new Types.ObjectId()}`, status: 'ACTIVE'});
  topicId = topic._id;
  ids = (await DictionaryEntry.create(Array.from({length: 25}, (_, i) => ({word: `Word ${String(i).padStart(2, '0')}`,
    definition: 'Cursor fixture', videoUrl: 'https://example.test/video.mp4', categoryId: topicId, createdBy: userId, status: 'PUBLISHED'})))).map(e => e._id);
  await TopicEnrollment.create({userId, topicId});
});
afterEach(async () => {
  vi.restoreAllMocks(); vi.unstubAllEnvs();
  await Promise.all([DictionaryEntry.deleteMany({categoryId: topicId}), Category.deleteOne({_id: topicId}),
    TopicEnrollment.deleteMany({topicId}), WordProgress.deleteMany({entryId: {$in: ids}}), LearningEvent.deleteMany({topicId})]);
});
afterAll(disconnectDatabase);
it('reads without creating enrollment and enforces owner/auth/strict validation', async () => {
  await request(app).get(url()).expect(401);
  await request(app).get(url()).set('Authorization', other).expect(404);
  await request(app).patch(url()).set('Authorization', other).send({entryId: ids[0], expectedVersion: 0}).expect(404);
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[0], expectedVersion: 0, userId}).expect(400);
  await request(app).patch(url()).set('Authorization', auth).send({entryId: 'bad', expectedVersion: -1}).expect(400);
  expect(await TopicEnrollment.countDocuments({topicId})).toBe(1);
});
it('starts from resume fallback, stores an exact word with server time and content version without progress/events', async () => {
  const initial = await request(app).get(url()).set('Authorization', auth).expect(200);
  expect(initial.body.data).toMatchObject({entryId: String(ids[0]), version: 0, page: 1, ordinal: 1, pageSize: 20, fallbackReason: 'NO_CURSOR'});
  const saved = await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[10], expectedVersion: 0}).expect(200);
  expect(saved.body.data).toMatchObject({entryId: String(ids[10]), version: 1, page: 1, ordinal: 11});
  expect(Date.parse(saved.body.data.updatedAt)).toBeGreaterThan(0);
  expect(saved.body.data.contentVersion).toBeTruthy();
  expect(await WordProgress.countDocuments({userId, topicId})).toBe(0);
  expect(await LearningEvent.countDocuments({userId, topicId})).toBe(0);
});
it('resumes word 21 on another client, handles reorder/archive and locates legacy identities without writes', async () => {
  await WordProgress.create(ids.slice(0, 20).map(entryId => ({userId, topicId, entryId, stage: 'REMEMBERED'})));
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[20], expectedVersion: 0}).expect(200);
  const resumed = await request(app).get(url()).set('Authorization', auth).expect(200);
  expect(resumed.body.data).toMatchObject({entryId: String(ids[20]), page: 2, ordinal: 21});
  await DictionaryEntry.updateOne({_id: ids[20]}, {$set: {word: 'AAA'}});
  const reordered = await request(app).get(url()).set('Authorization', auth).expect(200);
  expect(reordered.body.data).toMatchObject({entryId: String(ids[20]), page: 1, ordinal: 1, version: 1});
  const legacy = await request(app).get(`${url()}?entryId=${ids[10]}`).set('Authorization', auth).expect(200);
  expect(legacy.body.data).toMatchObject({entryId: String(ids[10]), ordinal: 12, version: 1});
  await DictionaryEntry.updateOne({_id: ids[20]}, {$set: {status: 'ARCHIVED'}});
  const archived = await request(app).get(url()).set('Authorization', auth).expect(200);
  expect(archived.body.data.fallbackReason).toBe('ENTRY_UNAVAILABLE');
  expect(archived.body.data.entryId).not.toBe(String(ids[20]));
});
it('rejects locked pages and unpublished/foreign entries, including inactive topics', async () => {
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[20], expectedVersion: 0}).expect(409);
  await DictionaryEntry.updateOne({_id: ids[1]}, {$set: {status: 'DRAFT'}});
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[1], expectedVersion: 0}).expect(404);
  await request(app).patch(url()).set('Authorization', auth).send({entryId: new Types.ObjectId(), expectedVersion: 0}).expect(404);
  await Category.updateOne({_id: topicId}, {$set: {status: 'ARCHIVED'}});
  await request(app).get(url()).set('Authorization', auth).expect(404);
});
it('uses existing per-entry progress after content changes topic without inventing progress', async () => {
  await WordProgress.create(ids.slice(0, 20).map(entryId => ({userId, topicId: new Types.ObjectId(), entryId, stage: 'REMEMBERED'})));
  const saved = await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[20], expectedVersion: 0}).expect(200);
  expect(saved.body.data).toMatchObject({entryId: String(ids[20]), ordinal: 21, page: 2});
  expect(await WordProgress.countDocuments({userId, entryId: {$in: ids}})).toBe(20);
});
it('uses compare-and-swap, returns latest cursor on conflicts and replays duplicate writes idempotently', async () => {
  const results = await Promise.all([0, 1].map(i => request(app).patch(url()).set('Authorization', auth).send({entryId: ids[i], expectedVersion: 0})));
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  const won = results.find(r => r.status === 200)!.body.data;
  expect(results.find(r => r.status === 409)!.body.data).toMatchObject({entryId: won.entryId, version: 1});
  const retry = await request(app).patch(url()).set('Authorization', auth).send({entryId: won.entryId, expectedVersion: 0}).expect(200);
  expect(retry.body.data).toEqual(won);
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[2], expectedVersion: 0}).expect(409);
});
it('has an owner-specific write limit independent of other learning endpoints', async () => {
  const learner = await legacyGuestResponse();
  const token = `Bearer ${learner.body.data.tokens.accessToken}`;
  await TopicEnrollment.create({userId: learner.body.data.user.id, topicId});
  // The limiter window is one minute of wall time; freeze Date so 60 slow requests on a loaded machine stay in it.
  vi.useFakeTimers({toFake: ['Date'], now: Date.now()});
  try {
    for (let i = 0; i < 60; i++) await request(app).patch(url()).set('Authorization', token)
      .send({entryId: ids[0], expectedVersion: i ? 1 : 0}).expect(200);
    await request(app).patch(url()).set('Authorization', token).send({entryId: ids[0], expectedVersion: 1}).expect(429);
  } finally {vi.useRealTimers();}
  await request(app).get(url()).set('Authorization', token).expect(200);
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[0], expectedVersion: 0}).expect(200);
}, 60000);
it('never evaluates rewards for a permanent-account cursor write', async () => {
  const account = await request(app).post('/api/v1/auth/register').send({email: `cursor-${new Types.ObjectId()}@example.test`,
    password: 'Fixture1234', displayName: 'Cursor owner'}).expect(201);
  await TopicEnrollment.create({userId: account.body.data.user.id, topicId});
  const evaluate = vi.spyOn(rewards, 'evaluateRewards');
  await request(app).patch(`${url()}/`).set('Authorization', `Bearer ${account.body.data.tokens.accessToken}`)
    .send({entryId: ids[0], expectedVersion: 0}).expect(200);
  await new Promise(resolve => setImmediate(resolve));
  expect(evaluate).not.toHaveBeenCalled();
});
it('exports the owner cursor and removes it with learning reset', async () => {
  const account = await request(app).post('/api/v1/auth/register').send({email: `cursor-export-${new Types.ObjectId()}@example.test`,
    password: 'Fixture1234', displayName: 'Export cursor'}).expect(201);
  const token = `Bearer ${account.body.data.tokens.accessToken}`;
  await TopicEnrollment.create({userId: account.body.data.user.id, topicId});
  await request(app).patch(url()).set('Authorization', token).send({entryId: ids[0], expectedVersion: 0}).expect(200);
  const exported = await request(app).get('/api/v1/users/data/export').set('Authorization', token).expect(200);
  expect(exported.body.data.enrollments.find((row: {topicId: string}) => row.topicId === String(topicId)).studyCursor)
    .toMatchObject({entryId: String(ids[0]), version: 1});
  await request(app).delete('/api/v1/users/data').set('Authorization', token).send({confirm: true}).expect(200);
  await request(app).get(url()).set('Authorization', token).expect(404);
});
it('returns an empty position safely after all published entries are archived', async () => {
  await request(app).patch(url()).set('Authorization', auth).send({entryId: ids[0], expectedVersion: 0}).expect(200);
  await DictionaryEntry.updateMany({categoryId: topicId}, {$set: {status: 'ARCHIVED'}});
  const result = await request(app).get(url()).set('Authorization', auth).expect(200);
  expect(result.body.data).toMatchObject({entryId: null, version: 1, ordinal: 0, page: 1, fallbackReason: 'ENTRY_UNAVAILABLE'});
});
