import {GoogleAuth} from 'google-auth-library';
import {ClientSession, Types} from 'mongoose';
import {User} from '../models/User.model';
import {UserSettings} from '../models/UserSettings.model';
import {Category, CategoryStatus} from '../models/Category.model';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {WordProgress} from '../models/Learning.model';
import {NotificationDevice, NotificationDismissal, UserNotification} from '../models/Notification.model';
import {AuthSession, SessionType, SessionStatus} from '../models/AuthSession.model';
import {missing, userTransaction} from './user-data.service';
import {dueStudyReminder} from './study-reminder-notice';
import {loadSessionUser, sessionEpoch} from './session-fence.service';
import {assertSessionChain, loadChainTransition} from './session-chain.service';
import {AppError} from '../common/errors/AppError';
import {authClock} from './auth-clock';
import {learningRetention} from './learning-retention.service';
import {notificationCopy} from './notification-copy';

const day = 86400000;
export function rewardNotificationValues(userId: Types.ObjectId, grantId: Types.ObjectId, streakDays: number, name: string, now: Date, message = '', language = 'vi') {
  return {
    userId, key: `REWARD:${grantId}`, kind: 'REWARD', ...notificationCopy(language).reward(streakDays, name, message), route: '/rewards', read: false,
    expiresAt: new Date(+now + 90 * day),
  };
}
export async function createRewardNotification(userId: Types.ObjectId, grantId: Types.ObjectId, streakDays: number, name: string, now: Date, session: ClientSession, message = '') {
  const settings = await UserSettings.findOne({userId}).select('language').session(session).lean();
  await UserNotification.updateOne({userId, key: `REWARD:${grantId}`}, {$setOnInsert: rewardNotificationValues(userId, grantId, streakDays, name, now, message, settings?.language)}, {upsert: true, session});
}
export async function deleteNotifications(userId: Types.ObjectId, id?: string) {
  return userTransaction(userId, async session => {
    const filter = {userId, ...(id ? {_id: id} : {})};
    const items = await UserNotification.find(filter).select('kind key expiresAt').session(session).lean();
    if (id && !items.length) throw missing();
    if (items.length) {
      const recurring = items.filter(item => ['NEW_WORDS', 'REVIEW', 'STUDY_REMINDER', 'ASSIGNMENT_DUE'].includes(item.kind));
      if (recurring.length) await NotificationDismissal.bulkWrite(recurring.map(item => ({updateOne: {
        filter: {userId, key: item.key.replace(/^(STUDY_REMINDER:\d{4}-\d{2}-\d{2}).*$/, '$1')},
        update: {$max: {expiresAt: item.expiresAt}}, upsert: true,
      }})), {session});
      await UserNotification.deleteMany(filter, {session});
    }
    return items.length;
  });
}

