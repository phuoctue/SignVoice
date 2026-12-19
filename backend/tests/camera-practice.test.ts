import {legacyGuestResponse} from './guest-fixture';
import fs from 'node:fs';
import {access} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { Category, DictionaryEntry, User } from '../src/models';
import { TopicEnrollment, WordProgress } from '../src/models/Learning.model';
import { LearningEvent } from '../src/models/LearningEvent.model';
import { PracticeSession } from '../src/models/PracticeSession.model';
import { ReviewQuiz } from '../src/models/ReviewQuiz.model';
import { SignCollection } from '../src/models/SignCollection.model';
import { startPracticeSession, answerPracticeSession, answerCameraPracticeSession, getPracticeSession, completePracticeSession } from '../src/services/practice-session.service';
import { recordPracticeResults } from '../src/services/learning-practice.service';
import { clearOwnedData, userTransaction } from '../src/services/user-data.service';
import { requestLogger } from '../src/common/middlewares/requestLogger';
import { env } from '../src/config/env';
import { isCameraExempt } from '../src/services/camera-exemption';
import { cameraPolicy, isLessonUnlocked, recordCameraAttempt } from '../src/services/camera-practice.service';
import {adminLearningOverview, resetAdminLearningCache} from '../src/services/admin-learning.service';
import {rewardHistoryPage} from '../src/services/reward-history.service';
import {evaluateRewards} from '../src/services/rewards.service';
import {RewardDefinition, RewardGrant} from '../src/models/Reward.model';
import { startCollectionQuiz, getReviewQuiz, checkReviewRecall, submitReviewQuiz } from '../src/services/review-quiz.service';

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  return { ...actual, existsSync: vi.fn(actual.existsSync) };
});
vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {...actual, access: vi.fn(actual.access)};
});
const realExistsSync = fs.existsSync;
const templateFolder = mkdtempSync(path.join(tmpdir(), 'signvoice-camera-'));
const mediaId = (i: number) => createHash('sha256').update(`camera-fixture-${i}`).digest('hex');
const videoUrl = (i: number) => `https://old.example/sign-media/${mediaId(i)}.mp4`;
const exemptVideoFile = '3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af.mp4';
let app: Awaited<ReturnType<typeof createApp>>;
let user: Types.ObjectId, other: Types.ObjectId, topic: Types.ObjectId, auth: string, otherAuth: string;
const ids: Types.ObjectId[] = [];
const url = () => `/api/v1/learning/topics/${topic}/camera-attempts`;
const body = (changes: Record<string, unknown> = {}) => ({ attemptId: 'attempt_0001', entryId: String(ids[0]),
  score: 0.9, quality: 0.9, templateVersion: '1', scorerVersion: 'landmark-dtw-v1', durationMs: 4000,
  outcome: 'PASS', ...changes });
const post = (changes: Record<string, unknown> = {}, authorization = auth) => request(app).post(url()).set('Authorization', authorization).send(body(changes));
// Simulate the elapsed capture time for retry fixtures; H1-guards covers real rapid submissions.
const afterCameraCooldown = () => LearningEvent.collection.updateMany({userId: user, kind: 'CAMERA'}, {$set: {createdAt: new Date(Date.now() - 2001)}});
const topicRead = (query = '') => request(app).get(`/api/v1/learning/topics/${topic}?inlineThumbs=0${query}`).set('Authorization', auth);

