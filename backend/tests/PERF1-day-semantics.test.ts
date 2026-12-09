import {afterAll, beforeAll, expect, it} from 'vitest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {LearningEvent} from '../src/models/LearningEvent.model';
import {ReviewQuiz} from '../src/models/ReviewQuiz.model';
import {learningCalendar, learningDayRange, learningToday, learningDayWords, learningInsights} from '../src/services/learning-insights.service';
import {learningGoalMetrics} from '../src/services/learning-retention.service';
import {reviewDayBudget} from '../src/services/learning-review-queue.service';
import {adminLearnerDetail, listAdminLearners} from '../src/services/admin-learning.service';
import {TopicEnrollment} from '../src/models/Learning.model';
import {rewardHistoryPage} from '../src/services/reward-history.service';
import {RewardEvaluation} from '../src/models/Reward.model';
import {DEFAULT_LEARNING_TIMEZONE, learningTimezone} from '../src/services/learning-day';

const now = new Date('2026-12-09T17:01:00Z');
beforeAll(connectDatabase);
afterAll(disconnectDatabase);

it('uses VN 23:59/00:01 boundaries and UTC calendar days independently of host timezone', () => {
  expect(learningTimezone()).toBe(DEFAULT_LEARNING_TIMEZONE);
  expect(learningTimezone('invalid/timezone')).toBe(DEFAULT_LEARNING_TIMEZONE);
  expect(learningCalendar(1, new Date('2026-12-09T16:59:00Z')).endDate).toBe('2026-12-09');
  expect(learningCalendar(1, now).endDate).toBe('2026-12-10');
  expect(learningCalendar(1, now, 'UTC').endDate).toBe('2026-12-09');
  expect(learningDayRange('2026-12-09', 'UTC')).toEqual({start: new Date('2026-12-09T00:00:00Z'), end: new Date('2026-12-10T00:00:00Z')});
  expect(learningDayRange('2026-03-08', 'America/New_York')).toEqual({start: new Date('2026-03-08T05:00:00Z'), end: new Date('2026-03-09T04:00:00Z')});
  expect(learningDayRange('2026-11-01', 'America/New_York')).toEqual({start: new Date('2026-11-01T04:00:00Z'), end: new Date('2026-11-02T05:00:00Z')});
});

it('preserves an existing reward calendar when the saved reminder timezone changes', async () => {
  const userId = new Types.ObjectId(), topicId = new Types.ObjectId(), entryId = new Types.ObjectId();
  await UserSettings.create({userId, studyReminder: {timezone: 'Asia/Ho_Chi_Minh'}});
  await RewardEvaluation.create({userId, timezone: 'UTC', evaluatedAt: now});
  await LearningEvent.create(['2026-12-09T16:59:00Z', '2026-12-09T17:01:00Z'].map(at => ({userId, topicId, entryId,
    topicName: 'Pinned reward', kind: 'SELF_RATED', createdAt: new Date(at)})));
  expect(await rewardHistoryPage(userId, now)).toMatchObject({timezone: 'UTC', streak: {days: 1}});
  expect((await learningGoalMetrics(userId, now)).date).toBe('2026-12-10');
  expect((await RewardEvaluation.findOne({userId}))?.timezone).toBe('UTC');
});

it.each([['Asia/Ho_Chi_Minh', '2026-12-10', 1, 2], ['UTC', '2026-12-09', 2, 1]])('agrees across today, goals, review, rewards and admin for %s', async (timezone, date, count, streak) => {
  const [owner] = await User.insertMany([{email: `perf1-${timezone.replace(/\W/g, '')}@example.test`, displayName: 'Day semantics'}]);
  const topicId = new Types.ObjectId();
  await UserSettings.create({userId: owner._id, studyReminder: {timezone}, learningGoals: {newWords: count, reviewWords: count}});
  await TopicEnrollment.create({userId: owner._id, topicId});
  for (const at of ['2026-12-09T16:59:00Z', '2026-12-09T17:01:00Z']) {
    const entryId = new Types.ObjectId();
    await LearningEvent.create({userId: owner._id, topicId, entryId, topicName: 'Day test', kind: 'SELF_RATED', firstLearning: true, createdAt: new Date(at)});
    await ReviewQuiz.create({userId: owner._id, topicId, kind: 'VIDEO_CHOICE', status: 'COMPLETED', completedAt: new Date(at), questions: [],
      result: {source: 'video-choice', items: [{entryId: String(entryId), word: 'Day word', score: 10}]}});
  }
  const today = await learningToday(owner._id, now);
  expect(today.timeZone).toBe(timezone);
  expect(today.today).toMatchObject({date, learned: count, newWords: count, reviewed: count});
  const goals = await learningGoalMetrics(owner._id, now);
  expect(goals).toMatchObject({date, dailyGoalCompleted: true, streak: {days: streak}});
  expect((await reviewDayBudget(owner._id, now)).reviewedToday).toBe(count);
  expect((await learningDayWords(owner._id, date, 'learned', 1, now)).pagination.total).toBe(count);
  expect((await learningInsights(owner._id, 7, 1, now)).today).toEqual(today.today);
  expect((await rewardHistoryPage(owner._id, now)).streak.days).toBe(streak);
  expect((await adminLearnerDetail(String(owner._id), now)).learner.streak).toBe(streak);
  expect((await listAdminLearners({page: 1, limit: 50}, now)).items.find(item => item.userId === String(owner._id))?.streak).toBe(streak);
  await LearningEvent.deleteMany({userId: owner._id});
  expect((await adminLearnerDetail(String(owner._id), now)).learner.streak).toBe(streak);
  expect((await learningGoalMetrics(owner._id, now)).streak.days).toBe(streak);
});
