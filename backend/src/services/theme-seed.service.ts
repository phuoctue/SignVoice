import {InterfaceTheme} from '../models/Theme.model';
import {SiteAppearance} from '../models/SiteAppearance.model';
import {themeCreateBody} from '../validation/theme.validation';

const originals = [
  ['default', 'Mặc định', 'Sắc màu quen thuộc của SignVoice', '#1d4ed8', '#93b4ff', '#0f766e', '#5eead4', null],
  ['sen-hong', 'Sen hồng', 'Bình yên bên hồ sen', '#9d174d', '#f9a8d4', '#166534', '#86efac', null],
  ['den-long', 'Đèn lồng phố cổ', 'Ánh đèn ấm giữa phố xưa', '#991b1b', '#fca5a5', '#92400e', '#fcd34d', null],
  ['ruong-bac-thang', 'Ruộng bậc thang', 'Sắc lúa trên triền núi', '#166534', '#86efac', '#854d0e', '#fde047', null],
  ['bien-xanh', 'Biển xanh', 'Làn sóng mang lời chào', '#155e75', '#67e8f9', '#1e40af', '#93c5fd', null],
  ['xuan', 'Xuân', 'Chồi non đón ngày mới', '#166534', '#86efac', '#9d174d', '#f9a8d4', 'SPRING'],
  ['ha', 'Hạ', 'Nắng trải trên mặt nước', '#075985', '#7dd3fc', '#9a3412', '#fdba74', 'SUMMER'],
  ['thu', 'Thu', 'Dịu dàng mùa lá chuyển', '#9a3412', '#fdba74', '#854d0e', '#fde047', 'AUTUMN'],
  ['dong', 'Đông', 'Ấm áp trong ngày se lạnh', '#3730a3', '#c7d2fe', '#155e75', '#67e8f9', 'WINTER'],
] as const;

export const initialThemes = originals.map(([key, name, tagline, primary, darkPrimary, accent, darkAccent, season], order) => themeCreateBody.parse({
  key, name, tagline, order, kind: season ? 'SEASONAL' : 'STANDARD', season, artworkKey: key, motif: key === 'default' ? 'none' : key,
  palette: {
    light: {primary, primaryContrast: '#ffffff', accent, surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: darkPrimary, primaryContrast: '#0b1228', accent: darkAccent, surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
}));

/** Insert missing rows only: startup must preserve edits, disablement and tombstones. */
export async function initializeThemes() {
  const timestamps = {createdAt: new Date(), updatedAt: new Date()};
  await InterfaceTheme.createCollection();
  await SiteAppearance.createCollection();
  await InterfaceTheme.createIndexes();
  for (const theme of initialThemes) {
    try {await InterfaceTheme.updateOne({key: theme.key}, {$setOnInsert: {...theme, ...timestamps}}, {upsert: true, timestamps: false});}
    catch (error) {if ((error as {code?: number}).code !== 11000) throw error;}
  }
  try {await SiteAppearance.updateOne({_id: 'site'}, {$setOnInsert: {seasonalEnabled: true, defaultThemeKey: 'default', activeSeasonalThemeKey: null, ...timestamps}}, {upsert: true, timestamps: false});}
  catch (error) {if ((error as {code?: number}).code !== 11000) throw error;}
}
