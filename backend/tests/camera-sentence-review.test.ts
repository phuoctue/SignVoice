import {createHash} from 'node:crypto';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import mongoose, {Types} from 'mongoose';
import {legacyGuestResponse} from './guest-fixture';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry} from '../src/models';
import {TopicEnrollment, WordProgress} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceProgress} from '../src/models/SentenceProgress.model';
import {User} from '../src/models/User.model';
import {TeacherApplication} from '../src/models/TeacherApplication.model';
import {Assignment, AssignmentProgress, Classroom, ClassMembership} from '../src/models/Class.model';
import {SignCollection} from '../src/models/SignCollection.model';
import {classConsentVersion} from '../src/services/class-policy';

vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {...actual, access: vi.fn(actual.access)};
});
const scratch = mkdtempSync(path.join(tmpdir(), 'signvoice-rvbe-'));
const hashes = [0, 1].map(i => createHash('sha256').update(`rvbe-${i}`).digest('hex'));
let app: Awaited<ReturnType<typeof createApp>>, auth: string, otherAuth: string, userId: Types.ObjectId;
let topicId: Types.ObjectId, ids: Types.ObjectId[], unitId: Types.ObjectId;
const sentencePath = () => `/api/v1/learning/sentences/${unitId}/camera-review`;
const selfWords = () => ids.map(entryId => ({entryId: String(entryId), source: 'SELF_CHECK', outcome: 'PASS', bypassReason: 'NO_CAMERA'}));
const submission = (extra: Record<string, unknown> = {}) => ({attemptId: 'sentence_0001', contentVersion: 1,
  progressAttempts: 0, mode: 'REVIEW', words: selfWords(), ...extra});
const start = (extra: Record<string, unknown> = {}) => request(app).post('/api/v1/learning/review/start')
  .set('Authorization', auth).send({format: 'CAMERA', minutes: 5, ...extra});
const capture = (quizId: string, entryId: string, extra: Record<string, unknown> = {}) => request(app)
  .patch(`/api/v1/learning/quizzes/${quizId}/captures`).set('Authorization', auth)
  .send({entryId, recognizedLabel: '', selfCheck: true, correct: true, bypassReason: 'NO_CAMERA', ...extra});
const recordCamera = (entryId: Types.ObjectId, attemptId: string, passed = true, wordTopic = topicId, extra: Record<string, unknown> = {}) => request(app)
  .post(`/api/v1/learning/topics/${wordTopic}/camera-attempts`).set('Authorization', auth)
  .send({attemptId, entryId: String(entryId), score: passed ? .95 : .1, quality: .95, durationMs: 4000,
    templateVersion: '1', scorerVersion: 'landmark-dtw-v5', outcome: passed ? 'PASS' : 'FAIL', ...extra});

