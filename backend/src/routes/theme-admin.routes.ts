import {Router} from 'express';
import {z} from 'zod';
import {requireAuth, requireManagement, requirePermission} from '../common/middlewares/auth.middleware';
import {validate} from '../common/middlewares/validate.middleware';
import {InterfaceTheme} from '../models/Theme.model';
import {getAppearance, themeDto} from '../services/appearance.service';
import {createTheme, updateTheme, deleteTheme, reorderThemes, updateAppearance} from '../services/theme-management.service';
import {appearancePatchBody, themeCreateBody, themeParams, themePatchBody, themeReorderBody} from '../validation/theme.validation';

const router = Router();
router.use(['/themes', '/appearance'], requireAuth, requireManagement);
router.get('/themes', requirePermission('themes:read'), async (_req, res, next) => {
  try {res.json({success: true, data: (await InterfaceTheme.find({deletedAt: null}).sort({order: 1, key: 1}).lean()).map(themeDto)});}
  catch (error) {next(error);}
});
router.post('/themes', requirePermission('themes:write'), validate(z.object({body: themeCreateBody})), async (req, res, next) => {
  try {res.status(201).json({success: true, data: await createTheme(req)});} catch (error) {next(error);}
});
router.post('/themes/reorder', requirePermission('themes:write'), validate(z.object({body: themeReorderBody})), async (req, res, next) => {
  try {res.json({success: true, data: await reorderThemes(req)});} catch (error) {next(error);}
});
router.patch('/themes/:key', requirePermission('themes:write'), validate(z.object({params: themeParams, body: themePatchBody})), async (req, res, next) => {
  try {res.json({success: true, data: await updateTheme(req)});} catch (error) {next(error);}
});
router.delete('/themes/:key', requirePermission('themes:write'), validate(z.object({params: themeParams})), async (req, res, next) => {
  try {res.json({success: true, data: await deleteTheme(req)});} catch (error) {next(error);}
});
router.get('/appearance', requirePermission('themes:read'), async (_req, res, next) => {
  try {res.json({success: true, data: await getAppearance()});} catch (error) {next(error);}
});
router.patch('/appearance', requirePermission('themes:write'), validate(z.object({body: appearancePatchBody})), async (req, res, next) => {
  try {res.json({success: true, data: await updateAppearance(req)});} catch (error) {next(error);}
});
export default router;
