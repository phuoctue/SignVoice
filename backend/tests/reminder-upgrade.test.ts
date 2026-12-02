import {afterAll, beforeAll, expect, it} from 'vitest';
import {Types} from 'mongoose';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {User} from '../src/models/User.model';
import {UserSettings} from '../src/models/UserSettings.model';
import {UserNotification} from '../src/models/Notification.model';
import {refreshNotifications} from '../src/services/notification.service';

beforeAll(connectDatabase);
afterAll(disconnectDatabase);
const now = new Date('2026-12-03T12:30:00Z');
const key = 'STUDY_REMINDER:2026-12-03';
async function fixture() {
  const user = await User.create({email: `reminder-${new Types.ObjectId()}@example.test`, displayName: 'Reminder upgrade', accountType: 'LOCAL', passwordHash: 'Reminder2026!', status: 'ACTIVE', isGuest: false});
  await UserSettings.create({userId: user._id, notificationsEnabled: true,
    notificationPreferences: {newWords: false, favorites: false, updates: false},
    studyReminder: {enabled: true, hour: 19, minute: 0, weekdays: [4], timezone: 'Asia/Ho_Chi_Minh'},
    studyReminderConfiguredAt: new Date('2026-12-01T00:00:00Z')});
  return user._id;
}
function notice(userId: Types.ObjectId, noticeKey: string, read: boolean) {
  return UserNotification.create({userId, key: noticeKey, kind: 'STUDY_REMINDER', title: 'Existing reminder',
    body: 'Existing body', route: '/learn?tab=1', read, expiresAt: new Date(Date.now() + 86400000)});
}
it.each([true, false])('adopts a legacy date occurrence preserving read=%s and identity during concurrent refresh', async read => {
  const userId = await fixture();
  const existing = await notice(userId, `${key}:18:00:Asia/Ho_Chi_Minh`, read);
  expect(await Promise.all([refreshNotifications(userId, now), refreshNotifications(userId, now)])).toEqual([key, key]);
  const items = await UserNotification.find({userId, kind: 'STUDY_REMINDER'}).lean();
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({_id: existing._id, key, read, title: existing.title,
    body: existing.body, createdAt: existing.createdAt, expiresAt: existing.expiresAt});
});
it('deduplicates new canonical occurrences without matching another date or owner', async () => {
  const userId = await fixture(), other = await fixture();
  const prior = await notice(userId, 'STUDY_REMINDER:2026-12-02:19:00:Asia/Ho_Chi_Minh', true);
  const foreign = await notice(other, `${key}:19:00:Asia/Ho_Chi_Minh`, true);
  await Promise.all([refreshNotifications(userId, now), refreshNotifications(userId, now)]);
  expect(await UserNotification.countDocuments({userId, key})).toBe(1);
  expect(await UserNotification.countDocuments({userId})).toBe(2);
  expect(await UserNotification.findById(prior._id).lean()).toMatchObject({key: prior.key, read: true});
  expect(await UserNotification.findById(foreign._id).lean()).toMatchObject({key: foreign.key, read: true});
});