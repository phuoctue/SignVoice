import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";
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
  BUILTIN_PALETTES,
  BUNDLED_ARTWORK_KEYS,
  contrastRatio,
  createEmptyThemeDraft,
  currentVietnamSeason,
  DEFAULT_APPEARANCE,
  DEFAULT_THEME,
  decodeAccountThemeEventDetail,
  decodeAdminThemeList,
  decodeAppearancePayload,
  decodeUserThemeSettings,
  fetchPublicAppearance,
  isDefaultStockTheme,
  persistAccountThemeSettings,
  readResolvedThemeCache,
  readStoredThemePreferences,
  RESOLVED_THEME_CACHE_KEY,
  resolveActiveTheme,
  resolveDefaultTheme,
  resolveSeasonalTheme,
  shouldApplyAccountThemeSettings,
  type ThemeDto,
  themeArtworkUrl,
  themeMotifUrl,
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

test("resolved theme cache & layout boot script preserve custom themes and customized default palettes without flash", () => {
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
  assert.equal(readResolvedThemeCache(store)?.key, "sen-hong");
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
  writeResolvedThemeCache(customDefault, store);
  assert.equal(JSON.parse(map.get(RESOLVED_THEME_CACHE_KEY) ?? "{}").custom, true);
  assert.equal(readResolvedThemeCache(store)?.palette.light.primary, "#6d28d9");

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
  assert.equal(customBoot.dataset.themeCustom, "1");
  assert.equal(customBoot.props.get("--sv-t-primary"), "light-dark(#6d28d9,#93b4ff)");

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
  const guestEditSeq = markThemePreferenceEdited();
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
  const afterEdit = markThemePreferenceEdited();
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

  // 4. loadDisplayPrefs skips dispatching ACCOUNT_THEME_SETTINGS_EVENT if a theme edit happened mid-flight.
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
    await loadDisplayPrefs(
      async () => {
        markThemePreferenceEdited();
        return { fontSize: 16, themeKey: "sen-hong", themeMode: "DARK" };
      },
      () => true,
      "user-a",
    );
    assert.equal(dispatched.length, 0);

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
      if ("themeKey" in body) throw { status: 400 };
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
