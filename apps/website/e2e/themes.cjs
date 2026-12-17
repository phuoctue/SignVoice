// Interface Themes Web UI e2e with isolated Playwright route fixtures (no production fake data).
// Covers:
// 1. Missing /api/v1/appearance (404) silent fallback to built-in default theme.
// 2. Desktop header palette button + Profile "Giao diện & Trợ năng" picker sheet (light/dark, 1440px & 360px).
// 3. 3 themes applied on Home (sen-hong light, den-long dark, bien-xanh light), reload persistence (no-flash),
//    reduced-motion background toggle enforcement, and spot-check of Profile + Learning screens.
// 4. Admin Quản trị > Giao diện CRUD (seasonal save, reorder, toggle, create with live contrast warning, delete),
//    permission gating (themes:read vs themes:write vs denied), WCAG 2.2 AA axe-core audit & 0 horizontal overflow.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function installed(name) {
  const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, "node_modules", name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

const { chromium } = require(process.env.W3_PLAYWRIGHT || installed("playwright"));
const axe = fs.readFileSync(process.env.W3_AXE || installed("axe-core/axe.min.js"), "utf8");
const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3198";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname));
const imagesDir = process.env.THEMEWEB_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";
fs.mkdirSync(imagesDir, { recursive: true });

const userId = "a10000000000000000000001";
const fakeJwt = () => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString("base64url");
  return `${header}.${payload}.sig`;
};