async function assignedFixture(kind: 'COLLECTION' | 'SENTENCES' = 'COLLECTION') {
  const teacherData = (await legacyGuestResponse()).body.data;
  const teacherId = new Types.ObjectId(teacherData.user.id);
  await User.updateMany({_id: {$in: [teacherId, userId]}}, {$set: {isGuest: false}});
  await TeacherApplication.create({userId: teacherId, displayName: 'Teacher', organisation: 'School', role: 'TEACHER', status: 'APPROVED'});
  const classroom = await Classroom.create({ownerUserId: teacherId, name: 'Camera homework', consentVersion: classConsentVersion});
  await ClassMembership.create([{classId: classroom._id, userId: teacherId, role: 'TEACHER', state: 'ACTIVE'},
    {classId: classroom._id, userId, role: 'STUDENT', state: 'ACTIVE', consentVersion: classConsentVersion, consentAt: new Date(), eligibilityConfirmedAt: new Date()}]);
  const assignment = await Assignment.create({classId: classroom._id, createdBy: teacherId, kind,
    source: kind === 'SENTENCES' ? {topicId, unitIds: [unitId]} : {collectionId: new Types.ObjectId()},
    items: kind === 'SENTENCES' ? [{kind: 'SENTENCE', refId: unitId, contentVersion: 1}] : ids.map(refId => ({kind: 'WORD', refId})),
    title: 'Cross-topic homework', openAt: new Date(Date.now() - 1000), dueAt: new Date(Date.now() + 86400000)});
  return {classroom, assignment};
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  const media: Record<string, unknown> = {};
  for (const hash of hashes) {
    const bytes = JSON.stringify({version: 1, mediaId: hash});
    writeFileSync(path.join(scratch, `${hash}.json`), bytes);
    media[hash] = {status: 'READY', processed: true, templateFile: `${hash}.json`, templateSha256: createHash('sha256').update(bytes).digest('hex')};
  }
  writeFileSync(path.join(scratch, 'manifest.json'), JSON.stringify({version: 1, media}));
});
beforeEach(async () => {
  vi.stubEnv('CAMERA_TEMPLATE_DIR', scratch); vi.stubEnv('CAMERA_GATE_ENABLED', 'true');
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  vi.mocked(access).mockImplementation(async file => {
    if (hashes.some(hash => String(file).endsWith(`${hash}.mp4`))) return;
    return actual.access(file);
  });
  const guest = await legacyGuestResponse(), other = await legacyGuestResponse();
  userId = new Types.ObjectId(guest.body.data.user.id); auth = `Bearer ${guest.body.data.tokens.accessToken}`;
  otherAuth = `Bearer ${other.body.data.tokens.accessToken}`;
  topicId = (await Category.create({name: 'Camera câu', slug: `rvbe-${userId}`, status: 'ACTIVE'}))._id;
  ids = (await DictionaryEntry.create(hashes.map((hash, i) => ({word: `RVBE ${i}`, definition: `Định nghĩa ${i}`,
    categoryId: topicId, createdBy: userId, status: 'PUBLISHED', videoUrl: `https://example.org/sign-media/${hash}.mp4`})))).map(entry => entry._id);
  await TopicEnrollment.create({userId, topicId});
  await WordProgress.create(ids.map(entryId => ({userId, topicId, entryId, stage: 'REVIEW', reviewStep: 3})));
  unitId = (await SentenceUnit.create({topicId, order: 1, title: 'Câu 1', vietnameseMeaning: 'Tôi muốn uống nước.',
    constituentEntryIds: ids, type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'PUBLISHED', license: 'MIT',
    videoUrl: 'https://example.org/sentence.mp4', orderable: true, orderReviewStatus: 'OWNER_APPROVED', allowedOrderings: [ids.map(String)]}))._id;
  await SentenceProgress.create({userId, unitId, contentVersion: 1, unlockedAt: new Date(), firstTryCorrect: 1, stage: 'REVIEW', reviewStep: 3});
});
afterAll(async () => {vi.unstubAllEnvs(); await disconnectDatabase(); rmSync(scratch, {recursive: true, force: true});});

