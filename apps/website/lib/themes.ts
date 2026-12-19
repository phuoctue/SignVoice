import { BUILTIN_THEME_COPY } from "../messages/themes-catalog.ts";
import { browserRequest } from "./auth-api.ts";
import { record } from "./auth-session.ts";
import { THEME_CHANGE_EVENT, THEME_KEY } from "./display-prefs.ts";

export const APPEARANCE_THEME_KEY = "signvoice-appearance-theme";
export const BG_MOTION_KEY = "signvoice-bg-motion";
export const RESOLVED_THEME_CACHE_KEY = "signvoice-theme-resolved";
export const APPEARANCE_CHANGE_EVENT = "signvoice:appearance-change";

export const BUNDLED_ARTWORK_KEYS = [
  "default",
  "sen-hong",
  "den-long",
  "ruong-bac-thang",
  "bien-xanh",
  "xuan",
  "ha",
  "thu",
  "dong",
  "trang-ram",
  "ca-phe",
  "rung-tre",
  "bang-lang",
  "dieu-giay",
  "vinh-da",
  "dem-sao",
  "hoa-mai",
] as const;

export type BundledArtworkKey = (typeof BUNDLED_ARTWORK_KEYS)[number];
export type BundledMotifKey = "none" | BundledArtworkKey;

export const BUNDLED_MOTIF_KEYS: readonly BundledMotifKey[] = [
  "none",
  ...BUNDLED_ARTWORK_KEYS,
];

export type ThemeKind = "STANDARD" | "SEASONAL";
export type ThemeSeason = "SPRING" | "SUMMER" | "AUTUMN" | "WINTER";
export type ThemeMode = "LIGHT" | "DARK" | "SYSTEM";

export interface ThemeModePalette {
  primary: string;
  primaryContrast: string;
  accent: string;
  surface: string;
  surfaceAlt: string;
  background: string;
  text: string;
  mutedText: string;
  border: string;
}

export interface ThemePalette {
  light: ThemeModePalette;
  dark: ThemeModePalette;
}

