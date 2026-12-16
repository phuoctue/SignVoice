import {afterAll, afterEach, beforeAll, beforeEach, expect, it, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User, UserSettings, Category, DictionaryEntry} from '../src/models';
import {WordProgress} from '../src/models/Learning.model';
import {UserNotification, NotificationDevice} from '../src/models/Notification.model';
import {createRewardNotification, refreshNotifications, deliverNotificationBatch} from '../src/services/notification.service';
import {grantRewardsBulk} from '../src/services/rewards.service';
import {RewardDefinition} from '../src/models/Reward.model';
import {userTransaction} from '../src/services/user-data.service';
import {GoogleAuth} from 'google-auth-library';

let app: Awaited<ReturnType<typeof createApp>>;
let sequence = 0;
beforeAll(async () => {await connectDatabase(); app = await createApp();}, 120000);
afterAll(disconnectDatabase);
beforeEach(async () => {await Promise.all([Category.deleteMany({}), DictionaryEntry.deleteMany({}), WordProgress.deleteMany({}), UserNotification.deleteMany({})]);});
afterEach(() => {vi.restoreAllMocks(); vi.unstubAllEnvs();});
async function account(language?: string) {
  const data = (await request(app).post('/api/v1/auth/register').send({email: `language-${sequence++}@example.test`, password: 'Notification2026!', displayName: 'Learner'}).expect(201)).body.data;
  const id = new Types.ObjectId(data.user.id), auth = `Bearer ${data.tokens.accessToken}`;
  if (language) await UserSettings.updateOne({userId: id}, {$set: {language}});
  else await UserSettings.deleteOne({userId: id});
  return {id, auth};
}
it.each(['vi', 'en', undefined, 'fr'])('renders new reminder/new-words/review and rewards in recipient language %s, preserving stored notices', async language => {
  const {id} = await account(language), english = language === 'en';
  const now = new Date('2026-12-11T12:30:00Z');
  // Bypass Mongoose's immutable createdAt so eligibility follows the fixture clock.
  await User.collection.updateOne({_id: id}, {$set: {createdAt: new Date(+now - 86400000)}});
  await UserSettings.updateOne({userId: id}, {$set: {studyReminder: {enabled: true, hour: 19, minute: 0, weekdays: [1,2,3,4,5,6,7], timezone: 'Asia/Ho_Chi_Minh'}, studyReminderConfiguredAt: new Date(+now - 86400000)}}, {upsert: true});
  const category = await Category.create({name: 'Language', slug: `language-${sequence++}`});
  const entry = await DictionaryEntry.create({word: 'Chào', definition: 'Greeting', videoUrl: 'https://example.org/video.mp4', categoryId: category._id, createdBy: id, status: 'PUBLISHED', publishedAt: now});
  await WordProgress.create({userId: id, topicId: category._id, entryId: entry._id, stage: 'REVIEW'});
  const legacy = await UserNotification.create({userId: id, key: 'TEST:legacy', kind: 'TEST', title: 'Thông báo cũ', body: 'Giữ nguyên', route: '/notifications', expiresAt: new Date(Math.max(+now, Date.now()) + 86400000)}); // future vs the wall clock too, so the TTL monitor cannot remove it mid-test
  await refreshNotifications(id, now);
  const grantId = new Types.ObjectId();
  await userTransaction(id, session => createRewardNotification(id, grantId, 3, 'Huy hiệu', now, session, 'Chúc mừng học viên!'));
  const notices = await UserNotification.find({userId: id}).lean();
  for (const [kind, title, body] of english ? [
    ['STUDY_REMINDER', 'Time to learn signs', 'Take a few minutes to learn and review signs with SignVoice.'],
    ['NEW_WORDS', 'New signs available', '1 new word in the dictionary is waiting for you to explore.'],
    ['REVIEW', 'Time to review', 'You have 1 word to review. Strengthen the signs you have learned.'],
    ['REWARD', 'You received a new reward', 'You reached a 3-day streak and received Huy hiệu.'],
  ] : [
    ['STUDY_REMINDER', 'Đến giờ học ký hiệu', 'Dành vài phút học và ôn lại ký hiệu cùng SignVoice nhé.'],
    ['NEW_WORDS', 'Có ký hiệu mới', '1 từ mới trong từ điển đang chờ bạn khám phá.'],
    ['REVIEW', 'Đến lúc ôn lại', 'Bạn có 1 từ cần ôn tập. Cùng củng cố ký hiệu đã học nhé.'],
    ['REWARD', 'Bạn nhận được phần thưởng mới', 'Chúc mừng học viên!'],
  ]) expect(notices.find(item => item.kind === kind)).toMatchObject({title, body});
  await UserSettings.updateOne({userId: id}, {$set: {language: english ? 'vi' : 'en'}});
  await refreshNotifications(id, now);
  expect(await UserNotification.findById(legacy._id).lean()).toMatchObject({title: 'Thông báo cũ', body: 'Giữ nguyên'});
  for (const notice of notices) expect(await UserNotification.findById(notice._id).lean()).toMatchObject({title: notice.title, body: notice.body});
});

