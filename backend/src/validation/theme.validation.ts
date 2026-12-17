import {z} from 'zod';

export const artworkKeys = ['default', 'sen-hong', 'den-long', 'ruong-bac-thang', 'bien-xanh', 'xuan', 'ha', 'thu', 'dong',
  'trang-ram', 'ca-phe', 'rung-tre', 'bang-lang', 'dieu-giay', 'vinh-da', 'dem-sao', 'hoa-mai'] as const;
export const seasons = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'] as const;
// The former 40-row catalog can contain 31 custom rows before the eight new seeds arrive.
export const MAX_THEMES = 48;
export const themeKey = z.string().min(2).max(40).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).refine(key => key !== 'seasonal', 'seasonal is reserved');
const color = z.string().regex(/^#[\da-fA-F]{6}$/);

export function contrastRatio(first: string, second: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(offset => {
      const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export const colorTokens = z.object({
  primary: color, primaryContrast: color, accent: color, surface: color, surfaceAlt: color,
  background: color, text: color, mutedText: color, border: color,
}).strict().superRefine((tokens, ctx) => {
  const pairs = [['primary', 'primaryContrast'], ...(['background', 'surface', 'surfaceAlt'] as const)
    .flatMap(background => [['text', background], ['mutedText', background]])] as [keyof typeof tokens, keyof typeof tokens][];
  for (const [foreground, background] of pairs) {
    if (contrastRatio(tokens[foreground], tokens[background]) < 4.5) {
      ctx.addIssue({code: 'custom', path: [foreground], message: `${foreground}/${background} contrast must be at least 4.5:1`});
    }
  }
  for (const background of ['background', 'surface', 'surfaceAlt'] as const) {
    for (const foreground of ['primary', 'border'] as const) {
      if (contrastRatio(tokens[foreground], tokens[background]) < 3) {
        ctx.addIssue({code: 'custom', path: [foreground], message: `${foreground}/${background} control contrast must be at least 3:1`});
      }
    }
  }
});
export const paletteSchema = z.object({light: colorTokens, dark: colorTokens}).strict();
const fields = z.object({
  name: z.string().trim().min(1).max(60), tagline: z.string().trim().max(100),
  order: z.number().int().min(0).max(100000), enabled: z.boolean(),
  kind: z.enum(['STANDARD', 'SEASONAL']), season: z.enum(seasons).nullable(),
  palette: paletteSchema, artworkKey: z.enum(artworkKeys), motif: z.enum(['none', ...artworkKeys]),
}).strict();
export const validSeason = (value: {kind: string; season?: string | null}) => value.kind === 'SEASONAL' ? !!value.season : !value.season;
export const themeCreateBody = fields.extend({key: themeKey,
  tagline: fields.shape.tagline.default(''), order: fields.shape.order.default(0), enabled: fields.shape.enabled.default(true),
  kind: fields.shape.kind.default('STANDARD'), season: fields.shape.season.default(null), motif: fields.shape.motif.default('none'),
}).refine(validSeason, 'Only seasonal themes must have a season');
export const themePatchBody = fields.partial().refine(value => Object.keys(value).length > 0, 'No changes provided');
export const themeParams = z.object({key: themeKey}).strict();
export const themeReorderBody = z.object({keys: z.array(themeKey).min(1).max(MAX_THEMES)
  .refine(keys => new Set(keys).size === keys.length, 'Duplicate keys')}).strict();
export const appearancePatchBody = z.object({
  seasonalEnabled: z.boolean().optional(), activeSeasonalThemeKey: themeKey.nullable().optional(),
  defaultThemeKey: themeKey.optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'No changes provided');