it('keeps old sentence DTO masked; camera topic/due DTOs contain approved ordered words and templates', async () => {
  const old = await request(app).get(`/api/v1/learning/topics/${topicId}/sentences`).set('Authorization', auth).expect(200);
  expect(old.body.data.units[0]).not.toHaveProperty('vietnameseMeaning');
  expect(old.body.data.units[0]).not.toHaveProperty('words');
  for (const route of [`/topics/${topicId}/sentences/camera`, `/sentences/camera-review-due?topicId=${topicId}`]) {
    await request(app).get('/api/v1/learning' + route).expect(401);
    const res = await request(app).get('/api/v1/learning' + route).set('Authorization', auth).expect(200);
    const unit = res.body.data.units[0];
    expect(unit).toMatchObject({vietnameseMeaning: 'Tôi muốn uống nước.', contentVersion: 1, orderApproved: true, progressAttempts: 0});
    expect(unit.words.map((word: {entryId: string}) => word.entryId)).toEqual(ids.map(String));
    expect(unit.words[0]).toMatchObject({word: 'RVBE 0', signTemplate: {version: '1', status: 'READY'}});
  }
  await SentenceUnit.updateOne({_id: unitId}, {$set: {status: 'ARCHIVED'}});
  const hidden = await request(app).get(`/api/v1/learning/topics/${topicId}/sentences/camera`).set('Authorization', auth).expect(200);
  expect(hidden.body.data.units).toEqual([]);
});
it('records self-check SRS once, keeps camera PASS false, rejects changed retries and stale versions', async () => {
  await request(app).post(sentencePath()).send(submission()).expect(401);
  await request(app).post(sentencePath()).set('Authorization', otherAuth).send(submission()).expect(409);
  const send = () => request(app).post(sentencePath()).set('Authorization', auth).send(submission());
  const results = await Promise.all([send(), send()]);
  expect(results.map(res => res.status)).toEqual([200, 200]);
  expect(results[0].body.data).toMatchObject({correct: true, cameraPass: false, selfCheck: true, score: 0, stage: 'REMEMBERED', reviewStep: 4});
  expect(results.some(res => res.body.data.replayed)).toBe(true);
  expect((await SentenceProgress.findOne({userId, unitId}))!.attempts).toBe(1);
  expect(await LearningEvent.countDocuments({userId, kind: 'CAMERA'})).toBe(0);
  expect(await LearningEvent.countDocuments({userId, kind: 'SENTENCE_REVIEWED', score: 10})).toBe(0);
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words: [...selfWords()].reverse()})).expect(409);
  await SentenceUnit.updateOne({_id: unitId}, {$inc: {contentVersion: 1}});
  const changed = await send().expect(409); expect(changed.body.error.code).toBe('CONTENT_CHANGED');
});
it('rejects fabricated camera receipts, wrong word order, and unapproved camera order', async () => {
  const words = ids.map(entryId => ({entryId: String(entryId), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: 'made_up_0001'}));
  const invalid = await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words})).expect(400);
  expect(invalid.body.error.code).toBe('INVALID_CAMERA_RECEIPT');
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words: selfWords().reverse()})).expect(400);
  await SentenceUnit.updateOne({_id: unitId}, {$set: {orderReviewStatus: 'NEEDS_EXPERT_REVIEW'}});
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words})).expect(409);
  expect((await SentenceProgress.findOne({userId, unitId}))!.attempts).toBe(0);
});
it('creates/resumes a mixed CAMERA session, persists self-check captures and completes word+sentence SRS', async () => {
  const quiz = (await start().expect(200)).body.data;
  expect(quiz.kind).toBe('CAMERA');
  expect(quiz.questions.map((q: {type: string}) => q.type)).toEqual(['WORD', 'SENTENCE', 'WORD']);
  expect(quiz.questions[0]).toMatchObject({definition: 'Định nghĩa 0', cameraExempt: false, captured: false, capturedAt: null, signTemplate: {status: 'READY'}});
  expect((await start().expect(200)).body.data._id).toBe(quiz._id);
  for (const entryId of ids) await capture(quiz._id, String(entryId)).expect(200);
  const sentence = await request(app).post(sentencePath()).set('Authorization', auth).send(submission({quizId: quiz._id})).expect(200);
  expect(sentence.body.data.cameraPass).toBe(false);
  expect((await start().expect(200)).body.data._id).toBe(quiz._id);
  const resumed = await request(app).get(`/api/v1/learning/quizzes/${quiz._id}`).set('Authorization', auth).expect(200);
  expect(resumed.body.data.questions[0]).toMatchObject({captured: true, recognizedLabel: '', selfCheck: true, correct: true});
  const done = await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set('Authorization', auth).send({}).expect(200);
  expect(done.body.data.result).toMatchObject({total: 3, score: 0});
  expect(done.body.data.result.items.every((item: {cameraPass: boolean}) => item.cameraPass === false)).toBe(true);
  expect(await WordProgress.countDocuments({userId, stage: 'REMEMBERED', reviewStep: 4})).toBe(2);
  const queue = await request(app).get('/api/v1/learning/review/queue').set('Authorization', auth).expect(200);
  expect(queue.body.data.counts.reviewedToday).toBe(3);
  await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set('Authorization', auth).send({}).expect(200);
  expect(await LearningEvent.countDocuments({userId, kind: 'QUIZ_REVIEWED'})).toBe(2);
});
it('attaches real receipts without double cooldown/quota; grades template PASS rather than labels', async () => {
  const quiz = (await start({includeSentences: false}).expect(200)).body.data;
  for (const [i, entryId] of ids.entries()) {
    const attemptId = `verified_${i}_0001`;
    await recordCamera(entryId, attemptId).expect(200);
    const attach = () => request(app).patch(`/api/v1/learning/quizzes/${quiz._id}/captures`).set('Authorization', auth)
      .send({entryId: String(entryId), recognizedLabel: 'label intentionally different', cameraAttemptId: attemptId});
    await attach().expect(200); await attach().expect(200);
    const saved = (await ReviewQuiz.findById(quiz._id))!.captures.find(c => c.entryId === String(entryId));
    expect(saved.rewardedCaptures).toEqual([]);
    const cooldown = await request(app).post(`/api/v1/learning/topics/${topicId}/camera-attempts`).set('Authorization', auth)
      .send({attemptId: `another_${i}_0001`, entryId: String(entryId), score: .95, quality: .95, durationMs: 4000,
        templateVersion: '1', scorerVersion: 'landmark-dtw-v5', outcome: 'PASS'}).expect(429);
    expect(cooldown.body.error.code).toBe('CAMERA_COOLDOWN');
  }
  const done = await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set('Authorization', auth).send({}).expect(200);
  expect(done.body.data.result.score).toBe(10);
  expect(done.body.data.result.items.every((item: {cameraPass: boolean}) => item.cameraPass)).toBe(true);
  expect(await LearningEvent.countDocuments({userId, kind: 'CAMERA'})).toBe(2);
});
it('records verified sentence PASS and rejects receipts belonging to another word', async () => {
  for (const [i, entryId] of ids.entries()) await recordCamera(entryId, `sentence_cam_${i}`).expect(200);
  const words = ids.map((entryId, i) => ({entryId: String(entryId), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: `sentence_cam_${i}`}));
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words: words.map(word => ({...word, cameraAttemptId: 'sentence_cam_0'}))})).expect(400);
  const result = await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words})).expect(200);
  expect(result.body.data).toMatchObject({correct: true, cameraPass: true, selfCheck: false, score: 10, reviewStep: 4});
  expect(await LearningEvent.countDocuments({userId, kind: 'SENTENCE_REVIEWED', score: 10})).toBe(1);
});
it('a failed template receipt stays failed even when recognizedLabel spells the correct word', async () => {
  const quiz = (await start({includeSentences: false}).expect(200)).body.data;
  await recordCamera(ids[0], 'failed_cam_0001', false).expect(200);
  await request(app).patch(`/api/v1/learning/quizzes/${quiz._id}/captures`).set('Authorization', auth)
    .send({entryId: String(ids[0]), recognizedLabel: 'RVBE 0', cameraAttemptId: 'failed_cam_0001'}).expect(200);
  await capture(quiz._id, String(ids[1]), {correct: false}).expect(200);
  const result = await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set('Authorization', auth).send({}).expect(200);
  expect(result.body.data.result.items[0]).toMatchObject({score: 0, cameraPass: false, correct: false, stage: 'REVIEW'});
  expect((await WordProgress.findOne({userId, entryId: ids[0]}))!.reviewStep).toBe(1);
});
it('requires a real receipt for queue camera PASS and disallows disguised self-check labels', async () => {
  const quiz = (await start({includeSentences: false}).expect(200)).body.data;
  await request(app).patch(`/api/v1/learning/quizzes/${quiz._id}/captures`).set('Authorization', auth)
    .send({entryId: String(ids[0]), recognizedLabel: 'RVBE 0'}).expect(400);
  await capture(quiz._id, String(ids[0]), {recognizedLabel: 'RVBE 0'}).expect(400);
  await capture(quiz._id, String(ids[0]), {cameraAttemptId: 'fake_0001'}).expect(400);
  await request(app).patch(`/api/v1/learning/quizzes/${quiz._id}/captures`).set('Authorization', otherAuth)
    .send({entryId: String(ids[0]), recognizedLabel: '', cameraAttemptId: 'fake_0001'}).expect(404);
});

