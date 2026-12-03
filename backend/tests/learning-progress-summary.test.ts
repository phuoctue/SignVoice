import { beforeAll, afterAll, it, expect } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Category, DictionaryEntry, User } from '../src/models';
import { TopicEnrollment, WordProgress } from '../src/models/Learning.model';
import { guestGrantBody } from './guest-fixture';

let app: Awaited<ReturnType<typeof createApp>>;
let auth: string, otherAuth: string, userId: Types.ObjectId;
const parentId = new Types.ObjectId(), archivedId = new Types.ObjectId();
const children = Array.from({ length: 105 }, () => new Types.ObjectId());
const words = Array.from({ length: 15 }, () => new Types.ObjectId());
beforeAll(async () => {
  await connectDatabase();
  app = await createApp();
  await Promise.all([TopicEnrollment.init(), WordProgress.init()]);
  const own = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  const other = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth = `Bearer ${own.body.data.tokens.accessToken}`;
  otherAuth = `Bearer ${other.body.data.tokens.accessToken}`;
  userId = new Types.ObjectId(own.body.data.user.id);
  const stamp = `progress-${parentId}`;
  await Category.create([
    { _id: parentId, name: 'Nhóm kiểm thử', slug: stamp },
    { _id: archivedId, parentId, name: 'Đã ẩn', slug: `${stamp}-archived`, status: 'ARCHIVED' },
    ...children.map((_id, i) => ({ _id, parentId, name: `Chủ đề ${i}`, slug: `${stamp}-${i}`, sortOrder: i })),
  ]);
  await DictionaryEntry.create([
    ...words.map((_id, i) => ({ _id, categoryId: children[0], word: `Từ ${String(i).padStart(2, '0')}`, definition: 'Kiểm thử', createdBy: userId, videoUrl: 'https://example.test/sign.mp4', status: i === 14 ? 'DRAFT' : 'PUBLISHED' })),
    ...children.slice(1).map(categoryId => ({ categoryId, word: 'Từ con', definition: 'Kiểm thử', createdBy: userId, videoUrl: 'https://example.test/sign.mp4', status: 'PUBLISHED' })),
    { categoryId: archivedId, word: 'Từ ẩn', definition: 'Kiểm thử', createdBy: userId, videoUrl: 'https://example.test/sign.mp4', status: 'PUBLISHED' },
  ]);
  await TopicEnrollment.create([{ userId, topicId: children[0] }, { userId, topicId: children[104] }]);
  await WordProgress.create([
    { userId, topicId: children[1], entryId: words[0], stage: 'LEARNING' },
    { userId, topicId: children[0], entryId: words[1], stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + 86400000) },
    { userId, topicId: children[0], entryId: words[2], stage: 'REMEMBERED', nextReviewAt: new Date(0) },
    { userId, topicId: children[0], entryId: words[14], stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + 86400000) },
  ]);
});
afterAll(async () => { await disconnectDatabase(); });

it('fits eleven never-opened words on one topic page without changing legacy LEARNING totals', async () => {
  const url = `/api/v1/learning/topics/${children[0]}`;
  const all = await request(app).get(url).set('Authorization', auth).expect(200);
  expect(all.body.data.summary).toEqual({ total: 14, learning: 12, unseen: 11, remembered: 1, review: 1 });
  expect(all.body.data.items.slice(0, 4).map((word: { displayStage: string }) => word.displayStage)).toEqual(['LEARNING', 'REMEMBERED', 'REVIEW', 'UNSEEN']);
  const unseen = await request(app).get(`${url}?stage=UNSEEN`).set('Authorization', auth).expect(200);
  expect(unseen.body.data.pagination).toMatchObject({ total: 11, pageSize: 20, pages: 1 });
  expect(unseen.body.data.items.map((word: { _id: string }) => word._id)).toEqual(words.slice(3, 14).map(String));
  expect(unseen.body.data.summary).toEqual(all.body.data.summary);
  const other = await request(app).get(`${url}?stage=UNSEEN`).set('Authorization', otherAuth).expect(200);
  expect(other.body.data.summary.unseen).toBe(14);
  expect(other.body.data.pagination.total).toBe(14);
});

it('paginates a twenty-three-word topic in stable twenty-word pages', async () => {
  const topicId = new Types.ObjectId();
  const entryIds = Array.from({ length: 23 }, () => new Types.ObjectId());
  await Category.create({ _id: topicId, name: 'Topic pagination', slug: `pagination-${topicId}` });
  await DictionaryEntry.create(entryIds.map((_id, i) => ({
    _id, categoryId: topicId, word: `Pagination ${String(i).padStart(2, '0')}`,
    definition: 'Pagination fixture', createdBy: userId, videoUrl: 'https://example.test/sign.mp4', status: 'PUBLISHED',
  })));
  const url = `/api/v1/learning/topics/${topicId}?stage=UNSEEN`;
  const first = await request(app).get(url).set('Authorization', auth).expect(200);
  const last = await request(app).get(`${url}&page=2`).set('Authorization', auth).expect(200);
  expect(first.body.data.pagination).toMatchObject({ page: 1, pageSize: 20, total: 23, pages: 2 });
  expect(last.body.data.pagination).toMatchObject({ page: 2, pageSize: 20, total: 23, pages: 2 });
  expect(first.body.data.items.map((word: { _id: string }) => word._id)).toEqual(entryIds.slice(0, 20).map(String));
  expect(last.body.data.items.map((word: { _id: string }) => word._id)).toEqual(entryIds.slice(20).map(String));
  expect(first.body.data.items.every((word: { studyPage: number }) => word.studyPage === 1)).toBe(true);
  expect(last.body.data.items.every((word: { studyPage: number }) => word.studyPage === 2)).toBe(true);
  expect(last.body.data.summary).toEqual(first.body.data.summary);
});

