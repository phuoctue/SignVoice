import {ScoringReport} from '../models/ScoringReport.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {detachClassroomAccount} from './class-lifecycle.service';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {AuditLog} from '../models/AuditLog.model';
import mongoose, { ClientSession, Types } from 'mongoose';
import { User, IUser, AccountStatus, AccountType } from '../models/User.model';
import { UserSettings } from '../models/UserSettings.model';
import { Favorite } from '../models/Favorite.model';
import { DictionaryEntry } from '../models/DictionaryEntry.model';
import { Conversation } from '../models/Conversation.model';
import { SearchHistory } from '../models/SearchHistory.model';
import { authorizationFor } from './authorization.service';
import { verifyPassword } from '../utils/password.util';
import { AppError } from '../common/errors/AppError';
import { ReviewQuiz } from '../models/ReviewQuiz.model';
import { TopicEnrollment, WordProgress, PersonalWord } from '../models/Learning.model';
import { LearningEvent } from '../models/LearningEvent.model';
import { PracticeSession } from '../models/PracticeSession.model';
import {SentenceProgress, SentenceExercise} from '../models/SentenceProgress.model';
import {NotificationDevice, NotificationDismissal, UserNotification} from '../models/Notification.model';
import {SignCollection,SignNote,CollectionReport} from '../models/SignCollection.model';
import {CollectionImport} from '../models/CollectionImport.model';
import {RewardGrant, RewardEvaluation, RewardVoucher} from '../models/Reward.model';
import {assertTrialActive} from './guest-trial.service';
import {deletionLocked, getDeletionStatus} from './account-deletion-request.service';

