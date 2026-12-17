import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";
import {
  APPEARANCE_THEME_KEY,
  type AppearancePayload,
  applyResolvedThemeToDocument,
  auditThemeContrast,
  BG_MOTION_KEY,
  BUILTIN_PALETTES,
  BUNDLED_ARTWORK_KEYS,
  contrastRatio,
  createEmptyThemeDraft,
  currentVietnamSeason,
  DEFAULT_APPEARANCE,
  DEFAULT_THEME,
  decodeAdminThemeList,
  decodeAppearancePayload,
  decodeUserThemeSettings,
  fetchPublicAppearance,
  readStoredThemePreferences,
  resolveActiveTheme,
  resolveSeasonalTheme,
  type ThemeDto,
  themeArtworkUrl,
  themeMotifUrl,
  validateThemeDraft,
  writeStoredThemePreferences,
} from "../lib/themes.ts";
import { THEME_KEY } from "../lib/display-prefs.ts";

function makeTheme(key: keyof typeof BUILTIN_PALETTES, overrides: Partial<ThemeDto> = {}): ThemeDto {
  return {
    key,
    name: key,
    tagline: `Tagline ${key}`,
    order: 0,
    enabled: true,
    kind: "STANDARD",
    palette: BUILTIN_PALETTES[key],
    artworkKey: key,
    motif: key === "default" ? "none" : key,
    ...overrides,
  };
}

