import {beforeAll, afterAll, it, expect} from 'vitest';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {createApp} from '../src/app';
import {createSignMediaRouter} from '../src/routes/sign-media.routes';
import {Category, DictionaryEntry} from '../src/models';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceProgress, SentenceExercise} from '../src/models/SentenceProgress.model';
import {WordProgress} from '../src/models/Learning.model';
import {guestGrantBody} from './guest-fixture';

let app: Awaited<ReturnType<typeof createApp>>, token: string, userId: Types.ObjectId, topicId: Types.ObjectId;
let entryId: Types.ObjectId;
const folder = mkdtempSync(path.join(tmpdir(), 'sentence-publication-'));
const media = express().use('/sign-media', createSignMediaRouter(folder));
const units: InstanceType<typeof SentenceUnit>[] = [];
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([SentenceUnit.init(), SentenceProgress.init(), SentenceExercise.init(), WordProgress.init()]);
  const guest = (await request(app).post('/api/v1/auth/guest').send(guestGrantBody()).expect(201)).body.data;
  token = `Bearer ${guest.tokens.accessToken}`; userId = new Types.ObjectId(guest.user.id);
  topicId = (await Category.create({name: 'Nguồn câu', slug: `publication-${Date.now()}`}))._id;
  entryId = (await DictionaryEntry.create({word: 'Từ', definition: 'Từ mẫu', categoryId: topicId, createdBy: userId,
    status: 'PUBLISHED', videoUrl: 'https://example.org/word.mp4'}))._id;
  for (const reviewStatus of ['OWNER_APPROVED', 'NEEDS_EXPERT_REVIEW']) {
    for (const license of ['MIT', 'THIRD_PARTY_UNCLEARED', 'OWNER_RECORDED']) {
      const mediaId = String(units.length + 1).padStart(64, '0');
      units.push(await SentenceUnit.create({topicId, order: units.length + 1, title: 'Không lộ đáp án',
        vietnameseMeaning: `Nghĩa ${units.length}`, signGloss: 'PRIVATE_GLOSS', constituentEntryIds: [entryId],
        type: 'SENTENCE', reviewStatus, license, status: 'PUBLISHED', mediaId,
        videoUrl: `/sign-media/${mediaId}.mp4`, attribution: 'Kênh mẫu', source: 'https://example.org/original'}));
      writeFileSync(path.join(folder, mediaId + '.mp4'), '0123456789');
    }
  }
}, 90000);
afterAll(async () => {await disconnectDatabase(); rmSync(folder, {recursive: true, force: true});});

it('C2-b lists all approved publication policies, preserves locks, and returns credits on every unit', async () => {
  const url = `/api/v1/learning/topics/${topicId}/sentences`;
  const locked = (await request(app).get(url).set('Authorization', token).expect(200)).body.data;
  expect(locked.summary).toMatchObject({total: 6, unlocked: 0});
  for (const row of locked.units) {
    expect(row).toMatchObject({locked: true, lockReason: 'WORDS_REQUIRED', attribution: 'Kênh mẫu', source: 'https://example.org/original'});
    expect(['OWNER_APPROVED', 'NEEDS_EXPERT_REVIEW']).toContain(row.reviewStatus);
    for (const key of ['videoUrl', 'vietnameseMeaning', 'signGloss', 'allowedOrderings']) expect(row).not.toHaveProperty(key);
  }
  // Owner policy: the learning lock protects exercises/progress, while published MP4s are public.
  for (const unit of units) {
    await request(app).post(`/api/v1/learning/sentences/${unit._id}/exercises`)
      .set('Authorization', token).send({type: 'WATCH_AND_PICK_MEANING'}).expect(409);
    const response = await request(media).get(unit.videoUrl).expect(200)
      .expect('Cache-Control', 'public, max-age=300, must-revalidate');
    expect(Buffer.from(response.body).toString()).toBe('0123456789');
    await request(media).get(unit.videoUrl).set('Range', 'bytes=2-5').expect(206);
    await request(media).get(unit.videoUrl).set('Authorization', token).expect(200);
  }
  await WordProgress.create({userId, entryId, topicId, stage: 'REMEMBERED'});
  const unlocked = (await request(app).get(url).set('Authorization', token).expect(200)).body.data;
  expect(unlocked.summary).toMatchObject({total: 6, unlocked: 6});
  for (const unit of units) {
    const receipt = (await request(app).post(`/api/v1/learning/sentences/${unit._id}/exercises`)
      .set('Authorization', token).send({type: 'WATCH_AND_PICK_MEANING'}).expect(201)).body.data;
    const stored = await SentenceExercise.findById(receipt.exerciseId).select('+correctOptionId');
    await request(app).post(`/api/v1/learning/sentences/${unit._id}/answer`).set('Authorization', token)
      .send({exerciseId: receipt.exerciseId, choiceId: stored!.correctOptionId}).expect(200);
  }
});

