import { z } from 'zod';
import {themeKey} from './theme.validation';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
export const httpUrl = z.string().url().refine(value => /^https?:\/\//i.test(value), 'Only HTTP/HTTPS URLs are allowed');
const integer = (fallback: number, max: number, min = 0) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max)).prefault(String(fallback));
export const offsetQuery = z.object({ limit: integer(20, 100, 1), skip: integer(0, 100000) }).strict();
export const idParams = z.object({ id: objectId });
export const profileBody = z.object({
  displayName: z.string().trim().min(2).max(50).optional(),
  avatarUrl: z.union([httpUrl, z.literal(''), z.string().regex(/^\/user-media\/avatars\/[a-f\d]{24}\/[a-f\d]{64}\.(jpg|png|webp)$/)]).optional(),
  avatarImage: z.string().max(700000).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  currentPassword: z.string().min(1).max(128).optional(),
}).strict().refine(value => Object.keys(value).some(key => key !== 'currentPassword'), 'No changes provided')
  .refine(value => value.avatarUrl === undefined || value.avatarImage === undefined, 'Choose one avatar source');
export const settingsBody = z.object({
  theme: z.enum(['LIGHT', 'DARK', 'SYSTEM']).optional(),
  themeMode: z.enum(['LIGHT', 'DARK', 'SYSTEM']).optional(),
  themeKey: z.union([z.literal('seasonal'), themeKey]).optional(),
  backgroundMotion: z.boolean().optional(),
  language: z.enum(['vi', 'en']).optional(),
  fontSize: z.number().min(12).max(24).optional(),
  highContrast: z.boolean().optional(),
  speechSpeed: z.number().min(0.5).max(2).optional(),
  speechPitch: z.number().min(0.5).max(2).optional(),
  autoSpeak: z.boolean().optional(),
  avatarPicture: z.union([z.literal(''),z.string().regex(/^avatar-(0[1-9]|1[0-9]|2[0-4])$/)]).optional(),
  avatarColor: z.number().int().min(0).max(3).optional(),
  notificationsEnabled: z.boolean().optional(),
  studyReminder: z.object({
    enabled: z.boolean(), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59),
    weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7).refine(days => new Set(days).size === days.length),
    timezone: z.string().max(100).refine(value => {try {new Intl.DateTimeFormat('en', {timeZone: value}); return true;} catch {return false;}}),
  }).strict().optional(),
  notificationPreferences: z.object({newWords: z.boolean(), favorites: z.boolean(), updates: z.boolean()}).partial().strict().optional(),
  shareUsageData: z.boolean().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'No changes provided')
  .refine(value => value.theme === undefined || value.themeMode === undefined || value.theme === value.themeMode, 'theme and themeMode must match');
export const deleteAccountBody = z.object({ currentPassword: z.string().max(128).optional(), confirm: z.literal(true) }).strict();
export const conversationBody = z.object({
  content: z.string().trim().min(1).max(10000),
  signLanguage: z.enum(['vsl', 'asl']).optional(),
  voiceLanguage: z.enum(['vi', 'en']).optional(),
  direction: z.enum(['TEXT', 'SIGN_TO_SPEECH', 'SPEECH_TO_TEXT']).default('TEXT'),
  favorite: z.boolean().default(false),
}).strict();
export const conversationPatch = conversationBody.partial().extend({
  direction: conversationBody.shape.direction.removeDefault().optional(),
  favorite: conversationBody.shape.favorite.removeDefault().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'No changes provided');
export const conversationQuery = z.object({
  page: integer(1, 100000, 1), limit: integer(20, 100, 1),
  search: z.string().trim().max(200).optional(),
  direction: z.enum(['TEXT', 'SIGN_TO_SPEECH', 'SPEECH_TO_TEXT']).optional(),
  favorite: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
}).strict();
export const literalSearch = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