test("all 9 theme SVG illustrations and 9 background motifs exist, match Flutter assets, and stay under 60 KB", () => {
  const pubspec = readFileSync(new URL("../../../pubspec.yaml", import.meta.url), "utf8");
  assert.match(pubspec, /- assets\/themes\//);

  for (const key of BUNDLED_ARTWORK_KEYS) {
    for (const file of [`${key}.svg`, `motif-${key}.svg`]) {
      const webUrl = new URL(`../public/themes/${file}`, import.meta.url);
      const appUrl = new URL(`../../../assets/themes/${file}`, import.meta.url);
      const webBytes = readFileSync(webUrl);
      const appBytes = readFileSync(appUrl);
      assert.ok(statSync(webUrl).size > 200, `${file} should not be empty`);
      assert.ok(statSync(webUrl).size < 60 * 1024, `${file} exceeds 60 KB`);
      assert.deepEqual(webBytes, appBytes, `${file} must be identical in web public/themes and Flutter assets/themes`);
      const text = webBytes.toString("utf8");
      assert.match(text, /<svg\b/);
      assert.doesNotMatch(text, /<script|<foreignObject/i);
    }
  }
});

test("every built-in theme palette passes WCAG AA contrast (>= 4.5:1) in both light and dark modes", () => {
  assert.ok(contrastRatio("#000000", "#ffffff") >= 20.9);
  assert.equal(contrastRatio("#777777", "#777777"), 1);

  for (const key of BUNDLED_ARTWORK_KEYS) {
    const audit = auditThemeContrast(BUILTIN_PALETTES[key]);
    assert.equal(
      audit.allPass,
      true,
      `Theme "${key}" failed WCAG AA contrast: ${JSON.stringify(audit.failures)}`,
    );
  }

  // Verify low-contrast custom palette triggers failures accurately.
  const badPalette = {
    light: { ...BUILTIN_PALETTES.default.light, primary: "#dbeafe", primaryContrast: "#ffffff" },
    dark: { ...BUILTIN_PALETTES.default.dark, mutedText: "#1a2038" },
  };
  const badAudit = auditThemeContrast(badPalette);
  assert.equal(badAudit.allPass, false);
  assert.ok(badAudit.failures.some((f) => f.mode === "light" && f.check.pair === "primaryContrastOnPrimary"));
  assert.ok(badAudit.failures.some((f) => f.mode === "dark" && f.check.pair === "mutedOnBackground"));
});

test("theme resolution handles seasonal, explicit, disabled fallback, and prefers-reduced-motion", () => {
  const spring = makeTheme("xuan", { kind: "SEASONAL", season: "SPRING", order: 5 });
  const winter = makeTheme("dong", { kind: "SEASONAL", season: "WINTER", order: 8 });
  const lotus = makeTheme("sen-hong", { order: 1 });
  const disabledLantern = makeTheme("den-long", { order: 2, enabled: false });

  const appearance: AppearancePayload = {
    themes: [DEFAULT_THEME, lotus, disabledLantern, spring, winter],
    appearance: {
      seasonalEnabled: true,
      activeSeasonalThemeKey: null,
      defaultThemeKey: "default",
    },
    resolvedSeasonalThemeKey: null,
  };

  // Automatic Vietnam season resolution (Dec-Feb -> WINTER, Mar-May -> SPRING, Jun-Aug -> SUMMER, Sep-Nov -> AUTUMN)
  assert.equal(currentVietnamSeason(new Date("2026-12-17T06:00:00Z")), "WINTER");
  assert.equal(currentVietnamSeason(new Date("2026-02-15T06:00:00Z")), "WINTER");
  assert.equal(currentVietnamSeason(new Date("2026-03-15T06:00:00Z")), "SPRING");
  assert.equal(currentVietnamSeason(new Date("2026-07-15T06:00:00Z")), "SUMMER");
  assert.equal(currentVietnamSeason(new Date("2026-10-15T06:00:00Z")), "AUTUMN");
  assert.equal(resolveSeasonalTheme(appearance, new Date("2026-12-17T06:00:00Z"))?.key, "dong");
  assert.equal(resolveSeasonalTheme(appearance, new Date("2026-03-15T06:00:00Z"))?.key, "xuan");

  // A pinned disabled/deleted seasonal falls back to default, NOT another automatic season
  const pinnedMissing: AppearancePayload = {
    ...appearance,
    appearance: { seasonalEnabled: true, activeSeasonalThemeKey: "den-long", defaultThemeKey: "default" },
  };
  assert.equal(resolveSeasonalTheme(pinnedMissing, new Date("2026-12-17T06:00:00Z")), null);
  assert.equal(
    resolveActiveTheme(
      { themeKey: "seasonal", themeMode: "LIGHT", backgroundMotion: true },
      pinnedMissing,
      { now: new Date("2026-12-17T06:00:00Z") },
    ).theme.key,
    "default",
  );

  // Choosing seasonal resolves to current seasonal theme
  const seasonalResolved = resolveActiveTheme(
    { themeKey: "seasonal", themeMode: "LIGHT", backgroundMotion: true },
    appearance,
    { now: new Date("2026-12-17T06:00:00Z") },
  );
  assert.equal(seasonalResolved.theme.key, "dong");
  assert.equal(seasonalResolved.effectiveMode, "light");
  assert.equal(seasonalResolved.effectiveMotion, true);

  // Disabled or deleted theme resolves to seasonal when seasonalEnabled, else default
  const disabledFallback = resolveActiveTheme(
    { themeKey: "den-long", themeMode: "DARK", backgroundMotion: true },
    appearance,
    { now: new Date("2026-12-17T06:00:00Z") },
  );
  assert.equal(disabledFallback.theme.key, "dong");
  assert.equal(disabledFallback.effectiveMode, "dark");

  const seasonalOffAppearance: AppearancePayload = {
    ...appearance,
    appearance: { ...appearance.appearance, seasonalEnabled: false },
  };
  const fallbackDefault = resolveActiveTheme(
    { themeKey: "deleted-slug", themeMode: "SYSTEM", backgroundMotion: true },
    seasonalOffAppearance,
    { prefersDark: true },
  );
  assert.equal(fallbackDefault.theme.key, "default");
  assert.equal(fallbackDefault.effectiveMode, "dark");

  // prefers-reduced-motion ALWAYS disables effectiveMotion even if user enabled backgroundMotion
  const reduced = resolveActiveTheme(
    { themeKey: "sen-hong", themeMode: "LIGHT", backgroundMotion: true },
    appearance,
    { prefersReducedMotion: true },
  );
  assert.equal(reduced.theme.key, "sen-hong");
  assert.equal(reduced.effectiveMotion, false);
});

test("applyResolvedThemeToDocument writes data-theme, data-mode, data-bg-motion, and CSS variables safely", () => {
  const dataset: Record<string, string | undefined> = {};
  const styles = new Map<string, string>();
  const mockDoc = {
    documentElement: {
      dataset,
      style: {
        setProperty: (k: string, v: string) => { styles.set(k, v); },
        removeProperty: (k: string) => { styles.delete(k); },
      },
    },
  };

  const lotus = makeTheme("sen-hong", { order: 1 });
  const appearance: AppearancePayload = {
    themes: [DEFAULT_THEME, lotus],
    appearance: { seasonalEnabled: false, activeSeasonalThemeKey: null, defaultThemeKey: "default" },
    resolvedSeasonalThemeKey: null,
  };

  const resolved = resolveActiveTheme(
    { themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: true },
    appearance,
    { prefersReducedMotion: false },
  );
  applyResolvedThemeToDocument(resolved, mockDoc, true);
  assert.equal(dataset.theme, "sen-hong");
  assert.equal(dataset.mode, "dark");
  assert.equal(dataset.motif, "sen-hong");
  assert.equal(dataset.bgMotion, "on");
  assert.equal(dataset.themeCustom, "1");
  assert.match(styles.get("--sv-t-primary") ?? "", /^light-dark\(#b8295c, #f9a8c9\)$/);

  // Non-light-dark browser fallback resolves flat dark hex tokens
  applyResolvedThemeToDocument(resolved, mockDoc, false);
  assert.equal(styles.get("--sv-t-primary"), "#f9a8c9");
  assert.equal(styles.get("--sv-t-page"), "#130910");

  // Stock default theme + SYSTEM clears data-mode and custom CSS vars
  const resolvedDefault = resolveActiveTheme(
    { themeKey: "default", themeMode: "SYSTEM", backgroundMotion: false },
    appearance,
  );
  applyResolvedThemeToDocument(resolvedDefault, mockDoc, true);
  assert.equal(dataset.theme, "default");
  assert.equal(dataset.mode, undefined);
  assert.equal(dataset.bgMotion, "off");
  assert.equal(dataset.themeCustom, undefined);
  assert.equal(styles.size, 0);
});

test("storage helpers round-trip theme preferences and keep legacy signvoice-theme synced", () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
  writeStoredThemePreferences(
    { themeKey: "bien-xanh", themeMode: "DARK", backgroundMotion: false },
    store,
  );
  assert.equal(map.get(APPEARANCE_THEME_KEY), "bien-xanh");
  assert.equal(map.get(THEME_KEY), "dark");
  assert.equal(map.get(BG_MOTION_KEY), "0");
  assert.deepEqual(readStoredThemePreferences(store), {
    themeKey: "bien-xanh",
    themeMode: "DARK",
    backgroundMotion: false,
  });

  writeStoredThemePreferences(
    { themeKey: "seasonal", themeMode: "SYSTEM", backgroundMotion: true },
    store,
  );
  assert.equal(map.has(THEME_KEY), false);
  assert.deepEqual(readStoredThemePreferences(store), {
    themeKey: "seasonal",
    themeMode: "SYSTEM",
    backgroundMotion: true,
  });
});

test("fetchPublicAppearance falls back silently to built-in default on missing route (404/501/network)", async () => {
  const missing = await fetchPublicAppearance(
    async () => new Response(JSON.stringify({ success: false }), { status: 404 }),
  );
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.data, DEFAULT_APPEARANCE);
  assert.equal(missing.data.themes.length, 1);
  assert.equal(missing.data.themes[0].key, "default");

  const offline = await fetchPublicAppearance(async () => {
    throw new Error("ECONNREFUSED");
  });
  assert.equal(offline.ok, false);
  assert.deepEqual(offline.data, DEFAULT_APPEARANCE);

  const valid = await fetchPublicAppearance(
    async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            themes: [makeTheme("sen-hong", { order: 1 }), DEFAULT_THEME],
            appearance: { seasonalEnabled: true, activeSeasonalThemeKey: null, defaultThemeKey: "default" },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
  );
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.data.themes.map((t) => t.key), ["default", "sen-hong"]);
});

