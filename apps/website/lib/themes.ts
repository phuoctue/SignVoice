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
      primary: "#b8295c",
      primaryContrast: "#ffffff",
      accent: "#0f766e",
      surface: "#ffffff",
      surfaceAlt: "#fdf2f6",
      background: "#fff8fa",
      text: "#2a101b",
      mutedText: "#5c3646",
      border: "#7e5466",
    },
    dark: {
      primary: "#f9a8c9",
      primaryContrast: "#2c0918",
      accent: "#5eead4",
      surface: "#1d1018",
      surfaceAlt: "#291622",
      background: "#130910",
      text: "#fdf2f7",
      mutedText: "#e0bed0",
      border: "#b48da0",
    },
  },
  "den-long": {
    light: {
      primary: "#b42318",
      primaryContrast: "#ffffff",
      accent: "#b45309",
      surface: "#fffdf9",
      surfaceAlt: "#fdf3e7",
      background: "#fefaf4",
      text: "#27140c",
      mutedText: "#5c3a28",
      border: "#7c5a46",
    },
    dark: {
      primary: "#fca59b",
      primaryContrast: "#2e0a07",
      accent: "#fbbf24",
      surface: "#1e130f",
      surfaceAlt: "#2b1b15",
      background: "#140c09",
      text: "#fef5ed",
      mutedText: "#e2c5b5",
      border: "#b89785",
    },
  },
  "ruong-bac-thang": {
    light: {
      primary: "#1f6f3d",
      primaryContrast: "#ffffff",
      accent: "#a16207",
      surface: "#ffffff",
      surfaceAlt: "#f1f7ef",
      background: "#f8fbf6",
      text: "#102116",
      mutedText: "#395442",
      border: "#53705a",
    },
    dark: {
      primary: "#86efac",
      primaryContrast: "#062512",
      accent: "#facc15",
      surface: "#0f1c14",
      surfaceAlt: "#17291e",
      background: "#09120c",
      text: "#f1faee",
      mutedText: "#bfd8c6",
      border: "#8ca894",
    },
  },
  "bien-xanh": {
    light: {
      primary: "#0b6b7c",
      primaryContrast: "#ffffff",
      accent: "#0284c7",
      surface: "#ffffff",
      surfaceAlt: "#edf8fa",
      background: "#f5fbfc",
      text: "#082026",
      mutedText: "#2e535c",
      border: "#4b6f78",
    },
    dark: {
      primary: "#67e8f9",
      primaryContrast: "#04252c",
      accent: "#38bdf8",
      surface: "#0b1b22",
      surfaceAlt: "#122832",
      background: "#061217",
      text: "#ecfeff",
      mutedText: "#b8dce4",
      border: "#84a9b3",
    },
  },
  xuan: {
    light: {
      primary: "#c0265e",
      primaryContrast: "#ffffff",
      accent: "#15803d",
      surface: "#ffffff",
      surfaceAlt: "#fff1f5",
      background: "#fff9fb",
      text: "#271019",
      mutedText: "#593544",
      border: "#7c5364",
    },
    dark: {
      primary: "#fda4c4",
      primaryContrast: "#2e0817",
      accent: "#4ade80",
      surface: "#1c1016",
      surfaceAlt: "#281720",
      background: "#12090e",
      text: "#fff1f6",
      mutedText: "#dfc0cd",
      border: "#b48d9e",
    },
  },
  ha: {
    light: {
      primary: "#c2410c",
      primaryContrast: "#ffffff",
      accent: "#0369a1",
      surface: "#ffffff",
      surfaceAlt: "#fff5eb",
      background: "#fffaf5",
      text: "#261308",
      mutedText: "#5c3a25",
      border: "#7d5942",
    },
    dark: {
      primary: "#fdba74",
      primaryContrast: "#2c1004",
      accent: "#38bdf8",
      surface: "#1e130c",
      surfaceAlt: "#2b1c12",
      background: "#140c07",
      text: "#fff7ed",
      mutedText: "#e3c8b4",
      border: "#b89780",
    },
  },
  thu: {
    light: {
      primary: "#9a4b0b",
      primaryContrast: "#ffffff",
      accent: "#b45309",
      surface: "#fffdf8",
      surfaceAlt: "#f9f2e3",
      background: "#fcf9f2",
      text: "#25180b",
      mutedText: "#58412a",
      border: "#745f43",
    },
    dark: {
      primary: "#fcd34d",
      primaryContrast: "#291803",
      accent: "#f59e0b",
      surface: "#1c150c",
      surfaceAlt: "#281f13",
      background: "#120d07",
      text: "#fef9ec",
      mutedText: "#dfd0b6",
      border: "#b09d81",
    },
  },
  dong: {
    light: {
      primary: "#1e4b8a",
      primaryContrast: "#ffffff",
      accent: "#0284c7",
      surface: "#ffffff",
      surfaceAlt: "#eef4fb",
      background: "#f5f9fd",
      text: "#0c1a2e",
      mutedText: "#334a66",
      border: "#536b87",
    },
    dark: {
      primary: "#93c5fd",
      primaryContrast: "#081a36",
      accent: "#7dd3fc",
      surface: "#0d1626",
      surfaceAlt: "#152238",
      background: "#070d18",
      text: "#f0f6ff",
      mutedText: "#c1d4ec",
      border: "#8ea5c4",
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

export const DEFAULT_APPEARANCE: AppearancePayload = {
  themes: [DEFAULT_THEME],
  appearance: {
    seasonalEnabled: false,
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

export function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  if (!isValidHexColor(fg) || !isValidHexColor(bg)) return 0;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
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

export function buildThemeCssVariables(palette: ThemePalette): Record<string, string> {
  const l = palette.light;
  const d = palette.dark;
  const ld = (lightHex: string, darkHex: string) => `light-dark(${lightHex}, ${darkHex})`;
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
  };
}

export function buildFlatThemeCssVariables(
  palette: ThemeModePalette,
  mode: "light" | "dark",
): Record<string, string> {
  const isDark = mode === "dark";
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
    "--sv-t-blue": isDark ? palette.accent : palette.primary,
    "--sv-t-button-hover": `color-mix(in srgb, ${isDark ? palette.accent : palette.primary} 86%, #000000)`,
    "--sv-t-on-primary": palette.primaryContrast,
    "--sv-t-hover-border": `color-mix(in srgb, ${palette.primary} ${isDark ? 48 : 45}%, ${palette.border})`,
    "--sv-t-hero-glow": `color-mix(in srgb, ${palette.accent} ${isDark ? 22 : 13}%, transparent)`,
    "--sv-t-track-bg": `color-mix(in srgb, ${palette.primary} ${isDark ? 22 : 18}%, ${palette.surfaceAlt})`,
    "--sv-t-tag-bg": `color-mix(in srgb, ${palette.primary} ${isDark ? 18 : 11}%, ${palette.surface})`,
    "--sv-t-tag-border": `color-mix(in srgb, ${palette.primary} ${isDark ? 30 : 24}%, ${palette.border})`,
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
  if (
    typeof accountId === "string" &&
    state.activeAccountId !== null &&
    accountId !== state.activeAccountId
  ) {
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
      theme: prefs.themeMode,
      themeMode: prefs.themeMode,
      themeKey: prefs.themeKey,
      backgroundMotion: prefs.backgroundMotion,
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
    onStatus({ saving: true, saveError: false });

    void (async () => {
      let ok = false;
      try {
        ok = await job.saver.save(job.prefs, job.patch);
      } catch {
        ok = false;
      } finally {
        lane.inFlight = false;
        for (const resolve of job.waiters) resolve();
        if (lane.pending) {
          drain(key, accountId);
        } else {
          lanes.delete(key);
          if (isBindingActive(accountId, job.bindingToken)) {
            onStatus({ saving: false, saveError: !ok });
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
          onStatus({ saving: true, saveError: false });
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