export const pushConfigured = () => !!process.env.GOOGLE_APPLICATION_CREDENTIALS && !!process.env.FIREBASE_PROJECT_ID;
export async function refreshNotifications(userId: Types.ObjectId, now = new Date()) {
  const [user, settings] = await Promise.all([User.findById(userId).lean(), UserSettings.findOne({userId}).lean()]);
  const copy = notificationCopy(settings?.language);
    if (!user || user.status !== 'ACTIVE' || user.isGuest || user.deletionPendingAt) return;
  const progress = settings?.studyReminder?.enabled ? await learningRetention(userId, now) : null;
  const completed = progress?.dailyGoalCompleted;
  const due = settings?.notificationsEnabled !== false && !completed ? dueStudyReminder(settings?.studyReminder, now, settings?.studyReminderConfiguredAt) : null;
  if (completed) await UserNotification.deleteMany({userId, kind: 'STUDY_REMINDER', read: false, key: {$regex: `^STUDY_REMINDER:${progress.date}`}});
  if (due) {
    await userTransaction(userId, async session => {
      if (await NotificationDismissal.exists({userId, key: due.key, expiresAt: {$gt: now}}).session(session)) return;
      // Adopt legacy time/timezone keys without resetting the occurrence's read state.
      const existing = await UserNotification.findOne({userId, kind: 'STUDY_REMINDER',
        key: {$regex: `^${due.key}(:|$)`}}).sort({key: 1}).session(session).lean();
      return UserNotification.updateOne(existing ? {_id: existing._id} : {userId, key: due.key}, {$set: {key: due.key}, $setOnInsert: {
        userId, kind: 'STUDY_REMINDER', ...copy.reminder,
        route: '/learn?tab=1', read: false, expiresAt: new Date(Date.now() + 30 * day),
      }}, {upsert: true, session}).exec();
    });
  }
  if (settings?.notificationsEnabled === false) return;
  await (await import('./assignment.service')).refreshAssignmentDue(userId, now);
  const date = now.toISOString().slice(0, 10);
  const categories = await Category.find({status: CategoryStatus.ACTIVE}).select('_id').lean();
  const categoryIds = categories.map(item => item._id);
  const write = async (kind: string, title: string, body: string, route: string) => {
    const key = `${kind}:${date}`;
    await userTransaction(userId, async session => {
      if (await NotificationDismissal.exists({userId, key, expiresAt: {$gt: now}}).session(session)) return;
      return UserNotification.updateOne({userId, key}, {$setOnInsert: {
      userId, key, kind, title, body, route, read: false, expiresAt: new Date(+now + 30 * day),
    }}, {upsert: true, session}).exec();
    });
  };
  if (settings?.notificationPreferences?.newWords !== false) {
    const since = new Date(Math.max(+new Date(user.createdAt), +now - day));
    const count = await DictionaryEntry.countDocuments({status: EntryStatus.PUBLISHED, categoryId: {$in: categoryIds}, publishedAt: {$gte: since, $lte: now}});
    if (count) {const text = copy.newWords(count); await write('NEW_WORDS', text.title, text.body, '/learn');}
  }
  if (settings?.notificationPreferences?.favorites !== false) {
    const due = await WordProgress.find({userId, topicId: {$in: categoryIds}, $or: [
      {stage: 'REVIEW'}, {stage: 'REMEMBERED', nextReviewAt: {$ne: null, $lte: now}},
    ]}).select('entryId').lean();
    const count = due.length ? await DictionaryEntry.countDocuments({_id: {$in: due.map(item => item.entryId)}, status: EntryStatus.PUBLISHED}) : 0;
    if (count) {const text = copy.review(count); await write('REVIEW', text.title, text.body, '/learn?tab=1');}
  }
  return due?.key;
}

type PushDeliveryError = {code?: unknown; response?: {data?: {error?: {details?: {errorCode?: unknown}[]}}}} | null | undefined;
let googleAuth: GoogleAuth | undefined;
async function sendPush(token: string, notice: Pick<InstanceType<typeof UserNotification>, '_id' | 'userId' | 'kind' | 'title' | 'body' | 'route' | 'expiresAt'>, unreadCount: number) {
  googleAuth ??= new GoogleAuth({keyFilename: process.env.GOOGLE_APPLICATION_CREDENTIALS,
    scopes: ['https://www.googleapis.com/auth/firebase.messaging']});
  const client = await googleAuth.getClient();
  await client.request({url: `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(process.env.FIREBASE_PROJECT_ID!)}/messages:send`, method: 'POST',
    data: {message: {token, data: {userId: String(notice.userId), title: notice.title, body: notice.body,
      // Legacy clients reject this sync-only route and keep their existing local alarm.
      route: notice.kind === 'STUDY_REMINDER' ? '/badge-sync' : notice.route, notificationId: String(notice._id), expiresAt: String(+new Date(notice.expiresAt)), unreadCount: String(unreadCount), silent: String(notice.kind === 'STUDY_REMINDER')},
      android: {priority: 'high', ttl: '86400s'}}}, timeout: 15000});
}