test("decoders, asset allowlist, draft validation, and high-contrast CSS guardrails hold", () => {
  assert.equal(themeArtworkUrl("../evil"), "/themes/default.svg");
  assert.equal(themeArtworkUrl("sen-hong"), "/themes/sen-hong.svg");
  assert.equal(themeMotifUrl("none"), null);
  assert.equal(themeMotifUrl("den-long"), "/themes/motif-den-long.svg");
  assert.equal(themeMotifUrl("invalid"), null);

  assert.deepEqual(
    decodeUserThemeSettings({ themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: false }),
    { themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: false },
  );
  assert.equal(decodeAppearancePayload({ themes: [] }), undefined);
  assert.equal(decodeAdminThemeList([DEFAULT_THEME])?.length, 1);

  const draft = createEmptyThemeDraft("sen-hong");
  assert.equal(validateThemeDraft(draft, true), "invalidKey");
  draft.key = "seasonal";
  assert.equal(validateThemeDraft(draft, true), "invalidKey");
  draft.key = "hoa-mai";
  assert.equal(validateThemeDraft(draft, true), "nameRequired");
  draft.name = "Hoa mai";
  assert.equal(validateThemeDraft(draft, true), null);
  draft.kind = "SEASONAL";
  assert.equal(validateThemeDraft(draft, true), "seasonRequired");
  draft.season = "SPRING";
  assert.equal(validateThemeDraft(draft, true), null);
  draft.palette.light.primary = "not-a-hex";
  assert.equal(validateThemeDraft(draft, true), "invalidHex");

  const tokensCss = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  assert.match(tokensCss, /@media \(prefers-contrast: more\), \(forced-colors: active\)/);
  assert.match(tokensCss, /:root\[data-theme-custom="1"\]/);
});
