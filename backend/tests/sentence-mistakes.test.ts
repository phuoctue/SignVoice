import {beforeAll, afterAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceExercise, SentenceProgress} from '../src/models/SentenceProgress.model';

let app: Awaited<ReturnType<typeof createApp>>, auth: string, other: string, userId: Types.ObjectId;
let unit: InstanceType<typeof SentenceUnit>;
const base = '/api/v1/learning/mistakes/sentences';
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const a = await legacyGuestResponse(), b = await legacyGuestResponse();
  auth = `Bearer ${a.body.data.tokens.accessToken}`; other = `Bearer ${b.body.data.tokens.accessToken}`;
  userId = new Types.ObjectId(a.body.data.user.id);
});
beforeEach(async () => {
  await Promise.all([SentenceExercise.deleteMany({}), SentenceProgress.deleteMany({}), SentenceUnit.deleteMany({}), Category.deleteMany({})]);
  const topic = await Category.create({name: 'Câu', slug: 'sentence-mistakes'});
  const word = await DictionaryEntry.create({word: 'Từ', definition: 'Nghĩa', categoryId: topic._id, status: 'PUBLISHED', createdBy: userId, videoUrl: 'https://example.org/word.mp4'});
  unit = await SentenceUnit.create({topicId: topic._id, order: 1, title: 'Câu 1', vietnameseMeaning: 'private meaning',
    type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'PUBLISHED', contentVersion: 2, license: 'MIT',
    constituentEntryIds: [word._id], videoUrl: '/uploads/sentence.mp4'});
  await SentenceProgress.create({userId, unitId: unit._id, contentVersion: 2, unlockedAt: new Date()});
});
afterAll(disconnectDatabase);
async function receipt(correct: boolean, hours: number, type = 'WATCH_AND_PICK_MEANING', version = 2) {
  return SentenceExercise.create({userId, unitId: unit._id, contentVersion: version, type, correct,
    answeredAt: new Date(Date.now() - hours * 3600000), expiresAt: new Date(Date.now() - hours * 3600000 + 300000),
    purgeAt: new Date(Date.now() + 86400000), submission: 'private submission', correctOptionId: 'private key'});
}
async function list(query = '', token = auth) {
  return (await request(app).get(base + query).set('Authorization', token).expect(200)).body.data;
}
it('auth, pagination and strict seven-day expiry even before TTL cleanup', async () => {
  await request(app).get(base).expect(401);
  for (const query of ['?page=0', '?pageSize=51', '?days=90']) await request(app).get(base + query).set('Authorization', auth).expect(400);
  await receipt(false, 169);
  const expired = await receipt(false, 1); await SentenceExercise.updateOne({_id: expired._id}, {$set: {purgeAt: new Date(0)}});
  expect(await list()).toMatchObject({windowDays: 7, items: [], counts: {total: 0, unresolved: 0, resolved: 0, unavailable: 0}});
});
it('groups by unit/version, labels sentence/topic/types and never exposes exercise answer keys', async () => {
  await SentenceUnit.updateOne({_id: unit._id}, {$set: {vietnameseMeaning: 'Xin chào, bạn khỏe không?'}});
  await receipt(false, 6); await receipt(false, 5, 'ARRANGE_SIGNS'); await receipt(true, 4);
  let data = await list();
  expect(data.items[0]).toMatchObject({unitId: String(unit._id), contentVersion: 2, resolved: false, available: true, attempts: 3, misses: 2,
    title: 'Xin chào, bạn khỏe không?', topicName: 'Câu', exerciseTypes: ['WATCH_AND_PICK_MEANING', 'ARRANGE_SIGNS']});
  await receipt(true, 3, 'ARRANGE_SIGNS');
  data = await list(); expect(data.counts).toEqual({total: 1, unresolved: 0, resolved: 1, unavailable: 0});
  expect(JSON.stringify(data)).not.toMatch(/private|submission|options|allowedOrderings|correctOptionId/);
  expect((await list('', other)).items).toEqual([]);
  await SentenceExercise.deleteMany({userId}); await SentenceProgress.deleteMany({userId});
  expect((await list()).items).toEqual([]);
});
it('keeps stale, archived and reset items visible but outside actionable counts', async () => {
  await receipt(false, 5, 'WATCH_AND_PICK_MEANING', 1); await receipt(false, 4);
  let data = await list('?pageSize=1');
  expect(data.pagination).toMatchObject({total: 2, totalPages: 2});
  expect(data.counts).toEqual({total: 1, unresolved: 1, resolved: 0, unavailable: 1});
  expect((await list('?page=2&pageSize=1')).items[0]).toMatchObject({contentVersion: 1, available: false, unavailableReason: 'VERSION_CHANGED'});
  expect(JSON.stringify((await list('?page=2&pageSize=1')).items)).not.toContain('private meaning');
  await SentenceUnit.updateOne({_id: unit._id}, {$set: {status: 'ARCHIVED'}});
  data = await list(); expect(data.counts.unresolved).toBe(0); expect(data.counts.unavailable).toBe(2);
  expect(data.items.every((item: {available: boolean}) => !item.available)).toBe(true);
  await SentenceUnit.updateOne({_id: unit._id}, {$set: {status: 'PUBLISHED'}}); await SentenceProgress.deleteMany({userId});
  expect((await list()).items.find((item: {contentVersion: number}) => item.contentVersion === 2)).toMatchObject({unavailableReason: 'PROGRESS_RESET'});
});

it('reads multiple sentence labels in one budgeted aggregation without per-row queries', async () => {
  await receipt(false, 1);
  const second = await SentenceUnit.create({...unit.toObject(), _id: new Types.ObjectId(), order: 2,
    vietnameseMeaning: 'Tôi muốn uống nước.'});
  await SentenceProgress.create({userId, unitId: second._id, contentVersion: 2, unlockedAt: new Date()});
  await SentenceExercise.create({userId, unitId: second._id, contentVersion: 2, type: 'ARRANGE_SIGNS', correct: false,
    answeredAt: new Date(), expiresAt: new Date(Date.now() + 300000), purgeAt: new Date(Date.now() + 86400000)});
  const aggregate = vi.spyOn(SentenceExercise, 'aggregate');
  const unitReads = vi.spyOn(SentenceUnit, 'find'), topicReads = vi.spyOn(Category, 'find');
  try {
    const data = await list();
    expect(data.items).toHaveLength(2);
    expect(data.items.find((row: {unitId: string}) => row.unitId === String(second._id))).toMatchObject({
      title: 'Tôi muốn uống nước.', topicName: 'Câu', exerciseTypes: ['ARRANGE_SIGNS']});
    expect(aggregate).toHaveBeenCalledTimes(1);
    expect(aggregate.mock.results[0].value.options.maxTimeMS).toBe(1500);
    expect(unitReads).not.toHaveBeenCalled(); expect(topicReads).not.toHaveBeenCalled();
  } finally {vi.restoreAllMocks();}
});
