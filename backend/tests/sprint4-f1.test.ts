import {beforeAll, afterAll, it, expect} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry, User} from '../src/models';
import {WordProgress, TopicEnrollment} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';

let app: Awaited<ReturnType<typeof createApp>>, auth: string, userId: Types.ObjectId, topicId: string;
const api = '/api/v1';
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const email = `f1-${Date.now()}@example.test`, password = 'Sprint4F1Test123!';
  const user = await request(app).post(`${api}/auth/register`).send({email, password, displayName: 'F1 regression'}).expect(201);
  userId = new Types.ObjectId(user.body.data.user.id);
  await User.updateOne({_id: userId}, {$set: {role: 'ADMIN'}});
  auth = `Bearer ${(await request(app).post(`${api}/auth/login`).send({email, password}).expect(200)).body.data.tokens.accessToken}`;
  topicId = String((await Category.create({name: 'F1 topic', slug: `f1-${Date.now()}`}))._id);
});
afterAll(async () => { await disconnectDatabase(); });
const entry = (extra = {}) => DictionaryEntry.create({word: 'F1 word', definition: 'F1 definition', categoryId: topicId,
  createdBy: userId, status: 'DRAFT', videoUrl: 'https://example.com/video.mp4', ...extra});

it('rejects missing managed media without saving any other fields, including create and images', async () => {
  const word = await entry();
  const missing = `http://localhost:4211/sign-media/${'f'.repeat(64)}.mp4`;
  for (const body of [{videoUrl: missing}, {thumbnailUrl: missing.replace('.mp4', '-1.jpg')}, {imageUrls: [missing.replace('.mp4', '-1.jpg')]}]) {
    const response = await request(app).patch(`${api}/dictionary/${word._id}`).set('Authorization', auth)
      .send({...body, definition: 'Must never save this'}).expect(422);
    expect(response.body.error.code).toBe('MANAGED_MEDIA_NOT_FOUND');
    expect((await DictionaryEntry.findById(word._id))!.definition).toBe('F1 definition');
    expect((await DictionaryEntry.findById(word._id))!.videoUrl).toBe(word.videoUrl);
  }
  await request(app).post(`${api}/dictionary`).set('Authorization', auth).send({word: 'Bad media', definition: 'Invalid media URL', categoryId: topicId, videoUrl: missing}).expect(422);
  await request(app).patch(`${api}/dictionary/${word._id}`).set('Authorization', auth)
    .send({videoUrl: 'https://example.com/other.mp4'}).expect(200);
});

it('rejects stale and duplicate decisions and permits only one concurrent decision', async () => {
  const word = await entry();
  const url = `${api}/staff/content/${word._id}`;
  await request(app).post(`${url}/reject`).set('Authorization', auth).send({reason: ' '}).expect(400);
  await request(app).post(`${url}/approve`).set('Authorization', auth).send({}).expect(200);
  await request(app).post(`${url}/reject`).set('Authorization', auth).send({reason: 'Stale screen'}).expect(409);
  expect((await DictionaryEntry.findById(word._id))!.status).toBe('PUBLISHED');
  await request(app).post(`${url}/approve`).set('Authorization', auth).send({}).expect(409);
  const second = await entry();
  const decisions = await Promise.all(['reject', 'approve'].map(action => request(app)
    .post(`${api}/staff/content/${second._id}/${action}`).set('Authorization', auth).send({reason: 'Needs revision'})));
  expect(decisions.map(r => r.status).sort()).toEqual([200, 409]);
  const third = await entry();
  await request(app).post(`${api}/staff/content/${third._id}/reject`).set('Authorization', auth).send({reason: 'Revise'}).expect(200);
  await request(app).post(`${api}/staff/content/${third._id}/reject`).set('Authorization', auth).send({reason: 'Duplicate'}).expect(409);
  await request(app).patch(`${api}/dictionary/${third._id}`).set('Authorization', auth).send({definition: 'Revised definition'}).expect(200);
  await request(app).post(`${api}/staff/content/${third._id}/approve`).set('Authorization', auth).send({}).expect(200);
});

it('creates, lists and moves category children; rejects missing parents, cycles and deleting a parent', async () => {
  const create = (body: object) => request(app).post(`${api}/admin/categories`).set('Authorization', auth).send(body);
  const child = await create({name: 'F1 child', slug: 'f1-child', parentId: topicId}).expect(201);
  const id = child.body.data._id;
  expect(child.body.data.parentId).toBe(topicId);
  const list = await request(app).get(`${api}/admin/categories`).set('Authorization', auth).expect(200);
  expect(list.body.data.find((c: {_id: string}) => c._id === id).parentId).toBe(topicId);
  await create({name: 'F1 orphan', slug: 'f1-orphan', parentId: String(new Types.ObjectId())}).expect(400);
  await request(app).patch(`${api}/admin/categories/${topicId}`).set('Authorization', auth).send({parentId: id}).expect(400);
  await request(app).patch(`${api}/admin/categories/${id}`).set('Authorization', auth).send({parentId: id}).expect(400);
  await request(app).patch(`${api}/admin/categories/${id.toUpperCase()}`).set('Authorization', auth).send({parentId: id}).expect(400);
  await request(app).delete(`${api}/admin/categories/${topicId}`).set('Authorization', auth).expect(409);
  await request(app).patch(`${api}/admin/categories/${id}`).set('Authorization', auth).send({parentId: null}).expect(200);
  expect((await Category.findById(id))!.parentId).toBeNull();
});

it('enforces locked pages without progress/history writes and unlocks after completing the prior page', async () => {
  const topic = await Category.create({name: 'F1 sequential', slug: 'f1-sequential'});
  const words = await DictionaryEntry.create(Array.from({length: 21}, (_, i) => ({word: `Word ${String(i).padStart(2, '0')}`,
    definition: 'Sequential definition', categoryId: topic._id, createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.com/no-template.mp4'})));
  await TopicEnrollment.create({userId, topicId: topic._id});
  const patch = (id: Types.ObjectId) => request(app).patch(`${api}/learning/words/${id}/progress`).set('Authorization', auth).send({stage: 'REMEMBERED'});
  const denied = await patch(words[20]._id).expect(409);
  expect(denied.body.error.code).toBe('LESSON_PAGE_LOCKED');
  expect(await WordProgress.exists({userId, entryId: words[20]._id})).toBeNull();
  expect(await LearningEvent.exists({userId, entryId: words[20]._id})).toBeNull();
  for (const word of words.slice(0, 20)) await patch(word._id).expect(200);
  await patch(words[20]._id).expect(200);
  await patch(words[20]._id).expect(200);
});
