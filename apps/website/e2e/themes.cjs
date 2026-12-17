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
      season: null,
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
      season: null,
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
      season: null,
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
      season: null,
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
      season: null,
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
    appearanceDelayMs: 0,
    rejectThemeKey: null,
    onPatchSettings: null,
    settingsGetCount: 0,
    lastSettingsGetAt: 0,
    lastAppearanceGetAt: 0,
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
      if (method === "GET") {
        state.settingsGetCount += 1;
        state.lastSettingsGetAt = Date.now();
        return json({ ...state.settings, resolvedThemeKey: state.settings.themeKey });
      }
      if (method === "PATCH") {
        const body = req.postDataJSON() || {};
        state.patches.push(body);
        if (state.onPatchSettings) {
          await state.onPatchSettings(body);
        }
        if (state.rejectThemeKey && body.themeKey === state.rejectThemeKey) {
          return json({ code: "VALIDATION_ERROR", message: "Invalid themeKey" }, 400);
        }
        state.settings = { ...state.settings, ...body };
        return json({ ...state.settings, resolvedThemeKey: state.settings.themeKey });
      }
    }
    if (pathname === "/api/v1/appearance" && method === "GET") {
      if (state.appearanceDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, state.appearanceDelayMs));
      }
      state.lastAppearanceGetAt = Date.now();
      if (state.appearanceStatus !== 200) {
        return json({ code: "ROUTE_NOT_FOUND", message: "Not found" }, state.appearanceStatus);
      }
      const enabled = state.themes.filter((t) => t.enabled);
      const seasonalKey = state.appearance.seasonalEnabled
        ? (state.appearance.activeSeasonalThemeKey || "dong")
        : null;
      const resolvedSeasonalThemeKey =
        (seasonalKey && enabled.find((t) => t.key === seasonalKey && t.kind === "SEASONAL")?.key) ||
        state.appearance.defaultThemeKey;
      return json({
        seasonalEnabled: state.appearance.seasonalEnabled,
        activeSeasonalThemeKey: state.appearance.activeSeasonalThemeKey,
        defaultThemeKey: state.appearance.defaultThemeKey,
        season: "WINTER",
        resolvedSeasonalThemeKey,
        themes: enabled,
      });
    }
    if (pathname === "/api/v1/admin/appearance") {
      if (method === "GET") {
        const enabled = state.themes.filter((t) => t.enabled);
        const seasonalKey = state.appearance.seasonalEnabled
          ? (state.appearance.activeSeasonalThemeKey || "dong")
          : null;
        const resolvedSeasonalThemeKey =
          (seasonalKey && enabled.find((t) => t.key === seasonalKey && t.kind === "SEASONAL")?.key) ||
          state.appearance.defaultThemeKey;
        return json({
          ...state.appearance,
          season: "WINTER",
          resolvedSeasonalThemeKey,
          themes: enabled,
        });
      }
      if (method === "PATCH") {
        const body = req.postDataJSON() || {};
        state.appearance = { ...state.appearance, ...body };
        return json({
          seasonalEnabled: state.appearance.seasonalEnabled,
          activeSeasonalThemeKey: state.appearance.activeSeasonalThemeKey,
          defaultThemeKey: state.appearance.defaultThemeKey,
        });
      }
    }
    if (pathname === "/api/v1/admin/themes") {
      if (method === "GET") return json(state.themes);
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
      return json({ keys });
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
        if (key === "default") return json({ code: "THEME_CONFLICT" }, 409);
        state.themes.splice(idx, 1);
        return json({ key, deleted: true });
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
      if (!localStorage.getItem("__sv_e2e_extra_seeded")) {
        for (const [k, v] of Object.entries(extra)) {
          if (v === null) localStorage.removeItem(k);
          else localStorage.setItem(k, v);
        }
        localStorage.setItem("__sv_e2e_extra_seeded", "1");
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

async function auditRenderedContrast(page, label, selectors) {
  const results = await page.evaluate((targetSelectors) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const parseColor = (cssColor) => {
      if (!cssColor || cssColor === "transparent") return [0, 0, 0, 0];
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };

    const blendOver = (fg, bg) => {
      const a = fg[3];
      if (a >= 0.999) return [fg[0], fg[1], fg[2], 1];
      if (a <= 0.001) return bg;
      const outA = a + bg[3] * (1 - a);
      if (outA <= 0.001) return [0, 0, 0, 0];
      return [
        Math.round((fg[0] * a + bg[0] * bg[3] * (1 - a)) / outA),
        Math.round((fg[1] * a + bg[1] * bg[3] * (1 - a)) / outA),
        Math.round((fg[2] * a + bg[2] * bg[3] * (1 - a)) / outA),
        outA,
      ];
    };

    const effectiveBg = (el) => {
      const layers = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const bg = parseColor(getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0.001) layers.push(bg);
        if (bg[3] >= 0.999) break;
        cur = cur.parentElement;
      }
      let color = [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) {
        color = blendOver(layers[i], color);
      }
      return color;
    };

    const luminance = ([r, g, b]) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };

    const ratio = (c1, c2) => {
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      const lighter = Math.max(l1, l2);
      const darker = Math.min(l1, l2);
      return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
    };

    const toHex = ([r, g, b]) =>
      `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

    const checks = [];
    for (const selector of targetSelectors) {
      const nodes = Array.from(document.querySelectorAll(selector)).filter((el) => {
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return (
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          Number(style.opacity) > 0 &&
          rect.width > 0 &&
          rect.height > 0 &&
          (el.textContent || "").trim().length > 0
        );
      });
      for (const el of nodes) {
        const style = getComputedStyle(el);
        const bg = effectiveBg(el);
        const fg = blendOver(parseColor(style.color), bg);
        const fontSize = Number.parseFloat(style.fontSize) || 14;
        const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
        const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const required = isLarge ? 3.0 : 4.5;
        const cr = ratio(fg, bg);
        const disabled = Boolean(el.disabled || el.getAttribute("aria-disabled") === "true");
        checks.push({
          selector,
          text: (el.textContent || "").trim().slice(0, 40),
          fg: toHex(fg),
          bg: toHex(bg),
          fontSize,
          required,
          ratio: cr,
          disabled,
          pass: cr >= required,
        });
      }
    }
    return checks;
  }, selectors);

  assert.ok(results.length > 0, `Contrast check on ${label} matched 0 visible elements`);
  const failures = results.filter((c) => !c.pass);
  assert.deepEqual(
    failures,
    [],
    `WCAG AA rendered contrast failure on ${label}: ${JSON.stringify(failures, null, 2)}`,
  );
  return results;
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

      // Open picker in Light mode & verify radio group semantics + keyboard arrow selection + ARIA tree
      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      await page.getByTestId("theme-option-sen-hong").waitFor({ state: "visible" });

      const dialog = page.getByTestId("theme-picker-dialog");
      assert.equal(await dialog.getByRole("radiogroup").count(), 2, "Picker must expose 2 labelled radiogroups");
      assert.equal(await dialog.locator("[aria-pressed]").count(), 0, "Picker must not expose aria-pressed buttons");
      const themeGroup = page.getByTestId("theme-picker-radiogroup");
      const modeGroup = page.getByTestId("theme-mode-radiogroup");
      assert.equal(await themeGroup.getByRole("radio", { checked: true }).count(), 1);
      assert.equal(await modeGroup.getByRole("radio", { checked: true }).count(), 1);

      const ariaTree = await dialog.ariaSnapshot();
      assert.match(ariaTree, /radiogroup/);
      assert.match(ariaTree, /radio .* \[checked\]/);

      // Arrow-key navigation inside theme radiogroup moves selection & updates document theme
      const checkedThemeRadio = themeGroup.getByRole("radio", { checked: true });
      await checkedThemeRadio.focus();
      await page.keyboard.press("ArrowDown");
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");
      assert.equal(
        await page.getByTestId("theme-option-sen-hong").locator('input[type="radio"]').isChecked(),
        true,
      );
      await page.keyboard.press("ArrowUp");
      await page.waitForFunction(() => document.documentElement.dataset.theme === "default");

      // Arrow-key navigation inside mode radiogroup switches light -> dark -> light
      const checkedModeRadio = modeGroup.getByRole("radio", { checked: true });
      await checkedModeRadio.focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => document.documentElement.dataset.mode === "dark");
      assert.equal(
        await page.getByTestId("theme-mode-dark").locator('input[type="radio"]').isChecked(),
        true,
      );
      await page.keyboard.press("ArrowLeft");
      await page.waitForFunction(() => document.documentElement.dataset.mode === "light");

      await auditPage(page, "picker-light-1440");
      await auditRenderedContrast(page, "picker-light-1440", [
        ".sv-picker-head h2",
        ".sv-picker-head p",
        ".sv-picker-row-title",
        ".sv-picker-row-sub",
        ".sv-picker-card-copy strong",
        ".sv-picker-card-copy span",
        ".sv-picker-mode-btn",
        ".sv-picker-status",
        ".sv-picker-done",
      ]);
      await shot(page, "picker-light-1440", false);

      // Switch to Dark mode inside picker
      await page.getByTestId("theme-mode-dark").click();
      await page.waitForFunction(() => document.documentElement.dataset.mode === "dark");
      await auditPage(page, "picker-dark-1440");
      await auditRenderedContrast(page, "picker-dark-1440", [
        ".sv-picker-head h2",
        ".sv-picker-head p",
        ".sv-picker-row-title",
        ".sv-picker-row-sub",
        ".sv-picker-card-copy strong",
        ".sv-picker-card-copy span",
        ".sv-picker-mode-btn",
        ".sv-picker-status",
        ".sv-picker-done",
      ]);
      await shot(page, "picker-dark-1440", false);

      // Theme 1 on Home: Sen hồng (Light)
      await page.getByTestId("theme-mode-light").click();
      await page.getByTestId("theme-option-sen-hong").click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");
      await page.getByTestId("theme-picker-done").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "hidden" });
      await auditPage(page, "home-sen-hong-light-1440");
      await shot(page, "home-sen-hong-light-1440", false);

      // Theme 2 on Home: Đèn lồng phố cổ (Dark) — verify settled ENABLED retry pills meet WCAG AA
      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-option-den-long").click();
      await page.getByTestId("theme-mode-dark").click();
      await page.getByTestId("theme-picker-done").click();
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "den-long" &&
          document.documentElement.dataset.mode === "dark",
      );
      const retryButtons = page.locator(".home-review-stale-retry");
      const retryCount = await retryButtons.count();
      assert.ok(retryCount >= 1, "Expected settled Home retry button(s) to be rendered");
      for (let i = 0; i < retryCount; i++) {
        assert.equal(await retryButtons.nth(i).isDisabled(), false, "Home retry button must be enabled after settle");
      }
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
      console.log("PASS 2: Desktop picker (radio semantics + arrows + ARIA), 3 Home themes, Profile & Learning");
    }

    // 2B. Automated rendered contrast matrix: EVERY theme (9) x BOTH modes (light & dark) = 18 combinations
    {
      const state = createMockState();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "light" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.getByTestId("header-theme-button").waitFor({ state: "visible" });

      const homeMatrixSelectors = [
        ".home-review-stale-retry",
        ".home-review-stale-msg",
        ".home-review-cta",
        ".home-review-secondary-cta",
        ".home-review-heading",
        ".home-review-desc",
        ".home-review-eyebrow",
        ".home-review-done-pill",
        ".home-review-meta-pill",
        ".home-review-goals-badge",
        'nav[data-testid="app-nav"] a[aria-current]',
        '[data-testid="header-theme-button"]',
        ".home-card h3",
        ".home-card p",
      ];

      let checkedPairs = 0;
      for (const theme of state.themes) {
        for (const mode of ["LIGHT", "DARK"]) {
          const domMode = mode.toLowerCase();
          if (theme.kind === "SEASONAL") {
            state.appearance.seasonalEnabled = true;
            state.appearance.activeSeasonalThemeKey = theme.key;
            state.settings.themeKey = "seasonal";
            state.settings.themeMode = mode;
            state.settings.theme = mode;
            await page.evaluate(
              ({ m }) => {
                localStorage.setItem("signvoice-appearance-theme", "seasonal");
                localStorage.setItem("signvoice-theme", m);
                window.dispatchEvent(new Event("signvoice:appearance-refresh"));
                window.dispatchEvent(new Event("signvoice:theme-change"));
              },
              { m: domMode },
            );
          } else {
            state.settings.themeKey = theme.key;
            state.settings.themeMode = mode;
            state.settings.theme = mode;
            await page.evaluate(
              ({ k, m }) => {
                localStorage.setItem("signvoice-appearance-theme", k);
                localStorage.setItem("signvoice-theme", m);
                window.dispatchEvent(new Event("signvoice:theme-change"));
              },
              { k: theme.key, m: domMode },
            );
          }

          await page.waitForFunction(
            ({ expectedKey, expectedMode }) =>
              document.documentElement.dataset.theme === expectedKey &&
              document.documentElement.dataset.mode === expectedMode,
            { expectedKey: theme.key, expectedMode: domMode },
          );
          // Wait for CSS color transitions (--motion-fast: 160ms) to finish before measuring computed styles
          await page.waitForTimeout(220);
          await page.evaluate(async () => {
            const finite = document
              .getAnimations()
              .filter((a) => a.effect && a.effect.getComputedTiming().iterations !== Infinity);
            await Promise.all(finite.map((a) => a.finished.catch(() => {})));
          });

          const retryCheck = await page.evaluate(() =>
            Array.from(document.querySelectorAll(".home-review-stale-retry")).map((b) => ({
              disabled: b.disabled,
              text: b.textContent?.trim(),
            })),
          );
          assert.ok(retryCheck.length >= 1 && retryCheck.every((r) => !r.disabled), `Retry button must be enabled for ${theme.key}/${domMode}`);

          const checks = await auditRenderedContrast(
            page,
            `matrix:${theme.key}:${domMode}`,
            homeMatrixSelectors,
          );
          checkedPairs += checks.length;
        }
      }
      await context.close();
      console.log(`PASS 2B: Rendered WCAG AA contrast matrix passed (18/18 theme x mode combinations, ${checkedPairs} element checks)`);
    }

    // 2C. No-flash reload under delayed /api/v1/appearance (cached custom theme + customized default)
    {
      const state = createMockState();
      state.settings.themeKey = "sen-hong";
      state.settings.themeMode = "DARK";
      state.settings.theme = "DARK";
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "dark", "signvoice-appearance-theme": "sen-hong" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "sen-hong" &&
          document.documentElement.dataset.themeCustom === "1",
      );

      // Install paint & attribute observer BEFORE reload, and delay /api/v1/appearance by 600ms
      state.appearanceDelayMs = 600;
      await page.addInitScript(() => {
        const samples = [];
        window.__themePaintLog = samples;
        const recordSample = (phase) => {
          const root = document.documentElement;
          if (!root) return;
          samples.push({
            phase,
            theme: root.dataset.theme || "",
            custom: root.dataset.themeCustom || "",
            mode: root.dataset.mode || "",
            primary: root.style.getPropertyValue("--sv-t-primary"),
          });
        };
        const observer = new MutationObserver((records) => {
          for (const rec of records) {
            if (rec.target === document.documentElement) {
              recordSample("mutation");
              break;
            }
          }
        });
        observer.observe(document, {
          subtree: true,
          attributes: true,
          attributeFilter: ["data-theme", "data-theme-custom", "data-mode", "style"],
        });
        let frames = 0;
        const tick = () => {
          recordSample("raf");
          if (++frames < 60) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

      await page.reload({ waitUntil: "domcontentloaded" });
      // Immediately while /api/v1/appearance is STILL pending, cached styling must remain intact
      const midLoad = await page.evaluate(() => ({
        theme: document.documentElement.dataset.theme,
        custom: document.documentElement.dataset.themeCustom,
        primary: document.documentElement.style.getPropertyValue("--sv-t-primary"),
      }));
      assert.equal(midLoad.theme, "sen-hong");
      assert.equal(midLoad.custom, "1");
      assert.ok(midLoad.primary.includes("#b8295c") || midLoad.primary.includes("#f9a8c9"));

      await page.waitForLoadState("networkidle");
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const paintLog = await page.evaluate(() => window.__themePaintLog || []);
      assert.ok(paintLog.length > 0, "Expected paint/mutation samples during reload");
      const flashSamples = paintLog.filter(
        (s) => s.theme && (s.theme !== "sen-hong" || s.custom !== "1"),
      );
      assert.deepEqual(flashSamples, [], `Flash detected during reload: ${JSON.stringify(flashSamples)}`);

      // Also verify customized "default" palette survives delayed /api/v1/appearance without flash
      state.appearanceDelayMs = 0;
      state.themes[0].palette.light.primary = "#6d28d9";
      state.themes[0].palette.dark.primary = "#c4b5fd";
      state.settings.themeKey = "default";
      state.settings.themeMode = "LIGHT";
      state.settings.theme = "LIGHT";
      await page.evaluate(() => {
        localStorage.setItem("signvoice-appearance-theme", "default");
        localStorage.setItem("signvoice-theme", "light");
        window.dispatchEvent(new Event("signvoice:appearance-refresh"));
        window.dispatchEvent(new Event("signvoice:theme-change"));
      });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "default" &&
          document.documentElement.dataset.themeCustom === "1" &&
          document.documentElement.style.getPropertyValue("--sv-t-primary").includes("#6d28d9"),
      );
      state.appearanceDelayMs = 500;
      await page.reload({ waitUntil: "networkidle" });
      const defaultPaintLog = await page.evaluate(() => window.__themePaintLog || []);
      const defaultFlashes = defaultPaintLog.filter(
        (s) => s.theme && (s.theme !== "default" || s.custom !== "1" || !s.primary.includes("#6d28d9")),
      );
      assert.deepEqual(
        defaultFlashes,
        [],
        `Customized default flashed during reload: ${JSON.stringify(defaultFlashes)}`,
      );

      // R2 Blocker 1a: Indirect "seasonal" selection (resolves to "dong") with settings arriving BEFORE delayed /appearance
      state.appearanceDelayMs = 0;
      state.themes = seedThemes();
      state.appearance.seasonalEnabled = true;
      state.appearance.activeSeasonalThemeKey = "dong";
      state.appearance.defaultThemeKey = "default";
      state.settings.themeKey = "seasonal";
      state.settings.themeMode = "LIGHT";
      state.settings.theme = "LIGHT";
      await page.evaluate(() => {
        localStorage.setItem("signvoice-appearance-theme", "seasonal");
        localStorage.setItem("signvoice-theme", "light");
        window.dispatchEvent(new Event("signvoice:appearance-refresh"));
        window.dispatchEvent(new Event("signvoice:theme-change"));
      });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "dong" &&
          document.documentElement.dataset.themeCustom === "1" &&
          document.documentElement.style.getPropertyValue("--sv-t-primary").includes("#1e4b8a"),
      );
      state.appearanceDelayMs = 600;
      state.lastSettingsGetAt = 0;
      state.lastAppearanceGetAt = 0;
      await page.reload({ waitUntil: "networkidle" });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      assert.ok(
        state.lastSettingsGetAt > 0 && state.lastSettingsGetAt < state.lastAppearanceGetAt,
        `Expected /users/settings (${state.lastSettingsGetAt}) before delayed /appearance (${state.lastAppearanceGetAt})`,
      );
      const seasonalPaintLog = await page.evaluate(() => window.__themePaintLog || []);
      const seasonalFlashes = seasonalPaintLog.filter(
        (s) => s.theme && (s.theme !== "dong" || s.custom !== "1" || !s.primary.includes("#1e4b8a")),
      );
      assert.deepEqual(
        seasonalFlashes,
        [],
        `Seasonal selection flashed during reload: ${JSON.stringify(seasonalFlashes)}`,
      );

      // R2 Blocker 1b: Configured defaultThemeKey ("sen-hong") with preference "default" and settings arriving BEFORE delayed /appearance
      state.appearanceDelayMs = 0;
      state.appearance.defaultThemeKey = "sen-hong";
      state.settings.themeKey = "default";
      state.settings.themeMode = "LIGHT";
      state.settings.theme = "LIGHT";
      await page.evaluate(() => {
        localStorage.setItem("signvoice-appearance-theme", "default");
        localStorage.setItem("signvoice-theme", "light");
        window.dispatchEvent(new Event("signvoice:appearance-refresh"));
        window.dispatchEvent(new Event("signvoice:theme-change"));
      });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.theme === "sen-hong" &&
          document.documentElement.dataset.themeCustom === "1" &&
          document.documentElement.style.getPropertyValue("--sv-t-primary").includes("#b8295c"),
      );
      state.appearanceDelayMs = 600;
      state.lastSettingsGetAt = 0;
      state.lastAppearanceGetAt = 0;
      await page.reload({ waitUntil: "networkidle" });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      assert.ok(
        state.lastSettingsGetAt > 0 && state.lastSettingsGetAt < state.lastAppearanceGetAt,
        `Expected /users/settings (${state.lastSettingsGetAt}) before delayed /appearance (${state.lastAppearanceGetAt})`,
      );
      const configuredDefaultPaintLog = await page.evaluate(() => window.__themePaintLog || []);
      const configuredDefaultFlashes = configuredDefaultPaintLog.filter(
        (s) => s.theme && (s.theme !== "sen-hong" || s.custom !== "1" || !s.primary.includes("#b8295c")),
      );
      assert.deepEqual(
        configuredDefaultFlashes,
        [],
        `Configured defaultThemeKey flashed during reload: ${JSON.stringify(configuredDefaultFlashes)}`,
      );
      await context.close();
      console.log("PASS 2C: Delayed /appearance reload preserves direct, customized default, seasonal, and configured-default themes across every paint");
    }

    // 2D. Configured defaultThemeKey from /api/v1/appearance + Account sync (guest edit -> sign-in + rejected 400 themeKey)
    {
      // Configured defaultThemeKey = sen-hong while user preference is "default"
      const state = createMockState();
      state.appearance.defaultThemeKey = "sen-hong";
      state.settings.themeKey = "default";
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "light", "signvoice-appearance-theme": "default" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");

      await page.getByTestId("header-theme-button").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      const defaultOpt = page.getByTestId("theme-option-default");
      assert.equal(await defaultOpt.locator('input[type="radio"]').isChecked(), true);
      assert.match(await defaultOpt.textContent(), /Sen hồng/);
      assert.match(await defaultOpt.locator("img").getAttribute("src"), /\/themes\/sen-hong\.svg$/);

      // Rejected themeKey (400): must NOT retry mode-only and must show fallback notice (not claimed synced)
      state.patches.length = 0;
      state.rejectThemeKey = "den-long";
      await page.getByTestId("theme-option-den-long").click();
      await page.waitForFunction(() => {
        const text = document.querySelector('[data-testid="theme-picker-status"]')?.textContent || "";
        return text.includes("chưa đồng bộ được với tài khoản") && !text.includes("Đồng bộ với tài khoản");
      });
      assert.equal(state.patches.length, 1, "Rejected themeKey 400 must not send a second mode-only PATCH");

      // R2 Blocker 2: Delayed first PATCH (seasonal/dong) followed by rapid second pick (sen-hong)
      // must serialize writes so final persisted remote theme is sen-hong and reload keeps it.
      state.rejectThemeKey = null;
      state.patches.length = 0;
      let releaseFirstPatch = null;
      let firstPatchArrivedResolve = null;
      const firstPatchArrived = new Promise((resolve) => {
        firstPatchArrivedResolve = resolve;
      });
      state.onPatchSettings = async (body) => {
        if (body.themeKey === "seasonal" && !releaseFirstPatch) {
          firstPatchArrivedResolve();
          await new Promise((resolve) => {
            releaseFirstPatch = resolve;
          });
        }
      };

      await page.getByTestId("theme-option-seasonal").click();
      await firstPatchArrived;
      // Pick sen-hong while the first PATCH is still held in flight
      await page.getByTestId("theme-option-sen-hong").click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");
      // Must NOT send a concurrent second PATCH or prematurely claim saved
      assert.equal(state.patches.length, 1, "Second pick must wait behind in-flight first PATCH");
      const statusWhileSaving = await page.getByTestId("theme-picker-status").textContent();
      assert.match(statusWhileSaving || "", /Đang lưu/, `Expected saving status while first PATCH is held, got: ${statusWhileSaving}`);

      // Release held first PATCH -> serialized second PATCH (sen-hong) runs after it
      releaseFirstPatch();
      await page.waitForFunction(() => {
        const text = document.querySelector('[data-testid="theme-picker-status"]')?.textContent || "";
        return text.includes("Đồng bộ với tài khoản") && !text.includes("Đang lưu");
      });
      state.onPatchSettings = null;
      assert.deepEqual(
        state.patches.map((p) => p.themeKey),
        ["seasonal", "sen-hong"],
        "PATCHes must execute strictly in order so latest choice wins remotely",
      );
      assert.equal(state.settings.themeKey, "sen-hong");
      await page.getByTestId("theme-picker-done").click();

      // Fresh settings read on reload must restore sen-hong (not the older seasonal choice)
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");
      assert.equal(
        await page.evaluate(() => localStorage.getItem("signvoice-appearance-theme")),
        "sen-hong",
      );

      // Client-side account sync in the SAME root ThemeProvider lifetime (no reload):
      // 1) Guest edits theme in picker (den-long), then signs in client-side -> account settings (bien-xanh dark) MUST apply.
      // 2) A stale in-flight read (older editSeq) MUST be ignored, while a fresh account settings event applies.
      const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const guestState = createMockState();
      const guestPage = await guestCtx.newPage();
      await attachRoutes(guestPage, guestState);
      await guestPage.goto(`${origin}/tu-dien`, { waitUntil: "networkidle" });
      await guestPage.evaluate(() => { window.__sameProvider = true; });

      await guestPage.locator(".settings-toggle").click();
      await guestPage.getByTestId("public-open-theme-picker").click();
      await guestPage.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      await guestPage.getByTestId("theme-option-den-long").click();
      await guestPage.waitForFunction(() => document.documentElement.dataset.theme === "den-long");
      await guestPage.getByTestId("theme-picker-done").click();

      // Simulate stale read started before guest edit (editSeq: 0) -> must be suppressed
      await guestPage.evaluate((id) => {
        window.dispatchEvent(
          new CustomEvent("signvoice:account-theme-settings", {
            detail: { settings: { themeKey: "ruong-bac-thang", themeMode: "LIGHT" }, accountId: id, editSeq: 0 },
          }),
        );
      }, userId);
      await guestPage.waitForTimeout(80);
      assert.equal(
        await guestPage.evaluate(() => document.documentElement.dataset.theme),
        "den-long",
        "Stale read with older editSeq must be suppressed",
      );

      // Simulate client-side sign-in completing for userId (fresh account settings, same ThemeProvider instance)
      await guestPage.evaluate((id) => {
        window.dispatchEvent(
          new CustomEvent("signvoice:account-theme-settings", {
            detail: {
              settings: { themeKey: "bien-xanh", themeMode: "DARK", backgroundMotion: false },
              accountId: id,
            },
          }),
        );
      }, userId);
      await guestPage.waitForFunction(
        () =>
          window.__sameProvider === true &&
          document.documentElement.dataset.theme === "bien-xanh" &&
          document.documentElement.dataset.mode === "dark",
      );
      await guestCtx.close();
      await context.close();
      console.log("PASS 2D: Configured defaultThemeKey, rejected 400 themeKey status, and same-provider account sync passed");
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