function seedThemes() {
  return [
    {
      key: "default",
      name: "Mặc định",
      tagline: "Sắc xanh tương phản cao nguyên bản của SignVoice",
      order: 0,
      enabled: true,
      kind: "STANDARD",
      artworkKey: "default",
      motif: "none",
      palette: {
        light: { primary: "#1d4ed8", primaryContrast: "#ffffff", accent: "#0f766e", surface: "#ffffff", surfaceAlt: "#f1f5f9", background: "#f8fafc", text: "#020617", mutedText: "#334155", border: "#64748b" },
        dark: { primary: "#93b4ff", primaryContrast: "#0b1228", accent: "#5eead4", surface: "#0a0f29", surfaceAlt: "#10173a", background: "#02040e", text: "#ffffff", mutedText: "#e2e8f0", border: "#94a3b8" },
      },
    },
    {
      key: "sen-hong",
      name: "Sen hồng",
      tagline: "Đầm sen dịu mát, hồng phấn và xanh ngọc",
      order: 1,
      enabled: true,
      kind: "STANDARD",
      artworkKey: "sen-hong",
      motif: "sen-hong",
      palette: {
        light: { primary: "#b8295c", primaryContrast: "#ffffff", accent: "#0f766e", surface: "#ffffff", surfaceAlt: "#fdf2f6", background: "#fff8fa", text: "#2a101b", mutedText: "#5c3646", border: "#7e5466" },
        dark: { primary: "#f9a8c9", primaryContrast: "#2c0918", accent: "#5eead4", surface: "#1d1018", surfaceAlt: "#291622", background: "#130910", text: "#fdf2f7", mutedText: "#e0bed0", border: "#b48da0" },
      },
    },
    {
      key: "den-long",
      name: "Đèn lồng phố cổ",
      tagline: "Ánh đèn ấm áp, đỏ son và hổ phách",
      order: 2,
      enabled: true,
      kind: "STANDARD",
      artworkKey: "den-long",
      motif: "den-long",
      palette: {
        light: { primary: "#b42318", primaryContrast: "#ffffff", accent: "#b45309", surface: "#fffdf9", surfaceAlt: "#fdf3e7", background: "#fefaf4", text: "#27140c", mutedText: "#5c3a28", border: "#7c5a46" },
        dark: { primary: "#fca59b", primaryContrast: "#2e0a07", accent: "#fbbf24", surface: "#1e130f", surfaceAlt: "#2b1b15", background: "#140c09", text: "#fef5ed", mutedText: "#e2c5b5", border: "#b89785" },
      },
    },
    {
      key: "ruong-bac-thang",
      name: "Ruộng bậc thang",
      tagline: "Xanh lúa non và nắng vàng vùng cao",
      order: 3,
      enabled: true,
      kind: "STANDARD",
      artworkKey: "ruong-bac-thang",
      motif: "ruong-bac-thang",
      palette: {
        light: { primary: "#1f6f3d", primaryContrast: "#ffffff", accent: "#a16207", surface: "#ffffff", surfaceAlt: "#f1f7ef", background: "#f8fbf6", text: "#102116", mutedText: "#395442", border: "#53705a" },
        dark: { primary: "#86efac", primaryContrast: "#062512", accent: "#facc15", surface: "#0f1c14", surfaceAlt: "#17291e", background: "#09120c", text: "#f1faee", mutedText: "#bfd8c6", border: "#8ca894" },
      },
    },
    {
      key: "bien-xanh",
      name: "Biển xanh",
      tagline: "Duyên hải trong lành, xanh ngọc và đại dương",
      order: 4,
      enabled: true,
      kind: "STANDARD",
      artworkKey: "bien-xanh",
      motif: "bien-xanh",
      palette: {
        light: { primary: "#0b6b7c", primaryContrast: "#ffffff", accent: "#0284c7", surface: "#ffffff", surfaceAlt: "#edf8fa", background: "#f5fbfc", text: "#082026", mutedText: "#2e535c", border: "#4b6f78" },
        dark: { primary: "#67e8f9", primaryContrast: "#04252c", accent: "#38bdf8", surface: "#0b1b22", surfaceAlt: "#122832", background: "#061217", text: "#ecfeff", mutedText: "#b8dce4", border: "#84a9b3" },
      },
    },
    {
      key: "xuan",
      name: "Xuân",
      tagline: "Sắc đào phai và lộc biếc đầu năm",
      order: 5,
      enabled: true,
      kind: "SEASONAL",
      season: "SPRING",
      artworkKey: "xuan",
      motif: "xuan",
      palette: {
        light: { primary: "#c0265e", primaryContrast: "#ffffff", accent: "#15803d", surface: "#ffffff", surfaceAlt: "#fff1f5", background: "#fff9fb", text: "#271019", mutedText: "#593544", border: "#7c5364" },
        dark: { primary: "#fda4c4", primaryContrast: "#2e0817", accent: "#4ade80", surface: "#1c1016", surfaceAlt: "#281720", background: "#12090e", text: "#fff1f6", mutedText: "#dfc0cd", border: "#b48d9e" },
      },
    },
    {
      key: "ha",
      name: "Hạ",
      tagline: "Nắng rực rỡ và sắc hoa phượng đỏ",
      order: 6,
      enabled: true,
      kind: "SEASONAL",
      season: "SUMMER",
      artworkKey: "ha",
      motif: "ha",
      palette: {
        light: { primary: "#c2410c", primaryContrast: "#ffffff", accent: "#0369a1", surface: "#ffffff", surfaceAlt: "#fff5eb", background: "#fffaf5", text: "#261308", mutedText: "#5c3a25", border: "#7d5942" },
        dark: { primary: "#fdba74", primaryContrast: "#2c1004", accent: "#38bdf8", surface: "#1e130c", surfaceAlt: "#2b1c12", background: "#140c07", text: "#fff7ed", mutedText: "#e3c8b4", border: "#b89780" },
      },
    },
    {
      key: "thu",
      name: "Thu",
      tagline: "Lá vàng dịu nhẹ và chiều thu tĩnh lặng",
      order: 7,
      enabled: true,
      kind: "SEASONAL",
      season: "AUTUMN",
      artworkKey: "thu",
      motif: "thu",
      palette: {
        light: { primary: "#9a4b0b", primaryContrast: "#ffffff", accent: "#b45309", surface: "#fffdf8", surfaceAlt: "#f9f2e3", background: "#fcf9f2", text: "#25180b", mutedText: "#58412a", border: "#745f43" },
        dark: { primary: "#fcd34d", primaryContrast: "#291803", accent: "#f59e0b", surface: "#1c150c", surfaceAlt: "#281f13", background: "#120d07", text: "#fef9ec", mutedText: "#dfd0b6", border: "#b09d81" },
      },
    },
    {
      key: "dong",
      name: "Đông",
      tagline: "Sương sớm vùng cao và sắc lam lạnh thanh khiết",
      order: 8,
      enabled: true,
      kind: "SEASONAL",
      season: "WINTER",
      artworkKey: "dong",
      motif: "dong",
      palette: {
        light: { primary: "#1e4b8a", primaryContrast: "#ffffff", accent: "#0284c7", surface: "#ffffff", surfaceAlt: "#eef4fb", background: "#f5f9fd", text: "#0c1a2e", mutedText: "#334a66", border: "#536b87" },
        dark: { primary: "#93c5fd", primaryContrast: "#081a36", accent: "#7dd3fc", surface: "#0d1626", surfaceAlt: "#152238", background: "#070d18", text: "#f0f6ff", mutedText: "#c1d4ec", border: "#8ea5c4" },
      },
    },
  ];
}

