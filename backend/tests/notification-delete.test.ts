import {beforeAll, afterAll, it, expect, vi} from 'vitest';
import request from 'supertest';
import {Types} from 'mongoose';
import {createApp} from '../src/app';
import {connectDatabase, disconnectDatabase} from '../src/config/database';
import {NotificationDismissal, UserNotification} from '../src/models/Notification.model';
import {User, UserSettings, Category, DictionaryEntry} from '../src/models';
import {WordProgress} from '../src/models/Learning.model';
import {deleteNotifications, refreshNotifications} from '../src/services/notification.service';
let app: Awaited<ReturnType<typeof createApp>>;
beforeAll(async () => {await connectDatabase(); await Promise.all([User, UserSettings, UserNotification, NotificationDismissal, Category, DictionaryEntry].map(m => m.init())); app = await createApp();}, 120000);
afterAll(disconnectDatabase);
let sequence = 0;
async function account() {
  const r = await request(app).post('/api/v1/auth/register').send({email: 'noti-' + Date.now() + '-' + sequence++ + '@example.com', password: 'Notification2026!', displayName: 'Notification test'}).expect(201);
  return {id: r.body.data.user.id, auth: 'Bearer ' + r.body.data.tokens.accessToken};
}
function notice(userId: string, key: string) {return {userId, key, kind: 'TEST', title: 'Notice', body: 'Body', route: '/notifications', expiresAt: new Date(Date.now() + 86400000)};}
it('deletes only the owner notification, validates ids and returns 404 on replay', async () => {
  const a = await account(), b = await account();
  const item = await UserNotification.create(notice(a.id, 'own'));
  const path = '/api/v1/notifications/' + item.id;
  await request(app).delete(path).expect(401);
  await request(app).delete(path).set('Authorization', b.auth).expect(404);
  expect(await UserNotification.exists({_id: item._id})).toBeTruthy();
  await request(app).delete('/api/v1/notifications/bad').set('Authorization', a.auth).expect(400);
  await request(app).delete(path).set('Authorization', a.auth).expect(200);
  expect(await UserNotification.exists({_id: item._id})).toBeNull();
  await request(app).delete(path).set('Authorization', a.auth).expect(404);
});
it('clears all owner documents including rows beyond the 50-item feed, preserving other users', async () => {
  const a = await account(), b = await account();
  await UserNotification.insertMany(Array.from({length: 55}, (_, i) => notice(a.id, 'all-' + i)));
  const other = await UserNotification.create(notice(b.id, 'other'));
  const path = '/api/v1/users/notifications';
  const cleared = await request(app).delete(path).set('Authorization', a.auth).expect(200);
  expect(cleared.body.data.deleted).toBe(55);
  expect(await UserNotification.countDocuments({userId: a.id})).toBe(0);
  expect(await UserNotification.exists({_id: other._id})).toBeTruthy();
  await request(app).delete(path).set('Authorization', a.auth).expect(200);
});
it('does not recreate deleted daily notices on refresh, including a concurrent generator', async () => {
  const a = await account(), now = new Date();
  const category = await Category.create({name: 'Noti', slug: 'noti-' + Date.now()});
  await DictionaryEntry.create({word: 'Chào', definition: 'Lời chào', videoUrl: 'https://example.org/a.mp4', categoryId: category._id, createdBy: a.id, status: 'PUBLISHED', publishedAt: now});
  const userId = new Types.ObjectId(a.id);
  await refreshNotifications(userId, now);
  const item = await UserNotification.findOne({userId, kind: 'NEW_WORDS'});
  expect(item).toBeTruthy();
  await Promise.all([request(app).delete('/api/v1/users/notifications/' + item!.id).set('Authorization', a.auth).expect(200), refreshNotifications(userId, now)]);
  await refreshNotifications(userId, now);
  expect(await UserNotification.countDocuments({userId, kind: 'NEW_WORDS'})).toBe(0);
  expect((await request(app).get('/api/v1/users/notifications').set('Authorization', a.auth).expect(200)).body.data.unread).toBe(0);
});
it('rate limits deletion writes by owner across both URL aliases', async () => {
  const a = await account();
  await Promise.all(Array.from({length:60}, () => request(app).delete('/api/v1/notifications/bad').set('Authorization', a.auth).expect(400)));
  await request(app).delete('/api/v1/users/notifications').set('Authorization', a.auth).expect(429);
});

it('keeps REVIEW deleted for its UTC day and permits the next daily occurrence', async () => {
  const a = await account(), now = new Date();
  const category = await Category.create({name: 'Review', slug: 'review-' + Date.now()});
  const entry = await DictionaryEntry.create({word: 'Ôn', definition: 'Ôn tập', videoUrl: 'https://example.org/review.mp4', categoryId: category._id, createdBy: a.id, status: 'PUBLISHED'});
  const userId = new Types.ObjectId(a.id);
  await WordProgress.create({userId, topicId: category._id, entryId: entry._id, stage: 'REVIEW'});
  await refreshNotifications(userId, now);
  const review = await UserNotification.findOne({userId, kind: 'REVIEW'});
  expect(review).toBeTruthy();
  await deleteNotifications(userId, review!.id);
  await refreshNotifications(userId, now);
  expect(await UserNotification.countDocuments({userId, kind: 'REVIEW'})).toBe(0);
  await refreshNotifications(userId, new Date(+now + 86400000));
  expect(await UserNotification.countDocuments({userId, kind: 'REVIEW'})).toBe(1);
});
it('keeps legacy study reminder occurrences deleted across repeated refresh', async () => {
  const a = await account(), userId = new Types.ObjectId(a.id);
  const now = new Date('2026-12-09T12:30:00Z');
  await UserSettings.updateOne({userId}, {$set: {notificationsEnabled: true, notificationPreferences: {newWords:false, favorites:false},
    studyReminder: {enabled:true, hour:19, minute:0, weekdays:[1,2,3,4,5,6,7], timezone:'Asia/Ho_Chi_Minh'}, studyReminderConfiguredAt:new Date('2026-12-01T00:00:00Z')}});
  const reminder = await UserNotification.create({...notice(a.id, 'STUDY_REMINDER:2026-12-09:19:00:Asia/Ho_Chi_Minh'), kind:'STUDY_REMINDER'});
  await deleteNotifications(userId, reminder.id);
  await Promise.all([refreshNotifications(userId, now), refreshNotifications(userId, now)]);
  expect(await UserNotification.countDocuments({userId})).toBe(0);
  await refreshNotifications(userId, new Date(+now + 86400000));
  expect(await UserNotification.countDocuments({userId, key:'STUDY_REMINDER:2026-12-10'})).toBe(1);
});
it('rolls back deletion if occurrence persistence fails', async () => {
  const a = await account(), item = await UserNotification.create({...notice(a.id, 'rollback'), kind: 'REVIEW'});
  const failure = vi.spyOn(NotificationDismissal, 'bulkWrite').mockRejectedValueOnce(new Error('disposable write failure'));
  try {await request(app).delete('/api/v1/notifications/' + item.id).set('Authorization', a.auth).expect(500);}
  finally {failure.mockRestore();}
  expect(await UserNotification.exists({_id:item._id})).toBeTruthy();
  expect(await NotificationDismissal.countDocuments({userId:a.id})).toBe(0);
});