it('returns each cross-topic word topic/exemption and verifies its own topic receipt', async () => {
  const otherTopic = (await Category.create({name: 'Prerequisite', slug: `prereq-${userId}`, status: 'ACTIVE'}))._id;
  await DictionaryEntry.updateOne({_id: ids[1]}, {$set: {categoryId: otherTopic}});
  await WordProgress.updateOne({userId, entryId: ids[1]}, {$set: {topicId: otherTopic}});
  const listed = await request(app).get(`/api/v1/learning/topics/${topicId}/sentences/camera`).set('Authorization', auth).expect(200);
  expect(listed.body.data.units[0].words[1]).toMatchObject({entryId: String(ids[1]), topicId: String(otherTopic), cameraExempt: false});
  await recordCamera(ids[0], 'cross_topic_0000').expect(200);
  await recordCamera(ids[1], 'cross_topic_0001', true, otherTopic).expect(200);
  const words = ids.map((entryId, i) => ({entryId: String(entryId), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: `cross_topic_000${i}`}));
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words})).expect(200)
    .expect(res => expect(res.body.data.cameraPass).toBe(true));
  await Category.updateOne({_id: otherTopic}, {$set: {status: 'ARCHIVED'}});
  const hidden = await request(app).get(`/api/v1/learning/topics/${topicId}/sentences/camera`).set('Authorization', auth).expect(200);
  expect(hidden.body.data.units[0]).toMatchObject({locked: true, lockReason: 'CONTENT_UNAVAILABLE'});
  expect(hidden.body.data.units[0]).not.toHaveProperty('words');
  expect(hidden.body.data.units[0]).not.toHaveProperty('vietnameseMeaning');
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({attemptId: 'hidden_topic_01', mode: 'LEARN', progressAttempts: 1})).expect(409);
});

