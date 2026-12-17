import {z} from 'zod';
import {ClientSession} from 'mongoose';
import {InterfaceTheme} from '../models/Theme.model';
import {SiteAppearance} from '../models/SiteAppearance.model';
import {IUserSettings} from '../models/UserSettings.model';
import {themeCreateBody} from '../validation/theme.validation';

export const APPEARANCE_BUDGET_BYTES = 24 * 1024;

export type ThemeDto = z.infer<typeof themeCreateBody>;
export function themeDto(theme: Record<string, unknown>): ThemeDto {
  const {key, name, tagline, order, enabled, kind, season, palette, artworkKey, motif} = theme;
  return themeCreateBody.parse({key, name, tagline, order, enabled, kind, season, palette, artworkKey, motif});
}
export function currentSeason(now = new Date()) {
  const month = Number(new Intl.DateTimeFormat('en', {timeZone: 'Asia/Ho_Chi_Minh', month: 'numeric'}).format(now));
  return month >= 3 && month <= 5 ? 'SPRING' : month >= 6 && month <= 8 ? 'SUMMER' : month >= 9 && month <= 11 ? 'AUTUMN' : 'WINTER';
}
export function resolveAppearance<T extends Pick<ThemeDto, 'key' | 'enabled' | 'kind' | 'season'>>(themes: T[], settings: {seasonalEnabled: boolean; activeSeasonalThemeKey: string | null; defaultThemeKey: string}, now = new Date()) {
  const enabled = themes.filter(theme => theme.enabled);
  const defaultThemeKey = enabled.find(theme => theme.key === settings.defaultThemeKey && theme.kind === 'STANDARD')?.key ?? 'default';
  const season = currentSeason(now);
  const seasonal = settings.seasonalEnabled ? enabled.find(theme => theme.kind === 'SEASONAL' &&
    (settings.activeSeasonalThemeKey ? theme.key === settings.activeSeasonalThemeKey : theme.season === season)) : undefined;
  return {...settings, defaultThemeKey, season, resolvedSeasonalThemeKey: seasonal?.key ?? defaultThemeKey, themes: enabled};
}
export function resolveThemeKey(requested: string, appearance: ReturnType<typeof resolveAppearance>) {
  if (requested === 'default') return appearance.defaultThemeKey;
  return appearance.themes.find(theme => theme.key === requested)?.key ?? appearance.resolvedSeasonalThemeKey;
}
export async function getAppearance(now = new Date(), session: ClientSession | null = null) {
  const themes = await InterfaceTheme.find({deletedAt: null, enabled: true}).sort({order: 1, key: 1}).session(session).lean();
  const saved = await SiteAppearance.findById('site').session(session).lean();
  const compactPalette = (tokens: ThemeDto['palette']['light']) => ({
    p: tokens.primary, pc: tokens.primaryContrast, a: tokens.accent, s: tokens.surface, sa: tokens.surfaceAlt,
    bg: tokens.background, t: tokens.text, mt: tokens.mutedText, b: tokens.border,
  });
  return resolveAppearance(themes.map(theme => {
    const dto = themeDto(theme);
    return {...dto, palette: {light: compactPalette(dto.palette.light), dark: compactPalette(dto.palette.dark)}};
  }), {
    seasonalEnabled: saved?.seasonalEnabled ?? true, activeSeasonalThemeKey: saved?.activeSeasonalThemeKey ?? null,
    defaultThemeKey: saved?.defaultThemeKey ?? 'default',
  }, now);
}
export async function settingsDto(settings: IUserSettings | null) {
  if (!settings) return null;
  return {...settings.toObject(), themeMode: settings.theme, themeKey: settings.themeKey ?? 'seasonal',
    backgroundMotion: settings.backgroundMotion ?? true,
    resolvedThemeKey: resolveThemeKey(settings.themeKey ?? 'seasonal', await getAppearance())};
}