export interface ThemeDto {
  key: string;
  name: string;
  tagline: string;
  order: number;
  enabled: boolean;
  kind: ThemeKind;
  season?: ThemeSeason;
  palette: ThemePalette;
  artworkKey: BundledArtworkKey;
  motif: BundledMotifKey;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SiteAppearanceDto {
  seasonalEnabled: boolean;
  activeSeasonalThemeKey: string | null;
  defaultThemeKey: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AppearancePayload {
  themes: ThemeDto[];
  appearance: SiteAppearanceDto;
  resolvedSeasonalThemeKey: string | null;
}

export interface UserThemePreferences {
  themeKey: string;
  themeMode: ThemeMode;
  backgroundMotion: boolean;
}

export interface ResolvedThemeResult {
  theme: ThemeDto;
  selectedKey: string;
  effectiveMode: "light" | "dark";
  themeMode: ThemeMode;
  backgroundMotion: boolean;
  effectiveMotion: boolean;
  isSeasonalSelection: boolean;
  seasonalTheme: ThemeDto | null;
}

export type ContrastPairId =
  | "textOnBackground"
  | "textOnSurface"
  | "textOnSurfaceAlt"
  | "mutedOnBackground"
  | "mutedOnSurface"
  | "mutedOnSurfaceAlt"
  | "primaryContrastOnPrimary"
  | "primaryOnSurface"
  | "primaryOnBackground"
  | "primaryOnSurfaceAlt"
  | "borderOnSurface"
  | "borderOnBackground"
  | "borderOnSurfaceAlt";

export interface ContrastCheckResult {
  pair: ContrastPairId;
  fg: string;
  bg: string;
  ratio: number;
  required: number;
  pass: boolean;
}

export interface PaletteContrastAudit {
  light: ContrastCheckResult[];
  dark: ContrastCheckResult[];
  allPass: boolean;
  failures: Array<{ mode: "light" | "dark"; check: ContrastCheckResult }>;
}

const ARTWORK_SET = new Set<string>(BUNDLED_ARTWORK_KEYS);
const MOTIF_SET = new Set<string>(BUNDLED_MOTIF_KEYS);
const SEASON_SET = new Set<ThemeSeason>(["SPRING", "SUMMER", "AUTUMN", "WINTER"]);
const MODE_SET = new Set<ThemeMode>(["LIGHT", "DARK", "SYSTEM"]);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const CREATE_SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export const BUILTIN_PALETTES: Record<BundledArtworkKey, ThemePalette> = {
  default: {
    light: {
      primary: "#1d4ed8",
      primaryContrast: "#ffffff",
      accent: "#0f766e",
      surface: "#ffffff",
      surfaceAlt: "#f1f5f9",
      background: "#f8fafc",
      text: "#020617",
      mutedText: "#334155",
      border: "#64748b",
    },
    dark: {
      primary: "#93b4ff",
      primaryContrast: "#0b1228",
      accent: "#5eead4",
      surface: "#0a0f29",
      surfaceAlt: "#10173a",
      background: "#02040e",
      text: "#ffffff",
      mutedText: "#e2e8f0",
      border: "#94a3b8",
    },
  },
  "sen-hong": {
    light: {
      primary: "#9d174d",
      primaryContrast: "#ffffff",
      accent: "#166534",
      surface: "#fff9fc",
      surfaceAlt: "#fce7f3",
      background: "#fdf2f8",
      text: "#260b17",
      mutedText: "#592b40",
      border: "#9d5276",
    },
    dark: {
      primary: "#f9a8d4",
      primaryContrast: "#240615",
      accent: "#86efac",
      surface: "#1f0b17",
      surfaceAlt: "#2a1020",
      background: "#12060d",
      text: "#fdf2f8",
      mutedText: "#ebc5d9",
      border: "#d49ab8",
    },
  },
  "den-long": {
    light: {
      primary: "#991b1b",
      primaryContrast: "#ffffff",
      accent: "#92400e",
      surface: "#fffafa",
      surfaceAlt: "#fee2e2",
      background: "#fef2f2",
      text: "#261009",
      mutedText: "#5c3122",
      border: "#a45151",
    },
    dark: {
      primary: "#fca5a5",
      primaryContrast: "#2b0806",
      accent: "#fcd34d",
      surface: "#280e0e",
      surfaceAlt: "#381515",
      background: "#180707",
      text: "#fff5ed",
      mutedText: "#ebd0c3",
      border: "#d99b9b",
    },
  },
  "ruong-bac-thang": {
    light: {
      primary: "#166534",
      primaryContrast: "#ffffff",
      accent: "#854d0e",
      surface: "#fcfff5",
      surfaceAlt: "#ecfccb",
      background: "#f7fee7",
      text: "#0c2214",
      mutedText: "#2c4f38",
      border: "#637b38",
    },
    dark: {
      primary: "#86efac",
      primaryContrast: "#052110",
      accent: "#fde047",
      surface: "#18230c",
      surfaceAlt: "#223113",
      background: "#0d1405",
      text: "#f0fdf4",
      mutedText: "#c6e6d0",
      border: "#b0c787",
    },
  },
  "bien-xanh": {
    light: {
      primary: "#155e75",
      primaryContrast: "#ffffff",
      accent: "#1e40af",
      surface: "#f7ffff",
      surfaceAlt: "#cffafe",
      background: "#ecfeff",
      text: "#072026",
      mutedText: "#284f58",
      border: "#447e86",
    },
    dark: {
      primary: "#67e8f9",
      primaryContrast: "#04232a",
      accent: "#93c5fd",
      surface: "#08252c",
      surfaceAlt: "#10333c",
      background: "#041519",
      text: "#ecfeff",
      mutedText: "#bde3eb",
      border: "#83c7d1",
    },
  },
  xuan: {
    light: {
      primary: "#166534",
      primaryContrast: "#ffffff",
      accent: "#9d174d",
      surface: "#f8fffa",
      surfaceAlt: "#dcfce7",
      background: "#f0fdf4",
      text: "#260b13",
      mutedText: "#5c2c3a",
      border: "#467c58",
    },
    dark: {
      primary: "#86efac",
      primaryContrast: "#290710",
      accent: "#f9a8d4",
      surface: "#0d2415",
      surfaceAlt: "#15321f",
      background: "#06150b",
      text: "#fff1f3",
      mutedText: "#ecc6cf",
      border: "#8ac9a0",
    },
  },
  ha: {
    light: {
      primary: "#075985",
      primaryContrast: "#ffffff",
      accent: "#9a3412",
      surface: "#f8fcff",
      surfaceAlt: "#e0f2fe",
      background: "#f0f9ff",
      text: "#261107",
      mutedText: "#5c3420",
      border: "#4b7895",
    },
    dark: {
      primary: "#7dd3fc",
      primaryContrast: "#290e04",
      accent: "#fdba74",
      surface: "#0c202f",
      surfaceAlt: "#132e41",
      background: "#06121b",
      text: "#fff7ed",
      mutedText: "#ebd0bd",
      border: "#90bddb",
    },
  },
  thu: {
    light: {
      primary: "#9a3412",
      primaryContrast: "#ffffff",
      accent: "#854d0e",
      surface: "#fffcf8",
      surfaceAlt: "#ffedd5",
      background: "#fff7ed",
      text: "#241407",
      mutedText: "#573b20",
      border: "#98673f",
    },
    dark: {
      primary: "#fdba74",
      primaryContrast: "#261403",
      accent: "#fde047",
      surface: "#2b1809",
      surfaceAlt: "#3b2310",
      background: "#190d04",
      text: "#fffbeb",
      mutedText: "#e8d6b7",
      border: "#d4ab87",
    },
  },
  dong: {
    light: {
      primary: "#3730a3",
      primaryContrast: "#ffffff",
      accent: "#155e75",
      surface: "#fafbff",
      surfaceAlt: "#e0e7ff",
      background: "#eef2ff",
      text: "#0c192e",
      mutedText: "#2e4566",
      border: "#6d71a5",
    },
    dark: {
      primary: "#c7d2fe",
      primaryContrast: "#081933",
      accent: "#67e8f9",
      surface: "#151730",
      surfaceAlt: "#202241",
      background: "#0b0c1d",
      text: "#eff6ff",
      mutedText: "#c5d9f2",
      border: "#a9addb",
    },
  },
  "trang-ram": {
    light: {
      primary: "#4338ca",
      primaryContrast: "#ffffff",
      accent: "#a16207",
      surface: "#f8faff",
      surfaceAlt: "#e0e7ff",
      background: "#eef2ff",
      text: "#141136",
      mutedText: "#393463",
      border: "#63699e",
    },
    dark: {
      primary: "#a5b4fc",
      primaryContrast: "#110e33",
      accent: "#fde68a",
      surface: "#111735",
      surfaceAlt: "#1a2247",
      background: "#090c20",
      text: "#eef2ff",
      mutedText: "#cbc9ed",
      border: "#a0ace0",
    },
  },
  "ca-phe": {
    light: {
      primary: "#7c2d12",
      primaryContrast: "#ffffff",
      accent: "#57534e",
      surface: "#fffcf9",
      surfaceAlt: "#f0e5da",
      background: "#faf5f0",
      text: "#21120b",
      mutedText: "#52392d",
      border: "#88705a",
    },
    dark: {
      primary: "#fdba74",
      primaryContrast: "#260f05",
      accent: "#d6d3d1",
      surface: "#271a12",
      surfaceAlt: "#35251a",
      background: "#170e09",
      text: "#fbf3eb",
      mutedText: "#e3cfc2",
      border: "#c9ac93",
    },
  },
  "rung-tre": {
    light: {
      primary: "#146c34",
      primaryContrast: "#ffffff",
      accent: "#0f766e",
      surface: "#f8fffb",
      surfaceAlt: "#dcfce7",
      background: "#f0fdf4",
      text: "#0a2112",
      mutedText: "#294d36",
      border: "#497953",
    },
    dark: {
      primary: "#86efac",
      primaryContrast: "#05210f",
      accent: "#5eead4",
      surface: "#0c2815",
      surfaceAlt: "#15381f",
      background: "#06170c",
      text: "#ecfdf3",
      mutedText: "#c2e6d0",
      border: "#8cc99a",
    },
  },
  "bang-lang": {
    light: {
      primary: "#6d28d9",
      primaryContrast: "#ffffff",
      accent: "#be185d",
      surface: "#fdfaff",
      surfaceAlt: "#f3e8ff",
      background: "#faf5ff",
      text: "#1c0d36",
      mutedText: "#48326b",
      border: "#8564a0",
    },
    dark: {
      primary: "#c4b5fd",
      primaryContrast: "#1a0938",
      accent: "#f9a8d4",
      surface: "#211035",
      surfaceAlt: "#2e1947",
      background: "#130922",
      text: "#f5f3ff",
      mutedText: "#d8ccf2",
      border: "#c4a0df",
    },
  },
  "dieu-giay": {
    light: {
      primary: "#0369a1",
      primaryContrast: "#ffffff",
      accent: "#c2410c",
      surface: "#f9fdff",
      surfaceAlt: "#e0f2fe",
      background: "#f0f9ff",
      text: "#081e2e",
      mutedText: "#294961",
      border: "#4a7795",
    },
    dark: {
      primary: "#7dd3fc",
      primaryContrast: "#061f30",
      accent: "#fdba74",
      surface: "#0a2438",
      surfaceAlt: "#12334a",
      background: "#051522",
      text: "#f0f9ff",
      mutedText: "#c4dfef",
      border: "#8fc4e1",
    },
  },
  "vinh-da": {
    light: {
      primary: "#046c4e",
      primaryContrast: "#ffffff",
      accent: "#334155",
      surface: "#f7fffb",
      surfaceAlt: "#d1fae5",
      background: "#ecfdf5",
      text: "#062119",
      mutedText: "#264d41",
      border: "#457e67",
    },
    dark: {
      primary: "#6ee7b7",
      primaryContrast: "#042419",
      accent: "#cbd5e1",
      surface: "#09281d",
      surfaceAlt: "#11392a",
      background: "#04170f",
      text: "#ecfdf5",
      mutedText: "#bfe6d7",
      border: "#87cbb0",
    },
  },
  "dem-sao": {
    light: {
      primary: "#1e3a8a",
      primaryContrast: "#ffffff",
      accent: "#a16207",
      surface: "#f9fbff",
      surfaceAlt: "#dbeafe",
      background: "#eff6ff",
      text: "#0a1530",
      mutedText: "#2c3e66",
      border: "#58769c",
    },
    dark: {
      primary: "#93c5fd",
      primaryContrast: "#071533",
      accent: "#fde047",
      surface: "#0b1934",
      surfaceAlt: "#132647",
      background: "#050d20",
      text: "#eff6ff",
      mutedText: "#c4d6f2",
      border: "#95b4e0",
    },
  },
  "hoa-mai": {
    light: {
      primary: "#8f5305",
      primaryContrast: "#ffffff",
      accent: "#b91c1c",
      surface: "#fffef7",
      surfaceAlt: "#fef9c3",
      background: "#fefce8",
      text: "#241304",
      mutedText: "#573919",
      border: "#8b762d",
    },
    dark: {
      primary: "#fde047",
      primaryContrast: "#241802",
      accent: "#fca5a5",
      surface: "#2a2207",
      surfaceAlt: "#3b300d",
      background: "#191403",
      text: "#fffbeb",
      mutedText: "#ebd9b2",
      border: "#d4c16e",
    },
  },
};

export const DEFAULT_THEME: ThemeDto = {
  key: "default",
  name: "SignVoice",
  tagline: "",
  order: 0,
  enabled: true,
  kind: "STANDARD",
  palette: BUILTIN_PALETTES.default,
  artworkKey: "default",
  motif: "none",
};

function makeBuiltinTheme(
  key: Exclude<BundledArtworkKey, "default">,
  order: number,
  kind: ThemeKind = "STANDARD",
  season?: ThemeSeason,
): ThemeDto {
  const copy = BUILTIN_THEME_COPY[key];
  return {
    key,
    name: copy.name,
    tagline: copy.tagline,
    order,
    enabled: true,
    kind,
    ...(season ? { season } : {}),
    palette: BUILTIN_PALETTES[key],
    artworkKey: key,
    motif: key,
  };
}

export const BUILTIN_THEMES: readonly ThemeDto[] = [
  DEFAULT_THEME,
  makeBuiltinTheme("sen-hong", 1),
  makeBuiltinTheme("den-long", 2),
  makeBuiltinTheme("ruong-bac-thang", 3),
  makeBuiltinTheme("bien-xanh", 4),
  makeBuiltinTheme("xuan", 5, "SEASONAL", "SPRING"),
  makeBuiltinTheme("ha", 6, "SEASONAL", "SUMMER"),
  makeBuiltinTheme("thu", 7, "SEASONAL", "AUTUMN"),
  makeBuiltinTheme("dong", 8, "SEASONAL", "WINTER"),
  makeBuiltinTheme("trang-ram", 9),
  makeBuiltinTheme("ca-phe", 10),
  makeBuiltinTheme("rung-tre", 11),
  makeBuiltinTheme("bang-lang", 12),
  makeBuiltinTheme("dieu-giay", 13),
  makeBuiltinTheme("vinh-da", 14),
  makeBuiltinTheme("dem-sao", 15),
  makeBuiltinTheme("hoa-mai", 16),
];

export const DEFAULT_APPEARANCE: AppearancePayload = {
  themes: [...BUILTIN_THEMES],
  appearance: {
    seasonalEnabled: true,
    activeSeasonalThemeKey: null,
    defaultThemeKey: "default",
  },
  resolvedSeasonalThemeKey: null,
};

export function isValidHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_RE.test(value.trim());
}

export function isValidThemeSlug(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= 2 &&
    trimmed.length <= 40 &&
    CREATE_SLUG_RE.test(trimmed) &&
    trimmed !== "seasonal"
  );
}