it('verifies assignment membership and cross-topic constituents on listing, camera receipts and sentence submission', async () => {
  const {classroom, assignment} = await assignedFixture();
  const otherTopic = (await Category.create({name: 'Assigned prerequisite', slug: `assigned-${userId}`, status: 'ACTIVE'}))._id;
  await DictionaryEntry.updateOne({_id: ids[1]}, {$set: {categoryId: otherTopic}});
  await TopicEnrollment.deleteMany({userId});
  await WordProgress.updateMany({userId}, {$set: {stage: 'LEARNING'}});
  const url = `/api/v1/learning/topics/${topicId}/sentences/camera?assignmentId=${assignment._id}`;
  await request(app).get(url).set('Authorization', auth).expect(200).expect(res => expect(res.body.data.units).toHaveLength(1));
  await request(app).get(url).set('Authorization', otherAuth).expect(404);
  const assignmentId = String(assignment._id);
  await recordCamera(ids[0], 'assignment_cam_0', true, topicId, {assignmentId}).expect(200);
  await recordCamera(ids[1], 'assignment_cam_1', true, otherTopic, {assignmentId}).expect(200);
  const words = ids.map((entryId, i) => ({entryId: String(entryId), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: `assignment_cam_${i}`}));
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({words, assignmentId})).expect(200);
  await ClassMembership.updateOne({classId: classroom._id, userId}, {$set: {state: 'REMOVED'}});
  await request(app).get(url).set('Authorization', auth).expect(404);
  await recordCamera(ids[0], 'revoked_assignment', true, topicId, {assignmentId}).expect(404);
});

