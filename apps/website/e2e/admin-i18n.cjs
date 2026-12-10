// Admin localisation evidence. Every API request is intercepted; no real services or databases.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
const cached = fs.existsSync(cache) ? fs.readdirSync(cache).map(name => path.join(cache, name, "node_modules/playwright")).find(file => fs.existsSync(file)) : undefined;
const { chromium } = require(process.env.W3_PLAYWRIGHT || cached || "playwright");
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3207";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(site).hostname));
const out = process.env.P3B_OUT || "E:/WorkSpace/SignVoice/Image";
const id = n => n.toString(16).padStart(24, "0");
const user = { _id: id(1), id: id(1), displayName: "Quản trị QA", email: "admin@example.invalid", role: "ADMIN", status: "ACTIVE", isGuest: false, accountType: "LOCAL" };
const category = { _id: id(2), id: id(2), name: "Giao tiếp", title: "Giao tiếp", slug: "giao-tiep", status: "ACTIVE", wordCount: 2, sortOrder: 1 };
const word = { _id: id(3), id: id(3), word: "Xin chào", definition: "Lời chào khi gặp nhau.", meaningEn: { text: "Hello; a greeting when meeting someone.", updatedAt: "2026-12-10T03:00:00Z", source: "EDITOR", status: "APPROVED" }, usageExample: "Xin chào, rất vui được gặp bạn.", categoryId: category, difficulty: "BEGINNER", status: "PUBLISHED", videoUrl: "/sign-media/fixture.mp4", thumbnailUrl: "/sign-media/fixture.jpg", contentSource: "AI_DRAFT", createdBy: id(1), editorialReview: { status: "UNREVIEWED", version: 1, checklist: { meaning: false, example: false, videoMatch: false, rights: false } }, provenance: { originalSource: "AI_DRAFT" }, mediaRights: { state: "UNKNOWN", evidenceRef: "" } };
const collection = { _id: id(4), id: id(4), name: "Bộ từ chào hỏi", description: "Nội dung tiếng Việt được giữ nguyên.", ownerId: user, moderationState: "CLEAR", status: "PUBLIC", openReports: 1, wordCount: 1, visibility: "PUBLIC", discoverable: true };
const reward = { _id: id(5), name: "Hạt mầm đầu tiên", description: "Phần thưởng do quản trị viên tạo.", kind: "BADGE", tier: "COMMON", icon: "badge-01", active: true, grantedCount: 3, criteria: { type: "STREAK_DAYS", threshold: 3 }, oncePerUser: true };
const topic = { _id: id(2), id: id(2), topicId: id(2), title: "Giao tiếp", name: "Giao tiếp", description: "Chủ đề luyện chào hỏi.", wordCount: 2, learners: 4, completionRate: 0.5, order: 1, status: "PUBLISHED", updatedAt: "2026-12-10T03:00:00Z" };
const role = { _id: id(6), name: "Vai trò QA", key: "EDITOR_QA", description: "Mô tả vai trò từ dữ liệu.", permissions: ["staff:access", "dictionary:read"], system: false };
const pageOf = items => ({ items, users: items, sessions: items, pagination: { page: 1, pages: 1, total: items.length, limit: 20, pageSize: 20 }, page: 1, pages: 1, total: items.length });
function fixture(url, method, locale) {
  const p = url.pathname;
  if (p.endsWith("/auth/refresh")) return { accessToken: "fixture-only" };
  if (p.endsWith("/auth/me")) return user;
  if (p.endsWith("/users/settings")) return { language: locale };
  if (p.endsWith("/users/me/deletion-request")) return { pending: false, status: "NONE" };
  if (p.endsWith("/notifications")) return { items: [], unread: 0 };
  if (p === "/api/v1/rewards" || p === "/api/v1/rewards/unseen") return { items: [], unseen: [] };
  if (p === "/api/v1/rewards/equipment") return { equipment: {}, equipped: {} };
  if (p === "/api/v1/staff/reports") return pageOf([]);
  if (p.endsWith("/admin/stats")) return { users: { total: 4 }, content: { total: 2, published: 1, pendingReview: 1 }, sessions: { active: 1 }, learning: { activeLearners7Days: 4, rememberedWords: 12, cameraAttempts7Days: 8 }, reports: { open: 1 } };
  if (p.includes("/scoring-reports")) return pageOf([{ entryId: id(3), word: word.word, count: 2, avgScore: 0.4, lastSeen: "2026-12-10T03:00:00Z" }]);
  if (p.includes("/content-reports")) return pageOf([]);
  if (p.includes("/content-review")) return { ...pageOf([word]), nextCursor: null };
  if (p.endsWith("/categories")) return [category];
  if (p.endsWith("/role-options")) return [role];
  if (p.endsWith("/admin/roles")) return pageOf([role]);
  if (p.endsWith("/admin/users")) return pageOf([user, { ...user, _id: id(7), id: id(7), role: "USER", displayName: "Người học QA" }]);
  if (p.endsWith("/admin/sessions")) return pageOf([{ _id: id(8), userId: user, deviceName: "Chrome QA", sessionType: "REGISTERED", createdAt: "2026-12-10T03:00:00Z", expiresAt: "2030-01-01T00:00:00Z" }]);
  if (p.includes("/collections/")) return { ...pageOf([word]), collection };
  if (p.endsWith("/admin/collections")) return pageOf([collection]);
  if (p.endsWith("/learning/overview")) return { learners: 4, activeLast7Days: 3, wordsRemembered: 12, cameraPassRate: 0.75, cameraAttempted: 8, cameraPassed: 6, topTopics: [topic] };
  if (p.endsWith("/learning/topics")) return pageOf([topic]);
  if (p.endsWith("/learning/learners")) return pageOf([{ userId: id(7), displayName: "Người học QA", email: "learner@example.invalid", topicsEnrolled: 1, wordsRemembered: 2, lastActiveAt: "2026-12-10T03:00:00Z" }]);
  if (p.includes("/funnel")) return { topicId: id(2), title: topic.title, wordCount: 2, enrolled: 4, started: 3, remembered: 2, completed: 1 };
  if (p.includes("/hard-words")) return pageOf([{ entryId: id(3), word: word.word, attempts: 10, wrong: 4, missRate: 40, cameraAttempts: 4, cameraFailures: 2, cameraFailureRate: 50 }]);
  if (p.endsWith("/rewards/stats")) return { grantedThisWeek: 3, byReward: [{ _id: id(5), name: reward.name, count: 3 }], distribution: [{ _id: "1", count: 4 }], evaluated: 4 };
  if (p.endsWith("/rewards/grants")) return pageOf([]);
  if (p.endsWith("/admin/rewards")) return { enabled: true, items: [reward] };
  if (p.includes("/dictionary")) return p.endsWith(id(3)) ? { item: word } : pageOf([word]);
  if (p.endsWith("/staff/content")) return pageOf([word]);
  if (p.endsWith(`/staff/content/${id(3)}`)) return { item: word };
  throw new Error(`Unhandled fixture ${method} ${p}`);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const results = [];
  try {
    for (const locale of ["en", "vi"]) for (const width of [1440, 390]) for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, colorScheme: theme });
      await context.addInitScript(({ user, theme }) => {
        localStorage.setItem("flutter.user_id", JSON.stringify(user.id));
        localStorage.setItem("flutter.user_role", JSON.stringify(user.role));
        localStorage.setItem("signvoice.member", JSON.stringify(user.id));
        localStorage.setItem("signvoice-theme", theme);
      }, { user, theme });
      const unhandled = [], errors = [], translationErrors = [];
      await context.route("**/api/v1/**", async route => {
        try { await route.fulfill({ json: { success: true, data: fixture(new URL(route.request().url()), route.request().method(), locale) } }); }
        catch (error) { unhandled.push(error.message); await route.fulfill({ status: 500, json: { success: false, message: "Fixture unavailable" } }); }
      });
      await context.route("**/sign-media/**", route => route.fulfill({ contentType: route.request().url().endsWith(".mp4") ? "video/mp4" : "image/jpeg", body: fs.readFileSync(path.join(__dirname, "fixtures", route.request().url().endsWith(".mp4") ? "sign.mp4" : "sign.jpg")) }));
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      page.on("pageerror", error => errors.push(error.message));
      page.on("console", message => { if (/MISSING_MESSAGE|FORMATTING_ERROR|IntlError/.test(message.text())) translationErrors.push(message.text()); });
      const prefix = locale === "en" ? "/en" : "";
      const scenes = [
        ["overview", "", "[data-testid=quan-tri-stats]"],
        ["dictionary", "/tu-dien", "[data-testid=admin-resource-dictionary]"],
        ["categories", "/danh-muc", "[data-testid=admin-resource-categories]"],
        ["accounts", "/tai-khoan", "[data-testid=admin-resource-users]"],
        ["roles", "/vai-tro", "[data-testid=admin-resource-roles]"],
        ["sessions", "/phien-dang-nhap", "[data-testid=admin-resource-sessions]"],
        ["collections", "/bo-suu-tap", "[data-testid=collection-moderation-items]"],
        ["collection-detail", `/bo-suu-tap/${id(4)}`, "[data-testid=admin-main]"],
        ["review", "/duyet-noi-dung", "[data-testid=content-review-page]"],
        ["learning", "/hoc-tap", "[data-testid=learning-overview-panel]"],
        ["rewards", "/phan-thuong", "[data-testid=rewards-catalog-grid]"],
      ];
      async function capture(name) {
        await page.waitForTimeout(150);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name}: overflow`);
        const file = `P3B-${locale.toUpperCase()}-${width}-${theme}-${name}.png`;
        await page.screenshot({ path: path.join(out, file), animations: "disabled", timeout: 60000 });
        results.push({ file, locale, width, theme, scene: name, text: await page.locator("[data-testid=admin-main]").innerText() });
        console.log(file);
      }
      for (const [name, suffix, selector] of scenes) {
        if (process.env.P3B_ONLY && !process.env.P3B_ONLY.split(",").includes(name)) continue;
        await page.goto(`${site}${prefix}/app/quan-tri${suffix}`, { timeout: 120000, waitUntil: "domcontentloaded" });
        await page.locator(selector).first().waitFor().catch(async error => { console.log(name, await page.locator("body").innerText(), unhandled); throw error; });
        await page.waitForTimeout(250);
        await page.evaluate(theme => { document.documentElement.dataset.theme = theme; document.documentElement.style.colorScheme = theme; }, theme);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator("html").getAttribute("lang"), locale);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name}: overflow`);
        const file = `P3B-${locale.toUpperCase()}-${width}-${theme}-${name}.png`;
        await page.screenshot({ path: path.join(out, file), animations: "disabled", timeout: 60000 });
        const text = await page.locator("[data-testid=admin-main]").innerText();
        results.push({ file, locale, width, theme, scene: name, text });
        console.log(file);
        if (name === "dictionary") {
          assert.ok(text.includes("Xin chào"));
          if (locale === "en") assert.ok(text.includes("Hello; a greeting"));
        }
        if (name === "rewards" && locale === "en") {
          assert.ok(text.includes("3 days"), "milestone day count must be English");
          assert.ok(text.includes("Avatar frame"), "reward type labels must be English");
        }
        if (process.env.P3B_DETAILS === "1") {
          if (name === "dictionary") {
            await page.locator("[data-testid=admin-dictionary-import]").click();
            await page.locator("[data-testid=dict-import-file-input]").waitFor({ state: "attached" });
            await capture("dictionary-import");
            await page.locator("[data-testid=dict-import-close]").click();
            await page.locator("[data-testid=admin-resource-add]").click();
            await page.locator("[data-testid=admin-dict-editor-grid]").waitFor();
            await capture("dictionary-editor");
          }
          if (name === "review") {
            await page.locator("[data-testid=review-queue-list] button").first().click();
            await page.locator("[data-testid=review-definition-input]").waitFor();
            await capture("review-editor");
            assert.equal(await page.locator("[data-testid=review-definition-input]").getAttribute("lang"), "vi");
            assert.ok(await page.locator("[data-testid=review-definition-input]").inputValue() === word.definition);
          }
          if (name === "learning") for (const tab of ["topics", "learners", "analytics"]) {
            await page.locator(`[data-testid=learning-tab-${tab}]`).click();
            await page.waitForTimeout(300);
            await capture(`learning-${tab}`);
          }
          if (name === "rewards") {
            await page.locator("[data-testid=rewards-add-btn]").click();
            await page.locator("[role=dialog]").waitFor();
            await capture("reward-editor");
          }
        }
      }
      assert.deepEqual(unhandled, [], "all API calls must use known fixtures");
      assert.deepEqual(errors, [], "browser errors");
      assert.deepEqual(translationErrors, [], "translation errors");
      await context.close();
    }
    fs.writeFileSync(path.join(out, process.env.P3B_DETAILS === "1" ? "P3B-details.json" : "P3B-screenshots.json"), JSON.stringify({ capturedAt: new Date().toISOString(), site, results }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