export function normalizeArtworkKey(value: unknown): BundledArtworkKey {
  return typeof value === "string" && ARTWORK_SET.has(value)
    ? (value as BundledArtworkKey)
    : "default";
}

export function normalizeMotifKey(value: unknown): BundledMotifKey {
  return typeof value === "string" && MOTIF_SET.has(value)
    ? (value as BundledMotifKey)
    : "none";
}

export const HERO_BACKDROP_GRADIENTS: Record<BundledArtworkKey, string> = {
  default: "linear-gradient(180deg, #0f172a 0%, #1e3a8a 52%, #0f766e 100%)",
  "sen-hong": "linear-gradient(180deg, #fce7f3 0%, #fbcfe8 48%, #0d9488 78%, #064e3b 100%)",
  "den-long": "linear-gradient(180deg, #2e1025 0%, #7c2d12 52%, #b45309 100%)",
  "ruong-bac-thang": "linear-gradient(180deg, #fef08a 0%, #fde68a 46%, #15803d 84%, #14532d 100%)",
  "bien-xanh": "linear-gradient(180deg, #38bdf8 0%, #bae6fd 52%, #06b6d4 82%, #0369a1 100%)",
  xuan: "linear-gradient(180deg, #ffe4e6 0%, #fecdd3 55%, #4ade80 86%, #16a34a 100%)",
  ha: "linear-gradient(180deg, #0284c7 0%, #38bdf8 50%, #0369a1 84%, #0c4a6e 100%)",
  thu: "linear-gradient(180deg, #fde68a 0%, #fdba74 52%, #d97706 86%, #92400e 100%)",
  dong: "linear-gradient(180deg, #1e3a8a 0%, #60a5fa 52%, #475569 86%, #334155 100%)",
  "trang-ram": "linear-gradient(180deg, #1e1b4b 0%, #3730a3 56%, #1e1b4b 82%, #0f0d2e 100%)",
  "ca-phe": "linear-gradient(180deg, #431407 0%, #7c2d12 55%, #9a3412 100%)",
  "rung-tre": "linear-gradient(180deg, #dcfce7 0%, #86efac 52%, #14532d 100%)",
  "bang-lang": "linear-gradient(180deg, #ede9fe 0%, #ddd6fe 56%, #c4b5fd 100%)",
  "dieu-giay": "linear-gradient(180deg, #0284c7 0%, #7dd3fc 56%, #86efac 88%, #16a34a 100%)",
  "vinh-da": "linear-gradient(180deg, #a7f3d0 0%, #d1fae5 52%, #10b981 84%, #047857 100%)",
  "dem-sao": "linear-gradient(180deg, #050a1f 0%, #172554 55%, #1e40af 100%)",
  "hoa-mai": "linear-gradient(180deg, #7f1d1d 0%, #b91c1c 52%, #d97706 100%)",
};

export function themeHeroBackdropCss(artworkKey: string): string {
  return HERO_BACKDROP_GRADIENTS[normalizeArtworkKey(artworkKey)];
}

export function themeArtworkUrl(artworkKey: string): string {
  return `/themes/${normalizeArtworkKey(artworkKey)}.svg`;
}

export function themeMotifUrl(motif: string): string | null {
  const safe = normalizeMotifKey(motif);
  return safe === "none" ? null : `/themes/motif-${safe}.svg`;
}