it('integrates assigned sentence snapshots without GET unlock writes or double-counting camera results', async () => {
  const {classroom, assignment} = await assignedFixture('SENTENCES');
  const assignmentId = String(assignment._id);
  const otherTopic = (await Category.create({name: 'Sentence prerequisite', slug: `assigned-sentence-${userId}`, status: 'ACTIVE'}))._id;
  await DictionaryEntry.updateOne({_id: ids[1]}, {$set: {categoryId: otherTopic}});
  await SentenceProgress.deleteMany({userId});
  await WordProgress.deleteMany({userId});
  await TopicEnrollment.deleteMany({userId});
  const base = `/api/v1/learning/topics/${topicId}/sentences`;
  const masked = await request(app).get(`${base}?assignmentId=${assignmentId}`).set('Authorization', auth).expect(200);
  expect(masked.body.data.units[0]).not.toHaveProperty('words');
  expect(masked.body.data.units[0]).not.toHaveProperty('vietnameseMeaning');
  const cameraUrl = `${base}/camera?assignmentId=${assignmentId}`;
  const camera = await request(app).get(cameraUrl).set('Authorization', auth).expect(200);
  expect(camera.body.data.units[0]).toMatchObject({locked: false, progressAttempts: 0});
  expect(camera.body.data.units[0].words[1].topicId).toBe(String(otherTopic));
  expect(await SentenceProgress.countDocuments({userId})).toBe(0);
  await recordCamera(ids[0], 'assigned_sentence_0', true, topicId, {assignmentId}).expect(200);
  await recordCamera(ids[1], 'assigned_sentence_1', true, otherTopic, {assignmentId}).expect(200);
  const words = ids.map((entryId, i) => ({entryId: String(entryId), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: `assigned_sentence_${i}`}));
  const payload = submission({assignmentId, mode: 'LEARN', words});
  const send = () => request(app).post(sentencePath()).set('Authorization', auth).send(payload);
  await send().expect(200); await send().expect(200).expect(res => expect(res.body.data.replayed).toBe(true));
  expect((await SentenceProgress.findOne({userId, unitId}))!.attempts).toBe(1);
  expect(await WordProgress.countDocuments({userId, stage: 'REMEMBERED'})).toBe(0);
  const work = await AssignmentProgress.findOne({userId, assignmentId});
  expect(work).toMatchObject({answered: 1, correct: 1});
  expect(work!.completedAt).toBeInstanceOf(Date);
  await ClassMembership.updateOne({classId: classroom._id, userId}, {$set: {state: 'REMOVED'}});
  await request(app).get(cameraUrl).set('Authorization', auth).expect(404);
  await send().expect(404);
});

it('keeps due homework/collection words reviewable behind a newly required prefix, without enrollment', async () => {
  await SentenceUnit.updateOne({_id: unitId}, {$set: {status: 'ARCHIVED'}});
  await TopicEnrollment.deleteMany({userId});
  await WordProgress.updateOne({userId, entryId: ids[0]}, {$set: {stage: 'LEARNING'}});
  await WordProgress.updateOne({userId, entryId: ids[1]}, {$set: {assignmentMasteryWithoutCameraAt: new Date()}});
  await recordCamera(ids[1], 'due_assignment_word').expect(200);
  await LearningEvent.collection.updateMany({userId, kind: 'CAMERA'}, {$set: {createdAt: new Date(Date.now() - 2100)}});
  await WordProgress.updateOne({userId, entryId: ids[1]}, {$unset: {camera: 1, assignmentMasteryWithoutCameraAt: 1}, $set: {stage: 'REMEMBERED', nextReviewAt: new Date(0)}});
  await recordCamera(ids[1], 'due_collection_word').expect(200);
});

it('allows a previously passed word to refresh its template while preserving template validation', async () => {
  await SentenceUnit.updateOne({_id: unitId}, {$set: {status: 'ARCHIVED'}});
  await TopicEnrollment.deleteMany({userId});
  await WordProgress.updateMany({userId}, {$set: {stage: 'LEARNING'}});
  await WordProgress.updateOne({userId, entryId: ids[1]}, {$set: {camera: {passedAt: new Date(), templateVersion: 'old'}}});
  await recordCamera(ids[1], 'updated_template_bad', true, topicId, {templateVersion: 'old'}).expect(409)
    .expect(res => expect(res.body.error.code).toBe('CAMERA_TEMPLATE_MISMATCH'));
  await recordCamera(ids[1], 'updated_template_good').expect(200);
});

