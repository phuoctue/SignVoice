import { Router, Request, Response, NextFunction } from 'express';
import {topicImages} from '../services/learning.service';
import { Category } from '../models/Category.model';
import { requireAuth, requirePermission } from '../common/middlewares/auth.middleware';

const router = Router();

/**
 * @route GET /api/v1/categories
 * @desc Get active categories
 * @access Public
 */
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const categories = await Category.find({ status: 'ACTIVE' })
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
router.get('/:slug', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const category = await Category.findOne({
      slug: req.params.slug,
      status: 'ACTIVE',
    }).exec();
    
    if (!category) {
      res.status(404).json({
        success: false,
        error: {
          code: 'CATEGORY_NOT_FOUND',
          message: 'Category not found',
        },
      });
      return;
    }
    
    let imageUrl = (await topicImages([category._id])).get(String(category._id)) || '';
    if (!imageUrl) {
      const children = await Category.find({parentId:category._id,status:'ACTIVE'}).sort({sortOrder:1,_id:1}).select('_id').lean();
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
router.post('/', requireAuth, requirePermission('categories:write'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const category = await Category.create(req.body);
    
    res.status(201).json({
      success: true,
      data: category,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