export function parseHexRgb(hex: string): [number, number, number] | null {
  if (!isValidHexColor(hex)) return null;
  const clean = hex.trim().slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminanceRgb(r: number, g: number, b: number): number {
  const ch = (channel: number) => {
    const s = Math.max(0, Math.min(255, Math.round(channel))) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  return relativeLuminanceRgb(rgb[0], rgb[1], rgb[2]);
}

export function contrastRatio(fg: string, bg: string): number {
  if (!isValidHexColor(fg) || !isValidHexColor(bg)) return 0;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export const PRIMARY_GRADIENT_SAMPLE_STEPS = 64;
export const PRIMARY_GRADIENT_MIN_CONTRAST = 4.7;

/**
 * Samples sRGB stops along `fromHex -> toHex` (inclusive of both endpoints)
 * and returns the worst-case contrast ratio against `labelHex`.
 */
export function minGradientContrastRatio(
  fromHex: string,
  toHex: string,
  labelHex: string,
  steps = PRIMARY_GRADIENT_SAMPLE_STEPS,
): number {
  const a = parseHexRgb(fromHex);
  const b = parseHexRgb(toHex);
  const f = parseHexRgb(labelHex);
  if (!a || !b || !f) return 0;
  const intervals = Math.max(1, Math.floor(steps));
  const lf = relativeLuminanceRgb(f[0], f[1], f[2]);
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= intervals; i++) {
    const t = i / intervals;
    const lb = relativeLuminanceRgb(
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    );
    const ratio = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
    if (ratio < min) min = ratio;
  }
  return min;
}

export function isPrimaryGradientSafe(
  primary: string,
  accent: string,
  primaryContrast: string,
  minRatio = PRIMARY_GRADIENT_MIN_CONTRAST,
  steps = PRIMARY_GRADIENT_SAMPLE_STEPS,
): boolean {
  return minGradientContrastRatio(primary, accent, primaryContrast, steps) >= minRatio;
}

export function resolvePrimaryGradientEnd(palette: ThemeModePalette): string {
  return isPrimaryGradientSafe(palette.primary, palette.accent, palette.primaryContrast)
    ? palette.accent
    : palette.primary;
}

export function auditModePaletteContrast(palette: ThemeModePalette): ContrastCheckResult[] {
  const pairs: readonly [ContrastPairId, string, string, number][] = [
    ["textOnBackground", palette.text, palette.background, 4.5],
    ["textOnSurface", palette.text, palette.surface, 4.5],
    ["textOnSurfaceAlt", palette.text, palette.surfaceAlt, 4.5],
    ["mutedOnBackground", palette.mutedText, palette.background, 4.5],
    ["mutedOnSurface", palette.mutedText, palette.surface, 4.5],
    ["mutedOnSurfaceAlt", palette.mutedText, palette.surfaceAlt, 4.5],
    ["primaryContrastOnPrimary", palette.primaryContrast, palette.primary, 4.5],
    ["primaryOnSurface", palette.primary, palette.surface, 4.5],
    ["primaryOnBackground", palette.primary, palette.background, 4.5],
    ["primaryOnSurfaceAlt", palette.primary, palette.surfaceAlt, 3.0],
    ["borderOnSurface", palette.border, palette.surface, 3.0],
    ["borderOnBackground", palette.border, palette.background, 3.0],
    ["borderOnSurfaceAlt", palette.border, palette.surfaceAlt, 3.0],
  ];
  return pairs.map(([pair, fg, bg, required]) => {
    const ratio = contrastRatio(fg, bg);
    return { pair, fg, bg, ratio, required, pass: ratio >= required };
  });
}

export function auditThemeContrast(palette: ThemePalette): PaletteContrastAudit {
  const light = auditModePaletteContrast(palette.light);
  const dark = auditModePaletteContrast(palette.dark);
  const failures: PaletteContrastAudit["failures"] = [];
  for (const check of light) if (!check.pass) failures.push({ mode: "light", check });
  for (const check of dark) if (!check.pass) failures.push({ mode: "dark", check });
  return { light, dark, allPass: failures.length === 0, failures };
}

export function currentVietnamSeason(now: Date = new Date()): ThemeSeason {
  let month = now.getUTCMonth() + 1;
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Ho_Chi_Minh",
      month: "numeric",
    }).format(now);
    const parsed = Number.parseInt(formatted, 10);
    if (parsed >= 1 && parsed <= 12) month = parsed;
  } catch {
    /* Fall back to UTC month when Intl timezone data is unavailable. */
  }
  if (month >= 3 && month <= 5) return "SPRING";
  if (month >= 6 && month <= 8) return "SUMMER";
  if (month >= 9 && month <= 11) return "AUTUMN";
  return "WINTER";
}

export function resolveDefaultTheme(appearance: AppearancePayload): ThemeDto {
  const enabled = appearance.themes.filter((item) => item.enabled);
  return (
    enabled.find(
      (item) => item.key === appearance.appearance.defaultThemeKey && item.kind === "STANDARD",
    ) ??
    enabled.find((item) => item.key === "default") ??
    appearance.themes.find((item) => item.key === "default") ??
    DEFAULT_THEME
  );
}

export function resolveSeasonalTheme(
  appearance: AppearancePayload,
  now: Date = new Date(),
): ThemeDto | null {
  if (!appearance.appearance.seasonalEnabled) return null;
  const enabled = appearance.themes.filter((item) => item.enabled);
  const bySeasonalKey = (key: string | null | undefined) =>
    key ? enabled.find((item) => item.key === key && item.kind === "SEASONAL") ?? null : null;

  // A pinned seasonal theme that is disabled or deleted falls back to default, not another auto season.
  if (appearance.appearance.activeSeasonalThemeKey) {
    return bySeasonalKey(appearance.appearance.activeSeasonalThemeKey);
  }
  const serverResolved = bySeasonalKey(appearance.resolvedSeasonalThemeKey);
  if (serverResolved) return serverResolved;

  const season = currentVietnamSeason(now);
  return enabled.find((item) => item.kind === "SEASONAL" && item.season === season) ?? null;
}

export function resolveActiveTheme(
  prefs: UserThemePreferences,
  appearance: AppearancePayload,
  options?: { prefersDark?: boolean; prefersReducedMotion?: boolean; now?: Date },
): ResolvedThemeResult {
  const enabled = appearance.themes.filter((item) => item.enabled);
  const seasonalTheme = resolveSeasonalTheme(appearance, options?.now);
  const fallbackDefault = resolveDefaultTheme(appearance);

  let chosen: ThemeDto;
  const key = prefs.themeKey || "default";
  if (key === "default") {
    chosen = fallbackDefault;
  } else if (key === "seasonal") {
    chosen = seasonalTheme ?? fallbackDefault;
  } else {
    const exact = enabled.find((item) => item.key === key);
    chosen = exact ?? seasonalTheme ?? fallbackDefault;
  }

  const prefersDark = options?.prefersDark ?? false;
  const effectiveMode: "light" | "dark" =
    prefs.themeMode === "DARK"
      ? "dark"
      : prefs.themeMode === "LIGHT"
        ? "light"
        : prefersDark
          ? "dark"
          : "light";
  const reducedMotion = options?.prefersReducedMotion ?? false;
  const effectiveMotion = !reducedMotion && prefs.backgroundMotion && chosen.motif !== "none";

  return {
    theme: chosen,
    selectedKey: key,
    effectiveMode,
    themeMode: prefs.themeMode,
    backgroundMotion: prefs.backgroundMotion,
    effectiveMotion,
    isSeasonalSelection: key === "seasonal",
    seasonalTheme,
  };
}

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (typeof value === "string") {
    const upper = value.trim().toUpperCase();
    if (MODE_SET.has(upper as ThemeMode)) return upper as ThemeMode;
    if (upper === "AUTO") return "SYSTEM";
  }
  return "SYSTEM";
}

export function themeModeToLegacyStorage(mode: ThemeMode): "light" | "dark" | null {
  if (mode === "LIGHT") return "light";
  if (mode === "DARK") return "dark";
  return null;
}

export function readStoredThemePreferences(
  store?: Pick<Storage, "getItem">,
): UserThemePreferences {
  try {
    const source = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    const rawKey = source?.getItem(APPEARANCE_THEME_KEY)?.trim() ?? "";
    const rawMode = source?.getItem(THEME_KEY);
    const rawMotion = source?.getItem(BG_MOTION_KEY);
    return {
      themeKey: rawKey || "default",
      themeMode: normalizeThemeMode(rawMode),
      backgroundMotion: !(rawMotion === "0" || rawMotion === "false"),
    };
  } catch {
    return { themeKey: "default", themeMode: "SYSTEM", backgroundMotion: true };
  }
}

export function writeStoredThemePreferences(
  prefs: UserThemePreferences,
  store?: Pick<Storage, "setItem" | "removeItem">,
) {
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return;
    target.setItem(APPEARANCE_THEME_KEY, prefs.themeKey || "default");
    const legacy = themeModeToLegacyStorage(prefs.themeMode);
    if (legacy) target.setItem(THEME_KEY, legacy);
    else target.removeItem(THEME_KEY);
    target.setItem(BG_MOTION_KEY, prefs.backgroundMotion ? "1" : "0");
  } catch {
    /* Storage may be blocked; in-memory state still updates. */
  }
}

export interface ResolvedThemeCache {
  theme: ThemeDto;
  selectedKey: string;
}

export function isDefaultStockTheme(theme: Pick<ThemeDto, "key" | "palette">): boolean {
  return theme.key === "default" && isSamePalette(theme.palette, BUILTIN_PALETTES.default);
}