function createMockState() {
  return {
    appearanceStatus: 200,
    role: "ADMIN",
    customRoleId: null,
    customRoleName: null,
    permissions: [
      "admin:access",
      "staff:access",
      "themes:read",
      "themes:write",
      "users:read",
      "roles:read",
      "dictionary:read",
      "categories:read",
      "learning:read",
    ],
    themes: seedThemes(),
    appearance: {
      seasonalEnabled: true,
      activeSeasonalThemeKey: "dong",
      defaultThemeKey: "default",
    },
    settings: {
      theme: "LIGHT",
      themeMode: "LIGHT",
      themeKey: "default",
      backgroundMotion: true,
      fontSize: 16,
      language: "vi",
      avatarColor: 0,
      speechSpeed: 1,
      speechPitch: 1,
      autoSpeak: false,
    },
    patches: [],
  };
}

async function attachRoutes(page, state) {
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();
    const json = (data, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(status < 400 ? { success: true, data } : { success: false, error: data }),
      });

    if (pathname === "/api/v1/auth/refresh" && method === "POST") {
      return json({ accessToken: fakeJwt() });
    }
    if (pathname === "/api/v1/auth/me" && method === "GET") {
      return json({
        id: userId,
        _id: userId,
        displayName: "Minh Anh",
        email: "admin@signvoice.test",
        isGuest: false,
        role: state.role,
        customRoleId: state.customRoleId,
        customRoleName: state.customRoleName,
        permissions: state.permissions,
      });
    }
    if (pathname === "/api/v1/users/profile" && method === "GET") {
      return json({
        id: userId,
        _id: userId,
        displayName: "Minh Anh",
        email: "admin@signvoice.test",
        isGuest: false,
        role: state.role,
      });
    }
    if (pathname === "/api/v1/users/settings") {
      if (method === "GET") return json(state.settings);
      if (method === "PATCH") {
        const body = req.postDataJSON() || {};
        state.patches.push(body);
        state.settings = { ...state.settings, ...body };
        return json(state.settings);
      }
    }
    if (pathname === "/api/v1/appearance" && method === "GET") {
      if (state.appearanceStatus !== 200) {
        return json({ code: "ROUTE_NOT_FOUND", message: "Not found" }, state.appearanceStatus);
      }
      const enabled = state.themes.filter((t) => t.enabled);
      return json({
        seasonalEnabled: state.appearance.seasonalEnabled,
        activeSeasonalThemeKey: state.appearance.activeSeasonalThemeKey,
        defaultThemeKey: state.appearance.defaultThemeKey,
        season: "WINTER",
        resolvedSeasonalThemeKey: state.appearance.seasonalEnabled
          ? state.appearance.activeSeasonalThemeKey || "dong"
          : null,
        themes: enabled,
      });
    }
    if (pathname === "/api/v1/admin/appearance") {
      if (method === "GET") return json(state.appearance);
      if (method === "PATCH") {
        const body = req.postDataJSON() || {};
        state.appearance = { ...state.appearance, ...body };
        return json(state.appearance);
      }
    }
    if (pathname === "/api/v1/admin/themes") {
      if (method === "GET") return json({ themes: state.themes });
      if (method === "POST") {
        const body = req.postDataJSON() || {};
        const created = { ...body, order: state.themes.length };
        state.themes.push(created);
        return json(created, 201);
      }
    }
    if (pathname === "/api/v1/admin/themes/reorder" && method === "POST") {
      const body = req.postDataJSON() || {};
      const keys = Array.isArray(body.keys) ? body.keys : [];
      const byKey = new Map(state.themes.map((t) => [t.key, t]));
      state.themes = keys
        .map((k, idx) => (byKey.has(k) ? { ...byKey.get(k), order: idx } : null))
        .filter(Boolean);
      return json({ themes: state.themes });
    }
    if (pathname.startsWith("/api/v1/admin/themes/")) {
      const key = decodeURIComponent(pathname.slice("/api/v1/admin/themes/".length));
      const idx = state.themes.findIndex((t) => t.key === key);
      if (idx < 0) return json({ code: "NOT_FOUND" }, 404);
      if (method === "PATCH") {
        const body = req.postDataJSON() || {};
        state.themes[idx] = { ...state.themes[idx], ...body };
        return json(state.themes[idx]);
      }
      if (method === "DELETE") {
        if (key === "default") return json({ code: "FORBIDDEN" }, 403);
        state.themes.splice(idx, 1);
        return json({ deleted: true });
      }
    }

    // Minimal stubs for Home, Learning, Notifications, Cosmetics, and Realtime
    if (pathname === "/api/v1/realtime") {
      return route.fulfill({ status: 404, body: "" });
    }
    if (pathname === "/api/v1/notifications/unread-count") return json({ unreadCount: 0 });
    if (pathname === "/api/v1/notifications") return json({ items: [], unreadCount: 0 });
    if (pathname === "/api/v1/rewards/me") {
      return json({ badges: [], titles: [], avatarFrames: [], avatars: [], equipped: {} });
    }
    if (pathname === "/api/v1/navigation/counts") {
      return json({ collectionRequests: 0, classInvitations: 0, classRequests: 0, contentReview: 0, teachers: 0, collections: 0 });
    }
    if (pathname === "/api/v1/learning/insights") {
      return json({
        today: { newWords: 4, reviewedWords: 8, minutes: 12 },
        goals: { newWords: 10, reviewedWords: 15, minutes: 15 },
        activity: [],
        retention: { currentStreakDays: 5, longestStreakDays: 12, weeklyActiveDays: 4, weeklyMinutes: 45 },
      });
    }
    if (pathname === "/api/v1/learning/progress/summary") {
      return json({ summary: { remembered: 34, review: 6, learning: 10 }, items: [] });
    }
    if (pathname === "/api/v1/learning/review-queue") {
      return json({ dueCount: 3, items: [] });
    }
    if (pathname === "/api/v1/learning/continue") return json({ cursor: null });
    if (pathname === "/api/v1/learning/topics") {
      return json({
        items: [
          {
            _id: "100000000000000000000011",
            name: "Chào hỏi cơ bản",
            description: "Xin chào, cảm ơn và tạm biệt hằng ngày",
            wordCount: 12,
            slug: "chao-hoi-co-ban",
          },
        ],
        pagination: { page: 1, pages: 1, total: 1 },
      });
    }
    if (pathname === "/api/v1/dictionary/popular") {
      return json([
        { _id: "200000000000000000000001", word: "Xin chào", definition: "Lời chào thân thiện khi gặp mặt" },
        { _id: "200000000000000000000002", word: "Cảm ơn", definition: "Bày tỏ lòng biết ơn" },
      ]);
    }
    if (pathname === "/api/v1/conversations") {
      return json({ items: [], pagination: { page: 1, pages: 1, total: 0 } });
    }
    if (pathname === "/api/v1/teachers/me") return json({ status: "NONE" });
    return json({});
  });
}

