import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import {
  ACCOUNT_THEME_SETTINGS_EVENT,
  getThemeEditSeq,
  loadDisplayPrefs,
  markThemePreferenceEdited,
  THEME_KEY,
} from "../lib/display-prefs.ts";
import {
  APPEARANCE_THEME_KEY,
  type AppearancePayload,
  applyResolvedThemeToDocument,
  auditThemeContrast,
  BG_MOTION_KEY,
  buildFlatThemeCssVariables,
  buildThemeCssVariables,
  BUILTIN_PALETTES,
  BUILTIN_THEMES,
  BUNDLED_ARTWORK_KEYS,
  contrastRatio,
  createAccountThemeSaveQueue,
  createEmptyThemeDraft,
  currentVietnamSeason,
  DEFAULT_APPEARANCE,
  DEFAULT_THEME,
  decodeAccountThemeEventDetail,
  decodeAdminThemeList,
  decodeAppearancePayload,
  decodeUserThemeSettings,
  fetchPublicAppearance,
  HERO_BACKDROP_GRADIENTS,
  isDefaultStockTheme,
  isPrimaryGradientSafe,
  minGradientContrastRatio,
  parseHexRgb,
  PRIMARY_GRADIENT_MIN_CONTRAST,
  PRIMARY_GRADIENT_SAMPLE_STEPS,
  persistAccountThemeSettings,
  readResolvedThemeCache,
  readStoredThemePreferences,
  RESOLVED_THEME_CACHE_KEY,
  resolveActiveTheme,
  resolveDefaultTheme,
  resolvePrimaryGradientEnd,
  resolveSeasonalTheme,
  resolveThemeWithCache,
  shouldApplyAccountThemeSettings,
  shouldRetainResolvedThemeCache,
  type ThemeAccountSaver,
  type ThemeDto,
  themeArtworkUrl,
  themeHeroBackdropCss,
  themeMotifUrl,
  type UserThemePreferences,
  validateThemeDraft,
  writeResolvedThemeCache,
  writeStoredThemePreferences,
} from "../lib/themes.ts";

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

