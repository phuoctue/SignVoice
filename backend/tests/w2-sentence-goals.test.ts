import {beforeAll, beforeEach, afterAll, it, expect} from 'vitest';
import mongoose, {Types} from 'mongoose';
import express from 'express';
import request from 'supertest';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {Category, DictionaryEntry, User} from '../src/models';
import {WordProgress, TopicEnrollment} from '../src/models/Learning.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {SentenceUnit} from '../src/models/SentenceUnit.model';
import {SentenceExercise, SentenceProgress} from '../src/models/SentenceProgress.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {answerSentence, startSentenceExercise} from '../src/services/sentence-learning.service';
import {learningRetention, learningGoalMetrics, learningRewardRetention} from '../src/services/learning-retention.service';
import {learningToday, learningInsights} from '../src/services/learning-insights.service';
import {reviewDayBudget} from '../src/services/learning-review-queue.service';
import {learningHistory} from '../src/services/learning-history.service';
import {learningDayWords} from '../src/services/learning-insights.service';
import {learningStats} from '../src/services/dashboard-stats.service';
import {adminLearningOverview, adminLearnerDetail, listAdminLearners, resetAdminLearningCache} from '../src/services/admin-learning.service';
import {adminHardWords, resetAdminLearningV2Cache} from '../src/services/admin-learning-v2.service';
import {learningMistakes} from '../src/services/learning-mistakes.service';
import {contentReviewQueue} from '../src/services/content-review-queue.service';
import {learningAssistant} from '../src/services/learning-assistant.service';
import {assertCameraAttemptAllowed} from '../src/services/learning-attempt-guards';
import {streamUserExport} from '../src/services/user-export.service';
import {clearOwnedData, userTransaction} from '../src/services/user-data.service';
import {resetStudentLearning, restoreStudentLearning} from '../src/services/admin-learning-manage.service';
import {RewardDefinition, RewardGrant} from '../src/models/Reward.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {grantReward} from '../src/services/rewards.service';
import {recordPracticeResults} from '../src/services/learning-practice.service';

const userId = new Types.ObjectId(), other = new Types.ObjectId();
let topicId: Types.ObjectId, unitId: Types.ObjectId, ids: Types.ObjectId[];
beforeAll(async () => {
  await connectDatabase();
  await User.collection.insertMany([userId, other].map(_id => ({_id, displayName: 'W2', email: `w2-${_id}@example.org`, status: 'ACTIVE', isGuest: false, role: 'USER'})));
  topicId = (await Category.create({name: 'W2', slug: 'w2-goals', status: 'ACTIVE'}))._id;
  ids = (await DictionaryEntry.create(['W2 A', 'W2 B'].map(word => ({word, definition: 'W2 fixture', categoryId: topicId,
    createdBy: userId, status: 'PUBLISHED', videoUrl: 'https://example.org/w2.mp4'})))).map(row => row._id);
  unitId = (await SentenceUnit.create({topicId, order: 1, title: 'W2', vietnameseMeaning: 'W2 meaning', constituentEntryIds: ids,
    type: 'SENTENCE', reviewStatus: 'OWNER_APPROVED', status: 'PUBLISHED', license: 'MIT', videoUrl: 'https://example.org/w2.mp4',
    orderable: true, orderReviewStatus: 'OWNER_APPROVED', allowedOrderings: [ids.map(String)]}))._id;
}, 90000);
beforeEach(async () => {
  await Promise.all([LearningEvent.deleteMany({}), SentenceExercise.deleteMany({}), SentenceProgress.deleteMany({}), ReviewQuiz.deleteMany({})]);
  await WordProgress.deleteMany({userId});
  await WordProgress.create(ids.map(entryId => ({userId, topicId, entryId, stage: 'REMEMBERED'})));
  await UserSettings.findOneAndUpdate({userId}, {$set: {studyReminder: {timezone: 'Asia/Ho_Chi_Minh'}, learningGoals: {newWords: 1, reviewWords: 1}}}, {upsert: true});
  await TopicEnrollment.findOneAndUpdate({userId, topicId}, {$setOnInsert: {userId, topicId}}, {upsert: true});
  await SentenceUnit.updateOne({_id: unitId}, {$set: {contentVersion: 1}});
  await SentenceProgress.create({userId, unitId, contentVersion: 1, unlockedAt: new Date(), firstTryCorrect: 1, stage: 'REVIEW'});
  resetAdminLearningCache(); resetAdminLearningV2Cache();
});
afterAll(disconnectDatabase);

