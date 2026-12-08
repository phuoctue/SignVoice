import {rewardsEnabled} from '../services/rewards.service';
import {RewardGrant} from '../models/Reward.model';
import { Router } from 'express';
import { z } from 'zod';
import { User, AccountType } from '../models/User.model';
import { UserSettings } from '../models/UserSettings.model';
import { AuthSession, SessionType } from '../models/AuthSession.model';
import { Favorite } from '../models/Favorite.model';
import { Conversation } from '../models/Conversation.model';
import { SearchHistory } from '../models/SearchHistory.model';
import { LearningEvent } from '../models/LearningEvent.model';
import { WordProgress,PersonalWord,TopicEnrollment } from '../models/Learning.model';
import {ReviewQuiz} from '../models/ReviewQuiz.model';
import {PracticeSession} from '../models/PracticeSession.model';
import {SignCollection,SignNote} from '../models/SignCollection.model';
import { requireAuth } from '../common/middlewares/auth.middleware';
import { validate } from '../common/middlewares/validate.middleware';
import { AppError } from '../common/errors/AppError';
import { deleteOwnAccount } from '../services/account-deletion.service';
import { clearOwnedData, conversationDto, missing, provePassword, safeUser, userTransaction } from '../services/user-data.service';
import { deleteAccountBody, idParams, profileBody, settingsBody } from '../validation/user-data.validation';
import {saveAvatarImage} from '../services/avatar-media.service';
import {userBootstrap} from '../services/user-bootstrap.service';
import {deleteOwnedSession, effectiveSessions, sameSessionChain} from '../services/session-chain.service';

