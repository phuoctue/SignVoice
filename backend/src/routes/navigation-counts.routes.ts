import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireAuth, requirePermanentAccount} from '../common/middlewares/auth.middleware';
import {DictionaryEntry, EntryStatus} from '../models/DictionaryEntry.model';
import {TeacherApplication} from '../models/TeacherApplication.model';
import {CollectionReport, SignCollection} from '../models/SignCollection.model';
import {CollectionTeachingGrant} from '../models/CollectionTeachingGrant.model';
import {countClassRequests, countClassInvitations} from '../services/navigation-counts.service';

const router = Router();
// Navigation displays 99+; stop counting after the first 100 matching records.
const cap = 100;
router.get('/', requireAuth, requirePermanentAccount,
  rateLimit({windowMs: 60000, limit: 60, keyGenerator: req => String(req.user!.id)}),
  async (req, res, next) => {
    try {
      const {id, permissions} = req.user!;
      const can = (permission: string) => permissions.includes(permission);
      const counts: Record<string, number> = {};
      const reads: Promise<void>[] = [];
      if (can('dictionary:read') && can('dictionary:write')) {
        const editable = can('content:publish') ? {} : can('admin:access')
          ? {status: {$ne: EntryStatus.PUBLISHED}} : {status: EntryStatus.DRAFT, createdBy: id};
        reads.push(DictionaryEntry.countDocuments({contentSource: {$in: ['AI_DRAFT', 'HUMAN', null]},
          'contentReview.needsReview': true, ...editable})
          .hint({contentSource: 1, 'contentReview.needsReview': 1}).limit(cap).maxTimeMS(3000)
          .then(count => {counts.contentReview = count;}));
      }
      if (can('teachers:review')) {
        reads.push(TeacherApplication.countDocuments({status: 'PENDING', userId: {$ne: id}})
          .limit(cap).maxTimeMS(3000).then(count => {counts.teachers = count;}));
      }
      const management = ['admin:access', 'staff:access', 'dictionary:read', 'categories:read', 'learning:read'].some(can);
      if (management && can('collections:read') && can('collections:moderate')) {
        reads.push(Promise.all([
          CollectionReport.countDocuments({status: 'OPEN'})
            .hint({collectionId: 1, userId: 1}).limit(cap).maxTimeMS(3000),
          SignCollection.countDocuments({reviewRequestedAt: {$ne: null},
            $or: [{discoverable: true}, {'moderationSnapshot.capturedAt': {$exists: true}}]})
            .hint({reviewRequestedAt: 1, updatedAt: -1, _id: 1}).limit(cap).maxTimeMS(3000),
        ]).then(([reports, reviews]) => {counts.collections = Math.min(cap, reports + reviews);}));
      }
      // Every permanent owner can review requests, even without teacher:use.
      reads.push(CollectionTeachingGrant.countDocuments({ownerId: id, status: 'PENDING'})
        .hint({ownerId: 1, collectionId: 1, _id: 1}).limit(cap).maxTimeMS(3000)
        .then(count => {counts.collectionRequests = count;}));
      if (can('teacher:use')) reads.push(countClassRequests(id).then(count => {counts.classRequests = count;}));
      reads.push(countClassInvitations(id).then(count => {counts.classInvitations = count;}));
      // One unavailable optional section must not erase unrelated pending work.
      const results = await Promise.allSettled(reads);
      if (results.some(result => result.status === 'rejected')) console.warn('Some navigation counts are unavailable');
      res.json({success: true, data: counts});
    } catch (error) {next(error);}
  });

export default router;