async function unlockCamera(sessionId: string, entryId: Types.ObjectId) {
  const saved = (await PracticeSession.findById(sessionId))!;
  for (const q of saved.questions.filter(q => q.direction !== 'CAMERA' && String(q.targetEntryId) === String(entryId))) {
    await answerPracticeSession(user, saved._id, { questionId: q.questionId,
      optionId: q.options.find(o => String(o.entryId) === String(entryId))!.optionId, attempt: 1 });
  }
  return (await getPracticeSession(user, saved._id)).questions.find(q => q.direction === 'CAMERA' && q.entryId === String(entryId))!;
}
async function finishCameras(sessionId: Types.ObjectId) {
  const saved = (await PracticeSession.findById(sessionId))!;
  for (const q of saved.questions.filter(q => q.direction === 'CAMERA')) {
    const entry = await DictionaryEntry.findById(q.targetEntryId).lean();
    if (isCameraExempt(entry)) continue;
    const attemptId = `session_${q.questionId}`;
    await recordCameraAttempt(user, topic, body({ entryId: String(q.targetEntryId), attemptId, outcome: 'PASS' }));
    await answerCameraPracticeSession(user, sessionId, { questionId: q.questionId, attemptId });
  }
}
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  await Promise.all([TopicEnrollment.init(), WordProgress.init(), LearningEvent.init(), PracticeSession.init()]);
  const a = await legacyGuestResponse();
  const b = await legacyGuestResponse();
  auth = `Bearer ${a.body.data.tokens.accessToken}`; otherAuth = `Bearer ${b.body.data.tokens.accessToken}`;
  user = new Types.ObjectId(a.body.data.user.id); other = new Types.ObjectId(b.body.data.user.id);
  topic = (await Category.create({ name: 'Camera fixture', slug: 'camera-fixture', status: 'ACTIVE' }))._id;
  for (let i = 0; i < 12; i++) ids.push((await DictionaryEntry.create({ word: `Camera ${String(i).padStart(2, '0')}`,
    definition: `Meaning ${i}`, videoUrl: videoUrl(i), categoryId: topic, createdBy: user, status: 'PUBLISHED' }))._id);
});
beforeEach(async () => {
  // Each case gets its own production limiter bucket, including reset/race cases.
  const owner = await legacyGuestResponse();
  auth = `Bearer ${owner.body.data.tokens.accessToken}`;
  user = new Types.ObjectId(owner.body.data.user.id);
  vi.stubEnv('CAMERA_GATE_ENABLED', 'true');
  const {access: realAccess} = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  vi.mocked(access).mockImplementation(async file => {
    if (String(file).endsWith(exemptVideoFile) || ids.some((_, i) => String(file).endsWith(`${mediaId(i)}.mp4`) || String(file).endsWith(`${mediaId(i)}-1.jpg`))) return;
    return realAccess(file);
  });
  vi.mocked(existsSync).mockImplementation(file => String(file).endsWith(exemptVideoFile) || ids.some((_, i) => String(file).endsWith(`${mediaId(i)}.mp4`)) || realExistsSync(file));
  vi.stubEnv('CAMERA_TEMPLATE_DIR', templateFolder);
  vi.stubEnv('CAMERA_TEMPLATE_STATUSES', 'READY');
  const media: Record<string, unknown> = {};
  for (let i = 0; i < 12; i++) {
    const id = mediaId(i), bytes = JSON.stringify({ version: 1, mediaId: id });
    writeFileSync(path.join(templateFolder, `${id}.json`), bytes);
    media[id] = { status: 'READY', processed: true, templateFile: `${id}.json`, templateSha256: createHash('sha256').update(bytes).digest('hex') };
    await DictionaryEntry.updateOne({ _id: ids[i] }, { $set: { videoUrl: videoUrl(i), thumbnailUrl: '' } });
  }
  writeFileSync(path.join(templateFolder, 'manifest.json'), JSON.stringify({ version: 1, media }));
  vi.stubEnv('CAMERA_PASS_SCORE', '0.82'); vi.stubEnv('CAMERA_QUALITY_THRESHOLD', '0.8');
  vi.stubEnv('CAMERA_SCORER_VERSION', 'landmark-dtw-v1');
  await WordProgress.deleteMany({}); await LearningEvent.deleteMany({}); await PracticeSession.deleteMany({});
  await ReviewQuiz.deleteMany({}); await SignCollection.deleteMany({});
  await TopicEnrollment.deleteMany({});
  await TopicEnrollment.create({ userId: user, topicId: topic });
  await DictionaryEntry.updateMany({ categoryId: topic }, { $set: { status: 'PUBLISHED' } });
  await Category.updateOne({ _id: topic }, { $set: { status: 'ACTIVE' } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
afterAll(async () => { await disconnectDatabase(); rmSync(templateFolder, { recursive: true, force: true }); });

describe('camera evidence and server lesson gate', () => {
  it.each([[.5, .7, true], [.4999, .7, false], [.5, .699, false]] as const)(
    'rechecks the lenient defaults for score %s and quality %s', async (score, quality, passed) => {
      vi.stubEnv('CAMERA_PASS_SCORE', ''); vi.stubEnv('CAMERA_QUALITY_THRESHOLD', ''); vi.stubEnv('CAMERA_SCORER_VERSION', '');
      expect(cameraPolicy().thresholds).toEqual({score: .5, quality: .7});
      const response = await post({score, quality, scorerVersion: 'landmark-dtw-v6', outcome: passed ? 'FAIL' : 'PASS'}).expect(200);
      expect(response.body.data.passed).toBe(passed);
    },
  );
  it.each(['no-template', 'exempt', 'READY'])('enforces the prefix for direct and legacy %s promotions', async kind => {
    if (kind !== 'READY') await DictionaryEntry.updateOne({ _id: ids[1] }, { $set: { videoUrl: kind === 'exempt'
      ? 'https://example.org/sign-media/3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af.mp4'
      : 'https://example.org/no-template.mp4' } });
    // A target's own pass cannot clear an earlier word (including legacy remembered rows).
    await WordProgress.create({ userId: user, topicId: topic, entryId: ids[0], stage: 'REMEMBERED' });
    if (kind === 'READY') await WordProgress.create({ userId: user, topicId: topic, entryId: ids[1], camera: { passedAt: new Date() } });
    const patch = (stage: string) => request(app).patch(`/api/v1/learning/words/${ids[1]}/progress`).set('Authorization', auth).send({ stage });
    await patch('LEARNING').expect(200);
    for (const stage of ['REMEMBERED', 'REVIEW']) {
      const response = await patch(stage).expect(409);
      expect(response.body.error.code).toBe('CAMERA_LESSON_LOCKED');
    }
    const rows = [{ entryId: String(ids[1]), direction: 'WORD_TO_VIDEO' as const, correct: true, attempts: 1 }];
    await expect(recordPracticeResults(user, topic, 'prefix_legacy', rows)).rejects.toMatchObject({ code: 'CAMERA_LESSON_LOCKED' });
    expect(await WordProgress.findOne({ userId: user, entryId: ids[1] }).lean()).toMatchObject({ stage: 'LEARNING' });
    expect(await LearningEvent.countDocuments({ kind: 'PRACTICE' })).toBe(0);
    expect(await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean()).toMatchObject({ stage: 'REMEMBERED' });
    await post().expect(200);
    expect((await recordPracticeResults(user, topic, 'prefix_legacy', rows)).updated[0].promoted).toBe(true);
    await patch('REMEMBERED').expect(200);
  });
  it('requires camera by default and rejects removed bypass lanes', async () => {
    vi.stubEnv('CAMERA_GATE_ENABLED', '');
    expect(cameraPolicy().enabled).toBe(true);
    expect(cameraPolicy().bypassReasons).toEqual(['NO_TEMPLATE', 'NO_CAMERA', 'PERMISSION_DENIED']);
    for (const bypassReason of ['ACCESSIBILITY', 'DEVICE_UNSUPPORTED']) {
      await expect(recordCameraAttempt(user, topic, body({ outcome: 'BYPASS', bypassReason }))).rejects.toMatchObject({ code: 'INVALID_LEARNING_INPUT' });
    }
    await expect(recordCameraAttempt(user, topic, body({ outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE' }))).rejects.toMatchObject({ code: 'CAMERA_REQUIRED' });
  });
  it.each(['NO_CAMERA', 'PERMISSION_DENIED'])('records %s separately, unlocks progression and later upgrades to PASS', async bypassReason => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.useFakeTimers({toFake: ['Date'], now: Date.now()});
    await User.updateOne({_id: user}, {$set: {isGuest: false}});
    await RewardDefinition.create({name: `No camera reward ${bypassReason}`, kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 1}});
    const started = await startPracticeSession(user, topic, {page: 1, review: false});
    const question = await unlockCamera(started.sessionId, ids[0]);
    const verdict = (await post({outcome: 'BYPASS', bypassReason, score: 0, quality: 0, durationMs: 0}).expect(200)).body.data;
    expect(info.mock.calls).toContainEqual([{kind: 'CAMERA_ATTEMPT', reason: bypassReason, source: 'CLIENT_CLAIM'}]);
    info.mockClear();
    expect(verdict).toMatchObject({passed: false, bypass: true, bypassReason, bestScore: null, unlocked: true});
    expect((await topicRead()).body.data.items.slice(0, 3)).toMatchObject([
      {cameraStatus: 'NOT_APPLICABLE'}, {unlocked: true}, {unlocked: false},
    ]);
    const progress = await WordProgress.findOne({userId: user, entryId: ids[0]}).lean();
    expect(progress?.camera?.passedAt).toBeUndefined();
    expect(progress?.camera?.bestScore).toBeUndefined();
    expect(progress?.camera?.attempts ?? 0).toBe(0);
    expect((await answerCameraPracticeSession(user, new Types.ObjectId(started.sessionId), {
      questionId: question.questionId, attemptId: 'attempt_0001',
    })).correct).toBe(true);
    expect((await rewardHistoryPage(user, new Date())).rewardStreaks).toEqual([]);
    await evaluateRewards(user);
    expect(await RewardGrant.countDocuments({userId: user})).toBe(0);
    const completion = await completePracticeSession(user, new Types.ObjectId(started.sessionId), true);
    expect(completion.updated.find(row => row.entryId === String(ids[0]))).toMatchObject({promoted: true, stage: 'REMEMBERED', nextReviewAt: expect.any(Date)});
    resetAdminLearningCache();
    expect(await adminLearningOverview()).toMatchObject({cameraAttempted: 0, cameraPassed: 0,
      cameraNotApplicable: {NO_CAMERA: bypassReason === 'NO_CAMERA' ? 1 : 0, PERMISSION_DENIED: bypassReason === 'PERMISSION_DENIED' ? 1 : 0}});
    // Exact replay is free, conflicting data and rapid new attempts retain the guards.
    await post({outcome: 'BYPASS', bypassReason, score: 0, quality: 0, durationMs: 0}).expect(200);
    expect(info).not.toHaveBeenCalled();
    await post({outcome: 'BYPASS', bypassReason, score: 1}).expect(409);
    await post({attemptId: 'too_fast_001'}).expect(429);
    await afterCameraCooldown();
    await post({attemptId: 'later_pass_001'}).expect(200);
    expect((await topicRead()).body.data.items[0].cameraStatus).toBe('PASSED');
    expect(await WordProgress.findOne({userId: user, entryId: ids[0]}).lean()).toMatchObject({camera: {attempts: 1, bestScore: 0.9, passedAt: expect.any(Date)}});
  });
  it('reads legacy accessibility evidence without unlocking a READY word', async () => {
    await WordProgress.collection.insertOne({ userId: user, topicId: topic, entryId: ids[0], stage: 'LEARNING', camera: { bypass: { at: new Date(), reason: 'ACCESSIBILITY' } } });
    const read = (await topicRead().expect(200)).body.data;
    expect(read.items[0].cameraStatus).toBe('NONE');
    expect(read.items[1].unlocked).toBe(false);
    await request(app).patch(`/api/v1/learning/words/${ids[0]}/progress`).set('Authorization', auth).send({ stage: 'REMEMBERED' }).expect(409);
    await post().expect(200);
  });
  it('does not pass a session camera item using a legacy accessibility receipt', async () => {
    const started = await startPracticeSession(user, topic, { page: 1, review: false });
    const camera = await unlockCamera(started.sessionId, ids[0]);
    await LearningEvent.create({ userId: user, topicId: topic, entryId: ids[0], word: 'Camera 00', topicName: 'Camera fixture',
      kind: 'CAMERA', applied: false, firstLearning: false, camera: {
        attemptId: 'legacy_session_001', fingerprint: 'a'.repeat(64), matchScore: 1, quality: 1, reasons: [],
        templateVersion: '1', scorerVersion: 'landmark-dtw-v1', durationMs: 0, outcome: 'BYPASS',
        bypassReason: 'ACCESSIBILITY', passed: false, bypass: true, unlocked: true,
      } });
    const result = await answerCameraPracticeSession(user, new Types.ObjectId(started.sessionId), {
      questionId: camera.questionId, attemptId: 'legacy_session_001',
    });
    expect(result).toMatchObject({ correct: false, requeue: true });
    expect((await completePracticeSession(user, new Types.ObjectId(started.sessionId), true)).updated.find(row => row.entryId === String(ids[0]))?.promoted).toBe(false);
  });
  it('conceals every camera target until all same-target quiz first attempts are locked, including HTTP resume', async () => {
    const endpoint = `/api/v1/learning/topics/${topic}/practice-sessions`;
    const started = (await request(app).post(endpoint).set('Authorization', auth).send({ page: 1, review: false }).expect(200)).body.data;
    const saved = (await PracticeSession.findById(started.sessionId))!;
    const quiz = saved.questions.find(q => q.direction !== 'CAMERA' && String(q.targetEntryId) === String(ids[0]))!;
    const cam = saved.questions.find(q => q.direction === 'CAMERA' && String(q.targetEntryId) === String(ids[0]))!;
    const safe = (dto: typeof started) => {
      for (const q of dto.questions.filter((q: { direction: string }) => q.direction === 'CAMERA')) {
        expect(q).toEqual({ questionId: q.questionId, type: 'camera', direction: 'CAMERA', locked: true });
        for (const key of ['entryId', 'prompt', 'sample', 'signTemplate', 'videoUrl', 'label']) expect(q).not.toHaveProperty(key);
      }
    };
    safe(started);
    const get = () => request(app).get(`/api/v1/learning/practice-sessions/${started.sessionId}`).set('Authorization', auth);
    safe((await get().expect(200)).body.data);
    safe((await request(app).post(endpoint).set('Authorization', auth).send({ page: 1 }).expect(200)).body.data);
    const { randomUUID } = await import('node:crypto');
    const secondId = randomUUID();
    const duplicate = { ...JSON.parse(JSON.stringify(quiz)), questionId: secondId, direction: quiz.direction === 'WORD_TO_VIDEO' ? 'VIDEO_TO_MEANING' : 'WORD_TO_VIDEO', attempts: [] };
    await PracticeSession.updateOne({ _id: saved._id }, { $push: { questions: duplicate } });
    const attachUrl = `/api/v1/learning/practice-sessions/${saved._id}/camera-results`;
    expect((await request(app).post(attachUrl).set('Authorization', auth).send({ questionId: cam.questionId, attemptId: 'not_recorded' }).expect(409)).body.error.code).toBe('PRACTICE_CAMERA_LOCKED');
    const wrong = quiz.options.find(o => String(o.entryId) !== String(ids[0]))!.optionId;
    const answerUrl = `/api/v1/learning/practice-sessions/${saved._id}/answers`;
    await request(app).post(answerUrl).set('Authorization', auth).send({ questionId: quiz.questionId, optionId: wrong, attempt: 1 }).expect(200);
    safe((await get().expect(200)).body.data);
    await request(app).post(answerUrl).set('Authorization', auth).send({ questionId: secondId, optionId: wrong, attempt: 1 }).expect(200);
    const unlocked = (await get().expect(200)).body.data;
    expect(unlocked.cameraRequired).toBe(true);
    expect(unlocked.questions.find((q: { questionId: string }) => q.questionId === cam.questionId)).toMatchObject({ locked: false, entryId: String(ids[0]), prompt: { label: 'Camera 00' }, sample: { videoUrl: expect.stringContaining(mediaId(0)) } });
    safe({ ...unlocked, questions: unlocked.questions.filter((q: { questionId: string; direction: string }) => q.direction === 'CAMERA' && q.questionId !== cam.questionId) });
  });
  it('defaults to a 50 percent score and applies the inclusive boundary on the server', async () => {
    vi.stubEnv('CAMERA_PASS_SCORE', '');
    expect(cameraPolicy().thresholds.score).toBe(0.5);
    expect((await post({ score: 0.499, outcome: 'PASS' })).body.data.passed).toBe(false);
    await afterCameraCooldown();
    expect((await post({ attemptId: 'boundary_002', score: 0.5, outcome: 'FAIL' })).body.data.passed).toBe(true);
  });
  it('issues mixed camera items and requires session-scoped server receipts, with unlimited retries', async () => {
    vi.stubEnv('CAMERA_PASS_SCORE', '');
    const started = await startPracticeSession(user, topic, { page: 1, review: false });
    const camera = await unlockCamera(started.sessionId, ids[0]);
    expect(camera).toMatchObject({ type: 'camera', required: true, entryId: String(ids[0]), options: [] });
    expect(camera.sample?.videoUrl).toContain(mediaId(0));
    const endpoint = `/api/v1/learning/practice-sessions/${started.sessionId}/camera-results`;
    const attach = (attemptId: string) => request(app).post(endpoint).set('Authorization', auth).send({ questionId: camera.questionId, attemptId });
    expect((await attach('not_recorded').expect(400)).body.error.code).toBe('INVALID_CAMERA_RECEIPT');
    for (let i = 0; i < 6; i++) {
      const attemptId = `session_fail_${i}`;
      await afterCameraCooldown();
      await post({ attemptId, score: 0.49 }).expect(200);
      expect((await attach(attemptId).expect(200)).body.data).toMatchObject({ correct: false, requeue: true, attempts: i + 1 });
    }
    await afterCameraCooldown();
    await post({ attemptId: 'session_pass', score: 0.5 }).expect(200);
    const result = (await attach('session_pass').expect(200)).body.data;
    expect(result).toMatchObject({ correct: true, attempts: 7 });
    expect((await attach('session_pass').expect(200)).body.data).toEqual(result);
    const saved = (await PracticeSession.findById(started.sessionId))!;
    expect([...saved.firstAttemptCorrectByEntry]).toEqual([[String(ids[0]), true]]);
    const quiz = saved.questions.find(q => q.direction !== 'CAMERA' && String(q.targetEntryId) === String(ids[0]))!;
    await answerPracticeSession(user, saved._id, { questionId: quiz.questionId,
      optionId: quiz.options.find(o => String(o.entryId) === String(ids[0]))!.optionId, attempt: 1 });
    const wrongQuiz = saved.questions.find(q => q.direction !== 'CAMERA' && String(q.targetEntryId) === String(ids[1]))!;
    const rightOption = wrongQuiz.options.find(o => String(o.entryId) === String(ids[1]))!.optionId;
    await answerPracticeSession(user, saved._id, { questionId: wrongQuiz.questionId,
      optionId: wrongQuiz.options.find(o => o.optionId !== rightOption)!.optionId, attempt: 1 });
    await answerPracticeSession(user, saved._id, { questionId: wrongQuiz.questionId, optionId: rightOption, attempt: 2 });
    await post({ attemptId: 'second_word_bypass', entryId: String(ids[1]), outcome: 'PASS' }).expect(200);
    const secondCamera = saved.questions.find(q => q.direction === 'CAMERA' && String(q.targetEntryId) === String(ids[1]))!;
    await answerCameraPracticeSession(user, saved._id, { questionId: secondCamera.questionId, attemptId: 'second_word_bypass' });
    const completion = await completePracticeSession(user, saved._id, true);
    expect(completion.updated.find(row => row.entryId === String(ids[0]))?.promoted).toBe(true);
    expect(completion.updated.filter(row => row.promoted)).toHaveLength(1);
    expect(completion.updated.find(row => row.entryId === String(ids[1]))?.promoted).toBe(false);

  });
  it('rejects old, foreign, wrong-entry receipts and client result fields', async () => {
    await post({ attemptId: 'before_session' }).expect(200);
    const started = await startPracticeSession(user, topic, { page: 1, review: false });
    const camera = await unlockCamera(started.sessionId, ids[0]);
    const endpoint = `/api/v1/learning/practice-sessions/${started.sessionId}/camera-results`;
    const payload = { questionId: camera.questionId, attemptId: 'before_session' };
    await request(app).post(endpoint).set('Authorization', auth).send(payload).expect(400);
    await request(app).post(endpoint).set('Authorization', otherAuth).send(payload).expect(404);
    await request(app).post(endpoint).set('Authorization', auth).send({ ...payload, correct: true }).expect(400);
    await post({ attemptId: 'wrong_entry_now', entryId: String(ids[1]) }).expect(200);
    await request(app).post(endpoint).set('Authorization', auth).send({ ...payload, attemptId: 'wrong_entry_now' }).expect(400);
  });
  it('makes camera optional with the gate off and omits unavailable templates', async () => {
    vi.stubEnv('CAMERA_GATE_ENABLED', 'false');
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: { videoUrl: 'https://example.com/no-template.mp4' } });
    const started = await startPracticeSession(user, topic, { page: 1, review: false });
    expect(started.cameraRequired).toBe(false);
    const saved = (await PracticeSession.findById(started.sessionId))!;
    expect(saved.questions.some(q => q.direction === 'CAMERA' && String(q.targetEntryId) === String(ids[0]))).toBe(false);
    for (const q of saved.questions.filter(q => q.direction !== 'CAMERA')) await answerPracticeSession(user, saved._id,
      { questionId: q.questionId, optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1 });
    expect((await completePracticeSession(user, saved._id)).updated.every(row => row.promoted)).toBe(true);
  });
  it.each(['PASS', 'FAIL'])('rejects %s scoring for a missing server template but accepts NO_TEMPLATE', async outcome => {
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: { videoUrl: 'https://example.com/missing.mp4' } });
    expect((await post({ outcome }).expect(409)).body.error.code).toBe('CAMERA_TEMPLATE_UNAVAILABLE');
    expect(await WordProgress.countDocuments({ userId: user })).toBe(0);
    await post({ outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE', templateVersion: 'none' }).expect(200);
  });
  it.each(['FAILED', 'NEEDS_REVIEW', 'ABSENT'])('rejects unavailable %s templates consistently with the DTO', async status => {
    const manifestFile = path.join(templateFolder, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    if (status === 'ABSENT') delete manifest.media[mediaId(0)];
    else manifest.media[mediaId(0)].status = status;
    writeFileSync(manifestFile, JSON.stringify(manifest));
    expect((await topicRead()).body.data.items[0].signTemplate).toBeNull();
    expect((await post().expect(409)).body.error.code).toBe('CAMERA_TEMPLATE_UNAVAILABLE');
    await post({ outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE', templateVersion: 'none' }).expect(200);
  });
  it('rejects a stale template version without writing evidence', async () => {
    expect((await post({ templateVersion: 'stale' }).expect(409)).body.error.code).toBe('CAMERA_TEMPLATE_MISMATCH');
    expect(await WordProgress.countDocuments({ userId: user })).toBe(0);
  });
  it('exempts only explicit media and unlocks the next word and promotion without a bypass', async () => {
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: { videoUrl: '/sign-media/3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af.mp4' } });
    const read = await topicRead().expect(200);
    expect(read.body.data.items[0]).toMatchObject({ cameraExempt: true, cameraStatus: 'NONE', signTemplate: null });
    expect(read.body.data.items[1].unlocked).toBe(true);
    await post({ entryId: String(ids[1]) }).expect(200);
    const result = await recordPracticeResults(user, topic, undefined, [
      { entryId: String(ids[0]), direction: 'WORD_TO_VIDEO', correct: true, attempts: 1 },
      { entryId: String(ids[0]), direction: 'VIDEO_TO_MEANING', correct: true, attempts: 1 },
    ]);
    expect(result.updated[0].promoted).toBe(true);
    expect((await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean())?.camera?.bypass?.at).toBeFalsy();
  });

  it.each(['self-rating', 'session', 'collection'])('applies explicit exemption to the %s promotion guard', async lane => {
    // A valid practice video is available before replacing it with the exempt gesture.
    const started = lane === 'session' ? await startPracticeSession(user, topic, { page: 1, review: false }) : null;
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: {
      videoUrl: '/sign-media/3b64af5e9829ba67da8002cbe381ceac5e95c8315ac15d9ecb927d5bf659b4af.mp4',
      thumbnailUrl: `/sign-media/${mediaId(0)}-1.jpg`,
    } });
    if (lane === 'self-rating') {
      await request(app).patch(`/api/v1/learning/words/${ids[0]}/progress`).set('Authorization', auth).send({ stage: 'REMEMBERED' }).expect(200);
    } else if (lane === 'session') {
      const saved = (await PracticeSession.findById(started!.sessionId))!;
      for (const q of saved.questions.filter(q => q.direction !== 'CAMERA')) await answerPracticeSession(user, saved._id, { questionId: q.questionId,
        optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1 });
      await WordProgress.insertMany(ids.slice(1).map(entryId => ({ userId: user, topicId: topic, entryId, camera: { passedAt: new Date() } })));
      await finishCameras(saved._id);
      expect((await completePracticeSession(user, saved._id)).updated.find(row => row.entryId === String(ids[0]))?.promoted).toBe(true);
    } else {
      const collection = await SignCollection.create({ userId: user, name: 'Exempt fixture', entryIds: [ids[0]] });
      const quiz = await startCollectionQuiz(user, collection._id), id = new Types.ObjectId(quiz._id);
      await checkReviewRecall(user, id, String(ids[0]), 'Camera 00');
      expect((await submitReviewQuiz(user, id)).status).toBe('COMPLETED');
    }
    const word = await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean();
    expect(word?.stage).toBe('REMEMBERED');
    expect(word?.camera?.bypass?.at).toBeFalsy();
    expect(word?.camera?.passedAt).toBeFalsy();
  });
  it('publishes a private default-on policy with an explicit off switch', async () => {
    vi.stubEnv('CAMERA_GATE_ENABLED', '');
    await request(app).get('/api/v1/learning/camera-policy').expect(401);
    const off = await request(app).get('/api/v1/learning/camera-policy').set('Authorization', auth).expect(200);
    expect(off.headers['cache-control']).toBe('no-store');
    expect(off.body.data).toMatchObject({ enabled: true, requiredForProgress: true, thresholds: { score: 0.82, quality: 0.8 }, scorerVersion: 'landmark-dtw-v1' });
    expect(off.body.data.bypassReasons).toEqual(['NO_TEMPLATE', 'NO_CAMERA', 'PERMISSION_DENIED']);
    vi.stubEnv('CAMERA_GATE_ENABLED', 'false');
    expect((await request(app).get('/api/v1/learning/camera-policy').set('Authorization', auth)).body.data.requiredForProgress).toBe(false);
  });
  it('uses both server thresholds and ignores a forged client PASS or FAIL', async () => {
    const failed = await post({ score: 0.99, quality: 0.79 }).expect(200);
    expect(failed.body.data).toEqual({ passed: false, bypass: false, bestScore: 0.99, unlocked: false });
    await afterCameraCooldown();
    const passed = await post({ attemptId: 'attempt_0002', outcome: 'FAIL', score: 0.82, quality: 0.8 }).expect(200);
    expect(passed.body.data).toEqual({ passed: true, bypass: false, bestScore: 0.99, unlocked: true });
    const saved = (await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean())!;
    expect(saved).toMatchObject({ stage: 'LEARNING', reviewStep: 0, nextReviewAt: null, camera: { attempts: 2, bestScore: 0.99, lastQuality: 0.8, templateVersion: '1' } });
    expect((saved as any).camera.passedAt).toBeInstanceOf(Date);
    const events = await LearningEvent.find({ userId: user, kind: 'CAMERA' }).lean();
    expect(events).toHaveLength(2);
    expect(events.every(e => !e.applied && !e.firstLearning && e.score === null)).toBe(true);
    expect(JSON.stringify(events)).not.toMatch(/landmarks|videoUrl|imageUrl/);
  });
  it('records NO_TEMPLATE without passing or remembering only when no template is available', async () => {
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: { videoUrl: 'https://example.com/missing.mp4' } });
    const response = await post({ outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE', score: 1, quality: 1, durationMs: 0 }).expect(200);
    expect(response.body.data).toEqual({ passed: false, bypass: true, bypassReason: 'NO_TEMPLATE', bestScore: null, unlocked: true });
    const read = await topicRead().expect(200);
    expect(read.body.data.items[0]).toMatchObject({ cameraStatus: 'BYPASSED', unlocked: true });
    expect(read.body.data.items[1].unlocked).toBe(true);
    expect(read.body.data.items[2].unlocked).toBe(false);
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: { videoUrl: videoUrl(0) } });
    expect((await topicRead()).body.data.items[0].cameraStatus).toBe('NONE');
    expect((await topicRead()).body.data.items[1].unlocked).toBe(false);
  });
  it('keeps passing evidence and best score monotonic across later failures and bypasses', async () => {
    await post().expect(200);
    const before = (await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean()) as any;
    await afterCameraCooldown();
    await post({ attemptId: 'attempt_0002', score: 0.1, quality: 0.1, outcome: 'FAIL', templateVersion: '1' }).expect(200);
    await afterCameraCooldown();
    await post({ attemptId: 'attempt_0003', outcome: 'BYPASS', bypassReason: 'NO_CAMERA', templateVersion: 'template-v3' }).expect(200);
    const after = (await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean()) as any;
    expect(after.camera.passedAt).toEqual(before.camera.passedAt);
    expect(after.camera.bestScore).toBe(0.9);
    expect(after.camera.templateVersion).toBe('1');
    expect((await topicRead()).body.data.items[0].cameraStatus).toBe('PASSED');
  });
  it('replays the original receipt, rejects changed payload and scopes attempt IDs per owner', async () => {
    const first = (await post().expect(200)).body.data;
    await afterCameraCooldown();
    await post({ attemptId: 'attempt_0002', score: 1 }).expect(200);
    expect((await post().expect(200)).body.data).toEqual(first);
    expect((await post({ score: 0.8 }).expect(409)).body.error.code).toBe('CAMERA_ATTEMPT_CONFLICT');
    expect((await post({ entryId: String(ids[1]) }).expect(409)).body.error.code).toBe('CAMERA_ATTEMPT_CONFLICT');
    expect((await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean() as any).camera.attempts).toBe(2);
    await TopicEnrollment.create({ userId: other, topicId: topic });
    await post({}, otherAuth).expect(200);
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(3);
  });
  it('serializes concurrent identical and conflicting replays without double counting', async () => {
    const same = await Promise.all([post(), post(), post()]);
    expect(same.map(r => r.status)).toEqual([200, 200, 200]);
    expect(same[0].body.data).toEqual(same[1].body.data);
    await afterCameraCooldown();
    const conflict = await Promise.all([post({ attemptId: 'attempt_race', score: 0.1 }), post({ attemptId: 'attempt_race', score: 0.95 })]);
    expect(conflict.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(2);
    expect((await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean() as any).camera.attempts).toBe(2);
  });
  it('enforces enrollment, topic membership, published status, active topic and server order', async () => {
    await request(app).post(url()).send(body()).expect(401);
    expect((await post({}, otherAuth).expect(409)).body.error.code).toBe('NOT_ENROLLED');
    expect((await post({ entryId: String(ids[2]) }).expect(409)).body.error.code).toBe('CAMERA_LESSON_LOCKED');
    await post({ entryId: String(new Types.ObjectId()) }).expect(400);
    await DictionaryEntry.updateOne({ _id: ids[0] }, { $set: { status: 'DRAFT' } });
    await post().expect(400);
    await Category.updateOne({ _id: topic }, { $set: { status: 'INACTIVE' } });
    await post().expect(404);
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(0);
  });
  it.each([
    { attemptId: 'short' }, { attemptId: 'x'.repeat(65) }, { attemptId: '$unsafe_1' }, { entryId: 'bad' },
    { score: -0.1 }, { score: 1.01 }, { score: '0.9' }, { score: null }, { quality: 2 }, { quality: '1' },
    { outcome: 'MATCH' }, { outcome: 'BYPASS' }, { outcome: 'BYPASS', bypassReason: 'OTHER' },
    { bypassReason: 'NO_CAMERA' }, { reasons: ['arbitrary text'] }, { reasons: Array(21).fill('NO_HANDS') },
    { templateVersion: '' }, { templateVersion: 'x'.repeat(65) }, { durationMs: -1 }, { durationMs: 120001 }, { durationMs: 0.5 },
    { video: 'sensitive-camera-data' }, { landmarks: [] }, { userId: 'attacker' }, { passed: true },
  ])('strictly rejects malformed or extra fields: %j', async changes => {
    await expect(recordCameraAttempt(user, topic, body(changes))).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_LEARNING_INPUT' });
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(0);
  });
  it('rejects unsupported scorer versions and uses configured thresholds', async () => {
    await post({ landmarks: [] }).expect(400);
    expect((await post({ scorerVersion: 'obsolete-v0' }).expect(409)).body.error.code).toBe('CAMERA_SCORER_MISMATCH');
    vi.stubEnv('CAMERA_PASS_SCORE', '0.95');
    expect((await post().expect(200)).body.data.passed).toBe(false);
  });
  it('defaults to v6 and rejects stale v2/v3/v4/v5 clients without recording evidence', async () => {
    vi.stubEnv('CAMERA_SCORER_VERSION', '');
    expect((await request(app).get('/api/v1/learning/camera-policy').set('Authorization', auth).expect(200)).body.data.scorerVersion).toBe('landmark-dtw-v6');
    expect((await post({ scorerVersion: 'landmark-dtw-v2' }).expect(409)).body.error.code).toBe('CAMERA_SCORER_MISMATCH');
    expect((await post({ scorerVersion: 'landmark-dtw-v3' }).expect(409)).body.error.code).toBe('CAMERA_SCORER_MISMATCH');
    expect((await post({ scorerVersion: 'landmark-dtw-v4' }).expect(409)).body.error.code).toBe('CAMERA_SCORER_MISMATCH');
    expect((await post({ scorerVersion: 'landmark-dtw-v5' }).expect(409)).body.error.code).toBe('CAMERA_SCORER_MISMATCH');
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(0);
    await post({ scorerVersion: 'landmark-dtw-v6' }).expect(200);
  });
  it('rejects missing mandatory fields and non-finite numbers before any database write', async () => {
    for (const field of ['attemptId', 'entryId', 'score', 'quality', 'templateVersion', 'scorerVersion', 'durationMs', 'outcome']) {
      const input: Record<string, unknown> = body(); delete input[field];
      await expect(recordCameraAttempt(user, topic, input)).rejects.toMatchObject({ code: 'INVALID_LEARNING_INPUT' });
    }
    for (const score of [NaN, Infinity, -Infinity]) await expect(recordCameraAttempt(user, topic, body({ score }))).rejects.toMatchObject({ code: 'INVALID_LEARNING_INPUT' });
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(0);
  });
  it('normalizes quality reasons for replay and rejects NO_TEMPLATE for a READY word', async () => {
    await post({ outcome: 'BYPASS', bypassReason: 'NO_TEMPLATE' }).expect(409);
    const original = await recordCameraAttempt(user, topic, body({ reasons: ['LOW_FPS', 'HAND_GAP', 'LOW_FPS'], score: 0.1 }));
    expect(await recordCameraAttempt(user, topic, body({ reasons: ['HAND_GAP', 'LOW_FPS'], score: 0.1 }))).toEqual(original);
    expect(await LearningEvent.countDocuments({ kind: 'CAMERA' })).toBe(1);
  });
  it('computes unlocks across all twelve words on the whole topic page and preserves old remembered/review words', async () => {
    await WordProgress.insertMany(ids.slice(0, 10).map((entryId, i) => ({ userId: user, topicId: topic, entryId, stage: i % 2 ? 'REVIEW' : 'REMEMBERED', camera: { passedAt: new Date() } })));
    const page2 = (await topicRead().expect(200)).body.data;
    expect(page2.items.slice(10).map((w: any) => [w.cameraStatus, w.unlocked])).toEqual([['NONE', true], ['NONE', false]]);
    expect((await topicRead('&stage=LEARNING')).body.data.items.map((w: any) => w.unlocked)).toEqual([true, false]);
    await post({ entryId: String(ids[10]) }).expect(200);
    expect((await topicRead()).body.data.items[11].unlocked).toBe(true);
    await WordProgress.deleteOne({ userId: user, entryId: ids[0] });
    expect((await topicRead()).body.data.items.slice(10).every((w: any) => !w.unlocked)).toBe(true);
    expect((await topicRead('&stage=LEARNING')).body.data.items.filter((w: any) => w._id !== String(ids[0])).every((w: any) => !w.unlocked)).toBe(true);
  });
  it('keeps gate-off topic, camera and legacy behavior compatible', async () => {
    vi.stubEnv('CAMERA_GATE_ENABLED', 'false');
    expect((await topicRead()).body.data.items.every((w: any) => w.unlocked)).toBe(true);
    await post({ entryId: String(ids[11]) }).expect(200);
    const result = await recordPracticeResults(user, topic, 'legacy_off', [{ entryId: String(ids[0]), direction: 'WORD_TO_VIDEO', correct: true, attempts: 1 }]);
    expect(result.updated[0].promoted).toBe(true);
  });
  it('blocks legacy practice and self-rating escapes but permits recorded bypass before independent practice', async () => {
    const rows = [{ entryId: String(ids[0]), direction: 'WORD_TO_VIDEO' as const, correct: true, attempts: 1 }];
    await expect(recordPracticeResults(user, topic, 'legacy_on', rows)).rejects.toMatchObject({ code: 'CAMERA_REQUIRED' });
    for (const stage of ['REMEMBERED', 'REVIEW']) {
      const r = await request(app).patch(`/api/v1/learning/words/${ids[0]}/progress`).set('Authorization', auth).send({ stage }).expect(409);
      expect(r.body.error.code).toBe('CAMERA_REQUIRED');
    }
    await post({ outcome: 'PASS' }).expect(200);
    const result = await recordPracticeResults(user, topic, 'legacy_on', rows);
    expect(result.updated[0].promoted).toBe(true);
    expect((await topicRead()).body.data.items[0].cameraStatus).toBe('PASSED');
  });
  it('keeps server practice OPEN until the camera step is present, then completes exactly once', async () => {
    const started = await startPracticeSession(user, topic, { page: 1, review: false });
    const saved = (await PracticeSession.findById(started.sessionId))!;
    for (const q of saved.questions.filter(q => q.direction !== 'CAMERA')) await answerPracticeSession(user, saved._id, { questionId: q.questionId,
      optionId: q.options.find(o => String(o.entryId) === String(q.targetEntryId))!.optionId, attempt: 1 });
    await expect(completePracticeSession(user, saved._id)).rejects.toMatchObject({ code: 'PRACTICE_INCOMPLETE' });
    expect((await PracticeSession.findById(saved._id))!.status).toBe('OPEN');
    await WordProgress.insertMany(ids.map(entryId => ({ userId: user, topicId: topic, entryId, camera: { passedAt: new Date() } })));
    await finishCameras(saved._id);
    const result = await completePracticeSession(user, saved._id);
    expect(result.updated.every(w => w.promoted)).toBe(true);
    expect(await completePracticeSession(user, saved._id)).toEqual(result);
  });
  it.each([{ previous: false, skip: false }, { previous: false, skip: true }, { previous: true, skip: false }, { previous: true, skip: true }])
    ('closes collection-quiz promotion and REVIEW escapes: %j', async ({ previous, skip }) => {
      if (previous) await WordProgress.create({ userId: user, entryId: ids[0], topicId: topic, stage: 'LEARNING' });
      const collection = await SignCollection.create({ userId: user, name: 'Camera guard fixture', entryIds: [ids[0]] });
      const quiz = await startCollectionQuiz(user, collection._id), id = new Types.ObjectId(quiz._id);
      await checkReviewRecall(user, id, String(ids[0]), skip ? '' : 'Camera 00', skip);
      const blocked = await submitReviewQuiz(user, id);
      expect(blocked.status).toBe('COMPLETED');
      expect(blocked.result!.items[0]).toMatchObject({applied:false,cameraRequired:true});
      expect(await LearningEvent.countDocuments({kind:'QUIZ_REVIEWED',applied:false})).toBe(1);
      await recordCameraAttempt(user, topic, body({ outcome: 'PASS' }));
      const next = await startCollectionQuiz(user, collection._id);
      await checkReviewRecall(user, new Types.ObjectId(next._id), String(ids[0]), skip ? '' : 'Camera 00', skip);
      const completed = await submitReviewQuiz(user, new Types.ObjectId(next._id));
      expect(completed.result!.items[0]).toMatchObject({applied:true});
      expect(completed.status).toBe('COMPLETED');
      expect(await WordProgress.findOne({ userId: user, entryId: ids[0] }).lean()).toMatchObject({ stage: skip ? 'REVIEW' : 'REMEMBERED' });
    });
  it.each(['REMEMBERED', 'REVIEW'])('requires camera evidence for an existing %s word when a READY template exists', async stage => {
    await WordProgress.create({ userId: user, entryId: ids[0], topicId: topic, stage });
    const collection = await SignCollection.create({ userId: user, name: 'Grandfather fixture', entryIds: [ids[0]] });
    const quiz = await startCollectionQuiz(user, collection._id), id = new Types.ObjectId(quiz._id);
    await checkReviewRecall(user, id, String(ids[0]), 'Camera 00');
    const completed = await submitReviewQuiz(user, id);
    expect(completed.status).toBe('COMPLETED');
    expect(completed.result!.items[0]).toMatchObject({applied:false,cameraRequired:true,score:10});
    expect((await WordProgress.findOne({userId:user,entryId:ids[0]}))!.stage).toBe(stage);
    await post().expect(200);
    const next = await startCollectionQuiz(user, collection._id);
    await checkReviewRecall(user, new Types.ObjectId(next._id), String(ids[0]), 'Camera 00');
    expect((await submitReviewQuiz(user, new Types.ObjectId(next._id))).result!.items[0]).toMatchObject({applied:true});
  });
  it.each(['VIDEO_CHOICE', 'VIDEO_RECALL'])('completes %s with per-item camera requirements and unchanged progress', async kind => {
    await WordProgress.create({userId:user,topicId:topic,entryId:ids[0],stage:'REVIEW'});
    const [quiz] = await ReviewQuiz.create([{userId:user,topicId:topic,kind,
      questions:[{entryId:String(ids[0]),word:'Camera 00',videoUrl:videoUrl(0),options:[{value:'yes',label:'Camera 00'}],correctOptionId:'yes'}],
      answers:['yes'],recallResponses:[{entryId:String(ids[0]),answer:'Camera 00',usedHint:false,match:'EXACT',assessment:null}]}]);
    const completed = await submitReviewQuiz(user, quiz._id);
    expect(completed.status).toBe('COMPLETED');
    expect(completed.result!.score).toBe(10);
    expect(completed.result!.items[0]).toMatchObject({applied:false,cameraRequired:true,topicId:String(topic)});
    expect(completed.questions[0]).toMatchObject({topicId:String(topic)});
    expect((await WordProgress.findOne({userId:user,entryId:ids[0]}))!.stage).toBe('REVIEW');
    expect(await LearningEvent.countDocuments({quizId:quiz._id,kind:'QUIZ_REVIEWED',applied:false})).toBe(1);
    expect(await submitReviewQuiz(user, quiz._id)).toMatchObject({status:'COMPLETED'});
    expect(await LearningEvent.countDocuments({quizId:quiz._id})).toBe(1);
  });
  it('exposes each collection item topic for camera recovery across topics and restored results', async () => {
    const secondTopic = await Category.create({name:'Recovery topic',slug:'v46-recovery',status:'ACTIVE'});
    try {
      await DictionaryEntry.updateOne({_id:ids[1]},{$set:{categoryId:secondTopic._id}});
      await WordProgress.create({userId:user,topicId:secondTopic._id,entryId:ids[1],stage:'REVIEW',camera:{passedAt:new Date()}});
      const collection = await SignCollection.create({userId:user,name:'Cross-topic recovery',entryIds:[ids[0],ids[1]]});
      const draft = await startCollectionQuiz(user,collection._id), id = new Types.ObjectId(draft._id);
      expect(draft).not.toHaveProperty('topicId');
      expect(draft.questions.find(q=>q.entryId===String(ids[0]))).toMatchObject({topicId:String(topic)});
      expect(draft.questions.find(q=>q.entryId===String(ids[1]))).toMatchObject({topicId:String(secondTopic._id)});
      await checkReviewRecall(user,id,String(ids[0]),'Camera 00');
      await checkReviewRecall(user,id,String(ids[1]),'Camera 01');
      const completed = await submitReviewQuiz(user,id);
      expect(completed.result!.items.find(q=>q.entryId===String(ids[0]))).toMatchObject({cameraRequired:true,applied:false,topicId:String(topic)});
      expect(completed.result!.items.find(q=>q.entryId===String(ids[1]))).toMatchObject({applied:true,topicId:String(secondTopic._id)});
      expect(await getReviewQuiz(user,id)).toEqual(completed);
      await ReviewQuiz.updateOne({_id:id},{$unset:{'result.items.0.topicId':'','result.items.1.topicId':''}});
      expect((await getReviewQuiz(user,id)).result!.items).toEqual(completed.result!.items);
    } finally {
      await DictionaryEntry.updateOne({_id:ids[1]},{$set:{categoryId:topic}});
      await Category.deleteOne({_id:secondTopic._id});
    }
  });
  it('scores a mixed collection quiz while skipping only the locked lesson prefix', async () => {
    await post().expect(200);
    const collection=await SignCollection.create({userId:user,name:'Mixed camera policy',entryIds:[ids[0],ids[11]]});
    const quiz=await startCollectionQuiz(user,collection._id), id=new Types.ObjectId(quiz._id);
    await checkReviewRecall(user,id,String(ids[0]),'Camera 00');
    await checkReviewRecall(user,id,String(ids[11]),'Camera 11');
    const result=(await submitReviewQuiz(user,id)).result!;
    expect(result.score).toBe(10);
    expect(result.items.find(item=>item.entryId===String(ids[0]))).toMatchObject({applied:true});
    expect(result.items.find(item=>item.entryId===String(ids[11]))).toMatchObject({applied:false,cameraRequired:true});
    expect(await WordProgress.exists({userId:user,entryId:ids[11]})).toBeNull();
    expect(await LearningEvent.countDocuments({quizId:id,kind:'QUIZ_REVIEWED'})).toBe(2);
  });
  it('clears camera receipts/progress with owner reset and does not leak another owner data', async () => {
    await post().expect(200);
    await TopicEnrollment.create({ userId: other, topicId: topic }); await post({}, otherAuth).expect(200);
    await userTransaction(user, session => clearOwnedData(user, session));
    expect(await LearningEvent.countDocuments({ userId: user, kind: 'CAMERA' })).toBe(0);
    expect(await WordProgress.countDocuments({ userId: user })).toBe(0);
    expect(await LearningEvent.countDocuments({ userId: other, kind: 'CAMERA' })).toBe(1);
    await post().expect(409);
  });
  it('races reset against camera recording without resurrecting cleared progress or receipts', async () => {
    await post().expect(200);
    await new Promise(resolve => setTimeout(resolve, 2100));
    const raced = await Promise.allSettled([
      userTransaction(user, session => clearOwnedData(user, session)),
      recordCameraAttempt(user, topic, body({ attemptId: 'reset_race_1' })),
    ]);
    expect(raced[0].status).toBe('fulfilled');
    if (raced[1].status === 'rejected') expect(raced[1].reason).toMatchObject({ code: 'NOT_ENROLLED' });
    expect(await LearningEvent.countDocuments({ userId: user, kind: 'CAMERA' })).toBe(0);
    expect(await WordProgress.countDocuments({ userId: user })).toBe(0);
  });
  it('resets camera data, preserves it on administrator closure and removes it on administrator purge', async () => {
    const password = 'CameraDeletion2026!';
    const created = await request(app).post('/api/v1/auth/register').send({ email: 'camera-delete@example.com', password, displayName: 'Camera deletion' }).expect(201);
    const owner = new Types.ObjectId(created.body.data.user.id), token = `Bearer ${created.body.data.tokens.accessToken}`;
    await TopicEnrollment.create({ userId: owner, topicId: topic }); await post({}, token).expect(200);
    await request(app).delete('/api/v1/users/data').set('Authorization', token).send({ confirm: true }).expect(200);
    expect(await WordProgress.countDocuments({ userId: owner })).toBe(0);
    expect(await LearningEvent.countDocuments({ userId: owner, kind: 'CAMERA' })).toBe(0);
    await TopicEnrollment.create({ userId: owner, topicId: topic }); await post({}, token).expect(200);
    await request(app).delete('/api/v1/users/account').set('Authorization', token).send({ confirm: true, currentPassword: password }).expect(410);
    const admin = (await request(app).post('/api/v1/auth/register').send({ email: 'camera-purge-admin@example.test', password, displayName: 'Purge administrator' }).expect(201)).body.data;
    await User.updateOne({ _id: admin.user.id }, { $set: { role: 'ADMIN' } });
    await request(app).patch(`/api/v1/admin/users/${owner}`).set('Authorization', `Bearer ${admin.tokens.accessToken}`).send({status: 'DELETED'}).expect(200);
    expect((await User.findById(owner))!.status).toBe('DELETED');
    expect(await WordProgress.countDocuments({ userId: owner })).toBe(1);
    expect(await LearningEvent.countDocuments({ userId: owner, kind: 'CAMERA' })).toBe(1);
    await expect(recordCameraAttempt(owner, topic, body())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await request(app).delete(`/api/v1/admin/users/${owner}`).set('Authorization', `Bearer ${admin.tokens.accessToken}`).expect(200);
    expect(await WordProgress.countDocuments({ userId: owner })).toBe(0);
    expect(await LearningEvent.countDocuments({ userId: owner, kind: 'CAMERA' })).toBe(0);
    expect(await User.exists({ _id: owner })).toBeNull();
  });
  it('redacts camera body even under debug logging and rejects sensitive extras without logging them', async () => {
    const previous = env.LOG_LEVEL; env.LOG_LEVEL = 'debug';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const fixture = express(); fixture.use(express.json(), requestLogger);
      fixture.post('/api/v1/learning/topics/:id/camera-attempts', (_req, res) => res.sendStatus(200));
      await request(fixture).post(url().toUpperCase() + '?video=private-query').send(body({ templateVersion: 'private-template', video: 'private-video' })).expect(200);
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/private-template|private-video|private-query/);
      expect(JSON.stringify(log.mock.calls)).toContain('Private content redacted');
    } finally { env.LOG_LEVEL = previous; }
  });
  it('denies expired guest writes including direct service transactions', async () => {
    // Own guest: the shared owner may already have spent its per-minute camera quota in this file.
    const created = await legacyGuestResponse();
    const guest = new Types.ObjectId(created.body.data.user.id);
    const guestAuth = `Bearer ${created.body.data.tokens.accessToken}`;
    await TopicEnrollment.create({ userId: guest, topicId: topic });
    await post({}, guestAuth).expect(200);
    await User.collection.updateOne({ _id: guest }, { $set: { guestGrantedAt: new Date(Date.now() - 601000) } });
    const response = await post({ attemptId: 'expired_0001' }, guestAuth).expect(403);
    expect(response.body.error.code).toBe('GUEST_TRIAL_EXPIRED');
    await expect(recordCameraAttempt(guest, topic, body({ attemptId: 'expired_0002' }))).rejects.toMatchObject({ code: 'GUEST_TRIAL_EXPIRED' });
    expect(await LearningEvent.countDocuments({ userId: guest, kind: 'CAMERA' })).toBe(1);
  });
  it('limits submissions to sixty per minute per owner including replay', async () => {
    const created = await legacyGuestResponse();
    const rateOwner = new Types.ObjectId(created.body.data.user.id);
    const rateAuth = `Bearer ${created.body.data.tokens.accessToken}`;
    await TopicEnrollment.create({ userId: rateOwner, topicId: topic });
    // The limiter window is one minute of wall time; freeze Date so 60 slow requests on a loaded machine stay in it.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    try {
      for (let i = 0; i < 60; i++) await post({}, rateAuth).expect(200);
      expect((await post({}, rateAuth).expect(429)).body.error.code).toBe('TOO_MANY_REQUESTS');
    } finally { vi.useRealTimers(); }
    expect(await LearningEvent.countDocuments({ userId: rateOwner, kind: 'CAMERA' })).toBe(1);
  });
  it('uses a pure prefix rule and conservative defaults for invalid policy values', () => {
    const entries = [{ cameraStatus: 'PASSED' }, { cameraStatus: 'PASSED' }, { cameraStatus: 'PASSED' }, { stage: 'LEARNING' }, { stage: 'REVIEW' }].map(entry => ({ ...entry, videoUrl: videoUrl(0) }));
    expect(entries.map((_, index) => isLessonUnlocked(entries, index))).toEqual([true, true, true, true, false]);
    expect(isLessonUnlocked(entries, -1)).toBe(false); expect(isLessonUnlocked(entries, 5)).toBe(false);
    expect(isLessonUnlocked(entries, 0.5)).toBe(false); expect(isLessonUnlocked([], 0)).toBe(false);
    vi.stubEnv('CAMERA_PASS_SCORE', 'NaN'); vi.stubEnv('CAMERA_QUALITY_THRESHOLD', '1.1');
    expect(cameraPolicy().thresholds).toEqual({ score: 0.5, quality: 0.7 });
  });
});