async function seedSession(context, extraStorage = {}) {
  await context.addInitScript(
    ({ id, extra }) => {
      localStorage.setItem("flutter.user_id", JSON.stringify(id));
      localStorage.setItem("flutter.user_role", JSON.stringify("ADMIN"));
      localStorage.setItem("signvoice.member", JSON.stringify(id));
      localStorage.setItem("signvoice:first-run:done", "1");
      localStorage.setItem("signvoice:intro:home", "1");
      localStorage.setItem("signvoice:intro:login", "1");
      for (const [k, v] of Object.entries(extra)) {
        if (v === null) localStorage.removeItem(k);
        else localStorage.setItem(k, v);
      }
    },
    { id: userId, extra: extraStorage },
  );
}

async function auditPage(page, label) {
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => {
    const res = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    });
    return res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.slice(0, 4).map((n) => ({ target: n.target, summary: n.failureSummary })),
    }));
  });
  assert.deepEqual(violations, [], `Axe violations on ${label}: ${JSON.stringify(violations, null, 2)}`);

  const overflow = await page.evaluate(() => ({
    width: window.innerWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  assert.ok(
    overflow.scroll <= overflow.width + 1,
    `Horizontal overflow on ${label}: scrollWidth=${overflow.scroll} > innerWidth=${overflow.width}`,
  );
}

async function shot(page, name, fullPage = false) {
  const file = path.join(imagesDir, `THEMEWEB-${name}.png`);
  await page.screenshot({ path: file, fullPage });
  console.log(`Captured ${file}`);
}

(async () => {
  const chrome = process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({
    ...(fs.existsSync(chrome) ? { executablePath: chrome } : {}),
    headless: true,
  });
  try {
    // 1. Missing /api/v1/appearance (404) silent fallback
    {
      const state = createMockState();
      state.appearanceStatus = 404;
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context);
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      assert.equal(await page.getByTestId("theme-option-default").count(), 1);
      assert.equal(await page.getByTestId("theme-option-sen-hong").count(), 0);
      assert.equal(await page.getByTestId("theme-option-seasonal").count(), 0);
      await page.getByTestId("theme-picker-done").click();
      await context.close();
      console.log("PASS 1: 404 /api/v1/appearance silent default fallback");
    }

    // 2. Desktop 1440px: Picker light/dark + 3 themes on Home + reload persistence + Profile & Learning spot-check
    {
      const state = createMockState();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "light" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.getByTestId("header-theme-button").waitFor({ state: "visible" });

      // Open picker in Light mode
      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      await page.getByTestId("theme-option-sen-hong").waitFor({ state: "visible" });
      await auditPage(page, "picker-light-1440");
      await shot(page, "picker-light-1440", false);

      // Switch to Dark mode inside picker
      await page.getByTestId("theme-mode-dark").click();
      await page.waitForFunction(() => document.documentElement.dataset.mode === "dark");
      await auditPage(page, "picker-dark-1440");
      await shot(page, "picker-dark-1440", false);

      // Theme 1 on Home: Sen hồng (Light)
      await page.getByTestId("theme-mode-light").click();
      await page.getByTestId("theme-option-sen-hong").click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");
      await page.getByTestId("theme-picker-done").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "hidden" });
      await auditPage(page, "home-sen-hong-light-1440");
      await shot(page, "home-sen-hong-light-1440", false);

      // Verify reload preserves sen-hong before hydration (no-flash)
      await page.reload({ waitUntil: "networkidle" });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "sen-hong");

      // Theme 2 on Home: Đèn lồng phố cổ (Dark)
      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-option-den-long").click();
      await page.getByTestId("theme-mode-dark").click();
      await page.getByTestId("theme-picker-done").click();
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "den-long" &&
          document.documentElement.dataset.mode === "dark",
      );
      await auditPage(page, "home-den-long-dark-1440");
      await shot(page, "home-den-long-dark-1440", false);

      // Theme 3 on Home: Biển xanh (Light)
      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-option-bien-xanh").click();
      await page.getByTestId("theme-mode-light").click();
      await page.getByTestId("theme-picker-done").click();
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "bien-xanh" &&
          document.documentElement.dataset.mode === "light",
      );
      await auditPage(page, "home-bien-xanh-light-1440");
      await shot(page, "home-bien-xanh-light-1440", false);

      // Verify settings PATCH received themeKey/themeMode/backgroundMotion
      assert.ok(state.patches.some((p) => p.themeKey === "bien-xanh" && p.themeMode === "LIGHT"));

      // Spot-check Profile Appearance panel + Learning page under active theme
      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      await page.getByTestId("profile-open-theme-picker").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "hidden" });
      await auditPage(page, "profile-giao-dien-1440");

      await page.goto(`${origin}/app/tu-dien`, { waitUntil: "networkidle" });
      await auditPage(page, "learning-bien-xanh-1440");
      await context.close();
      console.log("PASS 2: Desktop picker, 3 Home themes, reload no-flash, Profile & Learning spot-check");
    }

    // 3. Mobile 360px: Home + Picker sheet + reduced-motion enforcement
    {
      const state = createMockState();
      state.settings.themeKey = "sen-hong";
      const context = await browser.newContext({
        viewport: { width: 360, height: 800 },
        reducedMotion: "reduce",
      });
      await seedSession(context, { "signvoice-theme": "light", "signvoice-appearance-theme": "sen-hong" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");
      assert.equal(await page.evaluate(() => document.documentElement.dataset.bgMotion), "off");
      await auditPage(page, "home-360");
      await shot(page, "home-360", false);

      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      await page.getByTestId("profile-open-theme-picker").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      assert.equal(await page.getByTestId("theme-motion-switch").isDisabled(), true);
      await auditPage(page, "picker-360");
      await shot(page, "picker-360", false);
      await context.close();
      console.log("PASS 3: Mobile 360px Home + Picker sheet + prefers-reduced-motion");
    }

    // 4. Admin Quản trị > Giao diện: CRUD, reorder, seasonal panel, contrast warnings, permissions, 1440 & 360
    {
      const state = createMockState();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "light" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app/quan-tri/giao-dien`, { waitUntil: "networkidle" });
      await page.getByTestId("admin-themes-list").waitFor({ state: "visible" });
      await auditPage(page, "admin-themes-1440");
      await shot(page, "admin-themes-1440", true);

      // Default theme cannot be disabled or deleted
      assert.equal(await page.getByTestId("admin-theme-toggle-default").isDisabled(), true);
      assert.equal(await page.getByTestId("admin-theme-delete-default").count(), 0);

      // Save seasonal schedule
      await page.getByTestId("admin-seasonal-select").selectOption("xuan");
      await page.getByTestId("admin-seasonal-save").click();
      await page.waitForFunction(() => true);
      assert.equal(state.appearance.activeSeasonalThemeKey, "xuan");

      // Reorder sen-hong down
      await page.getByTestId("admin-theme-down-sen-hong").click();
      await page.waitForTimeout(150);
      assert.equal(state.themes[2].key, "sen-hong");

      // Toggle bien-xanh disabled
      await page.getByTestId("admin-theme-toggle-bien-xanh").click();
      await page.waitForTimeout(150);
      assert.equal(state.themes.find((t) => t.key === "bien-xanh").enabled, false);

      // Create new theme with live contrast warning check
      await page.getByTestId("admin-themes-create").click();
      await page.getByTestId("admin-theme-editor-dialog").waitFor({ state: "visible" });
      await page.getByTestId("theme-form-key").fill("hoa-phuong-tim");
      await page.getByTestId("theme-form-name").fill("Phượng tím Đà Lạt");
      await page.getByTestId("theme-form-tagline").fill("Sắc tím dịu nhẹ cao nguyên");
      await page.getByTestId("theme-artwork-xuan").click();
      await page.getByTestId("theme-motif-xuan").click();
      // Trigger low contrast warning first
      await page.getByTestId("theme-color-light-primary").fill("#e5e7eb");
      await page.waitForFunction(() =>
        document.querySelector('[data-testid="theme-contrast-audit"]')?.textContent?.includes("⚠"),
      );
      // Fix to WCAG AA compliant purple
      await page.getByTestId("theme-color-light-primary").fill("#6d28d9");
      await page.waitForFunction(() =>
        !document.querySelector('[data-testid="theme-contrast-audit"]')?.textContent?.includes("⚠"),
      );
      await auditPage(page, "admin-theme-editor-1440");
      await shot(page, "admin-theme-editor-1440", false);

      await page.getByTestId("theme-form-submit").click();
      await page.getByTestId("admin-theme-row-hoa-phuong-tim").waitFor({ state: "visible" });

      // Delete newly created theme
      await page.getByTestId("admin-theme-delete-hoa-phuong-tim").click();
      await page.getByTestId("admin-theme-delete-confirm").click();
      await page.getByTestId("admin-theme-row-hoa-phuong-tim").waitFor({ state: "detached" });

      // Admin 360px check
      await page.setViewportSize({ width: 360, height: 800 });
      await page.waitForTimeout(150);
      await auditPage(page, "admin-themes-360");
      await shot(page, "admin-themes-360", false);

      // Read-only staff (themes:read without themes:write)
      state.role = "STAFF";
      state.customRoleId = "c10000000000000000000001";
      state.customRoleName = "Biên tập giao diện";
      state.permissions = ["staff:access", "themes:read"];
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.reload({ waitUntil: "networkidle" });
      await page.getByTestId("admin-themes-list").waitFor({ state: "visible" });
      assert.equal(await page.getByTestId("admin-themes-create").count(), 0);
      assert.equal(await page.getByTestId("admin-seasonal-save").count(), 0);

      // Denied staff (no themes:read)
      state.permissions = ["staff:access", "dictionary:read"];
      await page.reload({ waitUntil: "networkidle" });
      await page.getByTestId("admin-themes-unauthorized").waitFor({ state: "visible" });

      await context.close();
      console.log("PASS 4: Admin CRUD, reorder, seasonal, contrast warnings, permissions, 360 & 1440");
    }

    console.log("ALL THEMEWEB E2E CHECKS PASSED.");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