it('allows only verified collection contents to bypass enrollment and prefix locks', async () => {
  await SentenceUnit.updateOne({_id: unitId}, {$set: {status: 'ARCHIVED'}});
  await TopicEnrollment.deleteMany({userId});
  await WordProgress.updateMany({userId}, {$set: {stage: 'LEARNING'}});
  const collection = await SignCollection.create({userId, name: 'Owned words', entryIds: [ids[1]]});
  const foreign = await SignCollection.create({userId: new Types.ObjectId(), name: 'Foreign words', entryIds: [ids[1]]});
  await recordCamera(ids[1], 'foreign_collection', true, topicId, {collectionId: String(foreign._id)}).expect(404);
  await recordCamera(ids[0], 'outside_collection', true, topicId, {collectionId: String(collection._id)}).expect(404);
  await recordCamera(ids[1], 'owned_collection_01', true, topicId, {collectionId: String(collection._id)}).expect(200);
});

it('allows the unlearned 20 percent of an unlocked sentence without enrollment', async () => {
  const more = await DictionaryEntry.create([2, 3, 4].map(i => ({word: `RVBE ${i}`, definition: 'Fixture',
    categoryId: topicId, createdBy: userId, status: 'PUBLISHED', videoUrl: `https://example.org/${i}.mp4`})));
  const constituents = [...ids, ...more.map(entry => entry._id)];
  await SentenceUnit.updateOne({_id: unitId}, {$set: {constituentEntryIds: constituents, allowedOrderings: [constituents.map(String)]}});
  await SentenceProgress.deleteMany({userId});
  await TopicEnrollment.deleteMany({userId});
  await WordProgress.updateOne({userId, entryId: ids[1]}, {$set: {stage: 'LEARNING'}});
  await WordProgress.create(more.map(entry => ({userId, topicId, entryId: entry._id, stage: 'REMEMBERED'})));
  await recordCamera(ids[1], 'sentence_80_percent').expect(200);
  expect(await SentenceProgress.exists({userId, unitId, contentVersion: 1})).toBeTruthy();
});

it('retains enrollment and prefix gates for genuinely locked new learning', async () => {
  await WordProgress.updateMany({userId}, {$set: {stage: 'LEARNING'}});
  await SentenceProgress.deleteMany({userId});
  await recordCamera(ids[1], 'locked_new_word_1').expect(409)
    .expect(res => expect(res.body.error.code).toBe('CAMERA_LESSON_LOCKED'));
  await TopicEnrollment.deleteMany({userId});
  await recordCamera(ids[0], 'unenrolled_new_01').expect(409)
    .expect(res => expect(res.body.error.code).toBe('NOT_ENROLLED'));
});

it('atomically consumes a receipt once across concurrent sentence reviews, retaining exact retry idempotency', async () => {
  const original = (await SentenceUnit.findById(unitId).select('+allowedOrderings'))!.toObject();
  const second = await SentenceUnit.create({...original, _id: new Types.ObjectId(), order: 2});
  await SentenceProgress.create({userId, unitId: second._id, contentVersion: 1, unlockedAt: new Date(), firstTryCorrect: 1, stage: 'REVIEW'});
  await recordCamera(ids[0], 'concurrent_sentence').expect(200);
  const words = selfWords();
  const payload = submission({words: [{entryId: String(ids[0]), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: 'concurrent_sentence'}, words[1]]});
  const urls = [sentencePath(), `/api/v1/learning/sentences/${second._id}/camera-review`];
  const results = await Promise.all(urls.map(url => request(app).post(url).set('Authorization', auth).send(payload)));
  expect(results.map(res => res.status).sort()).toEqual([200, 400]);
  const winner = results.findIndex(res => res.status === 200);
  expect(results[1 - winner].body.error.code).toBe('INVALID_CAMERA_RECEIPT');
  await request(app).post(urls[winner]).set('Authorization', auth).send(payload).expect(200)
    .expect(res => expect(res.body.data.replayed).toBe(true));
  expect(await LearningEvent.countDocuments({userId, kind: 'SENTENCE_REVIEWED'})).toBe(1);
});