export function readResolvedThemeCache(
  store?: Pick<Storage, "getItem">,
): ResolvedThemeCache | null {
  try {
    const source = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    const raw = source?.getItem(RESOLVED_THEME_CACHE_KEY);
    if (!raw) return null;
    const parsed = record(JSON.parse(raw));
    if (!parsed) return null;
    const key = typeof parsed.key === "string" ? parsed.key.trim() : "";
    if (!key || !SLUG_RE.test(key)) return null;
    const rawSelected = typeof parsed.selectedKey === "string" ? parsed.selectedKey.trim() : "";
    const selectedKey = rawSelected && SLUG_RE.test(rawSelected) ? rawSelected : key;
    const rawPalette = record(parsed.palette);
    const fallbackPalette =
      BUILTIN_PALETTES[normalizeArtworkKey(parsed.artworkKey ?? key)] ?? BUILTIN_PALETTES.default;
    const light = decodeModePalette(rawPalette?.light, fallbackPalette.light);
    const dark = decodeModePalette(rawPalette?.dark, fallbackPalette.dark);
    if (!light || !dark) return null;
    return {
      selectedKey,
      theme: {
        key,
        name: typeof parsed.name === "string" && parsed.name.trim() ? parsed.name.trim() : key,
        tagline: typeof parsed.tagline === "string" ? parsed.tagline.trim() : "",
        order: 0,
        enabled: true,
        kind: parsed.kind === "SEASONAL" ? "SEASONAL" : "STANDARD",
        palette: { light, dark },
        artworkKey: normalizeArtworkKey(parsed.artworkKey ?? key),
        motif: normalizeMotifKey(parsed.motif ?? "none"),
      },
    };
  } catch {
    return null;
  }
}

export function writeResolvedThemeCache(
  theme: ThemeDto,
  store?: Pick<Storage, "setItem" | "removeItem">,
  selectedKey?: string,
) {
  try {
    const target = store ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!target) return;
    const normalizedSelected = selectedKey?.trim();
    target.setItem(
      RESOLVED_THEME_CACHE_KEY,
      JSON.stringify({
        key: theme.key,
        selectedKey: normalizedSelected && SLUG_RE.test(normalizedSelected) ? normalizedSelected : theme.key,
        name: theme.name,
        tagline: theme.tagline,
        kind: theme.kind,
        artworkKey: theme.artworkKey,
        motif: theme.motif,
        custom: !isDefaultStockTheme(theme),
        palette: theme.palette,
      }),
    );
  } catch {
    /* Optional no-flash cache. */
  }
}

export function shouldRetainResolvedThemeCache(
  cache: ResolvedThemeCache | null,
  nextThemeKey: string | undefined,
): boolean {
  if (!cache) return false;
  if (nextThemeKey === undefined) return true;
  const normalized = nextThemeKey.trim() || "default";
  return cache.selectedKey === normalized || cache.theme.key === normalized;
}

export function resolveThemeWithCache(
  prefs: UserThemePreferences,
  appearance: AppearancePayload,
  options: {
    appearanceLoaded: boolean;
    cachedTheme: ResolvedThemeCache | null;
    prefersDark?: boolean;
    prefersReducedMotion?: boolean;
    now?: Date;
  },
): ResolvedThemeResult {
  if (
    !options.appearanceLoaded &&
    options.cachedTheme &&
    shouldRetainResolvedThemeCache(options.cachedTheme, prefs.themeKey)
  ) {
    const cached = options.cachedTheme.theme;
    const effectiveMode: "light" | "dark" =
      prefs.themeMode === "DARK"
        ? "dark"
        : prefs.themeMode === "LIGHT"
          ? "light"
          : options.prefersDark
            ? "dark"
            : "light";
    const effectiveMotion =
      !options.prefersReducedMotion && prefs.backgroundMotion && cached.motif !== "none";
    return {
      theme: cached,
      selectedKey: prefs.themeKey || "default",
      effectiveMode,
      themeMode: prefs.themeMode,
      backgroundMotion: prefs.backgroundMotion,
      effectiveMotion,
      isSeasonalSelection: prefs.themeKey === "seasonal",
      seasonalTheme: null,
    };
  }
  return resolveActiveTheme(prefs, appearance, {
    prefersDark: options.prefersDark,
    prefersReducedMotion: options.prefersReducedMotion,
    now: options.now,
  });
}

function highContrastOn(background: string, preferred?: string): string {
  if (contrastRatio("#ffffff", background) >= 4.5) return "#ffffff";
  if (preferred && contrastRatio(preferred, background) >= 4.5) return preferred;
  if (contrastRatio("#0f172a", background) >= 4.5) return "#0f172a";
  return contrastRatio("#ffffff", background) >= contrastRatio("#000000", background)
    ? "#ffffff"
    : "#000000";
}

function accessibleAccentText(palette: ThemeModePalette): string {
  return contrastRatio(palette.accent, palette.surface) >= 4.5 &&
    contrastRatio(palette.accent, palette.surfaceAlt) >= 4.5
    ? palette.accent
    : palette.text;
}

export function buildThemeCssVariables(palette: ThemePalette): Record<string, string> {
  const l = palette.light;
  const d = palette.dark;
  const ld = (lightHex: string, darkHex: string) => `light-dark(${lightHex}, ${darkHex})`;
  const lAccentFg = highContrastOn(l.accent, l.primaryContrast);
  const dAccentFg = highContrastOn(d.accent, d.primaryContrast);
  const lAccentText = accessibleAccentText(l);
  const dAccentText = accessibleAccentText(d);
  const lGradSafe = isPrimaryGradientSafe(l.primary, l.accent, l.primaryContrast);
  const dGradSafe = isPrimaryGradientSafe(d.primary, d.accent, d.primaryContrast);
  const gradientCss =
    !lGradSafe && !dGradSafe
      ? "none"
      : `linear-gradient(135deg, ${ld(l.primary, d.primary)} 0%, ${ld(
          lGradSafe ? l.accent : l.primary,
          dGradSafe ? d.accent : d.primary,
        )} 100%)`;
  return {
    "--sv-t-page": ld(l.background, d.background),
    "--sv-t-canvas": ld(l.surfaceAlt, d.surfaceAlt),
    "--sv-t-surface": ld(l.surface, d.surface),
    "--sv-t-surface-elevated": ld(l.surface, `color-mix(in srgb, ${d.surface} 90%, #ffffff)`),
    "--sv-t-surface-chip": ld(l.surfaceAlt, `color-mix(in srgb, ${d.surfaceAlt} 88%, #ffffff)`),
    "--sv-t-ink": ld(l.text, d.text),
    "--sv-t-muted": ld(l.mutedText, d.mutedText),
    "--sv-t-border": ld(
      `color-mix(in srgb, ${l.border} 34%, ${l.surface})`,
      `color-mix(in srgb, ${d.border} 30%, ${d.surface})`,
    ),
    "--sv-t-control-border": ld(l.border, d.border),
    "--sv-t-primary": ld(l.primary, d.primary),
    "--sv-t-primary-fg": ld(l.primaryContrast, d.primaryContrast),
    "--sv-t-primary-soft": ld(
      `color-mix(in srgb, ${l.primary} 8%, ${l.surface})`,
      `color-mix(in srgb, ${d.primary} 14%, ${d.surface})`,
    ),
    "--sv-t-primary-soft-fg": ld(
      `color-mix(in srgb, ${l.primary} 76%, ${l.text})`,
      d.text,
    ),
    "--sv-t-accent": ld(l.accent, d.accent),
    "--sv-t-accent-fg": ld(lAccentFg, dAccentFg),
    "--sv-t-accent-text": ld(lAccentText, dAccentText),
    "--sv-t-accent-soft": ld(
      `color-mix(in srgb, ${l.accent} 10%, ${l.surface})`,
      `color-mix(in srgb, ${d.accent} 15%, ${d.surface})`,
    ),
    "--sv-t-accent-soft-fg": ld(
      `color-mix(in srgb, ${l.accent} 76%, ${l.text})`,
      d.text,
    ),
    "--sv-t-blue": ld(l.primary, d.accent),
    "--sv-t-button-hover": ld(
      `color-mix(in srgb, ${l.primary} 86%, #000000)`,
      `color-mix(in srgb, ${d.accent} 86%, #000000)`,
    ),
    "--sv-t-on-primary": ld(l.primaryContrast, d.primaryContrast),
    "--sv-t-hover-border": ld(
      `color-mix(in srgb, ${l.primary} 45%, ${l.border})`,
      `color-mix(in srgb, ${d.primary} 48%, ${d.border})`,
    ),
    "--sv-t-hero-glow": ld(
      `color-mix(in srgb, ${l.accent} 13%, transparent)`,
      `color-mix(in srgb, ${d.accent} 22%, transparent)`,
    ),
    "--sv-t-track-bg": ld(
      `color-mix(in srgb, ${l.primary} 18%, ${l.surfaceAlt})`,
      `color-mix(in srgb, ${d.primary} 22%, ${d.surfaceAlt})`,
    ),
    "--sv-t-tag-bg": ld(
      `color-mix(in srgb, ${l.primary} 11%, ${l.surface})`,
      `color-mix(in srgb, ${d.primary} 18%, ${d.surface})`,
    ),
    "--sv-t-tag-border": ld(
      `color-mix(in srgb, ${l.primary} 24%, ${l.border})`,
      `color-mix(in srgb, ${d.primary} 30%, ${d.border})`,
    ),
    "--sv-t-gradient": gradientCss,
  };
}

