import {afterAll, beforeAll, expect, it} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {learningRetention, retentionSummary, RETENTION_WINDOW_DAYS} from '../src/services/learning-retention.service';
import {refreshNotifications} from '../src/services/notification.service';
import {UserNotification} from '../src/models/Notification.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';

let app: Awaited<ReturnType<typeof createApp>>, userId: Types.ObjectId, token: string;
const now = new Date('2026-12-02T01:00:00Z');
beforeAll(async () => {
  await connectDatabase(); app = await createApp();
  const response = await request(app).post('/api/v1/auth/register').send({email: `v68b-${Date.now()}@example.test`, password: 'Learning2026!', displayName: 'Retention test'}).expect(201);
  userId = new Types.ObjectId(response.body.data.user.id); token = `Bearer ${response.body.data.tokens.accessToken}`;
});
it('removes today unread reminder after both daily goals, in the saved timezone', async () => {
  const reminderNow = new Date('2026-12-03T12:30:00Z');
    await UserSettings.updateOne({userId}, {$set: {learningGoals: {newWords: 1, reviewWords: 1},
      notificationsEnabled: true, notificationPreferences: {newWords: false, favorites: false, updates: false},
      studyReminder: {enabled: true, hour: 19, minute: 0, weekdays: [4], timezone: 'Asia/Ho_Chi_Minh'},
      studyReminderConfiguredAt: new Date('2026-12-01T00:00:00Z')}});
    expect(await refreshNotifications(userId, reminderNow)).toBe('STUDY_REMINDER:2026-12-03');
    expect(await UserNotification.countDocuments({userId, kind: 'STUDY_REMINDER'})).toBe(1);
    const entryId = new Types.ObjectId(), topicId = new Types.ObjectId();
    await LearningEvent.create({userId, entryId, topicId, topicName: 'Retention', kind: 'SELF_RATED', firstLearning: true, createdAt: reminderNow});
    await ReviewQuiz.create({userId, topicId, kind: 'CAMERA', status: 'COMPLETED', completedAt: reminderNow,
      questions: [], result: {source: 'video-choice', items: [{entryId: String(entryId), word: 'Word', score: 0}]}});
    expect((await learningRetention(userId, reminderNow)).dailyGoalCompleted).toBe(true);
    expect(await refreshNotifications(userId, reminderNow)).toBeUndefined();
    expect(await UserNotification.countDocuments({userId, kind: 'STUDY_REMINDER', read: false})).toBe(0);
});
afterAll(disconnectDatabase);
it('authenticates, validates and isolates weekly goal settings', async () => {
  await request(app).get('/api/v1/learning/retention').expect(401);
  for (const body of [{unit: 'words', target: 0}, {unit: 'minutes', target: 1.5}, {unit: 'words', target: 20, userId: 'other'}]) {
    await request(app).patch('/api/v1/learning/weekly-goal').set('Authorization', token).send(body).expect(400);
  }
  await request(app).patch('/api/v1/learning/weekly-goal').set('Authorization', token).send({unit: 'minutes', target: 50}).expect(200);
  expect((await request(app).get('/api/v1/learning/retention').set('Authorization', token).expect(200)).body.data.weekly).toMatchObject({unit: 'minutes', target: 50});
});
it('reads all history, deduplicates minute activity and recalculates timezone/backfill', async () => {
  const entryId = new Types.ObjectId(), topicId = new Types.ObjectId();
  const event = (createdAt: Date) => ({userId, entryId, topicId, topicName: 'Retention', kind: 'SELF_RATED', createdAt});
  await LearningEvent.create(Array.from({length: 40}, (_, i) => event(new Date(+now - i * 86400000))));
  await LearningEvent.create(event(now));
  expect((await learningRetention(userId, now)).streak.days).toBe(40);
  expect((await learningRetention(userId, now)).today.minutes).toBe(1);
  await UserSettings.updateOne({userId}, {$set: {'studyReminder.timezone': 'America/Los_Angeles'}});
  expect((await learningRetention(userId, now)).date).toBe('2026-12-01');
  await LearningEvent.deleteMany({userId, createdAt: new Date(+now - 86400000)});
  expect((await learningRetention(userId, now)).streak.days).toBe(1);
  await LearningEvent.create(event(new Date(+now - 86400000)));
  expect((await learningRetention(userId, now)).streak.days).toBe(40);
});
it('bounds the history window (streak capped past 400 days) and shares one in-flight calculation per owner', async () => {
  const owner = new Types.ObjectId(), entryId = new Types.ObjectId(), topicId = new Types.ObjectId();
  const event = (createdAt: Date) => ({userId: owner, entryId, topicId, topicName: 'Retention', kind: 'SELF_RATED', createdAt});
  await LearningEvent.create(Array.from({length: 450}, (_, i) => event(new Date(+now - i * 86400000))));
  const summary = await learningRetention(owner, now);
  expect(summary.streak.days).toBe(RETENTION_WINDOW_DAYS);
  expect(summary.streak.capped).toBe(true);
  expect(summary.streak.activeDaysInWindow).toBeLessThanOrEqual(RETENTION_WINDOW_DAYS);
  const first = learningRetention(owner), second = learningRetention(owner);
  expect(second).toBe(first);
  await Promise.all([first, second]);
  const third = learningRetention(owner);
  expect(third).not.toBe(first);
  await third;
});
it('marks a streak capped only when activity continues beyond the window (exact boundary is not capped)', () => {
  const day = (offset: number) => new Date(Date.parse('2026-12-02T00:00:00Z') - offset * 86400000).toISOString().slice(0, 10);
  const rows = (from: number, to: number) => Array.from({length: to - from + 1}, (_, i) => ({date: day(from + i), words: 1, minutes: 1}));
  const goal = {unit: 'words' as const, target: 35}, at = new Date('2026-12-02T05:00:00Z');
  const exact = retentionSummary(rows(0, RETENTION_WINDOW_DAYS - 1), at, 'UTC', goal);
  expect(exact.streak).toMatchObject({days: RETENTION_WINDOW_DAYS, capped: false});
  const beyond = retentionSummary(rows(0, RETENTION_WINDOW_DAYS), at, 'UTC', goal);
  expect(beyond.streak).toMatchObject({days: RETENTION_WINDOW_DAYS, capped: true});
  const throughYesterday = retentionSummary(rows(1, RETENTION_WINDOW_DAYS - 1), at, 'UTC', goal);
  expect(throughYesterday.streak).toMatchObject({days: RETENTION_WINDOW_DAYS - 1, capped: false});
  const longYesterday = retentionSummary(rows(1, RETENTION_WINDOW_DAYS + 5), at, 'UTC', goal);
  expect(longYesterday.streak).toMatchObject({days: RETENTION_WINDOW_DAYS - 1, capped: true});
  expect(retentionSummary(rows(0, 38), at, 'UTC', goal).streak).toMatchObject({days: 39, capped: false});
});
