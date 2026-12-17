import {isDeepStrictEqual} from 'node:util';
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

// Frozen pre-tint palettes are upgrade fingerprints; never derive them from current seeds.
export const previousSeedPalettes: Readonly<Record<string, {light: Record<string, string>; dark: Record<string, string>}>> = Object.freeze({
  'default': {
    light: {primary: '#1d4ed8', primaryContrast: '#ffffff', accent: '#0f766e', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#93b4ff', primaryContrast: '#0b1228', accent: '#5eead4', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'sen-hong': {
    light: {primary: '#9d174d', primaryContrast: '#ffffff', accent: '#166534', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#f9a8d4', primaryContrast: '#0b1228', accent: '#86efac', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'den-long': {
    light: {primary: '#991b1b', primaryContrast: '#ffffff', accent: '#92400e', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#fca5a5', primaryContrast: '#0b1228', accent: '#fcd34d', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'ruong-bac-thang': {
    light: {primary: '#166534', primaryContrast: '#ffffff', accent: '#854d0e', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#86efac', primaryContrast: '#0b1228', accent: '#fde047', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'bien-xanh': {
    light: {primary: '#155e75', primaryContrast: '#ffffff', accent: '#1e40af', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#67e8f9', primaryContrast: '#0b1228', accent: '#93c5fd', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'xuan': {
    light: {primary: '#166534', primaryContrast: '#ffffff', accent: '#9d174d', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#86efac', primaryContrast: '#0b1228', accent: '#f9a8d4', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'ha': {
    light: {primary: '#075985', primaryContrast: '#ffffff', accent: '#9a3412', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#7dd3fc', primaryContrast: '#0b1228', accent: '#fdba74', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'thu': {
    light: {primary: '#9a3412', primaryContrast: '#ffffff', accent: '#854d0e', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#fdba74', primaryContrast: '#0b1228', accent: '#fde047', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
  'dong': {
    light: {primary: '#3730a3', primaryContrast: '#ffffff', accent: '#155e75', surface: '#ffffff', surfaceAlt: '#f1f5f9', background: '#f8fafc', text: '#020617', mutedText: '#334155', border: '#64748b'},
    dark: {primary: '#c7d2fe', primaryContrast: '#0b1228', accent: '#67e8f9', surface: '#0a0f29', surfaceAlt: '#10173a', background: '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: '#94a3b8'},
  },
});

for (const palette of Object.values(previousSeedPalettes)) {
  Object.freeze(palette.light);
  Object.freeze(palette.dark);
  Object.freeze(palette);
}

const additions = [
  ['trang-ram', 'Trăng rằm', 'Đêm hội dưới ánh trăng', '#4338ca', '#a5b4fc', '#a16207', '#fde68a', null],
  ['ca-phe', 'Cà phê sáng', 'Chút đậm đà buổi sớm', '#7c2d12', '#fdba74', '#57534e', '#d6d3d1', null],
  ['rung-tre', 'Rừng tre', 'Xanh mát bóng tre làng', '#146c34', '#86efac', '#0f766e', '#5eead4', null],
  ['bang-lang', 'Bằng lăng tím', 'Tím biếc mùa hè sân trường', '#6d28d9', '#c4b5fd', '#be185d', '#f9a8d4', null],
  ['dieu-giay', 'Diều giấy', 'Bay cao trên đồng gió', '#0369a1', '#7dd3fc', '#c2410c', '#fdba74', null],
  ['vinh-da', 'Vịnh đá xanh', 'Núi đá giữa làn nước ngọc', '#046c4e', '#6ee7b7', '#334155', '#cbd5e1', null],
  ['dem-sao', 'Đêm sao', 'Lấp lánh bầu trời quê', '#1e3a8a', '#93c5fd', '#a16207', '#fde047', null],
  ['hoa-mai', 'Hoa mai', 'Sắc vàng đón Tết', '#8f5305', '#fde047', '#b91c1c', '#fca5a5', null],
] as const;

// background, surface, surfaceAlt, border in light and dark respectively.
const neutrals: Record<string, readonly [string, string, string, string, string, string, string, string]> = {
  'sen-hong': ['#fdf2f8', '#fff9fc', '#fce7f3', '#9d5276', '#12060d', '#1f0b17', '#2a1020', '#d49ab8'],
  'den-long': ['#fef2f2', '#fffafa', '#fee2e2', '#a45151', '#180707', '#280e0e', '#381515', '#d99b9b'],
  'ruong-bac-thang': ['#f7fee7', '#fcfff5', '#ecfccb', '#637b38', '#0d1405', '#18230c', '#223113', '#b0c787'],
  'bien-xanh': ['#ecfeff', '#f7ffff', '#cffafe', '#447e86', '#041519', '#08252c', '#10333c', '#83c7d1'],
  xuan: ['#f0fdf4', '#f8fffa', '#dcfce7', '#467c58', '#06150b', '#0d2415', '#15321f', '#8ac9a0'],
  ha: ['#f0f9ff', '#f8fcff', '#e0f2fe', '#4b7895', '#06121b', '#0c202f', '#132e41', '#90bddb'],
  thu: ['#fff7ed', '#fffcf8', '#ffedd5', '#98673f', '#190d04', '#2b1809', '#3b2310', '#d4ab87'],
  dong: ['#eef2ff', '#fafbff', '#e0e7ff', '#6d71a5', '#0b0c1d', '#151730', '#202241', '#a9addb'],
  'trang-ram': ['#eef2ff', '#f8faff', '#e0e7ff', '#63699e', '#090c20', '#111735', '#1a2247', '#a0ace0'],
  'ca-phe': ['#faf5f0', '#fffcf9', '#f0e5da', '#88705a', '#170e09', '#271a12', '#35251a', '#c9ac93'],
  'rung-tre': ['#f0fdf4', '#f8fffb', '#dcfce7', '#497953', '#06170c', '#0c2815', '#15381f', '#8cc99a'],
  'bang-lang': ['#faf5ff', '#fdfaff', '#f3e8ff', '#8564a0', '#130922', '#211035', '#2e1947', '#c4a0df'],
  'dieu-giay': ['#f0f9ff', '#f9fdff', '#e0f2fe', '#4a7795', '#051522', '#0a2438', '#12334a', '#8fc4e1'],
  'vinh-da': ['#ecfdf5', '#f7fffb', '#d1fae5', '#457e67', '#04170f', '#09281d', '#11392a', '#87cbb0'],
  'dem-sao': ['#eff6ff', '#f9fbff', '#dbeafe', '#58769c', '#050d20', '#0b1934', '#132647', '#95b4e0'],
  'hoa-mai': ['#fefce8', '#fffef7', '#fef9c3', '#8b762d', '#191403', '#2a2207', '#3b300d', '#d4c16e'],
};

export const initialThemes = [...originals, ...additions].map(([key, name, tagline, primary, darkPrimary, accent, darkAccent, season], order) => {
  const tint = neutrals[key];
  return themeCreateBody.parse({
    key, name, tagline, order, kind: season ? 'SEASONAL' : 'STANDARD', season, artworkKey: key, motif: key === 'default' ? 'none' : key,
    palette: {
      light: {primary, primaryContrast: '#ffffff', accent, surface: tint?.[1] ?? '#ffffff', surfaceAlt: tint?.[2] ?? '#f1f5f9', background: tint?.[0] ?? '#f8fafc', text: '#020617', mutedText: '#334155', border: tint?.[3] ?? '#64748b'},
      dark: {primary: darkPrimary, primaryContrast: '#0b1228', accent: darkAccent, surface: tint?.[5] ?? '#0a0f29', surfaceAlt: tint?.[6] ?? '#10173a', background: tint?.[4] ?? '#02040e', text: '#ffffff', mutedText: '#e2e8f0', border: tint?.[7] ?? '#94a3b8'},
    },
  });
});

/** Insert missing rows and upgrade untouched legacy palettes without changing admin metadata. */
export async function initializeThemes() {
  const timestamps = {createdAt: new Date(), updatedAt: new Date()};
  await InterfaceTheme.createCollection();
  await SiteAppearance.createCollection();
  await InterfaceTheme.createIndexes();
  for (const theme of initialThemes) {
    try {await InterfaceTheme.updateOne({key: theme.key}, {$setOnInsert: {...theme, ...timestamps}}, {upsert: true, timestamps: false});}
    catch (error) {if ((error as {code?: number}).code !== 11000) throw error;}
    const previous = previousSeedPalettes[theme.key];
    if (!previous || theme.key === 'default') continue;
    const stored = await InterfaceTheme.findOne({key: theme.key, enabled: true, deletedAt: null, updatedBy: null}).lean();
    if (stored && isDeepStrictEqual(stored.palette, previous)) {
      // Compare-and-set also protects edits/disablement/deletion racing startup.
      await InterfaceTheme.updateOne({_id: stored._id, updatedAt: stored.updatedAt,
        enabled: true, deletedAt: null, updatedBy: null}, {$set: {palette: theme.palette}}, {timestamps: false});
    }
  }
  try {await SiteAppearance.updateOne({_id: 'site'}, {$setOnInsert: {seasonalEnabled: true, defaultThemeKey: 'default', activeSeasonalThemeKey: null, ...timestamps}}, {upsert: true, timestamps: false});}
  catch (error) {if ((error as {code?: number}).code !== 11000) throw error;}
}