export function buildFlatThemeCssVariables(
  palette: ThemeModePalette,
  mode: "light" | "dark",
): Record<string, string> {
  const isDark = mode === "dark";
  const accentFg = highContrastOn(palette.accent, palette.primaryContrast);
  const accentText = accessibleAccentText(palette);
  const gradientCss = isPrimaryGradientSafe(palette.primary, palette.accent, palette.primaryContrast)
    ? `linear-gradient(135deg, ${palette.primary} 0%, ${palette.accent} 100%)`
    : "none";
  return {
    "--sv-t-page": palette.background,
    "--sv-t-canvas": palette.surfaceAlt,
    "--sv-t-surface": palette.surface,
    "--sv-t-surface-elevated": isDark
      ? `color-mix(in srgb, ${palette.surface} 90%, #ffffff)`
      : palette.surface,
    "--sv-t-surface-chip": isDark
      ? `color-mix(in srgb, ${palette.surfaceAlt} 88%, #ffffff)`
      : palette.surfaceAlt,
    "--sv-t-ink": palette.text,
    "--sv-t-muted": palette.mutedText,
    "--sv-t-border": `color-mix(in srgb, ${palette.border} ${isDark ? 30 : 34}%, ${palette.surface})`,
    "--sv-t-control-border": palette.border,
    "--sv-t-primary": palette.primary,
    "--sv-t-primary-fg": palette.primaryContrast,
    "--sv-t-primary-soft": `color-mix(in srgb, ${palette.primary} ${isDark ? 14 : 8}%, ${palette.surface})`,
    "--sv-t-primary-soft-fg": isDark
      ? palette.text
      : `color-mix(in srgb, ${palette.primary} 76%, ${palette.text})`,
    "--sv-t-accent": palette.accent,
    "--sv-t-accent-fg": accentFg,
    "--sv-t-accent-text": accentText,
    "--sv-t-accent-soft": `color-mix(in srgb, ${palette.accent} ${isDark ? 15 : 10}%, ${palette.surface})`,
    "--sv-t-accent-soft-fg": isDark
      ? palette.text
      : `color-mix(in srgb, ${palette.accent} 76%, ${palette.text})`,
    "--sv-t-blue": isDark ? palette.accent : palette.primary,
    "--sv-t-button-hover": `color-mix(in srgb, ${isDark ? palette.accent : palette.primary} 86%, #000000)`,
    "--sv-t-on-primary": palette.primaryContrast,
    "--sv-t-hover-border": `color-mix(in srgb, ${palette.primary} ${isDark ? 48 : 45}%, ${palette.border})`,
    "--sv-t-hero-glow": `color-mix(in srgb, ${palette.accent} ${isDark ? 22 : 13}%, transparent)`,
    "--sv-t-track-bg": `color-mix(in srgb, ${palette.primary} ${isDark ? 22 : 18}%, ${palette.surfaceAlt})`,
    "--sv-t-tag-bg": `color-mix(in srgb, ${palette.primary} ${isDark ? 18 : 11}%, ${palette.surface})`,
    "--sv-t-tag-border": `color-mix(in srgb, ${palette.primary} ${isDark ? 30 : 24}%, ${palette.border})`,
    "--sv-t-gradient": gradientCss,
  };
}

const ALL_SV_VARS = Object.keys(buildThemeCssVariables(BUILTIN_PALETTES.default));

function isSamePalette(a: ThemePalette, b: ThemePalette): boolean {
  const keys: (keyof ThemeModePalette)[] = [
    "primary",
    "primaryContrast",
    "accent",
    "surface",
    "surfaceAlt",
    "background",
    "text",
    "mutedText",
    "border",
  ];
  return keys.every(
    (k) =>
      a.light[k].toLowerCase() === b.light[k].toLowerCase() &&
      a.dark[k].toLowerCase() === b.dark[k].toLowerCase(),
  );
}

export function applyResolvedThemeToDocument(
  resolved: ResolvedThemeResult,
  targetDoc?: { documentElement: { dataset: Record<string, string | undefined>; style: { setProperty: (k: string, v: string) => void; removeProperty: (k: string) => void } } },
  supportsLightDark?: boolean,
) {
  const doc = targetDoc ?? (typeof document !== "undefined" ? document : undefined);
  if (!doc) return;
  const root = doc.documentElement;
  root.dataset.theme = resolved.theme.key;
  if (resolved.themeMode === "SYSTEM") {
    delete root.dataset.mode;
  } else {
    root.dataset.mode = resolved.themeMode === "DARK" ? "dark" : "light";
  }
  root.dataset.motif = resolved.theme.motif;
  root.dataset.bgMotion = resolved.effectiveMotion ? "on" : "off";

  const isDefaultStock = isDefaultStockTheme(resolved.theme);

  if (isDefaultStock) {
    for (const prop of ALL_SV_VARS) root.style.removeProperty(prop);
    delete root.dataset.themeCustom;
  } else {
    const canLightDark =
      supportsLightDark ??
      (typeof CSS !== "undefined" &&
        typeof CSS.supports === "function" &&
        CSS.supports("color", "light-dark(#000, #fff)"));
    const vars = canLightDark
      ? buildThemeCssVariables(resolved.theme.palette)
      : buildFlatThemeCssVariables(
          resolved.effectiveMode === "dark"
            ? resolved.theme.palette.dark
            : resolved.theme.palette.light,
          resolved.effectiveMode,
        );
    for (const [prop, value] of Object.entries(vars)) {
      root.style.setProperty(prop, value);
    }
    root.dataset.themeCustom = "1";
  }

  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
    window.dispatchEvent(new Event(APPEARANCE_CHANGE_EVENT));
  }
}

export function decodeModePalette(value: unknown, fallback: ThemeModePalette): ThemeModePalette | undefined {
  const row = record(value);
  if (!row) return undefined;
  const pick = (key: keyof ThemeModePalette, shortKey: string) => {
    const raw = row[key] ?? row[shortKey];
    return isValidHexColor(raw) ? raw.trim().toLowerCase() : undefined;
  };
  const primary = pick("primary", "p");
  const primaryContrast = pick("primaryContrast", "pc");
  const accent = pick("accent", "a");
  const surface = pick("surface", "s");
  const surfaceAlt = pick("surfaceAlt", "sa");
  const background = pick("background", "bg");
  const text = pick("text", "t");
  const mutedText = pick("mutedText", "mt");
  const border = pick("border", "b");
  if (!primary || !primaryContrast || !accent || !surface || !surfaceAlt || !background || !text || !mutedText || !border) {
    return fallback ? undefined : undefined;
  }
  return { primary, primaryContrast, accent, surface, surfaceAlt, background, text, mutedText, border };
}