const router = Router();
router.use(requireAuth);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
router.get('/bootstrap', validate(z.object({query: z.object({}).strict()})), async (req, res, next) => {
  try {res.json({success: true, data: await userBootstrap(req.user!.id)});}
  catch (error) {next(error);}
});
router.get('/profile', async (req, res, next) => {
  try {
    const user = await User.findById(req.user!.id);
    if (!user) throw missing();
    res.json({success: true, data: await safeUser(user)});
  } catch (error) { next(error); }
});
router.patch('/profile', validate(z.object({body: profileBody})), async (req, res, next) => {
  try {
    const user = await userTransaction(req.user!.id, async session => {
      const current = await User.findById(req.user!.id).select('+passwordHash').session(session);
      if (!current) throw missing();
      const {email, displayName, avatarUrl, avatarImage, currentPassword} = req.body;
      if (avatarUrl?.startsWith('/user-media/') && !avatarUrl.startsWith(`/user-media/avatars/${req.user!.id}/`)) {
        throw new AppError('Ảnh đại diện không thuộc tài khoản này.', 400, 'INVALID_AVATAR');
      }
      if (email !== undefined && email !== current.email) {
        if (current.accountType !== AccountType.LOCAL) throw new AppError('Không thể đổi email của tài khoản liên kết hoặc dùng thử.', 400, 'EMAIL_CHANGE_NOT_ALLOWED');
        await provePassword(current, currentPassword);
        if (await User.exists({email, _id: {$ne: current._id}}).session(session)) throw new AppError('Email đã được sử dụng.', 409, 'AUTH_EMAIL_ALREADY_EXISTS');
        current.email = email;
      }
      if (displayName !== undefined) current.displayName = displayName;
      if (avatarUrl !== undefined) current.avatarUrl = avatarUrl || undefined;
      if (avatarImage !== undefined) current.avatarUrl = await saveAvatarImage(req.user!.id.toString(), avatarImage);
      if(avatarUrl !== undefined || avatarImage !== undefined) {
        await RewardGrant.updateMany({userId:req.user!.id,kind:'AVATAR_PICTURE'},{$set:{equipped:false}},{session});
        await UserSettings.updateOne({userId:req.user!.id},{$set:{avatarPicture:''}},{session});
      }
      await current.save({session});
      return current;
    });
    res.json({success: true, data: await safeUser(user)});
  } catch (error) { next(error); }
});
router.get('/settings', async (req, res, next) => {
  try {
    const settings = await userTransaction(req.user!.id, session => UserSettings.findOneAndUpdate(
      {userId: req.user!.id}, {$setOnInsert: {userId: req.user!.id}}, {session, upsert: true, new: true, setDefaultsOnInsert: true}).exec());
    res.json({success: true, data: settings});
  } catch (error) { next(error); }
});
router.patch('/settings', validate(z.object({body: settingsBody})), async (req, res, next) => {
  try {
    const changes: Record<string, unknown> = {...req.body};
    if (req.body.notificationPreferences) {
      delete changes.notificationPreferences;
      for (const [key, value] of Object.entries(req.body.notificationPreferences)) changes[`notificationPreferences.${key}`] = value;
    }
    const settings = await userTransaction(req.user!.id, async session => {
      if (req.body.avatarPicture !== undefined || req.body.avatarColor !== undefined) {
        const key = req.body.avatarPicture || '';
        if(key && !rewardsEnabled()) throw new AppError('Phần thưởng đang tắt.',404,'REWARDS_DISABLED');
        if(key && !await RewardGrant.exists({userId:req.user!.id,kind:'AVATAR_PICTURE',avatarKey:key,status:{$ne:'REVOKED'}}).session(session)) throw new AppError('Ảnh đại diện chưa được mở khóa.',403,'AVATAR_NOT_OWNED');
        changes.avatarPicture=key;
        await RewardGrant.updateMany({userId:req.user!.id,kind:'AVATAR_PICTURE'},{$set:{equipped:false}},{session});
        if(key) await RewardGrant.updateOne({userId:req.user!.id,kind:'AVATAR_PICTURE',avatarKey:key,status:{$ne:'REVOKED'}},{$set:{equipped:true}},{session});
      }
      if (req.body.studyReminder) {
        const previous = await UserSettings.findOne({userId: req.user!.id}).select('studyReminder').session(session).lean();
        const normalize = (plan: import('../models/UserSettings.model').IUserSettings['studyReminder'] | undefined) => plan && JSON.stringify([plan.enabled, plan.hour, plan.minute, plan.timezone, [...plan.weekdays].sort()]);
        if (normalize(previous?.studyReminder) !== normalize(req.body.studyReminder)) changes.studyReminderConfiguredAt = new Date();
      }
      return UserSettings.findOneAndUpdate(
        {userId: req.user!.id}, {$set: changes}, {session, upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true}).exec();
    });
    res.json({success: true, data: settings});
  } catch (error) { next(error); }
});
router.get('/data/export', async (req, res, next) => {
  try {
    const data = await userTransaction(req.user!.id, async session => {
      const userId = req.user!.id;
      const user = await User.findById(userId).session(session);
      if (!user) throw missing();
      const settings = await UserSettings.findOne({userId}).session(session);
      const favorites = await Favorite.find({userId}).select('entryId notes createdAt updatedAt').session(session);
      const conversations = await Conversation.find({userId}).sort({createdAt: -1}).session(session);
      const searchHistory = await SearchHistory.find({userId}).select('entryId viewedAt').session(session);
      const learningHistory = await LearningEvent.find({userId}).select('-userId -__v').sort({createdAt: -1, _id: -1}).session(session);
      const learningProgress = await WordProgress.find({userId}).select('-userId -__v').session(session);
      const signCollections = await SignCollection.find({userId}).select('-userId -__v').session(session);
      const signNotes = await SignNote.find({userId}).select('-userId -__v').session(session);
      const personalWords = await PersonalWord.find({userId}).select('-userId -__v').session(session);
      const enrollments = await TopicEnrollment.find({userId}).select('-userId -__v').session(session);
      const reviews = await ReviewQuiz.find({userId}).select('-userId -__v').session(session);
      const practiceSessions = await PracticeSession.find({userId}).select('-userId -__v').session(session);
      const rewards = await RewardGrant.find({userId}).select('name description icon kind status grantedAt claimedAt equipped avatarKey frameStyle message').session(session);
      return {profile: await safeUser(user), settings, favorites, conversations: conversations.map(conversationDto), searchHistory,
        learningHistory, learningProgress, signCollections, signNotes, personalWords, enrollments, reviews, practiceSessions, rewards, exportedAt: new Date().toISOString()};
    });
    res.json({success: true, data});
  } catch (error) { next(error); }
});
router.delete('/data', validate(z.object({body: z.object({confirm: z.literal(true)}).strict()})), async (req, res, next) => {
  try {
    const counts = await userTransaction(req.user!.id, session => clearOwnedData(req.user!.id, session));
    res.json({success: true, data: {deleted: counts}});
  } catch (error) { next(error); }
});
router.get('/sessions', async (req, res, next) => {
  try {
    const current = await AuthSession.findById(req.sessionId);
    const sessions = await effectiveSessions({userId: req.user!.id, sessionType: SessionType.REFRESH});
    res.json({success: true, data: sessions.map(item => ({_id: item.id, deviceInfo: item.deviceInfo, ipAddress: item.ipAddress,
      createdAt: item.createdAt, lastUsedAt: item.lastUsedAt, expiresAt: item.expiresAt, current: !!current && sameSessionChain(item, current)}))});
  } catch (error) { next(error); }
});
router.delete('/sessions/:id', validate(z.object({params: idParams})), async (req, res, next) => {
  try {
    const revokedCurrent = await deleteOwnedSession(req.user!.id, req.params.id, req.sessionId!);
    if (revokedCurrent) res.clearCookie('signvoice_refresh', {path: '/api/v1/auth'});
    res.json({success: true, data: {revokedCurrent}});
  } catch (error) { next(error); }
});
router.delete('/account', validate(z.object({body: deleteAccountBody})), async (req, res, next) => {
  try {
    await deleteOwnAccount(req.user!.id, req.body.currentPassword);
    res.clearCookie('signvoice_refresh', {path: '/api/v1/auth'});
    res.json({success: true, data: {message: 'Đã đóng tài khoản và đăng xuất. Dữ liệu vẫn được giữ; quản trị viên có thể mở lại tài khoản. Để yêu cầu xóa vĩnh viễn, xem email hỗ trợ tại /data-deletion.'}});
  } catch (error) { next(error); }
});
export default router;