export const missing = () => new AppError('Không tìm thấy dữ liệu.', 404, 'NOT_FOUND');
export async function safeUser(user: IUser) {
  return {
    _id: String(user._id), id: String(user._id), email: user.email, displayName: user.displayName,
    avatarUrl: user.avatarUrl ?? '', accountType: user.accountType, isGuest: user.isGuest,
    status: user.status, createdAt: user.createdAt, updatedAt: user.updatedAt,
    deletionRequest: user.deletionPendingAt ? await getDeletionStatus(user._id) : null,
    ...await authorizationFor(user),
  };
}
export async function provePassword(user: IUser, password?: string) {
  if (user.accountType !== AccountType.LOCAL) return;
  if (!password || !user.passwordHash || !await verifyPassword(user.passwordHash, password)) {
    throw new AppError('Mật khẩu hiện tại không đúng.', 400, 'PASSWORD_PROOF_INVALID');
  }
}
/** The account write makes concurrent save/reset/deletion conflict instead of leaving orphan data. */
export async function userTransaction<T>(userId: Types.ObjectId, operation: (session: ClientSession) => Promise<T>, deadline?: number, readOnly = false): Promise<T> {
  return mongoose.connection.transaction(async session => {
    const checkDeadline = () => {if (deadline && Date.now() >= deadline) throw new AppError('Phần thưởng sẽ được kiểm tra lại sau.', 503, 'REWARD_DEADLINE');};
    checkDeadline();
    if (!readOnly && await User.exists({_id: userId, deletionPendingAt: {$exists: true}}).session(session)) throw deletionLocked();
    const lock = await User.updateOne({_id: userId, status: AccountStatus.ACTIVE}, {$inc: {dataVersion: 1}}, {session}).maxTimeMS(deadline ? 1000 : 0);
    if (!lock.matchedCount) throw missing();
    const user = await User.findById(userId).select('isGuest').session(session).maxTimeMS(deadline ? 1000 : 0);
    if (user?.isGuest) await assertTrialActive(userId, session);
    const result = await operation(session);
    if (user?.isGuest) await assertTrialActive(userId, session);
    checkDeadline();
    return result;
  }, deadline ? {maxCommitTimeMS: 1000} : undefined);
}
export async function clearOwnedData(userId: Types.ObjectId, session: ClientSession, deletingAccount = false) {
  const collections=await SignCollection.find({userId}).select('_id').session(session).lean();
  const grantFilter = {$or: [{collectionId: {$in: collections.map(row => row._id)}}, ...(deletingAccount ? [{ownerId: userId}, {teacherId: userId}] : [])]};
  const grants = await CollectionTeachingGrant.find(grantFilter).select('_id').session(session);
  await AuditLog.deleteMany({resourceType: 'CollectionTeachingGrant', resourceId: {$in: grants.map(row => row._id)}}, {session});
  await CollectionTeachingGrant.deleteMany(grantFilter, {session});
  const reports = await CollectionReport.deleteMany({$or:[{userId},{collectionId:{$in:collections.map(row=>row._id)}}]},{session});
  const imports = await CollectionImport.deleteMany({$or:[{userId},{collectionId:{$in:collections.map(row=>row._id)}}]},{session});
  const favorites = await Favorite.find({userId}).session(session);
  const removedFavorites = await Favorite.deleteMany({userId}, {session});
  for (const item of favorites) {
    const favoriteCount = await Favorite.countDocuments({entryId: item.entryId}).session(session);
    await DictionaryEntry.updateOne({_id: item.entryId}, {$set: {favoriteCount}}, {session});
  }
  const conversations = await Conversation.deleteMany({userId}, {session});
  const history = await SearchHistory.deleteMany({userId}, {session});
  const settings = await UserSettings.deleteOne({userId}, {session});
  await NotificationDismissal.collection.deleteMany({userId}, {session});
  if (deletingAccount) {
    await detachClassroomAccount(userId, session, new Date());
    const applications = await TeacherApplication.find({userId}).select('_id').session(session);
    await AuditLog.deleteMany({resourceType: 'TeacherApplication', resourceId: {$in: applications.map(row => row._id)}}, {session});
    await TeacherApplication.deleteMany({userId}, {session});
    await TeacherApplication.updateMany({reviewedBy: userId}, {$set: {reviewedBy: null}}, {session});
    await RewardGrant.deleteMany({userId}, {session});
    await RewardEvaluation.deleteOne({userId}, {session});
    // Spent codes are never returned to the pool, even after account deletion.
    await RewardVoucher.updateMany({allocatedTo: userId}, {$set: {allocatedTo: new Types.ObjectId('000000000000000000000000')}}, {session});
  } else {
    // Lifetime grants (including revoked ones) survive a learning reset.
    await RewardEvaluation.updateOne({userId}, {$unset: {scanFrom: 1, carry: 1, workOffset: 1, definitionAfter: 1}, $set: {currentStreak: 0}}, {session});
  }
  const deleted: Record<string, number> = {favorites: removedFavorites.deletedCount, conversations: conversations.deletedCount,
    searchHistory: history.deletedCount, settings: settings.deletedCount, collectionImports: imports.deletedCount};
  for (const [key, model] of Object.entries({scoringReports: ScoringReport, topicEnrollments: TopicEnrollment, wordProgress: WordProgress,
    personalWords: PersonalWord, reviewQuizzes: ReviewQuiz, learningEvents: LearningEvent, practiceSessions: PracticeSession,
    sentenceProgress: SentenceProgress, sentenceExercises: SentenceExercise, notificationDevices: NotificationDevice,
    notifications: UserNotification, signCollections: SignCollection, signNotes: SignNote, collectionReports: CollectionReport})) {
    deleted[key] = (await model.collection.deleteMany({userId}, {session})).deletedCount;
  }
  deleted.collectionReports += reports.deletedCount;
  return deleted;
}
export function conversationDto(item: Pick<import('../models/Conversation.model').IConversation, '_id' | 'content' | 'messages' | 'direction' | 'signLanguage' | 'voiceLanguage' | 'favorite' | 'createdAt' | 'updatedAt'>) {
  return {_id: String(item._id), content: item.content ?? item.messages.map((message) => message.content).join('\n'),
    direction: item.direction ?? 'TEXT', signLanguage: item.signLanguage, voiceLanguage: item.voiceLanguage, favorite: item.favorite ?? false, createdAt: item.createdAt, updatedAt: item.updatedAt};
}