export function decodeThemeDto(value: unknown): ThemeDto | undefined {
  const row = record(value);
  if (!row) return undefined;
  const key = typeof row.key === "string" ? row.key.trim() : "";
  if (!key || !SLUG_RE.test(key)) return undefined;
  const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : key;
  const tagline = typeof row.tagline === "string" ? row.tagline.trim() : "";
  const order = typeof row.order === "number" && Number.isFinite(row.order) ? Math.trunc(row.order) : 0;
  const enabled = typeof row.enabled === "boolean" ? row.enabled : true;
  const kind: ThemeKind = row.kind === "SEASONAL" ? "SEASONAL" : "STANDARD";
  const season =
    kind === "SEASONAL" && typeof row.season === "string" && SEASON_SET.has(row.season as ThemeSeason)
      ? (row.season as ThemeSeason)
      : undefined;
  const rawPalette = record(row.palette);
  const fallbackPalette =
    BUILTIN_PALETTES[normalizeArtworkKey(row.artworkKey ?? key)] ?? BUILTIN_PALETTES.default;
  const light = decodeModePalette(rawPalette?.light, fallbackPalette.light);
  const dark = decodeModePalette(rawPalette?.dark, fallbackPalette.dark);
  if (!light || !dark) return undefined;

  return {
    key,
    name,
    tagline,
    order,
    enabled,
    kind,
    ...(season ? { season } : {}),
    palette: { light, dark },
    artworkKey: normalizeArtworkKey(row.artworkKey ?? key),
    motif: normalizeMotifKey(row.motif ?? "none"),
    ...(typeof row.updatedAt === "string" ? { updatedAt: row.updatedAt } : {}),
    ...(typeof row.updatedBy === "string" ? { updatedBy: row.updatedBy } : {}),
  };
}

export function decodeSiteAppearance(value: unknown): SiteAppearanceDto {
  const row = record(value) ?? {};
  const nested = record(row.appearance) ?? row;
  const seasonalEnabled = nested.seasonalEnabled === true;
  const activeSeasonalThemeKey =
    typeof nested.activeSeasonalThemeKey === "string" && nested.activeSeasonalThemeKey.trim()
      ? nested.activeSeasonalThemeKey.trim()
      : null;
  const defaultThemeKey =
    typeof nested.defaultThemeKey === "string" && nested.defaultThemeKey.trim()
      ? nested.defaultThemeKey.trim()
      : "default";
  return {
    seasonalEnabled,
    activeSeasonalThemeKey,
    defaultThemeKey,
    ...(typeof nested.updatedAt === "string" ? { updatedAt: nested.updatedAt } : {}),
    ...(typeof nested.updatedBy === "string" ? { updatedBy: nested.updatedBy } : {}),
  };
}

export function decodeAppearancePayload(value: unknown): AppearancePayload | undefined {
  const root = record(value);
  if (!root) return undefined;
  const rawThemes = Array.isArray(root.themes) ? root.themes : [];
  const themes: ThemeDto[] = [];
  for (const item of rawThemes) {
    const decoded = decodeThemeDto(item);
    if (decoded) themes.push(decoded);
  }
  if (themes.length === 0) return undefined;
  themes.sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
  const appearance = decodeSiteAppearance(root);
  const resolvedObj = record(root.resolvedSeasonalTheme);
  const resolvedSeasonalThemeKey =
    typeof root.resolvedSeasonalThemeKey === "string" && root.resolvedSeasonalThemeKey.trim()
      ? root.resolvedSeasonalThemeKey.trim()
      : typeof resolvedObj?.key === "string" && resolvedObj.key.trim()
        ? resolvedObj.key.trim()
        : appearance.activeSeasonalThemeKey;
  return { themes, appearance, resolvedSeasonalThemeKey };
}

export function decodeAdminThemeList(value: unknown): ThemeDto[] | undefined {
  if (Array.isArray(value)) {
    return value
      .map(decodeThemeDto)
      .filter((item): item is ThemeDto => item !== undefined)
      .sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
  }
  const root = record(value);
  if (!root) return undefined;
  const raw = Array.isArray(root.themes)
    ? root.themes
    : Array.isArray(root.items)
      ? root.items
      : undefined;
  if (!raw) return undefined;
  return raw
    .map(decodeThemeDto)
    .filter((item): item is ThemeDto => item !== undefined)
    .sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
}

export interface AccountThemeSettingsEventPayload {
  settings: Partial<UserThemePreferences>;
  accountId?: string | null;
  editSeq?: number;
}

export function decodeAccountThemeEventDetail(
  detail: unknown,
): AccountThemeSettingsEventPayload {
  const row = record(detail);
  if (!row) return { settings: {} };
  const nested = record(row.settings);
  if (nested) {
    return {
      settings: decodeUserThemeSettings(nested),
      accountId:
        typeof row.accountId === "string" || row.accountId === null ? row.accountId : undefined,
      editSeq: typeof row.editSeq === "number" ? row.editSeq : undefined,
    };
  }
  return {
    settings: decodeUserThemeSettings(row),
    accountId:
      typeof row.accountId === "string" || row.accountId === null ? row.accountId : undefined,
    editSeq: typeof row.editSeq === "number" ? row.editSeq : undefined,
  };
}

export function shouldApplyAccountThemeSettings(
  payload: AccountThemeSettingsEventPayload,
  state: {
    activeAccountId: string | null;
    currentEditSeq: number;
    lastEditedAccountId: string | null;
    lastEditedSeq: number;
  },
): boolean {
  const { settings, accountId, editSeq } = payload;
  if (
    settings.themeKey === undefined &&
    settings.themeMode === undefined &&
    settings.backgroundMotion === undefined
  ) {
    return false;
  }
  if (!state.activeAccountId || accountId !== state.activeAccountId) {
    return false;
  }
  // Suppress stale in-flight reads when a user edit occurred after this settings request started.
  if (typeof editSeq === "number") {
    return editSeq === state.currentEditSeq;
  }
  // Fallback for direct events without request sequence: only suppress if edited for the same account.
  const targetAccountId = accountId !== undefined ? accountId : state.activeAccountId;
  if (state.lastEditedSeq > 0 && state.lastEditedAccountId === targetAccountId) {
    return false;
  }
  return true;
}

export async function persistAccountThemeSettings(
  patchSettings: (body: Record<string, unknown>) => Promise<unknown>,
  prefs: UserThemePreferences,
  patch: Partial<UserThemePreferences>,
  isBadRequest: (err: unknown) => boolean,
): Promise<boolean> {
  try {
    await patchSettings({
      ...patch,
      ...(patch.themeMode !== undefined && { theme: patch.themeMode }),
    });
    return true;
  } catch (err) {
    // Only fall back to legacy mode-only PATCH when mode changed; never report unsaved fields synced.
    if (isBadRequest(err) && patch.themeMode !== undefined) {
      try {
        await patchSettings({ theme: prefs.themeMode });
      } catch {
        /* Fallback failure still leaves saveError active. */
      }
    }
    return false;
  }
}

export interface ThemeAccountSaver {
  accountId: string | null;
  isSignedIn: boolean;
  save: (
    prefs: UserThemePreferences,
    patch: Partial<UserThemePreferences>,
  ) => Promise<boolean>;
}

export interface AccountThemeSaveStatus {
  saving: boolean;
  saveError: boolean;
}

interface PendingAccountThemeSave {
  prefs: UserThemePreferences;
  patch: Partial<UserThemePreferences>;
  saver: ThemeAccountSaver;
  bindingToken: number;
  waiters: (() => void)[];
}

interface AccountSaveLane {
  inFlight: boolean;
  pending: PendingAccountThemeSave | null;
}

