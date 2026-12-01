import { beforeAll, afterAll, it, expect } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Category, DictionaryEntry } from '../src/models';
import { WordProgress } from '../src/models/Learning.model';
import { SentenceUnit } from '../src/models/SentenceUnit.model';
import { SentenceExercise, SentenceProgress } from '../src/models/SentenceProgress.model';
import {startSentenceExercise, answerSentence, sentenceReviewDue, sentenceReviewCount} from '../src/services/sentence-learning.service';
import { guestGrantBody } from './guest-fixture';

let app: Awaited<ReturnType<typeof createApp>>;
let auth: string, other: string, userId: Types.ObjectId, topicId: Types.ObjectId;
let entries: Types.ObjectId[], unitId: string;
const base = '/api/v1/learning';
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([SentenceUnit.init(), SentenceProgress.init(), SentenceExercise.init(), WordProgress.init()]);
  const a = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  const b = await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201);
  auth = `Bearer ${a.body.data.tokens.accessToken}`; other = `Bearer ${b.body.data.tokens.accessToken}`;
  userId = new Types.ObjectId(a.body.data.user.id);
  const topic = await Category.create({ name: 'Câu kiểm thử', slug: `sentence-${Date.now()}`, status: 'ACTIVE' });
  topicId = topic._id;
  const words = await DictionaryEntry.create(Array.from({ length: 12 }, (_, i) => ({ word: `Từ ${i}`, definition: 'Định nghĩa kiểm thử',
    categoryId: topicId, createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.org/a.mp4' })));
  entries = words.map(w => w._id);
  const units = await SentenceUnit.create(Array.from({ length: 5 }, (_, i) => ({ topicId, order: i + 1, title: `Không được lộ nghĩa ${i}`,
    vietnameseMeaning: `Nghĩa số ${i}`, signGloss: 'Không được lộ gloss', constituentEntryIds: entries, type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED',
    status: i === 4 ? 'DRAFT_NO_MEDIA' : 'PUBLISHED', videoUrl: i === 4 ? '' : 'https://example.org/sentence.mp4', license: 'MIT' })));
  unitId = String(units[0]._id);
  await WordProgress.create(entries.slice(0, 10).map(entryId => ({userId, entryId, topicId, stage: 'REMEMBERED'})));
  await SentenceProgress.create({userId, unitId, contentVersion: 1, unlockedAt: new Date()});
}, 90000);
afterAll(async () => { await disconnectDatabase(); });

it('first correct learning answer schedules +3 days and early repetition cannot farm review steps', async () => {
  for (const correct of [false, true, true]) {
    const e = await startSentenceExercise(userId, new Types.ObjectId(unitId), 'WATCH_AND_PICK_MEANING');
    const stored = await SentenceExercise.findById(e.exerciseId).select('+correctOptionId');
    const choiceId = correct ? stored!.correctOptionId : e.options.find(o => o.id !== stored!.correctOptionId)!.id;
    await answerSentence(userId, new Types.ObjectId(unitId), {exerciseId: e.exerciseId, choiceId});
    const p = await SentenceProgress.findOne({userId, unitId});
    if (!correct) {expect(p!.nextReviewAt).toBeNull(); expect(await sentenceReviewCount(userId)).toBe(0);}
    else {expect(p!.reviewStep).toBe(1); expect(p!.stage).toBe('REMEMBERED'); expect(+p!.nextReviewAt! - Date.now()).toBeGreaterThan(2.99 * 86400000);}
  }
});
it('schedules mastered sentences for due review, caps practice, advances and regresses review', async () => {
  const due = () => request(app).get(`${base}/sentences/review-due`).set('Authorization', auth);
  expect((await due().expect(200)).body.data.summary.due).toBe(0);
  const p = await SentenceProgress.findOne({userId, unitId});
  await SentenceProgress.updateOne({_id: p!._id}, {$set: {firstTryCorrect: 1, reviewStep: 4, nextReviewAt: new Date(0)}});
  expect((await due().expect(200)).body.data.summary.due).toBe(1);
  const list = (await due()).body.data;
  expect(list.units[0]).not.toHaveProperty('vietnameseMeaning');
  expect(list.units[0]).not.toHaveProperty('signGloss');
  const summary = await request(app).get(`${base}/progress`).set('Authorization', auth).expect(200);
  expect(summary.body.data.summary.sentenceReview).toBe(1);
  for (const [correct, expectedStep] of [[false, 2], [true, 3]] as const) {
    const e = (await request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({type: 'WATCH_AND_PICK_MEANING', mode: 'REVIEW'}).expect(201)).body.data;
    const stored = await SentenceExercise.findById(e.exerciseId).select('+correctOptionId');
    const choiceId = correct ? stored!.correctOptionId : e.options.find((o: {id: string}) => o.id !== stored!.correctOptionId).id;
    const body = {exerciseId: e.exerciseId, choiceId};
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send(body).expect(200);
    await request(app).post(`${base}/sentences/${unitId}/answer`).set('Authorization', auth).send(body).expect(200);
    const progress = await SentenceProgress.findById(p!._id);
    expect(progress!.reviewStep).toBe(expectedStep);
    if (!correct) expect(progress!.nextReviewAt).toBeNull();
  }
  expect((await due()).body.data.summary.due).toBe(0);
  await request(app).post(`${base}/sentences/${unitId}/exercises`).set('Authorization', auth).send({type: 'WATCH_AND_PICK_MEANING', mode: 'REVIEW'}).expect(409);
  await SentenceProgress.updateOne({_id: p!._id}, {$set: {nextReviewAt: new Date(0)}});
  for (const update of [{status: 'DRAFT_NO_MEDIA'}, {contentVersion: 2}, {videoUrl: ''}]) {
    await SentenceUnit.updateOne({_id: unitId}, {$set: update});
    expect((await due()).body.data.summary.due).toBe(0);
    await SentenceUnit.updateOne({_id: unitId}, {$set: {status: 'PUBLISHED', contentVersion: 1, videoUrl: 'https://example.org/sentence.mp4'}});
  }
  expect((await due().expect(200)).body.data.summary.due).toBe(1);
  await request(app).get(`${base}/sentences/review-due`).expect(401);
  await request(app).get(`${base}/sentences/review-due?limit=101`).set('Authorization', auth).expect(400);
  await request(app).get(`${base}/sentences/review-due?userId=${userId}`).set('Authorization', auth).expect(400);
  expect((await request(app).get(`${base}/sentences/review-due`).set('Authorization', other).expect(200)).body.data.summary.due).toBe(0);
});

it('bounds lists independently of counts and excludes inactive topics and missing constituents', async () => {
  const units = await SentenceUnit.find({topicId, status: 'PUBLISHED'});
  for (const unit of units) await SentenceProgress.findOneAndUpdate({userId, unitId: unit._id, contentVersion: unit.contentVersion}, {$set: {unlockedAt: new Date(), firstTryCorrect: 1, nextReviewAt: new Date(0)}}, {upsert: true});
  const result = await sentenceReviewDue(userId, 1, topicId);
  expect(result.units).toHaveLength(1); expect(result.summary.due).toBe(4);
  await Category.updateOne({_id: topicId}, {$set: {status: 'ARCHIVED'}});
  expect(await sentenceReviewCount(userId)).toBe(0);
  await Category.updateOne({_id: topicId}, {$set: {status: 'ACTIVE'}});
  await DictionaryEntry.updateOne({_id: entries[0]}, {$set: {status: 'DRAFT'}});
  expect(await sentenceReviewCount(userId)).toBe(0);
});
