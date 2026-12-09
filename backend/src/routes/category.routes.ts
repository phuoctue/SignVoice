import { Router, Request, Response, NextFunction } from 'express';
import {topicImages} from '../services/learning.service';
import {Category, CategoryStatus} from '../models/Category.model';
import { requireAuth, requirePermission } from '../common/middlewares/auth.middleware';
import {writeCategory} from '../services/content-management.service';
import {validate} from '../common/middlewares/validate.middleware';
import {adminCreateCategorySchema} from '../validation/admin.validation';

const router = Router();
const publicCatalog = new Map<string, {body: unknown; expires: number; bytes: number}>();
let retainedBytes = 0;
/** Public catalog only; never mount on authenticated learning/progress routes. */
const catalogCache = (req: Request, res: Response, next: NextFunction) => {
  const key = req.path;
  const cached = publicCatalog.get(key);
  if (cached && cached.expires > Date.now()) {
    res.set({'Cache-Control': 'public, max-age=15', Age: String(Math.floor((Date.now() - cached.expires + 15000) / 1000))}).json(cached.body); return;
  }
  if (cached) {retainedBytes -= cached.bytes; publicCatalog.delete(key);}
  const send = res.json.bind(res);
  res.json = body => {
    if (res.statusCode === 200) {
      const bytes = Buffer.byteLength(JSON.stringify(body));
      if (bytes <= 1024 * 1024) {
        const previous = publicCatalog.get(key);
        if (previous) {retainedBytes -= previous.bytes; publicCatalog.delete(key);}
        while (publicCatalog.size && (publicCatalog.size >= 64 || retainedBytes + bytes > 2 * 1024 * 1024)) {
          const oldest = publicCatalog.keys().next().value!;
          retainedBytes -= publicCatalog.get(oldest)!.bytes; publicCatalog.delete(oldest);
        }
        publicCatalog.set(key, {body, bytes, expires: Date.now() + 15000}); retainedBytes += bytes;
      }
    }
    return send(body);
  };
  next();
};

/**
 * @route GET /api/v1/categories
 * @desc Get active categories
 * @access Public
 */
router.get('/', catalogCache, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const categories = await Category.find({ status: CategoryStatus.ACTIVE })
      .sort({ sortOrder: 1, name: 1 })
      .select('name slug description icon sortOrder wordCount parentId status createdAt updatedAt')
      .lean();
    const images = await topicImages(categories.map(topic => topic._id));
    for (const topic of categories) {
      if (topic.parentId && !images.get(String(topic.parentId)) && images.get(String(topic._id))) images.set(String(topic.parentId), images.get(String(topic._id))!);
    }
    
    res.setHeader('Cache-Control', 'public, max-age=15');
    res.status(200).json({
      success: true,
      data: categories.map(topic => ({...topic,imageUrl:images.get(String(topic._id)) || ''})),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route GET /api/v1/categories/:slug
 * @desc Get category by slug
 * @access Public
 */
router.get('/:slug', catalogCache, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = await Category.findOne({
      slug: req.params.slug,
      status: CategoryStatus.ACTIVE,
    }).exec();
    
    if (!category) {
      res.status(404).json({
        success: false,
        error: {
          code: 'CATEGORY_NOT_FOUND',
          message: 'Không tìm thấy danh mục.',
        },
      });
      return;
    }
    
    let imageUrl = (await topicImages([category._id])).get(String(category._id)) || '';
    if (!imageUrl) {
      const children = await Category.find({parentId:category._id,status:CategoryStatus.ACTIVE}).sort({sortOrder:1,_id:1}).select('_id').lean();
      const images = await topicImages(children.map(child => child._id));
      imageUrl = children.map(child => images.get(String(child._id))).find(Boolean) || '';
    }
    res.setHeader('Cache-Control', 'public, max-age=15');
    res.status(200).json({
      success: true,
      data: {...category.toObject(),imageUrl},
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/v1/categories
 * @desc Create category (ADMIN only)
 * @access Private (ADMIN)
 */
router.post('/', requireAuth, requirePermission('categories:write'), validate(adminCreateCategorySchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const category = await writeCategory(req.body);
    publicCatalog.clear(); retainedBytes = 0;
    
    res.status(201).json({
      success: true,
      data: category,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