it.each([true, false])('records REVIEW correct=%s once, survives receipt expiry, and keeps rewards word-only', async correct => {
  // An already-unlocked sentence must not promote a constituent word that needs relearning.
  await WordProgress.updateOne({userId, entryId: ids[0]}, {$set: {stage: 'LEARNING'}});
  const start = await startSentenceExercise(userId, unitId, 'ARRANGE_SIGNS', 'REVIEW');
  const body = {exerciseId: start.exerciseId, entryIds: (correct ? ids : [...ids].reverse()).map(String)};
  await expect(answerSentence(other, unitId, body)).rejects.toMatchObject({code: 'EXERCISE_NOT_FOUND'});
  const simultaneous = await Promise.all([answerSentence(userId, unitId, body), answerSentence(userId, unitId, body)]);
  expect(simultaneous.map(row => row.replayed).sort()).toEqual([false, true]);
  expect(simultaneous.every(row => row.correct === correct)).toBe(true);
  expect((await answerSentence(userId, unitId, body)).replayed).toBe(true);
  const events = await LearningEvent.find({userId}).lean();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({kind: 'SENTENCE_REVIEWED', entryId: null, unitId, contentVersion: 1, score: correct ? 10 : 0});
  expect(events[0].createdAt).toEqual((await SentenceExercise.findById(start.exerciseId))!.answeredAt);
  const now = new Date();
  const [retention, today, insights, budget] = await Promise.all([
    learningRetention(userId, now), learningToday(userId, now), learningInsights(userId, 7, 1, now), reviewDayBudget(userId, now),
  ]);
  expect(retention.today).toMatchObject({newWords: 0, words: 0, reviewed: 1});
  expect(retention.streak.studiedToday).toBe(true);
  expect(retention.weekly.done).toBe(0);
  expect(today.today.reviewed).toBe(1);
  expect(insights.today.reviewed).toBe(1);
  expect(budget.reviewedToday).toBe(1);
  expect((await learningGoalMetrics(userId, now)).today.reviewed).toBe(0);
  expect((await learningRewardRetention(userId, now)).rewardStreaks).toEqual([]);
  expect(await WordProgress.countDocuments({userId, stage: 'REMEMBERED'})).toBe(1);
  expect((await WordProgress.findOne({userId, entryId: ids[0]}))!.stage).toBe('LEARNING');
  // Word history must not render a null entry as a removed word.
  expect((await learningHistory(userId, 1)).items.every(row => row.kind !== 'SENTENCE_REVIEWED' && row.entryId != null)).toBe(true);
  await SentenceExercise.deleteMany({userId});
  expect((await learningRetention(userId, now)).today.reviewed).toBe(1);
});

async function sentenceEvent(owner = userId) {
  return LearningEvent.create({userId: owner, topicId, topicName: 'W2', unitId, contentVersion: 1,
    kind: 'SENTENCE_REVIEWED', score: 0});
}

it('includes sentence learners in admin activity/streak while word/camera/editorial readers ignore null entryId', async () => {
  await sentenceEvent();
  const now = new Date();
  expect((await learningStats(now)).cameraAttempts7Days).toBe(0);
  expect((await learningStats(now)).activeLearners7Days).toBe(1);
  expect((await adminLearningOverview(now)).activeLast7Days).toBe(1);
  const detail = await adminLearnerDetail(String(userId), now);
  expect(detail.learner).toMatchObject({streak: 1, wordsRemembered: 2});
  expect(detail.learner.lastActiveAt).toBeInstanceOf(Date);
  const learners = await listAdminLearners({page: 1, limit: 10}, now);
  expect(learners.items.find(row => row.userId === String(userId))).toMatchObject({streak: 1});
  expect((await adminHardWords(1, 10)).pagination.total).toBe(0);
  expect((await learningMistakes(userId, 1, 10, 90, now)).counts.total).toBe(0);
  expect((await learningDayWords(userId, '2026-12-10', 'learned', 1, now)).items).toEqual([]);
  expect((await learningDayWords(userId, '2026-12-10', 'reviewed', 1, now)).items).toEqual([]);
  const editorial = await contentReviewQueue({});
  expect(editorial.items).toHaveLength(2);
  expect(editorial.items.every(row => row.priorityReason !== 'HARD_WORD')).toBe(true);
  await userTransaction(userId, session => assertCameraAttemptAllowed(userId, ids[0], 'W2', true, session, now));
  const assistant = await learningAssistant(userId);
  expect(assistant.actions.every(row => !row.entryId || ids.map(String).includes(row.entryId))).toBe(true);
});