/** One bounded batch, leased per installation so overlapping server processes do not double-send. */
export async function deliverNotificationBatch(send = sendPush, onlyUser?: Types.ObjectId) {
  if (!pushConfigured()) return;
  await loadChainTransition();
  const startedAt = new Date();
  for (let i = 0; i < 20; i++) {
    const now = new Date();
    const device = await NotificationDevice.findOneAndUpdate({...(onlyUser ? {userId: onlyUser} : {}), expiresAt: {$gt: now}, leaseUntil: {$lte: now}, checkedAt: {$lt: onlyUser ? startedAt : new Date(+now - 60000)}},
      {$set: {leaseUntil: new Date(+now + 120000), checkedAt: now}}, {returnDocument: 'after', sort: {checkedAt: 1}});
    if (!device) break;
    try {
      const user = await loadSessionUser(device.userId);
      if (!user?.isActive() || user.isGuest) {await NotificationDevice.deleteOne({_id: device._id}); continue;}
      const activeSession = await AuthSession.findOne({userId: device.userId, sessionFamily: device.sessionFamily, sessionType: SessionType.REFRESH, status: SessionStatus.ACTIVE, expiresAt: {$gt: authClock.now()}, passwordVersion: user.passwordVersion});
      // Token refresh temporarily revokes the old family before transferring
      // the device. Preserve registration across that handoff window.
      if (!activeSession) continue;
      if (sessionEpoch(activeSession.userEpoch) !== sessionEpoch(user.sessionRevocationEpoch)) continue;
      try { await assertSessionChain(activeSession); }
      catch (error) { if (error instanceof AppError && error.statusCode === 401) continue; throw error; }
      const settings = await UserSettings.findOne({userId: device.userId}).lean();
      if (settings?.notificationsEnabled === false) continue;
      await refreshNotifications(device.userId);
      const notices = await UserNotification.find({userId: device.userId, createdAt: {$gt: device.deliveredAt}, expiresAt: {$gt: now}}).sort({createdAt: 1}).limit(10);
      for (const notice of notices) {
        // Local study alarms alert offline; their push only synchronizes the inbox badge silently.
        const enabled = !notice.kind.startsWith('CLASS_') && !notice.kind.startsWith('ASSIGNMENT_') && (notice.kind === 'STUDY_REMINDER' || notice.kind === 'TEST' || notice.kind === 'REWARD' ||
          (notice.kind === 'TEACHER' ? settings?.notificationPreferences?.updates !== false :
            notice.kind === 'NEW_WORDS' ? settings?.notificationPreferences?.newWords !== false : settings?.notificationPreferences?.favorites !== false));
        // Re-check ownership immediately before delivery after a token transfer/logout.
        if (!await NotificationDevice.exists({_id: device._id, userId: device.userId})) break;
        if (enabled && !notice.read) {
          const currentUser = await loadSessionUser(device.userId);
          if (!currentUser?.isActive() || currentUser.passwordVersion !== activeSession.passwordVersion ||
              sessionEpoch(currentUser.sessionRevocationEpoch) !== sessionEpoch(activeSession.userEpoch)) break;
          await assertSessionChain(activeSession);
          // Data-only delivery lets Android reject queued pushes for a logged-out account.
          const unreadCount = await UserNotification.countDocuments({userId: device.userId, read: false, expiresAt: {$gt: new Date()}});
          // Reviewer text stays in the authenticated inbox, never on the lock screen.
          await send(device.token, notice.kind === 'TEACHER' ? {...notice.toObject(),
            title: 'Cập nhật đăng ký giáo viên', body: 'Mở SignVoice để xem trạng thái đăng ký giáo viên của bạn.'} : notice, unreadCount);
        }
        await NotificationDevice.updateOne({_id: device._id, userId: device.userId}, {$set: {deliveredAt: notice.createdAt}});
      }
    } catch (error: unknown) {
      const code = (error as PushDeliveryError)?.response?.data?.error?.details?.find((item) => item.errorCode)?.errorCode;
      if (code === 'UNREGISTERED') await NotificationDevice.deleteOne({_id: device._id, userId: device.userId});
      else console.warn('Push delivery deferred:', code || (error as PushDeliveryError)?.code || 'FCM_ERROR');
    } finally {
      await NotificationDevice.updateOne({_id: device._id, userId: device.userId}, {$set: {leaseUntil: new Date(0)}});
    }
  }
}

export function startNotificationDelivery() {
  let running = false;
  const tick = async () => {if (running) return; running = true; try {await deliverNotificationBatch();} catch {console.warn('Notification batch deferred.');} finally {running = false;}};
  const timer = setInterval(() => {void tick();}, 60000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
