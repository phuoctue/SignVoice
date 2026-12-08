import {afterAll, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose, {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {Category} from '../src/models/Category.model';
import {DictionaryEntry} from '../src/models/DictionaryEntry.model';
import {TopicEnrollment, WordProgress, PersonalWord} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {SentenceProgress, SentenceExercise} from '../src/models/SentenceProgress.model';
import {PracticeSession} from '../src/models/PracticeSession.model';
import {ScoringReport} from '../src/models/ScoringReport.model';
import {RewardEvaluation, RewardGrant} from '../src/models/Reward.model';
import {AuditLog} from '../src/models/AuditLog.model';
import {LearningAdminBackup} from '../src/models/LearningAdminBackup.model';
import {errorHandler} from '../src/common/middlewares/errorHandler';
import router from '../src/routes/admin-learning.routes';

const actor = new Types.ObjectId(), userId = new Types.ObjectId(), other = new Types.ObjectId();
const topicId = new Types.ObjectId(), topicB = new Types.ObjectId(), entryId = new Types.ObjectId(), entryB = new Types.ObjectId();
const base = `/students/${userId}`, email = 'student@example.test';
const app = express();
app.use(express.json(), (req, _res, next) => {
  req.user = {id: actor, role: req.header('x-role') || 'ADMIN', permissions: (req.header('x-perms') ?? 'learning:read,learning:write').split(',')} as never;
  next();
});
app.use(router, errorHandler);
beforeAll(connectDatabase);
afterAll(disconnectDatabase);
beforeEach(async () => {
  for (const model of [User, Category, DictionaryEntry, TopicEnrollment, WordProgress, PersonalWord, LearningEvent,
    ReviewQuiz, SentenceProgress, SentenceExercise, PracticeSession, ScoringReport, RewardEvaluation, RewardGrant, AuditLog]) await model.collection.deleteMany({});
  await mongoose.connection.collection('learning_admin_backups').deleteMany({});
  await User.collection.insertMany([userId, other].map(_id => ({_id, email: _id === userId ? email : 'other@example.test', displayName: 'Student', status: 'ACTIVE', isGuest: false})));
  await Category.collection.insertMany([topicId, topicB].map(_id => ({_id, name: String(_id), slug: String(_id), status: 'ACTIVE'})));
  await DictionaryEntry.collection.insertMany([{_id: entryId, word: 'bố', categoryId: topicId, status: 'PUBLISHED'}, {_id: entryB, word: 'mẹ', categoryId: topicB, status: 'PUBLISHED'}]);
  for (const owner of [userId, other]) {
    await TopicEnrollment.create({userId: owner, topicId});
    await WordProgress.create({userId: owner, topicId, entryId, stage: 'REMEMBERED'});
    await LearningEvent.collection.insertOne({userId: owner, topicId, entryId, kind: 'SELF_RATED', createdAt: new Date()});
    await ReviewQuiz.create({userId: owner, topicId, questions: [{entryId: String(entryId)}]});
    await RewardEvaluation.create({userId: owner, evaluatedAt: new Date(), currentStreak: 4});
    await RewardGrant.create({userId: owner, definitionId: new Types.ObjectId(), period: 'lifetime', streakDays: 4, name: 'Badge', kind: 'BADGE'});
  }
});
const reset = (body: object = {}) => request(app).post(`${base}/reset`).send({scope: 'ALL', confirmEmail: email, ...body});

it('requires ADMIN and learning:write for every student mutation', async () => {
  for (const [role, perms] of [['STAFF', 'learning:read,learning:write'], ['USER', 'learning:write'], ['ADMIN', 'learning:read']]) {
    expect((await reset().set('x-role', role).set('x-perms', perms)).status).toBe(403);
    expect((await request(app).put(`${base}/words/${entryId}`).send({stage: 'REVIEW'}).set('x-role', role).set('x-perms', perms)).status).toBe(403);
    expect((await request(app).delete(`${base}/words/${entryId}`).set('x-role', role).set('x-perms', perms)).status).toBe(403);
    expect((await request(app).post(`${base}/topics/${topicId}/enroll`).set('x-role', role).set('x-perms', perms)).status).toBe(403);
    expect((await request(app).delete(`${base}/topics/${topicId}/enroll`).set('x-role', role).set('x-perms', perms)).status).toBe(403);
    expect((await request(app).post(`${base}/restore/${new Types.ObjectId()}`).set('x-role', role).set('x-perms', perms)).status).toBe(403);
  }
  expect(await WordProgress.countDocuments({userId})).toBe(1);
});
it('rejects wrong email and invalid reset options before writing', async () => {
  for (const body of [{confirmEmail: 'wrong@example.test'}, {scope: 'TOPIC'}, {scope: 'ALL', topicId: String(topicId)}, {includeRewards: 'yes'}, {scope: 'TOPIC', topicId: String(topicId), includeRewards: true}]) {
    expect((await reset(body)).status).toBe(400);
  }
  expect(await WordProgress.countDocuments({userId})).toBe(1);
  expect(await mongoose.connection.collection('learning_admin_backups').countDocuments()).toBe(0);
});
it('resets all owned learning data atomically, keeping personal words, rewards and other users', async () => {
  await PersonalWord.create({userId, word: 'riêng', definition: 'riêng'});
  for (const model of [SentenceProgress, SentenceExercise, PracticeSession, ScoringReport]) await model.collection.insertOne({userId, unitId: new Types.ObjectId()});
  const response = await reset();
  expect(response.status).toBe(200);
  expect(response.body.data.counts).toMatchObject({learning_word_progress: 1, learning_events: 1, sentence_progress: 1, sentence_exercises: 1, learning_practice_sessions: 1});
  for (const model of [TopicEnrollment, WordProgress, LearningEvent, ReviewQuiz, SentenceProgress, SentenceExercise, PracticeSession, ScoringReport, RewardEvaluation]) expect(await model.collection.countDocuments({userId})).toBe(0);
  expect(await WordProgress.countDocuments({userId: other})).toBe(1);
  expect(await PersonalWord.countDocuments({userId})).toBe(1);
  expect(await RewardGrant.countDocuments({userId})).toBe(1);
  expect(await User.countDocuments({_id: userId})).toBe(1);
  const backup = await mongoose.connection.collection('learning_admin_backups').findOne({_id: new Types.ObjectId(response.body.data.backupId)});
  expect(String(backup?.userId)).toBe(String(userId));
  expect(+backup!.expiresAt - +backup!.createdAt).toBe(30 * 86400000);
  expect(backup!.snapshots.learning_events).toHaveLength(1);
  expect(await AuditLog.countDocuments({action: 'LEARNING_STUDENT_RESET', resourceId: userId, userId: actor})).toBe(1);
});
it('resets only a topic including its mixed review references, preserving unrelated topics and sentences', async () => {
  await TopicEnrollment.create({userId, topicId: topicB});
  await WordProgress.create({userId, topicId: topicB, entryId: entryB});
  await SentenceProgress.collection.insertOne({userId, unitId: new Types.ObjectId()});
  await ReviewQuiz.create({userId, reviewScope: 'TODAY', questions: [{entryId: String(entryId)}, {entryId: String(entryB)}]});
  const res = await reset({scope: 'TOPIC', topicId: String(topicId)});
  expect(res.status).toBe(200);
  expect(await WordProgress.countDocuments({userId, topicId})).toBe(0);
  expect(await WordProgress.countDocuments({userId, topicId: topicB})).toBe(1);
  expect(await TopicEnrollment.countDocuments({userId, topicId: topicB})).toBe(1);
  expect(await SentenceProgress.countDocuments({userId})).toBe(1);
  expect(await RewardEvaluation.countDocuments({userId})).toBe(1);
  expect(await ReviewQuiz.countDocuments({userId, reviewScope: 'TODAY'})).toBe(0);
});
it('deletes earned grants only with includeRewards while preserving the other owner', async () => {
  expect((await reset({includeRewards: true})).status).toBe(200);
  expect(await RewardGrant.countDocuments({userId})).toBe(0);
  expect(await RewardGrant.countDocuments({userId: other})).toBe(1);
});
it('restores a backup once, keeps BSON identifiers, and denies wrong-owner or newer-data restores', async () => {
  const res = await reset(), backupId = res.body.data.backupId;
  expect((await request(app).post(`/students/${other}/restore/${backupId}`)).status).toBe(404);
  const restored = await request(app).post(`${base}/restore/${backupId}`);
  expect(restored.status).toBe(200);
  expect(await WordProgress.countDocuments({userId, entryId})).toBe(1);
  expect((await request(app).post(`${base}/restore/${backupId}`)).body.data.alreadyRestored).toBe(true);
  expect(await AuditLog.countDocuments({action: 'LEARNING_STUDENT_RESTORE'})).toBe(1);
  const second = await reset();
  await WordProgress.create({userId, topicId, entryId, stage: 'REVIEW'});
  expect((await request(app).post(`${base}/restore/${second.body.data.backupId}`)).status).toBe(409);
  expect((await WordProgress.findOne({userId, entryId}))!.stage).toBe('REVIEW');
});
it('creates and edits progress with validation, removes only progress and pending review references, and audits each write', async () => {
  expect((await request(app).put(`${base}/words/${entryB}`).send({stage: 'REVIEW', reviewStep: 2, nextReviewAt: '2030-01-01T00:00:00Z'})).status).toBe(200);
  expect(await WordProgress.findOne({userId, entryId: entryB}).lean()).toMatchObject({stage: 'REVIEW', reviewStep: 2});
  expect((await request(app).put(`${base}/words/${entryB}`).send({stage: 'REMEMBERED'})).status).toBe(200);
  for (const body of [{stage: 'NOPE'}, {stage: 'REVIEW', reviewStep: 5}, {stage: 'LEARNING', nextReviewAt: 'bad'}, {stage: 'LEARNING', userId: String(other)}]) expect((await request(app).put(`${base}/words/${entryB}`).send(body)).status).toBe(400);
  expect((await request(app).delete(`${base}/words/${entryId}`)).status).toBe(200);
  expect(await WordProgress.countDocuments({userId, entryId})).toBe(0);
  expect(await WordProgress.countDocuments({userId: other, entryId})).toBe(1);
  expect(await LearningEvent.countDocuments({userId, entryId})).toBe(1);
  expect(await ReviewQuiz.countDocuments({userId, status: 'DRAFT'})).toBe(0);
  expect(await AuditLog.countDocuments({action: 'LEARNING_WORD_UPSERT'})).toBe(2);
  expect(await AuditLog.countDocuments({action: 'LEARNING_WORD_DELETE'})).toBe(1);
});
it('adds/removes enrollments and pages topic words including words without progress', async () => {
  expect((await request(app).post(`${base}/topics/${topicB}/enroll`)).status).toBe(200);
  expect((await request(app).post(`${base}/topics/${topicB}/enroll`)).status).toBe(200);
  expect(await TopicEnrollment.countDocuments({userId, topicId: topicB})).toBe(1);
  const res = await request(app).get(`${base}/topics/${topicB}/words?limit=1&page=1`);
  expect(res.status).toBe(200);
  expect(res.body.data.items).toEqual([expect.objectContaining({entryId: String(entryB), stage: null, word: 'mẹ'})]);
  expect((await request(app).delete(`${base}/topics/${topicB}/enroll`)).status).toBe(200);
  expect(await TopicEnrollment.countDocuments({userId, topicId: topicB})).toBe(0);
  expect(await AuditLog.countDocuments({action: 'LEARNING_ENROLLMENT_UPDATE'})).toBe(3);
});
it('rolls back deletion and backup when the audit write fails', async () => {
  const failingAudit = vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit unavailable'));
  try {expect((await reset()).status).toBe(500);} finally {failingAudit.mockRestore();}
  expect(await WordProgress.countDocuments({userId})).toBe(1);
  expect(await LearningEvent.countDocuments({userId})).toBe(1);
  expect(await LearningAdminBackup.countDocuments({userId})).toBe(0);
});
it('rejects expired backups and unknown published words without modifying progress', async () => {
  const res = await reset();
  await LearningAdminBackup.updateOne({_id: res.body.data.backupId}, {$set: {expiresAt: new Date(0)}});
  expect((await request(app).post(`${base}/restore/${res.body.data.backupId}`)).status).toBe(404);
  expect((await request(app).put(`${base}/words/${new Types.ObjectId()}`).send({stage: 'LEARNING'})).status).toBe(404);
  expect(await WordProgress.countDocuments({userId})).toBe(0);
});
it('refuses oversized backups before deleting any progress', async () => {
  await LearningEvent.collection.insertMany(Array.from({length: 10001}, () => ({userId, topicId, kind: 'SELF_RATED', entryId, createdAt: new Date()})));
  expect((await reset()).status).toBe(413);
  expect(await WordProgress.countDocuments({userId})).toBe(1);
  expect(await LearningEvent.countDocuments({userId})).toBe(10002);
  expect(await LearningAdminBackup.countDocuments({userId})).toBe(0);
});
it('refuses a backup index with the right name but without TTL retention', async () => {
  await LearningAdminBackup.init();
  await LearningAdminBackup.collection.dropIndex('learning_admin_backup_ttl');
  await LearningAdminBackup.collection.createIndex({expiresAt: 1}, {name: 'learning_admin_backup_ttl'});
  try {
    expect((await reset()).status).toBe(503);
    expect(await WordProgress.countDocuments({userId})).toBe(1);
  } finally {
    await LearningAdminBackup.collection.dropIndex('learning_admin_backup_ttl');
    await LearningAdminBackup.collection.createIndex({expiresAt: 1}, {name: 'learning_admin_backup_ttl', expireAfterSeconds: 0});
  }
});