it('atomically consumes a receipt once between a mixed sentence item and word quiz capture', async () => {
  const quiz = (await start().expect(200)).body.data;
  await recordCamera(ids[0], 'mixed_replay_0001').expect(200);
  const sentence = submission({quizId: quiz._id, words: [
    {entryId: String(ids[0]), source: 'CAMERA', outcome: 'PASS', cameraAttemptId: 'mixed_replay_0001'}, selfWords()[1]]});
  const word = {entryId: String(ids[0]), recognizedLabel: '', cameraAttemptId: 'mixed_replay_0001'};
  const results = await Promise.all([
    request(app).post(sentencePath()).set('Authorization', auth).send(sentence),
    request(app).patch(`/api/v1/learning/quizzes/${quiz._id}/captures`).set('Authorization', auth).send(word),
  ]);
  expect(results.map(res => res.status).sort()).toEqual([200, 400]);
  expect(results.find(res => res.status === 400)!.body.error.code).toBe('INVALID_CAMERA_RECEIPT');
  expect((await ReviewQuiz.findById(quiz._id))!.captures).toHaveLength(1);
});

it('rejects replay between separate word quizzes even after the first capture is replaced', async () => {
  const first = (await start({includeSentences: false}).expect(200)).body.data;
  const snapshot = (await ReviewQuiz.findById(first._id))!.toObject();
  const second = await ReviewQuiz.create({...snapshot, _id: new Types.ObjectId(), topicId, reviewScope: undefined});
  await recordCamera(ids[0], 'word_quiz_replay').expect(200);
  const payload = {entryId: String(ids[0]), recognizedLabel: '', cameraAttemptId: 'word_quiz_replay'};
  const urls = [first._id, String(second._id)].map(id => `/api/v1/learning/quizzes/${id}/captures`);
  const results = await Promise.all(urls.map(url => request(app).patch(url).set('Authorization', auth).send(payload)));
  expect(results.map(res => res.status).sort()).toEqual([200, 400]);
  const winner = results.findIndex(res => res.status === 200);
  await request(app).patch(urls[winner]).set('Authorization', auth).send(payload).expect(200);
  await capture(winner === 0 ? first._id : String(second._id), String(ids[0])).expect(200);
  await request(app).patch(urls[1 - winner]).set('Authorization', auth).send(payload).expect(400);
});

it('resumes an answered sentence-only TODAY draft but replaces it when new words become due', async () => {
  await WordProgress.updateMany({userId}, {$set: {stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + 86400000)}});
  const quiz = (await start().expect(200)).body.data;
  expect(quiz.questions.map((q: {type: string}) => q.type)).toEqual(['SENTENCE']);
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({quizId: quiz._id})).expect(200);
  expect((await start().expect(200)).body.data._id).toBe(quiz._id);
  await WordProgress.updateMany({userId}, {$set: {stage: 'REVIEW'}});
  const next = (await start().expect(200)).body.data;
  expect(next._id).not.toBe(quiz._id);
  expect(next.questions.map((q: {type: string}) => q.type)).toEqual(['WORD', 'WORD']);
  expect((await ReviewQuiz.findById(quiz._id))!.status).toBe('ABANDONED');
});

it('finalizes a resumed sentence-only TODAY draft without applying sentence SRS twice', async () => {
  await WordProgress.updateMany({userId}, {$set: {stage: 'REMEMBERED', nextReviewAt: new Date(Date.now() + 86400000)}});
  const quiz = (await start().expect(200)).body.data;
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({quizId: quiz._id})).expect(200);
  expect((await start().expect(200)).body.data._id).toBe(quiz._id);
  await request(app).post(`/api/v1/learning/quizzes/${quiz._id}/submit`).set('Authorization', auth).send({}).expect(200);
  expect((await SentenceProgress.findOne({userId, unitId}))!.attempts).toBe(1);
});

it('honors includeSentences=false when an existing mixed draft already answered its sentence', async () => {
  const quiz = (await start().expect(200)).body.data;
  await request(app).post(sentencePath()).set('Authorization', auth).send(submission({quizId: quiz._id})).expect(200);
  const wordsOnly = (await start({includeSentences: false}).expect(200)).body.data;
  expect(wordsOnly._id).not.toBe(quiz._id);
  expect(wordsOnly.questions.every((q: {type: string}) => q.type === 'WORD')).toBe(true);
});
