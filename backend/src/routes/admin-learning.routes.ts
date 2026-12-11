import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requirePermission} from '../common/middlewares/auth.middleware';
import analyticsRouter from './admin-learning-v2.routes';
import manageRouter from './admin-learning-manage.routes';
import {validate} from '../common/middlewares/validate.middleware';
import * as controller from '../controllers/admin-learning.controller';
import {adminLearningOverviewSchema, adminLearningTopicListSchema, adminLearningTopicPatchSchema,
  adminLearningLearnerListSchema, adminLearningUserIdSchema} from '../validation/admin-learning.validation';

/** Mounted at /api/v1/admin/learning after requireAuth + requireManagement. GET needs learning:read, PATCH needs learning:write. */
const router = Router();
const revealLimit = rateLimit({windowMs: 60000, limit: 20, keyGenerator: req => String(req.user!.id), standardHeaders: 'draft-8', legacyHeaders: false,
  message: {success: false, error: {code: 'RATE_LIMITED', message: 'Quá nhiều thao tác. Vui lòng chờ một phút.'}}});
router.use(analyticsRouter);
router.use(manageRouter);
router.get('/overview', requirePermission('learning:read'), validate(adminLearningOverviewSchema), controller.overview);
router.get('/topics', requirePermission('learning:read'), validate(adminLearningTopicListSchema), controller.listTopics);
router.patch('/topics/:id', requirePermission('learning:write'), validate(adminLearningTopicPatchSchema), controller.patchTopic);
router.get('/learners', requirePermission('learning:read'), validate(adminLearningLearnerListSchema), controller.listLearners);
router.get('/learners/:userId', requirePermission('learning:read'), validate(adminLearningUserIdSchema), controller.learnerDetail);
router.post('/learners/:userId/reveal-email', requirePermission('learning:read'), revealLimit, validate(adminLearningUserIdSchema), controller.revealLearnerEmail);
export default router;
