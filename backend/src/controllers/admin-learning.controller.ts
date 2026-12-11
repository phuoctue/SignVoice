import {Request, Response, NextFunction} from 'express';
import {Types} from 'mongoose';
import {adminLearningOverview, listAdminTopics, updateAdminTopic, listAdminLearners, adminLearnerDetail, revealAdminLearnerEmail, TopicPatch, TopicStatus} from '../services/admin-learning.service';

const handler = (work: (req: Request) => Promise<unknown>, status = 200) => async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json({success: true, data: await work(req)});
  } catch (error) { next(error); }
};

export const overview = handler(() => adminLearningOverview());
export const listTopics = handler(req => listAdminTopics(req.query as unknown as {search?: string; status?: TopicStatus; page: number; limit: number}));
export const patchTopic = handler(req => updateAdminTopic(req.params.id, req.body as TopicPatch,
  {id: req.user!.id as Types.ObjectId, role: req.user!.role, ip: req.ip, userAgent: req.get('user-agent')}));
export const listLearners = handler(req => listAdminLearners(req.query as unknown as {search?: string; page: number; limit: number}, undefined, req.user!.role));
export const learnerDetail = handler(req => adminLearnerDetail(req.params.userId, undefined, req.user!.role));
export const revealLearnerEmail = handler(req => revealAdminLearnerEmail(req.params.userId,
  {id: req.user!.id as Types.ObjectId, role: req.user!.role, ip: req.ip, userAgent: req.get('user-agent')}));