it('summarizes every active child including unenrolled children past 80, with bounded stable pagination', async () => {
  const url = `/api/v1/learning/progress/summary?parentId=${parentId}`;
  const first = await request(app).get(url).set('Authorization', auth).expect(200);
  expect(first.body.data.pagination).toMatchObject({ total: 105, pageSize: 25, pages: 5 });
  expect(first.body.data.items).toHaveLength(25);
  expect(first.body.data.items[0]).toMatchObject({ topic: { _id: String(children[0]) }, enrolled: true, completed: false,
    summary: { total: 14, unseen: 11, learning: 1, remembered: 1, review: 1 } });
  expect(first.body.data.items[1]).toMatchObject({ enrolled: false, completed: false, summary: { total: 1, unseen: 1, learning: 0, remembered: 0, review: 0 } });
  const last = await request(app).get(`${url}&page=5`).set('Authorization', auth).expect(200);
  expect(last.body.data.items).toHaveLength(5);
  expect(last.body.data.items[4]).toMatchObject({ topic: { _id: String(children[104]) }, enrolled: true });
  const other = await request(app).get(url).set('Authorization', otherAuth).expect(200);
  expect(other.body.data.items[0]).toMatchObject({ enrolled: false, summary: { unseen: 14, learning: 0, remembered: 0, review: 0 } });
  const global = await request(app).get('/api/v1/learning/progress/summary').set('Authorization', auth).expect(200);
  expect(global.body.data.items.find((row: { topic: { _id: string } }) => row.topic._id === String(children[0]))).toBeDefined();
});

it('guards summary access and validates bounds, parents and input', async () => {
  await request(app).get('/api/v1/learning/progress/summary').expect(401);
  for (const query of ['page=0', 'parentId=bad', 'pageSize=201', 'unknown=true']) {
    await request(app).get(`/api/v1/learning/progress/summary?${query}`).set('Authorization', auth).expect(400);
  }
  await request(app).get(`/api/v1/learning/progress/summary?parentId=${new Types.ObjectId()}`).set('Authorization', auth).expect(404);
  await request(app).get(`/api/v1/learning/progress/summary?parentId=${archivedId}`).set('Authorization', auth).expect(404);
});

it('counts completed only for enrolled nonempty topics and stops completion when review is due', async () => {
  const word = await DictionaryEntry.findOne({ categoryId: children[104] });
  await WordProgress.create({ userId, topicId: children[104], entryId: word!._id, stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + 86400000) });
  const url = `/api/v1/learning/progress/summary?parentId=${parentId}&page=5`;
  const completed = await request(app).get(url).set('Authorization', auth).expect(200);
  expect(completed.body.data.items[4]).toMatchObject({ completed: true, summary: { total: 1, unseen: 0, learning: 0, remembered: 1, review: 0 } });
  await WordProgress.updateOne({ userId, entryId: word!._id }, { $set: { nextReviewAt: new Date(0) } });
  const due = await request(app).get(url).set('Authorization', auth).expect(200);
  expect(due.body.data.items[4]).toMatchObject({ completed: false, summary: { remembered: 0, review: 1 } });
  const empty = await request(app).get(`/api/v1/learning/progress/summary?parentId=${children[0]}`).set('Authorization', auth).expect(200);
  expect(empty.body.data.items).toEqual([]);
  expect(empty.body.data.pagination.total).toBe(0);
});

it('F7 throttles summary GET traffic by authenticated user with a friendly 429', async () => {
  const responses = await Promise.all(Array.from({length: 61}, () => request(app).get('/api/v1/learning/progress/summary?page=0').set('Authorization', otherAuth)));
  expect(responses.some(r => r.status === 429 && r.body.error.code === 'PROGRESS_SUMMARY_RATE_LIMITED')).toBe(true);
  expect(responses.every(r => [400, 429].includes(r.status))).toBe(true);
  await request(app).get(`/api/v1/learning/progress/summary?parentId=${parentId}`).set('Authorization', auth).expect(200);
});

it('does not allow expired guests to read private summaries or UNSEEN filters', async () => {
  await User.collection.updateOne({ _id: userId }, { $set: { guestGrantedAt: new Date(Date.now() - 601000) } });
  const denied = await request(app).get(`/api/v1/learning/progress/summary?parentId=${parentId}`).set('Authorization', auth).expect(403);
  expect(denied.body.error.code).toBe('GUEST_TRIAL_EXPIRED');
  await request(app).get(`/api/v1/learning/topics/${children[0]}?stage=UNSEEN`).set('Authorization', auth).expect(403);
});