it('renders bulk rewards separately for VI and EN recipients', async () => {
  const viUser = await account('vi'), enUser = await account('en'), actor = await account('vi');
  const definition = await RewardDefinition.create({name: 'Badge', kind: 'BADGE', criteria: {type: 'STREAK_DAYS', threshold: 1}});
  const result = await grantRewardsBulk([definition._id], [viUser.id, enUser.id], actor.id, 'QA');
  expect(result.granted).toBe(2);
  expect(await UserNotification.findOne({userId: enUser.id, kind: 'REWARD'}).lean()).toMatchObject({title: 'You received a new reward'});
  expect(await UserNotification.findOne({userId: viUser.id, kind: 'REWARD'}).lean()).toMatchObject({title: 'Bạn nhận được phần thưởng mới'});
});

it.each(['vi', 'en'])('creates a localized %s test notification and sends unchanged localized text in the FCM data payload', async language => {
  const {id, auth} = await account(language);
  const title = language === 'en' ? 'SignVoice notification test' : 'Kiểm tra thông báo SignVoice';
  const body = language === 'en' ? 'This is a test notification. You can find it in your notification inbox.' : 'Đây là thông báo kiểm tra. Bạn có thể xem lại trong mục chuông.';
  vi.stubEnv('GOOGLE_APPLICATION_CREDENTIALS', 'fixture-only'); vi.stubEnv('FIREBASE_PROJECT_ID', 'fixture-only');
  const payloads: any[] = [];
  vi.spyOn(GoogleAuth.prototype, 'getClient').mockResolvedValue({request: async (payload: unknown) => {payloads.push(payload); return {};}} as any);
  await request(app).post('/api/v1/users/notification-devices').set('Authorization', auth).send({token: 'fixture-token-for-language', platform: 'android'}).expect(200);
  await UserNotification.create([
    {userId: id, key: 'TEST:read', kind: 'TEST', title, body, read: true, route: '/notifications', expiresAt: new Date(Date.now() + 86400000)},
    {userId: id, key: 'TEST:expired', kind: 'TEST', title, body, route: '/notifications', expiresAt: new Date(Date.now() - 86400000)},
  ]);
  // Keep fixtures outside the test endpoint's ten-second creation throttle.
  await UserNotification.collection.updateMany({userId: id}, {$set: {createdAt: new Date(Date.now() - 60000)}});
  const response = await request(app).post('/api/v1/users/notifications/test').set('Authorization', auth).send({}).expect(201);
  expect(response.body.data.notification).toMatchObject({title, body});
  expect(payloads[0].data.message).toMatchObject({token: 'fixture-token-for-language', data: {userId: String(id), title, body, route: '/notifications', notificationId: response.body.data.notification._id, expiresAt: String(+new Date(response.body.data.notification.expiresAt))}, android: {priority: 'high', ttl: '86400s'}});
  expect(payloads[0].data.message.data.unreadCount).toBe('1');
  expect(payloads[0].data.message.notification).toBeUndefined();
  expect(payloads[0].data.message.data.silent).toBe('false');
  await UserNotification.create({userId: id, key: 'STUDY_REMINDER:badge-sync', kind: 'STUDY_REMINDER', title, body,
    route: '/learn?tab=1', createdAt: new Date(Math.max(Date.now(), +new Date(response.body.data.notification.createdAt) + 1)), expiresAt: new Date(Date.now() + 86400000)});
  await deliverNotificationBatch(undefined, id);
  const sync = payloads.find(payload => payload.data.message.data.silent === 'true')?.data.message.data;
  expect(sync).toMatchObject({unreadCount: '2', route: '/badge-sync'});
  // This is the route allowlist shipped by the previous APK: no duplicate local reminder.
  expect(['/notifications', '/learn', '/learn?tab=1', '/rewards']).not.toContain(sync.route);
  await NotificationDevice.deleteMany({userId: id});
});
