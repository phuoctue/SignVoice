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
        light: { primary: "#9d174d", primaryContrast: "#ffffff", accent: "#166534", surface: "#fff9fc", surfaceAlt: "#fce7f3", background: "#fdf2f8", text: "#260b17", mutedText: "#592b40", border: "#9d5276" },
        dark: { primary: "#f9a8d4", primaryContrast: "#240615", accent: "#86efac", surface: "#1f0b17", surfaceAlt: "#2a1020", background: "#12060d", text: "#fdf2f8", mutedText: "#ebc5d9", border: "#d49ab8" },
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
        light: { primary: "#991b1b", primaryContrast: "#ffffff", accent: "#92400e", surface: "#fffafa", surfaceAlt: "#fee2e2", background: "#fef2f2", text: "#261009", mutedText: "#5c3122", border: "#a45151" },
        dark: { primary: "#fca5a5", primaryContrast: "#2b0806", accent: "#fcd34d", surface: "#280e0e", surfaceAlt: "#381515", background: "#180707", text: "#fff5ed", mutedText: "#ebd0c3", border: "#d99b9b" },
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
        light: { primary: "#166534", primaryContrast: "#ffffff", accent: "#854d0e", surface: "#fcfff5", surfaceAlt: "#ecfccb", background: "#f7fee7", text: "#0c2214", mutedText: "#2c4f38", border: "#637b38" },
        dark: { primary: "#86efac", primaryContrast: "#052110", accent: "#fde047", surface: "#18230c", surfaceAlt: "#223113", background: "#0d1405", text: "#f0fdf4", mutedText: "#c6e6d0", border: "#b0c787" },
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
        light: { primary: "#155e75", primaryContrast: "#ffffff", accent: "#1e40af", surface: "#f7ffff", surfaceAlt: "#cffafe", background: "#ecfeff", text: "#072026", mutedText: "#284f58", border: "#447e86" },
        dark: { primary: "#67e8f9", primaryContrast: "#04232a", accent: "#93c5fd", surface: "#08252c", surfaceAlt: "#10333c", background: "#041519", text: "#ecfeff", mutedText: "#bde3eb", border: "#83c7d1" },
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
        light: { primary: "#166534", primaryContrast: "#ffffff", accent: "#9d174d", surface: "#f8fffa", surfaceAlt: "#dcfce7", background: "#f0fdf4", text: "#260b13", mutedText: "#5c2c3a", border: "#467c58" },
        dark: { primary: "#86efac", primaryContrast: "#290710", accent: "#f9a8d4", surface: "#0d2415", surfaceAlt: "#15321f", background: "#06150b", text: "#fff1f3", mutedText: "#ecc6cf", border: "#8ac9a0" },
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
        light: { primary: "#075985", primaryContrast: "#ffffff", accent: "#9a3412", surface: "#f8fcff", surfaceAlt: "#e0f2fe", background: "#f0f9ff", text: "#261107", mutedText: "#5c3420", border: "#4b7895" },
        dark: { primary: "#7dd3fc", primaryContrast: "#290e04", accent: "#fdba74", surface: "#0c202f", surfaceAlt: "#132e41", background: "#06121b", text: "#fff7ed", mutedText: "#ebd0bd", border: "#90bddb" },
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
        light: { primary: "#9a3412", primaryContrast: "#ffffff", accent: "#854d0e", surface: "#fffcf8", surfaceAlt: "#ffedd5", background: "#fff7ed", text: "#241407", mutedText: "#573b20", border: "#98673f" },
        dark: { primary: "#fdba74", primaryContrast: "#261403", accent: "#fde047", surface: "#2b1809", surfaceAlt: "#3b2310", background: "#190d04", text: "#fffbeb", mutedText: "#e8d6b7", border: "#d4ab87" },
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
        light: { primary: "#3730a3", primaryContrast: "#ffffff", accent: "#155e75", surface: "#fafbff", surfaceAlt: "#e0e7ff", background: "#eef2ff", text: "#0c192e", mutedText: "#2e4566", border: "#6d71a5" },
        dark: { primary: "#c7d2fe", primaryContrast: "#081933", accent: "#67e8f9", surface: "#151730", surfaceAlt: "#202241", background: "#0b0c1d", text: "#eff6ff", mutedText: "#c5d9f2", border: "#a9addb" },
      },
    },
    {
      key: "trang-ram",
      name: "Trăng rằm",
      tagline: "Đêm hội dưới ánh trăng",
      order: 9,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "trang-ram",
      motif: "trang-ram",
      palette: {
        light: { primary: "#4338ca", primaryContrast: "#ffffff", accent: "#a16207", surface: "#f8faff", surfaceAlt: "#e0e7ff", background: "#eef2ff", text: "#141136", mutedText: "#393463", border: "#63699e" },
        dark: { primary: "#a5b4fc", primaryContrast: "#110e33", accent: "#fde68a", surface: "#111735", surfaceAlt: "#1a2247", background: "#090c20", text: "#eef2ff", mutedText: "#cbc9ed", border: "#a0ace0" },
      },
    },
    {
      key: "ca-phe",
      name: "Cà phê sáng",
      tagline: "Chút đậm đà buổi sớm",
      order: 10,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "ca-phe",
      motif: "ca-phe",
      palette: {
        light: { primary: "#7c2d12", primaryContrast: "#ffffff", accent: "#57534e", surface: "#fffcf9", surfaceAlt: "#f0e5da", background: "#faf5f0", text: "#21120b", mutedText: "#52392d", border: "#88705a" },
        dark: { primary: "#fdba74", primaryContrast: "#260f05", accent: "#d6d3d1", surface: "#271a12", surfaceAlt: "#35251a", background: "#170e09", text: "#fbf3eb", mutedText: "#e3cfc2", border: "#c9ac93" },
      },
    },
    {
      key: "rung-tre",
      name: "Rừng tre",
      tagline: "Xanh mát bóng tre làng",
      order: 11,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "rung-tre",
      motif: "rung-tre",
      palette: {
        light: { primary: "#146c34", primaryContrast: "#ffffff", accent: "#0f766e", surface: "#f8fffb", surfaceAlt: "#dcfce7", background: "#f0fdf4", text: "#0a2112", mutedText: "#294d36", border: "#497953" },
        dark: { primary: "#86efac", primaryContrast: "#05210f", accent: "#5eead4", surface: "#0c2815", surfaceAlt: "#15381f", background: "#06170c", text: "#ecfdf3", mutedText: "#c2e6d0", border: "#8cc99a" },
      },
    },
    {
      key: "bang-lang",
      name: "Bằng lăng tím",
      tagline: "Tím biếc mùa hè sân trường",
      order: 12,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "bang-lang",
      motif: "bang-lang",
      palette: {
        light: { primary: "#6d28d9", primaryContrast: "#ffffff", accent: "#be185d", surface: "#fdfaff", surfaceAlt: "#f3e8ff", background: "#faf5ff", text: "#1c0d36", mutedText: "#48326b", border: "#8564a0" },
        dark: { primary: "#c4b5fd", primaryContrast: "#1a0938", accent: "#f9a8d4", surface: "#211035", surfaceAlt: "#2e1947", background: "#130922", text: "#f5f3ff", mutedText: "#d8ccf2", border: "#c4a0df" },
      },
    },
    {
      key: "dieu-giay",
      name: "Diều giấy",
      tagline: "Bay cao trên đồng gió",
      order: 13,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "dieu-giay",
      motif: "dieu-giay",
      palette: {
        light: { primary: "#0369a1", primaryContrast: "#ffffff", accent: "#c2410c", surface: "#f9fdff", surfaceAlt: "#e0f2fe", background: "#f0f9ff", text: "#081e2e", mutedText: "#294961", border: "#4a7795" },
        dark: { primary: "#7dd3fc", primaryContrast: "#061f30", accent: "#fdba74", surface: "#0a2438", surfaceAlt: "#12334a", background: "#051522", text: "#f0f9ff", mutedText: "#c4dfef", border: "#8fc4e1" },
      },
    },
    {
      key: "vinh-da",
      name: "Vịnh đá xanh",
      tagline: "Núi đá giữa làn nước ngọc",
      order: 14,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "vinh-da",
      motif: "vinh-da",
      palette: {
        light: { primary: "#046c4e", primaryContrast: "#ffffff", accent: "#334155", surface: "#f7fffb", surfaceAlt: "#d1fae5", background: "#ecfdf5", text: "#062119", mutedText: "#264d41", border: "#457e67" },
        dark: { primary: "#6ee7b7", primaryContrast: "#042419", accent: "#cbd5e1", surface: "#09281d", surfaceAlt: "#11392a", background: "#04170f", text: "#ecfdf5", mutedText: "#bfe6d7", border: "#87cbb0" },
      },
    },
    {
      key: "dem-sao",
      name: "Đêm sao",
      tagline: "Lấp lánh bầu trời quê",
      order: 15,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "dem-sao",
      motif: "dem-sao",
      palette: {
        light: { primary: "#1e3a8a", primaryContrast: "#ffffff", accent: "#a16207", surface: "#f9fbff", surfaceAlt: "#dbeafe", background: "#eff6ff", text: "#0a1530", mutedText: "#2c3e66", border: "#58769c" },
        dark: { primary: "#93c5fd", primaryContrast: "#071533", accent: "#fde047", surface: "#0b1934", surfaceAlt: "#132647", background: "#050d20", text: "#eff6ff", mutedText: "#c4d6f2", border: "#95b4e0" },
      },
    },
    {
      key: "hoa-mai",
      name: "Hoa mai",
      tagline: "Sắc vàng đón Tết",
      order: 16,
      enabled: true,
      kind: "STANDARD",
      season: null,
      artworkKey: "hoa-mai",
      motif: "hoa-mai",
      palette: {
        light: { primary: "#8f5305", primaryContrast: "#ffffff", accent: "#b91c1c", surface: "#fffef7", surfaceAlt: "#fef9c3", background: "#fefce8", text: "#241304", mutedText: "#573919", border: "#8b762d" },
        dark: { primary: "#fde047", primaryContrast: "#241802", accent: "#fca5a5", surface: "#2a2207", surfaceAlt: "#3b300d", background: "#191403", text: "#fffbeb", mutedText: "#ebd9b2", border: "#d4c16e" },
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
    retention: null,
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
        retention: state.retention,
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

    const splitCssLayers = (value) => {
      if (!value || value === "none") return [];
      const out = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < value.length; i++) {
        const ch = value[i];
        if (ch === "(") depth += 1;
        else if (ch === ")") depth = Math.max(0, depth - 1);
        else if (ch === "," && depth === 0) {
          out.push(value.slice(start, i).trim());
          start = i + 1;
        }
      }
      if (start < value.length) out.push(value.slice(start).trim());
      return out;
    };

    const extractGradientSamples = (layer) => {
      if (!layer?.includes("linear-gradient(")) return null;
      const colorTokens = layer.match(/rgba?\([^)]+\)|color\([^)]+\)|#[0-9a-fA-F]{3,8}\b/g);
      if (!colorTokens || colorTokens.length < 2) return null;
      const stops = colorTokens.map((tok) => parseColor(tok));
      const samples = [];
      for (let s = 0; s < stops.length - 1; s++) {
        const a = stops[s];
        const b = stops[s + 1];
        for (let i = 0; i <= 64; i++) {
          const t = i / 64;
          samples.push([
            Math.round(a[0] + (b[0] - a[0]) * t),
            Math.round(a[1] + (b[1] - a[1]) * t),
            Math.round(a[2] + (b[2] - a[2]) * t),
            a[3] + (b[3] - a[3]) * t,
          ]);
        }
      }
      return samples;
    };

    const paintedBgs = (el) => {
      const layers = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const cs = getComputedStyle(cur);
        const imgLayers = splitCssLayers(cs.backgroundImage);
        const clipLayers = splitCssLayers(cs.backgroundClip);
        const hasPaddingBoxLayer = imgLayers.some(
          (_, idx) => clipLayers[idx % Math.max(1, clipLayers.length)] === "padding-box",
        );
        let occluded = false;
        for (let idx = 0; idx < imgLayers.length; idx++) {
          const clip = clipLayers[idx % Math.max(1, clipLayers.length)] || "border-box";
          if (hasPaddingBoxLayer && clip === "border-box") continue;
          const samples = extractGradientSamples(imgLayers[idx]);
          if (samples?.some((c) => c[3] > 0.001)) {
            layers.push(samples);
            if (samples.every((c) => c[3] >= 0.999)) {
              occluded = true;
              break;
            }
          }
        }
        if (occluded) break;
        const bg = parseColor(cs.backgroundColor);
        if (bg[3] > 0.001) {
          layers.push([bg]);
          if (bg[3] >= 0.999) break;
        }
        cur = cur.parentElement;
      }
      let current = [[255, 255, 255, 1]];
      for (let i = layers.length - 1; i >= 0; i--) {
        const topSamples = layers[i];
        if (topSamples.length === 1) {
          const top = topSamples[0];
          current = current.map((base) => blendOver(top, base));
        } else {
          const next = [];
          for (const base of current) {
            for (const top of topSamples) {
              next.push(blendOver(top, base));
            }
          }
          current = next;
        }
      }
      return current;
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
        const bgs = paintedBgs(el);
        const fgRaw = parseColor(style.color);
        let worstCr = Infinity;
        let worstBg = bgs[0];
        let worstFg = blendOver(fgRaw, bgs[0]);
        for (const candidateBg of bgs) {
          const candidateFg = blendOver(fgRaw, candidateBg);
          const candidateCr = ratio(candidateFg, candidateBg);
          if (candidateCr < worstCr) {
            worstCr = candidateCr;
            worstBg = candidateBg;
            worstFg = candidateFg;
          }
        }
        const fontSize = Number.parseFloat(style.fontSize) || 14;
        const fontWeight = Number.parseInt(style.fontWeight, 10) || 400;
        const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const required = isLarge ? 3.0 : 4.5;
        const disabled = Boolean(el.disabled || el.getAttribute("aria-disabled") === "true");
        checks.push({
          selector,
          text: (el.textContent || "").trim().slice(0, 40),
          fg: toHex(worstFg),
          bg: toHex(worstBg),
          fontSize,
          required,
          ratio: worstCr,
          disabled,
          pass: worstCr >= required,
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
    // 1. Missing /api/v1/appearance (404) silent fallback to built-in 17-theme catalog + header button absent
    {
      const state = createMockState();
      state.appearanceStatus = 404;
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context);
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      assert.equal(await page.getByTestId("header-theme-button").count(), 0, "Header theme button must be removed");
      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      await page.getByTestId("profile-open-theme-picker").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      assert.equal(await page.getByTestId("theme-option-default").count(), 1);
      assert.equal(await page.getByTestId("theme-option-sen-hong").count(), 1);
      assert.equal(await page.getByTestId("theme-option-hoa-mai").count(), 1);
      await page.getByTestId("theme-picker-done").click();
      await context.close();
      console.log("PASS 1: 404 /api/v1/appearance silent 17-theme fallback & header button removed");
    }

    // 2. Desktop 1440px: Picker light/dark via Cá nhân > Giao diện & Trợ năng + Home hero band + reload persistence
    {
      const state = createMockState();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "light" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      assert.equal(await page.getByTestId("header-theme-button").count(), 0);
      await page.getByTestId("profile-theme-hero").waitFor({ state: "visible" });

      // Open picker in Light mode & verify radio group semantics + keyboard arrow selection + ARIA tree
      await page.getByTestId("profile-open-theme-picker").click();
      await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });
      await page.getByTestId("theme-option-sen-hong").waitFor({ state: "visible" });
      await page.getByTestId("theme-option-trang-ram").waitFor({ state: "visible" });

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
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.getByTestId("home-theme-hero").waitFor({ state: "visible" });
      await auditPage(page, "home-sen-hong-light-1440");
      await shot(page, "home-sen-hong-light-1440", false);

      // Theme 2 on Home: Đèn lồng phố cổ (Dark) — verify settled ENABLED retry pills meet WCAG AA
      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      await page.getByTestId("profile-open-theme-picker").click();
      await page.getByTestId("theme-option-den-long").click();
      await page.getByTestId("theme-mode-dark").click();
      await page.getByTestId("theme-picker-done").click();
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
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
      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      await page.getByTestId("profile-open-theme-picker").click();
      await page.getByTestId("theme-option-bien-xanh").click();
      await page.getByTestId("theme-mode-light").click();
      await page.getByTestId("theme-picker-done").click();
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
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
      assert.equal(await page.getByTestId("header-theme-button").count(), 0);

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
        ".home-intro h1",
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
      const totalCombos = state.themes.length * 2;
      console.log(`PASS 2B: Rendered WCAG AA contrast matrix passed (${totalCombos}/${totalCombos} theme x mode combinations, ${checkedPairs} element checks)`);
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
      assert.ok(midLoad.primary.includes("#9d174d") || midLoad.primary.includes("#f9a8d4"));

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
          document.documentElement.style.getPropertyValue("--sv-t-primary").includes("#3730a3"),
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
        (s) => s.theme && (s.theme !== "dong" || s.custom !== "1" || !s.primary.includes("#3730a3")),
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
          document.documentElement.style.getPropertyValue("--sv-t-primary").includes("#9d174d"),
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
        (s) => s.theme && (s.theme !== "sen-hong" || s.custom !== "1" || !s.primary.includes("#9d174d")),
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
      await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "sen-hong");

      await page.getByTestId("profile-open-theme-picker").click();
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

    // 5. THEMEMOREUIFIX1: retention slot collapses on missing data & renders on populated data;
    //    hero focal artwork fits cleanly (contain) at narrow & wide; motif uses overscanned layer.
    {
      const state = createMockState();
      state.settings.themeKey = "trang-ram";
      state.settings.themeMode = "DARK";
      state.settings.theme = "DARK";
      state.retention = null;

      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await seedSession(context, { "signvoice-theme": "dark", "signvoice-appearance-theme": "trang-ram" });
      const page = await context.newPage();
      await attachRoutes(page, state);
      await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "trang-ram");

      // Missing retention -> slot collapsed (no empty 10rem gap)
      assert.equal(await page.locator('[data-testid="home-retention-slot"]').count(), 0);
      assert.equal(await page.locator(".retention-card").count(), 0);

      // Hero image uses contain + loading/decoding hints and fits inside .sv-hero-art without cropping
      const heroCheck = await page.evaluate(() => {
        const box = document.querySelector(".sv-hero-art")?.getBoundingClientRect();
        const img = document.querySelector(".sv-hero-art img");
        const imgRect = img?.getBoundingClientRect();
        const cs = img ? getComputedStyle(img) : null;
        const motifLayer = document.querySelector(".sv-theme-motif-layer");
        return {
          objectFit: cs?.objectFit,
          loading: img?.getAttribute("loading"),
          decoding: img?.getAttribute("decoding"),
          fitsWidth: Boolean(box && imgRect && imgRect.width <= box.width + 1),
          fitsHeight: Boolean(box && imgRect && imgRect.height <= box.height + 1),
          hasMotifLayer: Boolean(motifLayer),
        };
      });
      assert.equal(heroCheck.objectFit, "contain");
      assert.equal(heroCheck.loading, "eager");
      assert.equal(heroCheck.decoding, "async");
      assert.equal(heroCheck.fitsWidth, true);
      assert.equal(heroCheck.fitsHeight, true);
      assert.equal(heroCheck.hasMotifLayer, true);

      // Populated retention -> slot and retention card appear cleanly
      state.retention = {
        date: "2026-12-17",
        timeZone: "Asia/Ho_Chi_Minh",
        weekly: { unit: "words", target: 25, done: 14 },
        streak: { days: 6, studiedToday: true, canExtendToday: false, recentDays: [], milestone: null },
      };
      await page.reload({ waitUntil: "networkidle" });
      await page.locator('[data-testid="home-retention-slot"]').waitFor({ state: "visible" });
      await page.locator(".retention-card").waitFor({ state: "visible" });
      assert.equal(await page.locator('[data-testid="home-retention-slot"]').getAttribute("data-loading"), null);

      await context.close();
      console.log("PASS 5: THEMEMOREUIFIX1 retention collapse/populate, hero contain fit, and motif layer");
    }

    // 6. THEMEMOREUIFIX3 (R3 B2 + hero in high contrast):
    //    Under prefers-contrast: more in light and dark modes with the reviewer's custom palette
    //    in both slots (and opposing light surface in dark mode), checked seasonal/default rows
    //    and cards reset full background to var(--surface) with >= 4.5:1 title contrast, and
    //    .sv-hero-art is hidden on both Home and Profile in the production build.
    {
      const reviewerDarkPalette = {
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
      const opposingLightPalette = {
        primary: "#1d4ed8",
        primaryContrast: "#ffffff",
        accent: "#0f766e",
        surface: "#ffffff",
        surfaceAlt: "#f1f5f9",
        background: "#f8fafc",
        text: "#020617",
        mutedText: "#334155",
        border: "#64748b",
      };

      for (const mode of ["light", "dark"]) {
        const upperMode = mode.toUpperCase();
        const expectedSurface = mode === "light" ? "#ffffff" : "#0a0f1e";
        const expectedInk = mode === "light" ? "#000000" : "#ffffff";

        const state = createMockState();
        state.appearance.seasonalEnabled = true;
        state.appearance.activeSeasonalThemeKey = "dong";
        state.settings.themeKey = "seasonal";
        state.settings.themeMode = upperMode;
        state.settings.theme = upperMode;
        for (const t of state.themes) {
          if (t.key === "dong" || t.key === "default") {
            t.palette = { light: { ...reviewerDarkPalette }, dark: { ...reviewerDarkPalette } };
          } else if (t.key === "sen-hong") {
            t.palette = { light: { ...reviewerDarkPalette }, dark: { ...opposingLightPalette } };
          }
        }

        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          contrast: "more",
          colorScheme: mode,
        });
        await seedSession(context, {
          "signvoice-theme": mode,
          "signvoice-appearance-theme": "seasonal",
        });
        const page = await context.newPage();
        await attachRoutes(page, state);

        // Verify Home hides .sv-hero-art under prefers-contrast: more
        await page.goto(`${origin}/app`, { waitUntil: "networkidle" });
        await page.waitForFunction(
          (m) =>
            document.documentElement.dataset.theme === "dong" &&
            document.documentElement.dataset.mode === m &&
            window.matchMedia("(prefers-contrast: more)").matches,
          mode,
        );
        const homeHeroStates = await page.evaluate(() =>
          Array.from(document.querySelectorAll(".sv-hero-art")).map((el) => {
            const cs = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return { display: cs.display, width: rect.width, height: rect.height };
          }),
        );
        assert.ok(homeHeroStates.length >= 1, `Expected .sv-hero-art in Home DOM (${mode})`);
        for (const h of homeHeroStates) {
          assert.equal(h.display, "none", `Home .sv-hero-art must be hidden in contrast: more (${mode})`);
          assert.equal(h.height, 0, `Home .sv-hero-art height must be 0 in contrast: more (${mode})`);
        }

        // Verify Profile hides .sv-hero-art under prefers-contrast: more
        await page.goto(`${origin}/app/ho-so?muc=giao-dien`, { waitUntil: "networkidle" });
        await page.getByTestId("profile-theme-hero").waitFor({ state: "visible" });
        const profileHeroStates = await page.evaluate(() =>
          Array.from(document.querySelectorAll(".sv-hero-art")).map((el) => {
            const cs = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            return { display: cs.display, width: rect.width, height: rect.height };
          }),
        );
        assert.ok(profileHeroStates.length >= 1, `Expected .sv-hero-art in Profile DOM (${mode})`);
        for (const h of profileHeroStates) {
          assert.equal(h.display, "none", `Profile .sv-hero-art must be hidden in contrast: more (${mode})`);
          assert.equal(h.height, 0, `Profile .sv-hero-art height must be 0 in contrast: more (${mode})`);
        }

        // Open picker and audit checked seasonal row, default row, and standard card
        await page.getByTestId("profile-open-theme-picker").click();
        await page.getByTestId("theme-picker-dialog").waitFor({ state: "visible" });

        const checkOption = async (testId, titleSel, subSel) => {
          const opt = page.getByTestId(testId);
          await opt.click();
          await page.waitForFunction(
            (id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute("data-checked") === "true",
            testId,
          );
          const styles = await page.evaluate((id) => {
            const el = document.querySelector(`[data-testid="${id}"]`);
            const cs = getComputedStyle(el);
            return {
              backgroundImage: cs.backgroundImage,
              transform: cs.transform,
              borderTopStyle: cs.borderTopStyle,
            };
          }, testId);
          assert.equal(styles.backgroundImage, "none", `${testId} (${mode}) must clear gradient background in high contrast`);
          assert.equal(styles.transform, "none", `${testId} (${mode}) must reset transform in high contrast`);
          assert.notEqual(styles.borderTopStyle, "none", `${testId} (${mode}) must keep visible border in high contrast`);

          const checks = await auditRenderedContrast(page, `high-contrast:${testId}:${mode}`, [
            `[data-testid="${testId}"][data-checked="true"] ${titleSel}`,
            `[data-testid="${testId}"][data-checked="true"] ${subSel}`,
          ]);
          const titleCheck = checks.find((c) => c.selector.endsWith(titleSel));
          assert.ok(titleCheck, `Expected title contrast check for ${testId} (${mode})`);
          assert.equal(titleCheck.bg, expectedSurface, `${testId} (${mode}) painted bg must match var(--surface)`);
          assert.equal(titleCheck.fg, expectedInk, `${testId} (${mode}) foreground must match var(--ink)`);
          assert.ok(titleCheck.ratio >= 4.5, `${testId} (${mode}) title contrast ${titleCheck.ratio} < 4.5`);
        };

        await checkOption("theme-option-seasonal", ".sv-picker-row-title", ".sv-picker-row-sub");
        await checkOption("theme-option-default", ".sv-picker-row-title", ".sv-picker-row-sub");
        await checkOption("theme-option-sen-hong", ".sv-picker-card-copy strong", ".sv-picker-card-copy span");

        await page.getByTestId("theme-picker-done").click();
        await context.close();
      }
      console.log("PASS 6: THEMEMOREUIFIX3 high-contrast checked rows/cards (light & dark) and hidden hero on Home/Profile");
    }

    console.log("ALL THEMEWEB E2E CHECKS PASSED.");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
