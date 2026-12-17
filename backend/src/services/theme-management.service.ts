import {Request} from 'express';
import {ClientSession} from 'mongoose';
import {z} from 'zod';
import {InterfaceTheme} from '../models/Theme.model';
import {SiteAppearance} from '../models/SiteAppearance.model';
import {User} from '../models/User.model';
import {AuditAction, AuditLog} from '../models/AuditLog.model';
import {AppError} from '../common/errors/AppError';
import {authorizationFor} from './authorization.service';
import {userTransaction} from './user-data.service';
import {publishAppearance} from './realtime.service';
import {appearancePatchBody, MAX_THEMES, themeCreateBody, themePatchBody, validSeason} from '../validation/theme.validation';
import {APPEARANCE_BUDGET_BYTES, getAppearance, resolveAppearance, themeDto} from './appearance.service';

const notFound = () => new AppError('Không tìm thấy giao diện.', 404, 'THEME_NOT_FOUND');
const conflict = (message: string) => new AppError(message, 409, 'THEME_CONFLICT');

async function write<T>(req: Request, action: AuditAction, operation: (session: ClientSession) => Promise<T>) {
  const body = req.body ?? {};
  const result = await userTransaction(req.user!.id, async session => {
    const actor = await User.findById(req.user!.id).session(session);
    if (!actor || actor.isGuest || !(await authorizationFor(actor)).permissions.includes('themes:write')) {
      throw new AppError('Bạn không có quyền sửa giao diện.', 403, 'AUTH_FORBIDDEN');
    }
    // All catalog writes share the singleton lock, including reference checks and reorder.
    await SiteAppearance.updateOne({_id: 'site'}, {$inc: {version: 1}}, {session, upsert: true});
    const before = await getAppearance(new Date(), session);
    const data = await operation(session);
    const appearance = await getAppearance(new Date(), session);
    // Month rollover can lengthen the season and resolved key without another write.
    const bytes = (catalog: typeof appearance, month: number) => Buffer.byteLength(JSON.stringify({success: true,
      data: resolveAppearance(catalog.themes, catalog, new Date(Date.UTC(2000, month - 1, 1)))}));
    // Reorder remains available for recovery even if seasonal precedence changes.
    if (action !== AuditAction.THEME_REORDER && [3, 6, 9, 12].some(month => {
      const size = bytes(appearance, month);
      return size >= APPEARANCE_BUDGET_BYTES && size > bytes(before, month);
    })) {
      throw new AppError('Danh mục giao diện đang bật vượt quá 24 KB. Hãy tắt bớt giao diện hoặc rút gọn nội dung.', 409, 'APPEARANCE_TOO_LARGE');
    }
    await AuditLog.create([{userId: actor._id, actorRole: req.user!.role, action, resourceType: action === AuditAction.APPEARANCE_UPDATE ? 'SiteAppearance' : 'Theme',
      details: {key: req.params.key ?? body.key, keys: body.keys, changes: Object.keys(body)},
      ipAddress: req.ip, userAgent: req.get('user-agent'), success: true}], {session});
    return data;
  });
  publishAppearance();
  return result;
}

export async function createTheme(req: Request) {
  return write(req, AuditAction.THEME_CREATE, async session => {
    const body = req.body as z.infer<typeof themeCreateBody>;
    if (await InterfaceTheme.exists({key: body.key}).session(session)) throw conflict('Mã giao diện đã được sử dụng.');
    if (await InterfaceTheme.countDocuments({deletedAt: null}).session(session) >= MAX_THEMES) {
      throw new AppError(`Danh mục có tối đa ${MAX_THEMES} giao diện, kể cả giao diện đang tắt. Hãy xóa bớt trước khi tạo mới.`, 409, 'THEME_LIMIT_REACHED');
    }
    const [theme] = await InterfaceTheme.create([{...body, updatedBy: req.user!.id}], {session});
    return themeDto(theme.toObject());
  });
}
export async function updateTheme(req: Request) {
  return write(req, AuditAction.THEME_UPDATE, async session => {
    const theme = await InterfaceTheme.findOne({key: req.params.key, deletedAt: null}).session(session);
    if (!theme) throw notFound();
    const body = req.body as z.infer<typeof themePatchBody>;
    if (theme.key === 'default' && (body.enabled === false || body.kind === 'SEASONAL')) throw conflict('Không thể tắt hoặc chuyển giao diện mặc định thành theo mùa.');
    theme.set(body);
    if (!validSeason(theme)) throw new AppError('Loại giao diện và mùa không khớp.', 400, 'THEME_INVALID_SEASON');
    const appearance = await SiteAppearance.findById('site').session(session);
    if (appearance?.defaultThemeKey === theme.key && (!theme.enabled || theme.kind !== 'STANDARD')) throw conflict('Hãy đổi giao diện mặc định của website trước.');
    theme.updatedBy = req.user!.id;
    await theme.save({session});
    return themeDto(theme.toObject());
  });
}
export async function deleteTheme(req: Request) {
  return write(req, AuditAction.THEME_DELETE, async session => {
    if (req.params.key === 'default') throw conflict('Không thể xóa giao diện mặc định.');
    const appearance = await SiteAppearance.findById('site').session(session);
    if (appearance?.defaultThemeKey === req.params.key) throw conflict('Hãy đổi giao diện mặc định của website trước.');
    const theme = await InterfaceTheme.findOneAndUpdate({key: req.params.key, deletedAt: null},
      {$set: {deletedAt: new Date(), enabled: false, updatedBy: req.user!.id}}, {session, returnDocument: 'after'});
    if (!theme) throw notFound();
    return {key: theme.key, deleted: true};
  });
}
export async function reorderThemes(req: Request) {
  return write(req, AuditAction.THEME_REORDER, async session => {
    const keys = req.body.keys as string[];
    const themes = await InterfaceTheme.find({deletedAt: null}).select('key').session(session);
    if (keys.length !== themes.length || themes.some(theme => !keys.includes(theme.key))) {
      throw conflict('Danh sách sắp xếp phải chứa toàn bộ giao diện chưa xóa.');
    }
    await InterfaceTheme.bulkWrite(keys.map((key, order) => ({updateOne: {filter: {key, deletedAt: null},
      update: {$set: {order, updatedBy: req.user!.id}}}})), {session});
    return {keys};
  });
}
export async function updateAppearance(req: Request) {
  return write(req, AuditAction.APPEARANCE_UPDATE, async session => {
    const body = req.body as z.infer<typeof appearancePatchBody>;
    for (const [field, kind] of [['defaultThemeKey', 'STANDARD'], ['activeSeasonalThemeKey', 'SEASONAL']] as const) {
      if (body[field] && !await InterfaceTheme.exists({key: body[field], kind, enabled: true, deletedAt: null}).session(session)) {
        throw new AppError('Giao diện phải đang bật và đúng loại.', 400, 'THEME_INVALID_REFERENCE');
      }
    }
    const settings = await SiteAppearance.findOneAndUpdate({_id: 'site'}, {$set: {...body, updatedBy: req.user!.id}},
      {session, returnDocument: 'after', runValidators: true});
    return {seasonalEnabled: settings!.seasonalEnabled, activeSeasonalThemeKey: settings!.activeSeasonalThemeKey, defaultThemeKey: settings!.defaultThemeKey};
  });
}