export function createAccountThemeSaveQueue(
  onStatus: (status: AccountThemeSaveStatus) => void = () => {},
) {
  const lanes = new Map<string, AccountSaveLane>();
  let activeAccountId: string | null = null;
  let activeSaver: ThemeAccountSaver | null = null;
  let activeToken = 0;
  const failedFields = new Set<string>();

  const laneKey = (accountId: string | null) => accountId ?? "__anonymous__";

  const cancelPending = (accountId: string | null) => {
    const key = laneKey(accountId);
    const lane = lanes.get(key);
    if (!lane?.pending) return;
    const waiters = lane.pending.waiters;
    lane.pending = null;
    for (const resolve of waiters) resolve();
    if (!lane.inFlight) lanes.delete(key);
  };

  const isBindingActive = (accountId: string | null, token: number) =>
    activeToken === token && activeAccountId === accountId && activeSaver?.isSignedIn === true;

  const drain = (key: string, accountId: string | null) => {
    const lane = lanes.get(key);
    if (!lane || lane.inFlight || !lane.pending) return;
    const job = lane.pending;
    lane.pending = null;
    if (!isBindingActive(accountId, job.bindingToken)) {
      for (const resolve of job.waiters) resolve();
      lanes.delete(key);
      return;
    }

    lane.inFlight = true;
    onStatus({ saving: true, saveError: failedFields.size > 0 });

    void (async () => {
      let ok = false;
      try {
        ok = await job.saver.save(job.prefs, job.patch);
      } catch {
        ok = false;
      } finally {
        if (isBindingActive(accountId, job.bindingToken)) {
          for (const field of Object.keys(job.patch)) {
            if (ok) failedFields.delete(field);
            else failedFields.add(field);
          }
        }
        lane.inFlight = false;
        for (const resolve of job.waiters) resolve();
        if (lane.pending) {
          drain(key, accountId);
        } else {
          lanes.delete(key);
          if (isBindingActive(accountId, job.bindingToken)) {
            onStatus({ saving: false, saveError: failedFields.size > 0 });
          }
        }
      }
    })();
  };

  return {
    bind(saver: ThemeAccountSaver | null) {
      const prevAccount = activeAccountId;
      const nextAccount = saver?.isSignedIn ? saver.accountId : null;
      const accountChanged = prevAccount !== nextAccount;
      const signedOut = !saver?.isSignedIn;

      if (accountChanged || signedOut) {
        if (prevAccount !== null || activeSaver?.isSignedIn) {
          cancelPending(prevAccount);
        }
        activeToken += 1;
        failedFields.clear();
        activeAccountId = nextAccount;
        activeSaver = saver?.isSignedIn ? saver : null;
        onStatus({ saving: false, saveError: false });
      } else {
        activeSaver = saver;
        const lane = lanes.get(laneKey(nextAccount));
        if (lane?.pending && saver) {
          lane.pending.saver = saver;
        }
      }
    },

    unbind(saver: ThemeAccountSaver): boolean {
      if (activeSaver !== saver) return false;
      cancelPending(activeAccountId);
      activeToken += 1;
      failedFields.clear();
      activeAccountId = null;
      activeSaver = null;
      onStatus({ saving: false, saveError: false });
      return true;
    },

    dispose() {
      for (const lane of lanes.values()) {
        if (lane.pending) {
          for (const resolve of lane.pending.waiters) resolve();
          lane.pending = null;
        }
      }
      activeToken += 1;
      failedFields.clear();
      activeAccountId = null;
      activeSaver = null;
    },

    enqueue(
      prefs: UserThemePreferences,
      patch: Partial<UserThemePreferences>,
    ): Promise<void> {
      const saver = activeSaver;
      if (!saver?.isSignedIn) return Promise.resolve();
      const accountId = activeAccountId;
      const token = activeToken;
      const key = laneKey(accountId);
      let lane = lanes.get(key);
      if (!lane) {
        lane = { inFlight: false, pending: null };
        lanes.set(key, lane);
      }

      return new Promise<void>((resolve) => {
        if (lane.pending && lane.pending.bindingToken === token) {
          lane.pending = {
            prefs,
            patch: { ...lane.pending.patch, ...patch },
            saver,
            bindingToken: token,
            waiters: [...lane.pending.waiters, resolve],
          };
        } else {
          if (lane.pending) {
            for (const oldResolve of lane.pending.waiters) oldResolve();
          }
          lane.pending = {
            prefs,
            patch: { ...patch },
            saver,
            bindingToken: token,
            waiters: [resolve],
          };
        }
        if (lane.inFlight) {
          onStatus({ saving: true, saveError: failedFields.size > 0 });
        } else {
          drain(key, accountId);
        }
      });
    },
  };
}

export function decodeUserThemeSettings(
  value: unknown,
): Partial<UserThemePreferences> {
  const row = record(value);
  if (!row) return {};
  const result: Partial<UserThemePreferences> = {};
  if (typeof row.themeKey === "string" && row.themeKey.trim()) {
    result.themeKey = row.themeKey.trim();
  }
  if (typeof row.themeMode === "string" || typeof row.theme === "string") {
    result.themeMode = normalizeThemeMode(row.themeMode ?? row.theme);
  }
  if (typeof row.backgroundMotion === "boolean") {
    result.backgroundMotion = row.backgroundMotion;
  }
  return result;
}

export async function fetchPublicAppearance(
  fetchApi: typeof fetch = fetch,
  signal?: AbortSignal,
  revalidate = false,
): Promise<{ ok: boolean; data: AppearancePayload }> {
  try {
    const response = await fetchApi("/api/v1/appearance", {
      ...browserRequest,
      method: "GET",
      ...(revalidate ? { cache: "no-cache" as const } : {}),
      signal,
    });
    if (!response.ok) return { ok: false, data: DEFAULT_APPEARANCE };
    const payload = record(await response.json().catch(() => null));
    const raw = payload?.success === true ? payload.data : payload;
    const decoded = decodeAppearancePayload(raw);
    if (!decoded) return { ok: false, data: DEFAULT_APPEARANCE };
    return { ok: true, data: decoded };
  } catch {
    return { ok: false, data: DEFAULT_APPEARANCE };
  }
}

export interface ThemeDraft {
  key: string;
  name: string;
  tagline: string;
  enabled: boolean;
  kind: ThemeKind;
  season?: ThemeSeason;
  artworkKey: BundledArtworkKey;
  motif: BundledMotifKey;
  palette: ThemePalette;
}

export type ThemeValidationErrorCode =
  | "invalidKey"
  | "nameRequired"
  | "nameTooLong"
  | "taglineTooLong"
  | "seasonRequired"
  | "invalidHex"
  | "defaultCannotDisable";

export function validateThemeDraft(
  draft: ThemeDraft,
  isCreate: boolean,
): ThemeValidationErrorCode | null {
  if (isCreate && !isValidThemeSlug(draft.key)) return "invalidKey";
  const name = draft.name.trim();
  if (!name) return "nameRequired";
  if (name.length > 60) return "nameTooLong";
  if (draft.tagline.trim().length > 100) return "taglineTooLong";
  if (draft.kind === "SEASONAL" && (!draft.season || !SEASON_SET.has(draft.season))) {
    return "seasonRequired";
  }
  if (draft.key === "default" && !draft.enabled) return "defaultCannotDisable";
  const modeFields: (keyof ThemeModePalette)[] = [
    "primary",
    "primaryContrast",
    "accent",
    "surface",
    "surfaceAlt",
    "background",
    "text",
    "mutedText",
    "border",
  ];
  for (const mode of ["light", "dark"] as const) {
    for (const field of modeFields) {
      if (!isValidHexColor(draft.palette[mode][field])) return "invalidHex";
    }
  }
  return null;
}

export function createEmptyThemeDraft(preset: BundledArtworkKey = "sen-hong"): ThemeDraft {
  const base = BUILTIN_PALETTES[preset] ?? BUILTIN_PALETTES.default;
  return {
    key: "",
    name: "",
    tagline: "",
    enabled: true,
    kind: "STANDARD",
    artworkKey: preset,
    motif: preset,
    palette: {
      light: { ...base.light },
      dark: { ...base.dark },
    },
  };
}