it('C2-b serves only matching published sentence MP4s, rechecks withdrawals, and retains byte ranges', async () => {
  for (const unit of units) {
    const response = await request(media).get(unit.videoUrl).set('Range', 'bytes=2-5').expect(206);
    expect(response.headers['content-range']).toBe('bytes 2-5/10');
    expect(Buffer.from(response.body).toString()).toBe('2345');
  }
  const unit = units[1];
  const cached = await request(media).get(unit.videoUrl).expect(200);
  await SentenceUnit.updateOne({_id: unit._id}, {$set: {status: 'DRAFT_NO_MEDIA'}});
  await request(media).get(unit.videoUrl).expect(404);
  await request(media).get(unit.videoUrl).set('If-None-Match', cached.headers.etag).expect(404);
  await request(media).get(unit.videoUrl).set('If-Modified-Since', cached.headers['last-modified']).expect(404);
  await request(media).get(unit.videoUrl).set('Range', 'bytes=2-5').expect(404);
  await request(media).head(unit.videoUrl).expect(404);
  await SentenceUnit.updateOne({_id: unit._id}, {$set: {status: 'PUBLISHED'}});
  await request(media).get(unit.videoUrl).expect(200);
  for (const patch of [{license: 'UNKNOWN'}, {reviewStatus: 'UNKNOWN'}, {videoUrl: ''}, {mediaId: 'e'.repeat(64)},
    {videoUrl: `/sign-media/${'e'.repeat(64)}.mp4`}]) {
    await SentenceUnit.updateOne({_id: unit._id}, {$set: patch});
    await request(media).get(unit.videoUrl).expect(404);
    await SentenceUnit.updateOne({_id: unit._id}, {$set: {
      license: unit.license, reviewStatus: unit.reviewStatus, videoUrl: unit.videoUrl, mediaId: unit.mediaId,
    }});
  }
  for (const file of ['secret.mp4', '..%2fsecret.mp4', units[0].mediaId + '-1.mp4', units[0].mediaId + '.jpg']) {
    await request(media).get('/sign-media/' + file).expect(404);
  }
  const unknown = 'd'.repeat(64) + '.mp4';
  writeFileSync(path.join(folder, unknown), 'unreferenced');
  await request(media).get('/sign-media/' + unknown).expect(404);
});

it('C2-b excludes drafts, archives, blank/null/missing media and unapproved policies from list, summary, unlock and media', async () => {
  const variants = [{status: 'DRAFT_NO_MEDIA'}, {status: 'ARCHIVED'}, {videoUrl: ''}, {videoUrl: '   '},
    {videoUrl: null}, {license: 'UNKNOWN'}, {reviewStatus: 'UNKNOWN'}];
  const invalid = [];
  for (const [index, variant] of variants.entries()) {
    const id = new Types.ObjectId(), mediaId = String(100 + index).padStart(64, '0');
    const row = {topicId, order: 100 + index, title: 'DRAFT_PRIVATE', vietnameseMeaning: 'PRIVATE', type: 'SENTENCE',
      constituentEntryIds: [entryId], status: 'PUBLISHED', reviewStatus: 'NEEDS_EXPERT_REVIEW', license: 'MIT',
      mediaId, videoUrl: `/sign-media/${mediaId}.mp4`, ...variant};
    await SentenceUnit.collection.insertOne({_id: id, ...row}); invalid.push({id, mediaId});
    writeFileSync(path.join(folder, mediaId + '.mp4'), 'private');
  }
  const missingId = new Types.ObjectId(), missingMediaId = 'f'.repeat(64);
  await SentenceUnit.collection.insertOne({_id: missingId, topicId, order: 999, title: 'DRAFT_PRIVATE', status: 'PUBLISHED',
    reviewStatus: 'NEEDS_EXPERT_REVIEW', license: 'MIT', mediaId: missingMediaId, constituentEntryIds: [entryId], type: 'SENTENCE', vietnameseMeaning: 'PRIVATE'});
  invalid.push({id: missingId, mediaId: missingMediaId}); writeFileSync(path.join(folder, missingMediaId + '.mp4'), 'private');
  const listed = (await request(app).get(`/api/v1/learning/topics/${topicId}/sentences`).set('Authorization', token).expect(200)).body.data;
  expect(listed.units).toHaveLength(6); expect(JSON.stringify(listed)).not.toContain('PRIVATE');
  const summary = (await request(app).get(`/api/v1/learning/topics/${topicId}/sentences/summary`).set('Authorization', token).expect(200)).body.data;
  expect(summary.total).toBe(6);
  for (const row of invalid) {
    await request(media).get(`/sign-media/${row.mediaId}.mp4`).expect(404);
    await request(media).get(`/sign-media/${row.mediaId}.mp4`).set('Range', 'bytes=0-3').expect(404);
    await request(media).head(`/sign-media/${row.mediaId}.mp4`).expect(404);
    await request(app).post(`/api/v1/learning/sentences/${row.id}/exercises`).set('Authorization', token)
      .send({type: 'WATCH_AND_PICK_MEANING'}).expect(404);
  }
  expect(await SentenceProgress.countDocuments({unitId: {$in: invalid.map(row => row.id)}})).toBe(0);
});