it('does not allocate a voucher from a motivational sentence streak, even if offered directly to the grant service', async () => {
  await sentenceEvent();
  const now = new Date(), date = (await learningRetention(userId, now)).date;
  const definition = await RewardDefinition.create({name: 'W2 voucher', kind: 'VOUCHER_CODE', criteria: {type: 'STREAK_DAYS', threshold: 1}});
  expect(await grantReward(userId, definition._id, {days: 1, startDate: date, endDate: date}, now)).toBeNull();
  expect(await RewardGrant.countDocuments({userId, definitionId: definition._id})).toBe(0);
  expect((await RewardDefinition.findById(definition._id))!.grantedCount).toBe(0);
});

it('never treats a sentence event as a word-practice replay or mastery receipt', async () => {
  await LearningEvent.create({userId, topicId, topicName: 'W2', unitId, contentVersion: 1,
    kind: 'SENTENCE_REVIEWED', practiceId: 'w2-practice', score: 10});
  const rows = [{entryId: String(ids[0]), direction: 'WORD_TO_VIDEO', correct: false, attempts: 1}];
  const result = await recordPracticeResults(userId, topicId, 'w2-practice', rows);
  expect(result.updated).toHaveLength(1);
  expect(await LearningEvent.countDocuments({userId, kind: 'PRACTICE', practiceId: 'w2-practice'})).toBe(1);
  await recordPracticeResults(userId, topicId, 'w2-practice', rows);
  expect(await LearningEvent.countDocuments({userId, kind: 'PRACTICE', practiceId: 'w2-practice'})).toBe(1);
});

it('preserves historical server-graded camera word reviews and deduplicates them with video words across all goal readers', async () => {
  await sentenceEvent();
  const now = new Date();
  await ReviewQuiz.create([
    {userId, topicId, kind: 'CAMERA', status: 'COMPLETED', completedAt: now,
      result: {source: 'sign-ai-camera', items: [{entryId: String(ids[0]), score: 0}]}},
    {userId, topicId, kind: 'VIDEO_CHOICE', status: 'COMPLETED', completedAt: now,
      result: {source: 'video-choice', items: [ids[1], ids[1]].map(entryId => ({entryId: String(entryId), score: 10}))}},
  ]);
  expect((await learningRetention(userId, now)).today.reviewed).toBe(3);
  expect((await learningToday(userId, now)).today.reviewed).toBe(3);
  expect((await learningInsights(userId, 7, 1, now)).today.reviewed).toBe(3);
  expect((await reviewDayBudget(userId, now)).reviewedToday).toBe(3);
  expect((await learningGoalMetrics(userId, now)).today.reviewed).toBe(2);
});

it('exports versioned sentence events only to their owner; topic reset preserves them and full reset/restore and purge handle them', async () => {
  await sentenceEvent(); await sentenceEvent(other);
  const app = express();
  app.get('/export', async (_req, res, next) => {try {await streamUserExport(userId, res);} catch (error) {next(error);}});
  const response = await request(app).get('/export').expect(200);
  expect(response.body.data.learningHistory).toHaveLength(1);
  expect(response.body.data.learningHistory[0]).toMatchObject({kind: 'SENTENCE_REVIEWED', entryId: null, unitId: String(unitId), contentVersion: 1});
  expect(JSON.stringify(response.body)).not.toContain('correctOptionId');
  const actor = {id: other, role: 'ADMIN'};
  const confirmEmail = `w2-${userId}@example.org`;
  await resetStudentLearning(userId, {scope: 'TOPIC', topicId: String(topicId), includeRewards: false, confirmEmail}, actor);
  expect(await LearningEvent.countDocuments({userId})).toBe(1);
  const reset = await resetStudentLearning(userId, {scope: 'ALL', includeRewards: false, confirmEmail}, actor);
  expect(await LearningEvent.countDocuments({userId})).toBe(0);
  expect(await LearningEvent.countDocuments({userId: other})).toBe(1);
  await restoreStudentLearning(userId, new Types.ObjectId(reset.backupId), actor);
  expect(await LearningEvent.countDocuments({userId, kind: 'SENTENCE_REVIEWED'})).toBe(1);
  await userTransaction(userId, session => clearOwnedData(userId, session));
  expect(await LearningEvent.countDocuments({userId})).toBe(0);
  expect(await LearningEvent.countDocuments({userId: other})).toBe(1);
  await mongoose.connection.transaction(session => clearOwnedData(other, session, true));
  expect(await LearningEvent.countDocuments({userId: other})).toBe(0);
});