test("all 17 theme SVG illustrations and 17 background motifs exist, match Flutter assets, and stay under 60 KB", () => {
  assert.equal(BUNDLED_ARTWORK_KEYS.length, 17);
  const expectedNewKeys = [
    "trang-ram",
    "ca-phe",
    "rung-tre",
    "bang-lang",
    "dieu-giay",
    "vinh-da",
    "dem-sao",
    "hoa-mai",
  ];
  assert.deepEqual(BUNDLED_ARTWORK_KEYS.slice(9), expectedNewKeys);

  const pubspec = readFileSync(new URL("../../../pubspec.yaml", import.meta.url), "utf8");
  assert.match(pubspec, /- assets\/themes\//);

  for (const key of BUNDLED_ARTWORK_KEYS) {
    if (key !== "default") {
      assert.notEqual(
        BUILTIN_PALETTES[key].dark.background.toLowerCase(),
        BUILTIN_PALETTES.default.dark.background.toLowerCase(),
        `Non-default theme "${key}" must use hue-tinted dark background`,
      );
      assert.notEqual(
        BUILTIN_PALETTES[key].light.background.toLowerCase(),
        BUILTIN_PALETTES.default.light.background.toLowerCase(),
        `Non-default theme "${key}" must use hue-tinted light background`,
      );
    }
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
  assert.match(styles.get("--sv-t-primary") ?? "", /^light-dark\(#9d174d, #f9a8d4\)$/);
  assert.match(styles.get("--sv-t-gradient") ?? "", /^linear-gradient\(135deg,/);

  // Non-light-dark browser fallback resolves flat dark hex tokens
  applyResolvedThemeToDocument(resolved, mockDoc, false);
  assert.equal(styles.get("--sv-t-primary"), "#f9a8d4");
  assert.equal(styles.get("--sv-t-page"), "#12060d");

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

test("fetchPublicAppearance falls back silently to built-in 17-theme catalog on missing route (404/501/network)", async () => {
  const missing = await fetchPublicAppearance(
    async () => new Response(JSON.stringify({ success: false }), { status: 404 }),
  );
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.data, DEFAULT_APPEARANCE);
  assert.equal(missing.data.themes.length, 17);
  assert.equal(missing.data.themes[0].key, "default");
  assert.deepEqual(
    missing.data.themes.slice(9).map((t) => t.key),
    ["trang-ram", "ca-phe", "rung-tre", "bang-lang", "dieu-giay", "vinh-da", "dem-sao", "hoa-mai"],
  );
  assert.equal(
    resolveActiveTheme(
      { themeKey: "default", themeMode: "LIGHT", backgroundMotion: true },
      missing.data,
    ).theme.key,
    "default",
  );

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

  // Blocker 1 & 5 structural invariants: explicit ghost/retry backgrounds & native radiogroups.
  const buttonTsx = readFileSync(new URL("../components/ui-app/button.tsx", import.meta.url), "utf8");
  assert.match(buttonTsx, /ghost:\s*"border-0 bg-transparent/);
  const reviewCss = readFileSync(new URL("../components/home-review-card.css", import.meta.url), "utf8");
  assert.match(reviewCss, /\.home-review-stale-retry\s*\{[^}]*background:\s*var\(--ui-card\)/);
  const pickerTsx = readFileSync(new URL("../components/theme-picker.tsx", import.meta.url), "utf8");
  assert.match(pickerTsx, /role="radiogroup"/);
  assert.match(pickerTsx, /type="radio"/);
  assert.doesNotMatch(pickerTsx, /aria-pressed/);
});

test("configured defaultThemeKey is honoured for preference 'default' and ignores disabled/seasonal defaults", () => {
  const lotus = makeTheme("sen-hong", { order: 1, kind: "STANDARD" });
  const spring = makeTheme("xuan", { order: 5, kind: "SEASONAL", season: "SPRING" });
  const disabledLantern = makeTheme("den-long", { order: 2, kind: "STANDARD", enabled: false });

  const configuredAppearance: AppearancePayload = {
    themes: [DEFAULT_THEME, lotus, disabledLantern, spring],
    appearance: {
      seasonalEnabled: true,
      activeSeasonalThemeKey: null,
      defaultThemeKey: "sen-hong",
    },
    resolvedSeasonalThemeKey: null,
  };

  assert.equal(resolveDefaultTheme(configuredAppearance).key, "sen-hong");
  const resolved = resolveActiveTheme(
    { themeKey: "default", themeMode: "LIGHT", backgroundMotion: true },
    configuredAppearance,
    { now: new Date("2026-12-17T06:00:00Z") },
  );
  assert.equal(resolved.theme.key, "sen-hong");

  // Non-standard (seasonal) or disabled defaultThemeKey falls back to built-in default
  const seasonalDefault: AppearancePayload = {
    ...configuredAppearance,
    appearance: { ...configuredAppearance.appearance, defaultThemeKey: "xuan" },
  };
  assert.equal(resolveDefaultTheme(seasonalDefault).key, "default");
  const disabledDefault: AppearancePayload = {
    ...configuredAppearance,
    appearance: { ...configuredAppearance.appearance, defaultThemeKey: "den-long" },
  };
  assert.equal(resolveDefaultTheme(disabledDefault).key, "default");

  // Backend resolvedSeasonalThemeKey falling back to a STANDARD theme must not masquerade as SEASONAL
  const standardFallbackSeasonal: AppearancePayload = {
    themes: [DEFAULT_THEME, lotus],
    appearance: { seasonalEnabled: true, activeSeasonalThemeKey: null, defaultThemeKey: "sen-hong" },
    resolvedSeasonalThemeKey: "sen-hong",
  };
  assert.equal(resolveSeasonalTheme(standardFallbackSeasonal, new Date("2026-12-17T06:00:00Z")), null);
});

test("first paint ignores previously cached account palettes", () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };

  const lotus = makeTheme("sen-hong", { order: 1 });
  assert.equal(isDefaultStockTheme(DEFAULT_THEME), true);
  assert.equal(isDefaultStockTheme(lotus), false);

  writeResolvedThemeCache(lotus, store);
  assert.equal(readResolvedThemeCache(store)?.theme.key, "sen-hong");
  assert.equal(readResolvedThemeCache(store)?.selectedKey, "sen-hong");
  assert.equal(JSON.parse(map.get(RESOLVED_THEME_CACHE_KEY) ?? "{}").custom, true);

  // Customized "default" palette must keep custom: true and apply boot CSS vars
  const customDefault: ThemeDto = {
    ...DEFAULT_THEME,
    palette: {
      ...DEFAULT_THEME.palette,
      light: { ...DEFAULT_THEME.palette.light, primary: "#6d28d9" },
    },
  };
  assert.equal(isDefaultStockTheme(customDefault), false);
  writeResolvedThemeCache(customDefault, store, "default");
  assert.equal(JSON.parse(map.get(RESOLVED_THEME_CACHE_KEY) ?? "{}").custom, true);
  assert.equal(readResolvedThemeCache(store)?.theme.palette.light.primary, "#6d28d9");
  assert.equal(readResolvedThemeCache(store)?.selectedKey, "default");

  // Execute the actual inline boot script from app/layout.tsx against customized default
  const layoutSrc = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
  const match = layoutSrc.match(/const themeScript = `([\s\S]*?)`;/);
  assert.ok(match, "themeScript should exist in app/layout.tsx");
  const bootCode = match[1].replace(/\\\\/g, "\\");

  const runBoot = () => {
    const dataset: Record<string, string> = {};
    const props = new Map<string, string>();
    const fn = new Function(
      "document",
      "localStorage",
      "sessionStorage",
      "location",
      "matchMedia",
      "CSS",
      bootCode,
    );
    fn(
      {
        documentElement: {
          dataset,
          style: {
            setProperty: (k: string, v: string) => props.set(k, v),
            removeProperty: (k: string) => props.delete(k),
          },
        },
      },
      store,
      { getItem: () => "1", setItem: () => {} },
      { pathname: "/app", search: "" },
      () => ({ matches: false }),
      { supports: () => true },
    );
    return { dataset, props };
  };

  const customBoot = runBoot();
  assert.equal(customBoot.dataset.theme, "default");
  assert.equal(customBoot.dataset.themeCustom, undefined);
  assert.equal(customBoot.props.size, 0);

  // Stock default writes custom: false and does not set themeCustom
  writeResolvedThemeCache(DEFAULT_THEME, store);
  assert.equal(JSON.parse(map.get(RESOLVED_THEME_CACHE_KEY) ?? "{}").custom, false);
  const stockBoot = runBoot();
  assert.equal(stockBoot.dataset.theme, "default");
  assert.equal(stockBoot.dataset.themeCustom, undefined);
  assert.equal(stockBoot.props.size, 0);
});

test("account theme sync scopes stale-read suppression to request + account and never reports rejected fields synced", async () => {
  // 1. Guest edit followed by client-side sign-in must NOT suppress the new account's settings read.
  const guestEditSeq = markThemePreferenceEdited({ themeMode: "LIGHT" });
  assert.equal(
    shouldApplyAccountThemeSettings(
      decodeAccountThemeEventDetail({
        settings: { themeKey: "bien-xanh", themeMode: "DARK", backgroundMotion: false },
        accountId: "user-a",
        editSeq: guestEditSeq,
      }),
      {
        activeAccountId: "user-a",
        currentEditSeq: getThemeEditSeq(),
        lastEditedAccountId: null,
        lastEditedSeq: guestEditSeq,
      },
    ),
    true,
  );

  // 2. An edit AFTER a settings request started suppresses that stale response.
  const beforeEdit = getThemeEditSeq();
  const afterEdit = markThemePreferenceEdited({ themeMode: "DARK" });
  assert.equal(
    shouldApplyAccountThemeSettings(
      decodeAccountThemeEventDetail({
        settings: { themeKey: "default", themeMode: "LIGHT" },
        accountId: "user-a",
        editSeq: beforeEdit,
      }),
      {
        activeAccountId: "user-a",
        currentEditSeq: afterEdit,
        lastEditedAccountId: "user-a",
        lastEditedSeq: afterEdit,
      },
    ),
    false,
  );

  // Logout and account changes both invalidate responses for the old owner.
  const late = decodeAccountThemeEventDetail({
    settings: { themeKey: "sen-hong" }, accountId: "user-a", editSeq: afterEdit,
  });
  for (const activeAccountId of [null, "user-b"]) {
    assert.equal(shouldApplyAccountThemeSettings(late, {
      activeAccountId, currentEditSeq: afterEdit, lastEditedAccountId: null, lastEditedSeq: 0,
    }), false);
  }

  // 3. Stale event for user-a is rejected when user-b is active.
  assert.equal(
    shouldApplyAccountThemeSettings(
      decodeAccountThemeEventDetail({
        settings: { themeKey: "den-long" },
        accountId: "user-a",
        editSeq: afterEdit,
      }),
      {
        activeAccountId: "user-b",
        currentEditSeq: afterEdit,
        lastEditedAccountId: "user-a",
        lastEditedSeq: afterEdit,
      },
    ),
    false,
  );

  // 4. A mode edit preserves palette and motion across late reads, failed reads and reloads.
  const dispatched: unknown[] = [];
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = {
    documentElement: {
      dataset: {},
      style: { setProperty: () => {}, removeProperty: () => {} },
    },
  };
  (globalThis as { window?: unknown }).window = {
    localStorage: { setItem: () => {}, removeItem: () => {} },
    dispatchEvent: (ev: Event) => {
      if (ev.type === ACCOUNT_THEME_SETTINGS_EVENT && ev instanceof CustomEvent) {
        dispatched.push(ev.detail);
      }
      return true;
    },
  };
  try {
    for (const failed of [false, true]) {
      const server = { themeKey: "sen-hong", themeMode: "LIGHT", theme: "LIGHT", backgroundMotion: false };
      const snapshot = { ...server };
      const loading = loadDisplayPrefs(async () => {
        if (failed) throw new Error("offline");
        return snapshot;
      }, () => true, "user-a");
      if (failed) await loading;
      const patch = { themeMode: "DARK" } as const;
      markThemePreferenceEdited(patch);
      const local = { themeKey: "default", backgroundMotion: true, ...patch };
      const saved = await persistAccountThemeSettings(async body => {
        assert.deepEqual(body, { themeMode: "DARK", theme: "DARK" });
        Object.assign(server, body);
      }, local, patch, () => false);
      assert.equal(saved, true);
      await loading;
      const expected = { themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: false };
      if (!failed) {
        const late = decodeAccountThemeEventDetail(dispatched.pop());
        assert.equal(late.editSeq, getThemeEditSeq());
        assert.deepEqual({ ...local, ...late.settings }, expected);
      }
      assert.equal(dispatched.length, 0);
      await loadDisplayPrefs(async () => server, () => true, "user-a");
      assert.deepEqual(decodeAccountThemeEventDetail(dispatched.pop()).settings, expected);
    }

    await loadDisplayPrefs(
      async () => ({ fontSize: 16, themeKey: "bien-xanh", themeMode: "DARK" }),
      () => true,
      "user-b",
    );
    assert.equal(dispatched.length, 1);
    const decoded = decodeAccountThemeEventDetail(dispatched[0]);
    assert.equal(decoded.accountId, "user-b");
    assert.equal(decoded.settings.themeKey, "bien-xanh");
  } finally {
    (globalThis as { window?: unknown }).window = origWindow;
    (globalThis as { document?: unknown }).document = origDoc;
  }

  // 5. persistAccountThemeSettings: 400 on rejected themeKey does NOT retry mode or claim synced.
  const calls: Record<string, unknown>[] = [];
  const badKeyOk = await persistAccountThemeSettings(
    async (body) => {
      calls.push(body);
      throw { status: 400 };
    },
    { themeKey: "rejected-slug", themeMode: "DARK", backgroundMotion: true },
    { themeKey: "rejected-slug" },
    (err) => (err as { status?: number })?.status === 400,
  );
  assert.equal(badKeyOk, false);
  assert.equal(calls.length, 1);

  // 6. 400 on mode change retries legacy { theme } best-effort, but STILL returns false (unsaved fields not synced).
  const modeCalls: Record<string, unknown>[] = [];
  const legacyModeOk = await persistAccountThemeSettings(
    async (body) => {
      modeCalls.push(body);
      if ("themeMode" in body) throw { status: 400 };
      return { theme: body.theme };
    },
    { themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: false },
    { themeMode: "DARK" },
    (err) => (err as { status?: number })?.status === 400,
  );
  assert.equal(legacyModeOk, false);
  assert.equal(modeCalls.length, 2);
  assert.deepEqual(modeCalls[1], { theme: "DARK" });

  // 7. Full 200 PATCH returns true.
  const fullOk = await persistAccountThemeSettings(
    async () => ({ ok: true }),
    { themeKey: "sen-hong", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "sen-hong" },
    () => false,
  );
  assert.equal(fullOk, true);
});

test("R2 Blocker 1: indirect selections (seasonal and configured default) retain cache when settings arrive before appearance", () => {
  const map = new Map<string, string>();
  const store = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
  const winter = makeTheme("dong", { kind: "SEASONAL", season: "WINTER", order: 8 });
  const lotus = makeTheme("sen-hong", { kind: "STANDARD", order: 1 });
  const appearance: AppearancePayload = {
    themes: [DEFAULT_THEME, lotus, winter],
    appearance: {
      seasonalEnabled: true,
      activeSeasonalThemeKey: "dong",
      defaultThemeKey: "sen-hong",
    },
    resolvedSeasonalThemeKey: "dong",
  };

  const layoutSrc = readFileSync(new URL("./layout.tsx", import.meta.url), "utf8");
  const match = layoutSrc.match(/const themeScript = `([\s\S]*?)`;/);
  assert.ok(match, "themeScript should exist in app/layout.tsx");
  const bootCode = match[1].replace(/\\\\/g, "\\");
  const runBoot = () => {
    const dataset: Record<string, string> = {};
    const props = new Map<string, string>();
    const fn = new Function(
      "document",
      "localStorage",
      "sessionStorage",
      "location",
      "matchMedia",
      "CSS",
      bootCode,
    );
    fn(
      {
        documentElement: {
          dataset,
          style: {
            setProperty: (k: string, v: string) => props.set(k, v),
            removeProperty: (k: string) => props.delete(k),
          },
        },
      },
      store,
      { getItem: () => "1", setItem: () => {} },
      { pathname: "/app", search: "" },
      () => ({ matches: false }),
      { supports: () => true },
    );
    return { dataset, props };
  };

  // Case A: seasonal -> dong (boot -> hydrate -> settings arrives before appearance -> appearance arrives)
  const seasonalPrefs: UserThemePreferences = {
    themeKey: "seasonal",
    themeMode: "LIGHT",
    backgroundMotion: true,
  };
  writeStoredThemePreferences(seasonalPrefs, store);
  writeResolvedThemeCache(winter, store, "seasonal");

  const seasonalBoot = runBoot();
  assert.equal(seasonalBoot.dataset.theme, "default");
  assert.equal(seasonalBoot.dataset.themeCustom, undefined);

  let cache = readResolvedThemeCache(store);
  assert.equal(cache?.selectedKey, "seasonal");
  assert.equal(cache?.theme.key, "dong");

  // Hydrated before settings or appearance
  const seasonalHydrated = resolveThemeWithCache(seasonalPrefs, DEFAULT_APPEARANCE, {
    appearanceLoaded: false,
    cachedTheme: cache,
  });
  assert.equal(seasonalHydrated.theme.key, "dong");

  // Signed-in settings arrive first with unchanged "seasonal" preference
  cache = shouldRetainResolvedThemeCache(cache, "seasonal") ? cache : null;
  assert.ok(cache, "Unchanged seasonal preference must retain cached dong theme");
  const seasonalAfterSettings = resolveThemeWithCache(seasonalPrefs, DEFAULT_APPEARANCE, {
    appearanceLoaded: false,
    cachedTheme: cache,
  });
  assert.equal(seasonalAfterSettings.theme.key, "dong");

  // Appearance resolves later
  const seasonalAfterAppearance = resolveThemeWithCache(seasonalPrefs, appearance, {
    appearanceLoaded: true,
    cachedTheme: cache,
  });
  assert.equal(seasonalAfterAppearance.theme.key, "dong");

  // Case B: configured defaultThemeKey ("sen-hong") with preference "default"
  const defaultPrefs: UserThemePreferences = {
    themeKey: "default",
    themeMode: "DARK",
    backgroundMotion: true,
  };
  writeStoredThemePreferences(defaultPrefs, store);
  writeResolvedThemeCache(lotus, store, "default");

  const defaultBoot = runBoot();
  assert.equal(defaultBoot.dataset.theme, "default");
  assert.equal(defaultBoot.dataset.themeCustom, undefined);

  let defaultCache = readResolvedThemeCache(store);
  assert.equal(defaultCache?.selectedKey, "default");
  assert.equal(defaultCache?.theme.key, "sen-hong");

  defaultCache = shouldRetainResolvedThemeCache(defaultCache, "default") ? defaultCache : null;
  assert.ok(defaultCache, "Unchanged configured default preference must retain cached sen-hong theme");
  const defaultAfterSettings = resolveThemeWithCache(defaultPrefs, DEFAULT_APPEARANCE, {
    appearanceLoaded: false,
    cachedTheme: defaultCache,
  });
  assert.equal(defaultAfterSettings.theme.key, "sen-hong");

  const defaultAfterAppearance = resolveThemeWithCache(defaultPrefs, appearance, {
    appearanceLoaded: true,
    cachedTheme: defaultCache,
  });
  assert.equal(defaultAfterAppearance.theme.key, "sen-hong");

  // Case C: genuinely changed preference discards cache so stale theme does not stick
  assert.equal(shouldRetainResolvedThemeCache(defaultCache, "bien-xanh"), false);
  store.setItem(APPEARANCE_THEME_KEY, "bien-xanh");
  const staleBoot = runBoot();
  assert.equal(staleBoot.dataset.theme, "default");
  assert.equal(staleBoot.dataset.themeCustom, undefined);
});

// Exercise the provider callbacks and picker live region without mounting React in Node.
function createPickerProbe() {
  const provider = readFileSync(new URL("../components/theme-provider.tsx", import.meta.url), "utf8");
  const picker = readFileSync(new URL("../components/theme-picker.tsx", import.meta.url), "utf8");
  const callbacks = provider.slice(provider.indexOf("const openPicker ="), provider.indexOf("const motifUrl ="));
  const status = picker.match(/data-testid="theme-picker-status">\s*\{([\s\S]*?)\}\s*<\/div>/);
  assert.ok(status);
  const state = {
    saving: false, saveError: false, isSignedIn: true, selectedDisplayName: "", modeLabel: "",
    t: (key: string) => key,
  };
  let open = false;
  const { openPicker, closePicker } = runInNewContext(
    stripTypeScriptTypes(callbacks) + "\n({ openPicker, closePicker })",
    {
      useCallback: (fn: unknown) => fn,
      triggerRef: {}, lastFetchedRef: { current: Date.now() }, refreshAppearance: () => {},
      setSaveError: (error: boolean) => { state.saveError = error; },
      setPickerOpen: (value: boolean) => { open = value; },
    },
  );
  return {
    queue: createAccountThemeSaveQueue(next => Object.assign(state, next)),
    open: () => openPicker({}),
    close: closePicker,
    notice: () => open && runInNewContext(status[1], state),
  };
}

for (const queued of [true, false]) {
  test(`reopened picker shows failed palette after a ${queued ? "queued" : "later"} mode save`, async () => {
    const { queue, open, close, notice } = createPickerProbe();
    const prefs = { themeKey: "sen-hong", themeMode: "LIGHT", backgroundMotion: true } as const;
    const dark = { ...prefs, themeMode: "DARK" } as const;
    const sent: unknown[] = [];
    queue.bind({ accountId: "a", isSignedIn: true, save: async (_, patch) => {
      sent.push(patch);
      return sent.length !== 1;
    } });
    open();
    const first = queue.enqueue(prefs, { themeKey: prefs.themeKey });
    if (!queued) await first;
    await queue.enqueue(dark, { themeMode: "DARK" });
    assert.equal(notice(), "themeSaveFallbackNotice");
    close();
    assert.equal(notice(), false);
    open();
    assert.equal(notice(), "themeSaveFallbackNotice");
    assert.deepEqual([...sent], [{ themeKey: "sen-hong" }, { themeMode: "DARK" }]);
    if (queued) {
      await queue.enqueue(dark, { themeKey: prefs.themeKey });
    } else {
      queue.bind({ accountId: "b", isSignedIn: true, save: async (_, patch) => {
        sent.push(patch);
        return true;
      } });
      await queue.enqueue({ ...dark, themeKey: "default" }, { themeMode: "DARK" });
      assert.deepEqual(sent.at(-1), { themeMode: "DARK" });
    }
    assert.equal(notice(), "themePickerSelectedAccount");
  });
}

test("R2 Blocker 2: account theme save queue serializes delayed writes, coalesces rapid picks, and isolates account switches", async () => {
  const statusLog: { saving: boolean; saveError: boolean }[] = [];
  let status = { saving: false, saveError: false };
  const queue = createAccountThemeSaveQueue((next) => {
    status = next;
    statusLog.push(next);
  });

  // 1. Reviewer probe: hold dong before applying, select sen-hong, verify no concurrent write,
  // release dong, verify final remote is sen-hong and status settles cleanly.
  const remoteByAccount = new Map<string, Record<string, unknown>>();
  const sentOrder: { accountId: string; themeKey: string }[] = [];
  let releaseDong: (() => void) | null = null;
  let dongStarted!: () => void;
  const dongStartedPromise = new Promise<void>((r) => {
    dongStarted = r;
  });

  const makeSaver = (accountId: string, holdKey?: string): ThemeAccountSaver => ({
    accountId,
    isSignedIn: true,
    save: (prefs, patch) =>
      persistAccountThemeSettings(
        async (body) => {
          const key = String(body.themeKey);
          sentOrder.push({ accountId, themeKey: key });
          if (holdKey && key === holdKey && !releaseDong) {
            dongStarted();
            await new Promise<void>((resolve) => {
              releaseDong = resolve;
            });
          }
          if (key === "bad-key") throw { status: 400 };
          remoteByAccount.set(accountId, body);
          return body;
        },
        prefs,
        patch,
        (err) => (err as { status?: number })?.status === 400,
      ),
  });

  const saverA = makeSaver("user-a", "dong");
  queue.bind(saverA);

  const p1 = queue.enqueue(
    { themeKey: "dong", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "dong" },
  );
  await dongStartedPromise;
  assert.equal(status.saving, true);
  assert.equal(sentOrder.length, 1);

  // Rapid intermediate picks while dong is held -> coalesced to final sen-hong + DARK
  const p2 = queue.enqueue(
    { themeKey: "den-long", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "den-long" },
  );
  const p3 = queue.enqueue(
    { themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: false },
    { themeKey: "sen-hong", themeMode: "DARK", backgroundMotion: false },
  );
  // Still only 1 in-flight request; saving must stay true until sen-hong actually persists
  assert.equal(sentOrder.length, 1);
  assert.equal(status.saving, true);
  assert.equal(status.saveError, false);

  // Release held dong write
  const finishDong = releaseDong as (() => void) | null;
  assert.ok(finishDong);
  finishDong();
  await Promise.all([p1, p2, p3]);

  assert.deepEqual(sentOrder, [
    { accountId: "user-a", themeKey: "dong" },
    { accountId: "user-a", themeKey: "sen-hong" },
  ]);
  assert.equal(remoteByAccount.get("user-a")?.themeKey, "sen-hong");
  assert.equal(remoteByAccount.get("user-a")?.themeMode, "DARK");
  assert.equal(status.saving, false);
  assert.equal(status.saveError, false);

  // 2. Account switch while user-a has a delayed write + pending write:
  // pending user-a write must be cancelled (never written to user-b), user-b saves immediately,
  // and late completion of user-a must not clobber user-b status.
  sentOrder.length = 0;
  releaseDong = null;
  let holdA2!: () => void;
  const holdA2Started = new Promise<void>((r) => {
    holdA2 = r;
  });
  let releaseA2!: () => void;
  const saverADelayed: ThemeAccountSaver = {
    accountId: "user-a",
    isSignedIn: true,
    save: async (prefs) => {
      sentOrder.push({ accountId: "user-a", themeKey: prefs.themeKey });
      holdA2();
      await new Promise<void>((resolve) => {
        releaseA2 = resolve;
      });
      return false; // Simulate late failure after switching away
    },
  };
  const saverB = makeSaver("user-b");

  queue.bind(saverADelayed);
  const pa1 = queue.enqueue(
    { themeKey: "dong", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "dong" },
  );
  await holdA2Started;
  const pa2 = queue.enqueue(
    { themeKey: "ruong-bac-thang", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "ruong-bac-thang" },
  );

  // Switch to user-b before user-a finishes
  queue.bind(saverB);
  await pa2; // Cancelled pending write resolves cleanly without hanging
  assert.equal(status.saving, false);
  assert.equal(status.saveError, false);

  // user-b writes independently without being blocked by user-a
  await queue.enqueue(
    { themeKey: "bien-xanh", themeMode: "DARK", backgroundMotion: true },
    { themeKey: "bien-xanh" },
  );
  assert.equal(remoteByAccount.get("user-b")?.themeKey, "bien-xanh");
  assert.equal(status.saving, false);
  assert.equal(status.saveError, false);

  // Late failure of user-a's orphaned write must NOT flip user-b's saveError
  releaseA2();
  await pa1;
  assert.equal(status.saving, false);
  assert.equal(status.saveError, false);
  assert.deepEqual(sentOrder, [
    { accountId: "user-a", themeKey: "dong" },
    { accountId: "user-b", themeKey: "bien-xanh" },
  ]);

  // 3. Failed final write sets saveError: true; subsequent valid write clears it
  await queue.enqueue(
    { themeKey: "bad-key", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "bad-key" },
  );
  assert.equal(status.saving, false);
  assert.equal(status.saveError, true);

  await queue.enqueue(
    { themeKey: "sen-hong", themeMode: "LIGHT", backgroundMotion: true },
    { themeKey: "sen-hong" },
  );
  assert.equal(status.saving, false);
  assert.equal(status.saveError, false);
  assert.ok(statusLog.length > 0);
});

test("decodeAppearancePayload accepts THEMEBE-FIX1 compact public palette tokens alongside full keys", () => {
  const lotus = BUILTIN_PALETTES["sen-hong"];
  const compact = (m: typeof lotus.light) => ({
    p: m.primary,
    pc: m.primaryContrast,
    a: m.accent,
    s: m.surface,
    sa: m.surfaceAlt,
    bg: m.background,
    t: m.text,
    mt: m.mutedText,
    b: m.border,
  });
  const decoded = decodeAppearancePayload({
    seasonalEnabled: true,
    activeSeasonalThemeKey: null,
    defaultThemeKey: "default",
    resolvedSeasonalThemeKey: null,
    themes: [
      {
        key: "sen-hong",
        name: "Sen hồng",
        tagline: "Gọn nhẹ",
        order: 1,
        enabled: true,
        kind: "STANDARD",
        season: null,
        artworkKey: "sen-hong",
        motif: "sen-hong",
        palette: { light: compact(lotus.light), dark: compact(lotus.dark) },
      },
    ],
  });
  assert.ok(decoded, "Compact palette payload must decode cleanly");
  assert.equal(decoded.themes.length, 1);
  assert.deepEqual(decoded.themes[0].palette, lotus);
});

test("THEMEMOREUI: header theme button is removed while profile entry, hero bands, gradients, and 17 built-in themes hold", () => {
  assert.equal(BUILTIN_THEMES.length, 17);
  for (let i = 0; i < 8; i++) {
    assert.equal(BUILTIN_THEMES[9 + i].order, 9 + i);
    assert.equal(BUILTIN_THEMES[9 + i].kind, "STANDARD");
  }

  assert.equal(
    existsSync(new URL("../components/theme-picker-button.tsx", import.meta.url)),
    false,
    "theme-picker-button.tsx must be deleted",
  );
  const appShell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  const adminShell = readFileSync(
    new URL("./(app)/app/quan-tri/admin-shell.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(appShell, /AppThemeButton|header-theme-button|theme-picker-button/);
  assert.doesNotMatch(adminShell, /AppThemeButton|header-theme-button|theme-picker-button/);

  const appearancePanel = readFileSync(
    new URL("./(app)/app/ho-so/panels/appearance-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(appearancePanel, /profile-open-theme-picker/);

  const homePage = readFileSync(new URL("./(app)/app/home-page.tsx", import.meta.url), "utf8");
  const profilePage = readFileSync(new URL("./(app)/app/ho-so/page.tsx", import.meta.url), "utf8");
  assert.match(homePage, /data-testid="home-theme-hero"/);
  assert.match(profilePage, /data-testid="profile-theme-hero"/);

  const tokensCss = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  assert.match(tokensCss, /--sv-primary-gradient:\s*none/);
  assert.match(tokensCss, /\.sv-hero-art/);
});

test("THEMEMOREUIFIX1 B1: primary gradient falls back to solid primary in themes.ts when any gradient stop fails AA", async () => {
  const { isPrimaryGradientSafe: checkSafe } = await import("../lib/themes.ts");
  assert.equal(typeof checkSafe, "function");

  // 1. All 17 built-in themes pass full-gradient sampling in light and dark modes
  for (const key of BUNDLED_ARTWORK_KEYS) {
    for (const mode of ["light", "dark"] as const) {
      const m = BUILTIN_PALETTES[key][mode];
      assert.ok(
        minGradientContrastRatio(m.primary, m.accent, m.primaryContrast) >=
          PRIMARY_GRADIENT_MIN_CONTRAST,
        `Built-in ${key}.${mode} gradient should maintain >= ${PRIMARY_GRADIENT_MIN_CONTRAST}:1 across all stops`,
      );
      assert.equal(resolvePrimaryGradientEnd(m), m.accent);
    }
  }

  // 2. Reviewer's valid custom palette case: primary #0f766e + white label + white accent
  const unsafeWhiteAccent = {
    light: {
      ...BUILTIN_PALETTES.default.light,
      primary: "#0f766e",
      primaryContrast: "#ffffff",
      accent: "#ffffff",
    },
    dark: {
      ...BUILTIN_PALETTES.default.dark,
      primary: "#93b4ff",
      primaryContrast: "#0b1228",
      accent: "#0b1228",
    },
  };
  assert.equal(isPrimaryGradientSafe("#0f766e", "#ffffff", "#ffffff"), false);
  assert.equal(resolvePrimaryGradientEnd(unsafeWhiteAccent.light), "#0f766e");
  assert.equal(resolvePrimaryGradientEnd(unsafeWhiteAccent.dark), "#93b4ff");

  // Both light and dark unsafe -> buildThemeCssVariables & buildFlatThemeCssVariables emit solid fallback (`none`)
  const bothUnsafeVars = buildThemeCssVariables(unsafeWhiteAccent);
  assert.equal(bothUnsafeVars["--sv-t-gradient"], "none");
  assert.equal(buildFlatThemeCssVariables(unsafeWhiteAccent.light, "light")["--sv-t-gradient"], "none");
  assert.equal(buildFlatThemeCssVariables(unsafeWhiteAccent.dark, "dark")["--sv-t-gradient"], "none");

  // Mixed: light unsafe (#0f766e + #ffffff accent), dark safe -> light stop collapses to #0f766e while dark keeps safe gradient
  const mixedPalette = {
    light: unsafeWhiteAccent.light,
    dark: BUILTIN_PALETTES.default.dark,
  };
  const mixedVars = buildThemeCssVariables(mixedPalette);
  assert.equal(
    mixedVars["--sv-t-gradient"],
    "linear-gradient(135deg, light-dark(#0f766e, #93b4ff) 0%, light-dark(#0f766e, #5eead4) 100%)",
  );
  assert.equal(buildFlatThemeCssVariables(mixedPalette.light, "light")["--sv-t-gradient"], "none");
  assert.match(
    buildFlatThemeCssVariables(mixedPalette.dark, "dark")["--sv-t-gradient"],
    /^linear-gradient\(135deg, #93b4ff 0%, #5eead4 100%\)$/,
  );

  // 3. Mid-gradient sRGB convexity dip: both endpoints pass >= 4.5:1 against dark #0b1228,
  //    but sRGB midpoint (#734d73) between #009a00 and #e600e6 dips to ~2.7:1 (< 4.5:1)!
  assert.ok(contrastRatio("#0b1228", "#009a00") >= 4.5);
  assert.ok(contrastRatio("#0b1228", "#e600e6") >= 4.5);
  assert.ok(minGradientContrastRatio("#009a00", "#e600e6", "#0b1228") < 4.5);
  assert.equal(isPrimaryGradientSafe("#009a00", "#e600e6", "#0b1228"), false);
  const midDipPalette = {
    light: BUILTIN_PALETTES.default.light,
    dark: {
      ...BUILTIN_PALETTES.default.dark,
      primary: "#009a00",
      accent: "#e600e6",
      primaryContrast: "#0b1228",
    },
  };
  assert.equal(buildFlatThemeCssVariables(midDipPalette.dark, "dark")["--sv-t-gradient"], "none");
  assert.equal(
    buildThemeCssVariables(midDipPalette)["--sv-t-gradient"],
    "linear-gradient(135deg, light-dark(#1d4ed8, #009a00) 0%, light-dark(#0f766e, #009a00) 100%)",
  );


  // 5. THEMEMOREUIFIX2 B1 R2 regression: reviewer's exact narrow-dip dark palette
  //    (#00c3db -> #ff24d0 with #0b1228 label passes 17-point sampling at 4.5029
  //    but dips to 4.4845 at 41/64 -> must fall back to solid #00c3db in themes.ts).
  const reviewerR2Dark = {
    primary: "#00c3db",
    accent: "#ff24d0",
    primaryContrast: "#0b1228",
    surface: "#101010",
    surfaceAlt: "#202020",
    background: "#000000",
    text: "#ffffff",
    mutedText: "#dddddd",
    border: "#888888",
  };
  const reviewerR2Palette = {
    light: BUILTIN_PALETTES.default.light,
    dark: reviewerR2Dark,
  };
  assert.equal(auditThemeContrast(reviewerR2Palette).allPass, true);
  assert.ok(PRIMARY_GRADIENT_SAMPLE_STEPS >= 64);
  assert.equal(PRIMARY_GRADIENT_MIN_CONTRAST, 4.7);
  assert.ok(minGradientContrastRatio("#00c3db", "#ff24d0", "#0b1228") < 4.5);
  assert.equal(isPrimaryGradientSafe("#00c3db", "#ff24d0", "#0b1228"), false);
  assert.equal(resolvePrimaryGradientEnd(reviewerR2Dark), "#00c3db");
  assert.equal(buildFlatThemeCssVariables(reviewerR2Dark, "dark")["--sv-t-gradient"], "none");
  assert.equal(
    buildThemeCssVariables(reviewerR2Palette)["--sv-t-gradient"],
    "linear-gradient(135deg, light-dark(#1d4ed8, #00c3db) 0%, light-dark(#0f766e, #00c3db) 100%)",
  );
  assert.equal(
    buildThemeCssVariables({ light: reviewerR2Dark, dark: reviewerR2Dark })["--sv-t-gradient"],
    "none",
  );

  // 6. Seeded property-style test: any accepted gradient has dense-sampled (512 steps,
  //    both 8-bit rounded and continuous sRGB) minimum contrast >= 4.5.
  let seed = 0x51a0cafe;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randByte = (min = 0, max = 255) => min + Math.floor(nextRand() * (max - min + 1));
  const toHex = (r: number, g: number, b: number) =>
    `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  const linearize = (s: number) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  const denseUnroundedMin = (a: [number, number, number], b: [number, number, number], f: [number, number, number]) => {
    const lf = 0.2126 * linearize(f[0] / 255) + 0.7152 * linearize(f[1] / 255) + 0.0722 * linearize(f[2] / 255);
    let min = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= 512; i++) {
      const t = i / 512;
      const lb =
        0.2126 * linearize((a[0] + (b[0] - a[0]) * t) / 255) +
        0.7152 * linearize((a[1] + (b[1] - a[1]) * t) / 255) +
        0.0722 * linearize((a[2] + (b[2] - a[2]) * t) / 255);
      const ratio = (Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05);
      if (ratio < min) min = ratio;
    }
    return min;
  };

  let acceptedCount = 0;
  for (let i = 0; i < 2000; i++) {
    const pRgb: [number, number, number] = [randByte(), randByte(), randByte()];
    const aRgb: [number, number, number] = [randByte(), randByte(), randByte()];
    const fRgb: [number, number, number] =
      i % 2 === 0
        ? [randByte(), randByte(), randByte()]
        : i % 4 === 1
          ? [randByte(0, 28), randByte(0, 28), randByte(0, 36)]
          : [randByte(224, 255), randByte(224, 255), randByte(224, 255)];
    const pHex = toHex(...pRgb);
    const aHex = toHex(...aRgb);
    const fHex = toHex(...fRgb);
    const accepted = isPrimaryGradientSafe(pHex, aHex, fHex);
    if (accepted) {
      acceptedCount++;
      assert.ok(
        minGradientContrastRatio(pHex, aHex, fHex, 512) >= 4.5,
        `Accepted gradient ${pHex} -> ${aHex} on ${fHex} dropped below 4.5 (rounded 512)`,
      );
      assert.ok(
        denseUnroundedMin(pRgb, aRgb, fRgb) >= 4.5,
        `Accepted gradient ${pHex} -> ${aHex} on ${fHex} dropped below 4.5 (unrounded 512)`,
      );
    }
  }
  assert.ok(acceptedCount >= 100, `Expected >= 100 accepted random palettes, got ${acceptedCount}`);
});

test("THEMEMOREUIFIX1 (a)(b) + motion: all 17 heroes use uncropped contain over matching backdrop, subtle 360px motif transform drift, and image hints", () => {
  // All 17 artwork keys have matching hero backdrop gradients
  assert.equal(Object.keys(HERO_BACKDROP_GRADIENTS).length, 17);
  for (const key of BUNDLED_ARTWORK_KEYS) {
    assert.match(themeHeroBackdropCss(key), /^linear-gradient\(180deg,/);
    const motifSvg = readFileSync(new URL(`../public/themes/motif-${key}.svg`, import.meta.url), "utf8");
    assert.match(motifSvg, /viewBox="0 0 360 360"/, `motif-${key}.svg must use subtle 360x360 tile`);
  }

  // Hero CSS uses contain (not cover) so focal art is never cropped at narrow or wide widths
  const appUiCss = readFileSync(new URL("./(app)/app-ui.css", import.meta.url), "utf8");
  const heroImgMatch = appUiCss.match(/\.sv-hero-art img\s*\{([\s\S]*?)\}/);
  assert.ok(heroImgMatch, ".sv-hero-art img rule must exist");
  assert.match(heroImgMatch[1], /object-fit:\s*contain/);
  assert.doesNotMatch(heroImgMatch[1], /object-fit:\s*cover/);

  // Home (desktop + mobile) and profile hero images include loading & decoding hints
  const homePage = readFileSync(new URL("./(app)/app/home-page.tsx", import.meta.url), "utf8");
  const profilePage = readFileSync(new URL("./(app)/app/ho-so/page.tsx", import.meta.url), "utf8");
  assert.equal((homePage.match(/loading="eager"/g) ?? []).length >= 2, true);
  assert.equal((homePage.match(/decoding="async"/g) ?? []).length >= 2, true);
  assert.match(profilePage, /loading="eager"/);
  assert.match(profilePage, /decoding="async"/);

  // Motif animates transform: translate3d on overscanned layer instead of background-position
  const tokensCss = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  assert.match(tokensCss, /\.sv-theme-motif-layer\s*\{[\s\S]*inset:\s*-360px 0 0 -360px/);
  assert.match(tokensCss, /@keyframes sv-motif-drift\s*\{[\s\S]*translate3d\(360px,\s*360px,\s*0\)/);
  assert.doesNotMatch(tokensCss, /@keyframes sv-motif-drift\s*\{[\s\S]*background-position/);
});

test("THEMEMOREUIFIX3: high-contrast resets checked picker full background and hides .sv-hero-art regardless of stylesheet order", () => {
  const pickerCss = readFileSync(new URL("../components/theme-picker.css", import.meta.url), "utf8");
  const hcPickerBlock = pickerCss.slice(pickerCss.indexOf("@media (prefers-contrast: more)"));
  assert.match(
    hcPickerBlock,
    /\.sv-picker-row-card\[data-checked="true"\],\s*\.sv-picker-card\[data-checked="true"\]\s*\{[\s\S]*?\bbackground:\s*var\(--surface\);[\s\S]*?\btransform:\s*none;/,
  );

  const appUiCss = readFileSync(new URL("./(app)/app-ui.css", import.meta.url), "utf8");
  const heroDisplayIdx = appUiCss.indexOf(".sv-hero-art {");
  const heroHideMatch = appUiCss
    .slice(heroDisplayIdx)
    .match(/@media \(prefers-contrast: more\), \(forced-colors: active\)\s*\{\s*\.sv-hero-art\s*\{\s*display:\s*none;\s*\}\s*\}/);
  assert.ok(heroHideMatch, "app-ui.css must hide .sv-hero-art in high contrast after the display rule");

  const tokensCss = readFileSync(new URL("./theme-tokens.css", import.meta.url), "utf8");
  assert.match(tokensCss, /:root \.sv-hero-art\s*\{\s*display:\s*none;/);
});

test("HOMEUI: Home hero structure, theme-coloured communication buttons, and Giao tiếp theme swap maintain >= 4.5:1 across all 17 themes", () => {
  // 1. Every theme x light/dark produces accessible secondary/accent foreground & text vars.
  for (const key of BUNDLED_ARTWORK_KEYS) {
    const palette = BUILTIN_PALETTES[key];
    const ldVars = buildThemeCssVariables(palette);
    assert.ok(ldVars["--sv-t-accent-fg"], `${key} must emit --sv-t-accent-fg`);
    assert.ok(ldVars["--sv-t-accent-text"], `${key} must emit --sv-t-accent-text`);
    assert.ok(ldVars["--sv-t-accent-soft"], `${key} must emit --sv-t-accent-soft`);
    assert.ok(ldVars["--sv-t-accent-soft-fg"], `${key} must emit --sv-t-accent-soft-fg`);

    for (const mode of ["light", "dark"] as const) {
      const m = palette[mode];
      const flat = buildFlatThemeCssVariables(m, mode);
      const accentFg = flat["--sv-t-accent-fg"];
      const accentText = flat["--sv-t-accent-text"];
      assert.ok(
        contrastRatio(m.primaryContrast, m.primary) >= 4.5,
        `${key}.${mode} sign->voice primary button contrast < 4.5`,
      );
      assert.ok(
        contrastRatio(accentFg, m.accent) >= 4.5,
        `${key}.${mode} voice->sign secondary button contrast < 4.5 (${accentFg} on ${m.accent})`,
      );
      assert.ok(
        contrastRatio(accentText, m.surface) >= 4.5 && contrastRatio(accentText, m.surfaceAlt) >= 4.5,
        `${key}.${mode} secondary text contrast < 4.5 (${accentText})`,
      );
    }
  }

  // 2. Home hero includes avatar initial chip, greeting label, single-line ellipsis name, sub-line, and compact art.
  const homePage = readFileSync(new URL("./(app)/app/home-page.tsx", import.meta.url), "utf8");
  assert.match(homePage, /data-testid="home-hero-avatar"/);
  assert.match(homePage, /data-testid="home-hero-greeting"/);
  assert.match(homePage, /data-testid="home-hero-sub"/);
  assert.match(homePage, /dueReviewCount/);
  assert.match(homePage, /streakDays/);

  const homeCss = readFileSync(new URL("./(app)/app/home.css", import.meta.url), "utf8");
  assert.match(homeCss, /\.home-hero-shell \.sv-hero-art\s*\{\s*height:\s*88px;\s*\}/);
  assert.match(homeCss, /\.app-home \.home-hero-name\s*\{[\s\S]*white-space:\s*nowrap;[\s\S]*text-overflow:\s*ellipsis;/);
  // No hard-coded blue/teal on Home communication buttons.
  const featuresBlock = homeCss.slice(homeCss.indexOf(".app-home a.home-feature {"), homeCss.indexOf(".home-dictionary {"));
  assert.doesNotMatch(featuresBlock, /#2563eb|#1d4ed8|#0d8275|#0a6e64|#0f766e|rgba\(255,\s*255,\s*255/i);
  assert.match(featuresBlock, /background-color:\s*var\(--ui-primary\)/);
  assert.match(featuresBlock, /background-image:\s*var\(--sv-primary-gradient\)/);
  assert.match(featuresBlock, /color:\s*var\(--ui-primary-foreground\)/);
  assert.match(featuresBlock, /background-color:\s*var\(--brand-secondary\)/);
  assert.match(featuresBlock, /color:\s*var\(--brand-secondary-fg\)/);

  // 3. Giao tiếp mode switch & primary/secondary buttons use theme vars (no hard-coded blue/teal).
  const commCss = readFileSync(new URL("./(app)/app/giao-tiep/giao-tiep.css", import.meta.url), "utf8");
  assert.doesNotMatch(commCss, /#2563eb|#2958d8|#0f766e|#0e2c33|#f0fdfa|--ui-teal/);
  assert.match(commCss, /--mode:\s*var\(--ui-primary\)/);
  assert.match(commCss, /--mode:\s*var\(--brand-secondary\)/);
  assert.match(commCss, /\.comm-btn-teal\s*\{[\s\S]*background:\s*var\(--brand-secondary\);[\s\S]*color:\s*var\(--brand-secondary-fg\);/);

  const cameraCss = readFileSync(new URL("./(app)/app/giao-tiep/ky-hieu-thanh-giong-noi/camera.css", import.meta.url), "utf8");
  assert.doesNotMatch(cameraCss, /rgba\(37,\s*99,\s*235|#93c5fd/);

});

test("HOMEUI-FIX1: desktop Home secondary shortcut and Giao tiếp desktop+mobile mode icons maintain >= 4.5:1 across all 17 themes", () => {
  const mixSrgbHex = (hexA: string, pctA: number, hexB: string): string => {
    const a = parseHexRgb(hexA);
    const b = parseHexRgb(hexB);
    assert.ok(a && b, `Expected hex colors, got ${hexA} and ${hexB}`);
    const t = pctA / 100;
    const ch = (i: number) =>
      Math.round(a[i] * t + b[i] * (1 - t))
        .toString(16)
        .padStart(2, "0");
    return `#${ch(0)}${ch(1)}${ch(2)}`;
  };
  const resolveSrgbMix = (value: string): string => {
    const match = value.match(
      /^color-mix\(in srgb,\s*(#[0-9a-f]{6})\s+(\d+(?:\.\d+)?)%,\s*(#[0-9a-f]{6})\)$/i,
    );
    return match ? mixSrgbHex(match[1], Number(match[2]), match[3]) : value;
  };

  // 1. Desktop Home branch: speech->sign gets secondary treatment, sign->speech stays primary, Collections unchanged.
  const homePage = readFileSync(new URL("./(app)/app/home-page.tsx", import.meta.url), "utf8");
  const getToolsBlock = homePage.slice(homePage.indexOf("const getTools ="), homePage.indexOf("const metrics ="));
  assert.match(getToolsBlock, /signToSpeech[\s\S]*?tone:\s*"primary"/);
  assert.match(getToolsBlock, /speechToSign[\s\S]*?tone:\s*"secondary"/);
  assert.match(getToolsBlock, /yourCollections[\s\S]*?tone:\s*undefined/);

  const shortcutsBlock = homePage.slice(homePage.indexOf("function Shortcuts()"), homePage.indexOf("function MobileGreeting("));
  assert.match(shortcutsBlock, /className="home-card home-shortcut"[\s\S]*?data-tone=\{tone\}/);
  assert.match(homePage, /desktop \?\s*\(\s*<DashboardHeading/);
  const dashboardBlock = homePage.slice(homePage.indexOf("function DashboardHeading("), homePage.indexOf("function Shortcuts()"));
  assert.match(dashboardBlock, /<Shortcuts \/>/);

  const homeCss = readFileSync(new URL("./(app)/app/home.css", import.meta.url), "utf8");
  assert.match(homeCss, /\.home-icon\s*\{\s*color:\s*var\(--ui-primary\);\s*\}/);
  assert.match(homeCss, /\.home-shortcut\[data-tone="secondary"\] \.home-icon\s*\{\s*color:\s*var\(--brand-secondary-text\);\s*\}/);
  assert.match(
    homeCss,
    /a\.home-card\.home-shortcut\[data-tone="secondary"\]:hover\s*\{\s*background:\s*color-mix\(in srgb,\s*var\(--brand-secondary\) 6%,\s*var\(--ui-card\)\);\s*\}/,
  );

  // 2. Giao tiếp mode switch CSS: desktop inactive icon uses --mode-soft-fg on --mode-soft; mobile uses --mode-ink on --ui-media-surface.
  const commCss = readFileSync(new URL("./(app)/app/giao-tiep/giao-tiep.css", import.meta.url), "utf8");
  const desktopModeBlock = commCss.slice(commCss.indexOf(".app-ui-scope .comm-mode {"), commCss.indexOf("/* Workspace */"));
  assert.match(desktopModeBlock, /--mode-soft:\s*var\(--ui-primary-container\);[\s\S]*--mode-soft-fg:\s*var\(--ui-on-primary-container\);/);
  assert.match(
    desktopModeBlock,
    /\.comm-mode\[data-mode="micro"\]\s*\{[\s\S]*--mode-soft:\s*var\(--brand-secondary-soft\);[\s\S]*--mode-soft-fg:\s*var\(--brand-secondary-soft-fg\);/,
  );
  assert.match(desktopModeBlock, /\.comm-mode-icon\s*\{[\s\S]*background:\s*var\(--mode-soft\);[\s\S]*color:\s*var\(--mode-soft-fg\);/);
  assert.match(
    desktopModeBlock,
    /\.comm-mode\[aria-current\] \.comm-mode-icon\s*\{[\s\S]*background:\s*color-mix\(in srgb,\s*var\(--ui-foreground\) 16%,\s*transparent\);[\s\S]*color:\s*var\(--mode-fg\);/,
  );

  const mobileCommBlock = commCss.slice(commCss.indexOf("/* Compact 2-button segmented control on mobile */"));
  assert.match(mobileCommBlock, /\.comm-modes\s*\{[\s\S]*background:\s*var\(--ui-media-surface\);/);
  assert.match(mobileCommBlock, /\.comm-mode-icon\s*\{[\s\S]*background:\s*transparent;[\s\S]*color:\s*var\(--mode-ink\);/);

  // 3. Audit actual rendered icon fg/bg pairs across all 17 themes x light/dark (34 combinations).
  for (const key of BUNDLED_ARTWORK_KEYS) {
    for (const mode of ["light", "dark"] as const) {
      const m = BUILTIN_PALETTES[key][mode];
      const flat = buildFlatThemeCssVariables(m, mode);
      const primarySoft = resolveSrgbMix(flat["--sv-t-primary-soft"]);
      const primarySoftFg = resolveSrgbMix(flat["--sv-t-primary-soft-fg"]);
      const accentSoft = resolveSrgbMix(flat["--sv-t-accent-soft"]);
      const accentSoftFg = resolveSrgbMix(flat["--sv-t-accent-soft-fg"]);
      const accentFg = flat["--sv-t-accent-fg"];
      const accentText = flat["--sv-t-accent-text"];
      const mediaSurface = flat["--sv-t-canvas"];

      const pairs: ReadonlyArray<readonly [string, string, string]> = [
        // Desktop Home shortcut icons (resting & hover)
        ["desktop home primary icon resting", m.primary, m.surface],
        ["desktop home primary icon hover", m.primary, mixSrgbHex(m.primary, 6, m.surface)],
        ["desktop home secondary icon resting", accentText, m.surface],
        ["desktop home secondary icon hover", accentText, mixSrgbHex(m.accent, 6, m.surface)],
        // Giao tiếp desktop (>=900px) mode switch icons
        ["desktop comm inactive camera icon", primarySoftFg, primarySoft],
        ["desktop comm inactive micro icon", accentSoftFg, accentSoft],
        ["desktop comm active camera icon", m.primaryContrast, mixSrgbHex(m.text, 16, m.primary)],
        ["desktop comm active micro icon", accentFg, mixSrgbHex(m.text, 16, m.accent)],
        // Giao tiếp mobile (<=899px) mode switch icons
        ["mobile comm inactive camera icon", m.primary, mediaSurface],
        ["mobile comm inactive micro icon", accentText, mediaSurface],
        ["mobile comm active camera icon", m.primaryContrast, m.primary],
        ["mobile comm active micro icon", accentFg, m.accent],
      ];

      for (const [label, fg, bg] of pairs) {
        const ratio = contrastRatio(fg, bg);
        assert.ok(
          ratio >= 4.5,
          `${key}.${mode} ${label} contrast ${ratio.toFixed(2)} < 4.5 (${fg} on ${bg})`,
        );
      }
    }
  }
});