it('deduplicates sentence versions/retries per local day and separates midnight, future and owner activity', async () => {
  await LearningEvent.collection.insertMany([
    ...['2026-12-09T16:59:59Z', '2026-12-09T17:00:00Z', '2026-12-09T17:01:00Z'].map((createdAt, i) =>
      ({userId, topicId, unitId, entryId: null, contentVersion: i + 1, kind: 'SENTENCE_REVIEWED', createdAt: new Date(createdAt)})),
    {userId, topicId, unitId: new Types.ObjectId(), kind: 'SENTENCE_REVIEWED', createdAt: new Date('2026-12-11T00:00:00Z')},
    {userId: other, topicId, unitId, kind: 'SENTENCE_REVIEWED', createdAt: new Date('2026-12-09T17:00:00Z')},
  ]);
  const now = new Date('2026-12-10T01:00:00Z');
  expect((await learningRetention(userId, now)).streak.days).toBe(2);
  expect((await learningRetention(userId, now)).today.reviewed).toBe(1);
  expect((await learningInsights(userId, 7, 1, now)).today.reviewed).toBe(1);
  expect((await reviewDayBudget(userId, now)).reviewedToday).toBe(1);
  await UserSettings.updateOne({userId}, {$set: {'studyReminder.timezone': 'America/New_York'}});
  expect((await learningRetention(userId, now)).date).toBe('2026-12-09');
  expect((await learningRetention(userId, now)).streak.days).toBe(1);
  expect((await reviewDayBudget(userId, now)).reviewedToday).toBe(1);
});

it('deduplicates active minutes shared by words and sentences without inflating new-word or reward goals', async () => {
  const now = new Date('2026-12-10T01:00:30Z');
  await UserSettings.updateOne({userId}, {$set: {weeklyGoal: {unit: 'minutes', target: 10}}});
  await LearningEvent.create([
    {userId, topicId, topicName: 'W2', entryId: ids[0], kind: 'SELF_RATED', firstLearning: true, createdAt: now},
    {userId, topicId, topicName: 'W2', unitId, contentVersion: 1, kind: 'SENTENCE_REVIEWED', createdAt: now},
    {userId, topicId, topicName: 'W2', unitId: new Types.ObjectId(), contentVersion: 1, kind: 'SENTENCE_REVIEWED', createdAt: now},
  ]);
  const retention = await learningRetention(userId, now);
  expect(retention.today).toMatchObject({words: 1, newWords: 1, reviewed: 2, minutes: 1});
  expect(retention.weekly.done).toBe(1);
  expect((await learningGoalMetrics(userId, now)).today).toMatchObject({newWords: 1, reviewed: 0, minutes: 1});
});

it('does not record LEARN or a rejected stale-version answer', async () => {
  const learn = await startSentenceExercise(userId, unitId, 'ARRANGE_SIGNS');
  await answerSentence(userId, unitId, {exerciseId: learn.exerciseId, entryIds: ids.map(String)});
  expect(await LearningEvent.countDocuments({userId})).toBe(0);
  await SentenceProgress.updateOne({userId, unitId}, {$set: {stage: 'REVIEW'}});
  const review = await startSentenceExercise(userId, unitId, 'ARRANGE_SIGNS', 'REVIEW');
  await SentenceUnit.updateOne({_id: unitId}, {$inc: {contentVersion: 1}});
  await expect(answerSentence(userId, unitId, {exerciseId: review.exerciseId, entryIds: ids.map(String)})).rejects.toMatchObject({code: 'CONTENT_CHANGED'});
  expect(await LearningEvent.countDocuments({userId})).toBe(0);
});
