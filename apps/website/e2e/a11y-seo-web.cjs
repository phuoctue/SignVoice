// Fixture-only WCAG 2.2 AA + SEO readiness regression for key SignVoice website routes.
// Run against an isolated loopback production Next build (no real DB or external network).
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
const axeSource = fs.readFileSync(process.env.W3_AXE || installed("axe-core/axe.min.js"), "utf8");
const chrome = process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3492";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname), "loopback origin only");

const id = (n) => n.toString(16).padStart(24, "0");
const userId = id(9999);
const topicId = id(2000);
const entryId = id(1);
const quizId = id(8888);
const shareCode = "a".repeat(32);
const hash = "a".repeat(64);
const fixturesDir = path.join(__dirname, "fixtures");
const signMp4 = fs.readFileSync(path.join(fixturesDir, "sign.mp4"));
const signJpg = fs.readFileSync(path.join(fixturesDir, "sign.jpg"));

const catObj = {
  _id: topicId,
  name: "Chào hỏi hằng ngày",
  slug: "chao-hoi-hang-ngay",
  parentId: id(1000),
  wordCount: 12,
  sortOrder: 0,
  imageUrl: `/sign-media/${hash}-3.jpg`,
  enrolled: true,
  learnerCount: 42,
};
const entries = [
  {
    _id: entryId,
    word: "Xin chào",
    definition: "Lời chào thân thiện khi gặp mặt.",
    usageExample: "Xin chào bạn.",
    notes: "Đưa bàn tay mở ngang vai và vẫy nhẹ.",
    difficulty: "BEGINNER",
    categoryId: catObj,
    videoUrl: `/sign-media/${hash}.mp4`,
    thumbnailUrl: `/sign-media/${hash}-3.jpg`,
    imageUrls: [`/sign-media/${hash}-3.jpg`],
    stage: "LEARNING",
    unlocked: true,
  },
];

async function installMocks(context, isAdmin) {
  const respond = (route, data) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data }) });
  const perms = isAdmin
    ? ["users:read", "roles:read", "dictionary:read", "dictionary:write", "dictionary:publish", "dictionary:review", "learning:read", "rewards:read", "sessions:read", "content_reports:read", "collections:read", "categories:read", "admin:access"]
    : [];
  await context.addInitScript(({ userId, isAdmin }) => {
    localStorage.setItem("flutter.user_id", JSON.stringify(userId));
    localStorage.setItem("flutter.user_role", JSON.stringify(isAdmin ? "ADMIN" : "USER"));
    localStorage.setItem("signvoice.member", JSON.stringify(userId));
    localStorage.setItem(`signvoice.first_run.v1:${userId}`, "seen");
  }, { userId, isAdmin });
  await context.route("**/sign-media/**", (route) => {
    const mp4 = route.request().url().endsWith(".mp4");
    return route.fulfill({ status: 200, contentType: mp4 ? "video/mp4" : "image/jpeg", body: mp4 ? signMp4 : signJpg });
  });
  await context.route("**/api/v1/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith("/auth/refresh")) return respond(route, { accessToken: "fixture-token" });
    if (p.endsWith("/auth/me")) return respond(route, { id: userId, displayName: isAdmin ? "Quản trị viên" : "Người học", email: "fixture@example.invalid", role: isAdmin ? "ADMIN" : "USER", permissions: perms, accountType: "LOCAL", isGuest: false });
    if (p.endsWith("/auth/oauth/providers")) return respond(route, { google: true, facebook: false });
    if (p === "/api/v1/users/profile") return respond(route, { id: userId, displayName: "Người học", email: "fixture@example.invalid", role: isAdmin ? "ADMIN" : "USER", accountType: "LOCAL", hasPassword: true });
    if (p === "/api/v1/users/settings") return respond(route, { notificationEnabled: true, dailyGoal: 10 });
    if (p === "/api/v1/users/me/deletion-request") return respond(route, { pending: false, status: "NONE" });
    if (p === "/api/v1/users/notifications") return respond(route, { items: [], unread: 0 });
    if (p === "/api/v1/categories") return respond(route, [{ _id: id(1000), name: "Giao tiếp", slug: "giao-tiep", wordCount: 12, sortOrder: 0 }, catObj]);
    if (p === "/api/v1/dictionary") return respond(route, { entries, pagination: { total: 1, limit: 24, skip: 0, page: 1, pages: 1 } });
    if (p.startsWith("/api/v1/dictionary/")) return respond(route, entries[0]);
    if (p === "/api/v1/learning/topics") return respond(route, { items: [catObj], pagination: { page: 1, pages: 1, total: 1 } });
    if (p.includes("/learning/progress/summary")) return respond(route, { items: [{ topic: catObj, summary: { total: 1, remembered: 0, learning: 1, review: 0 }, enrolled: true }], pagination: { page: 1, pages: 1, total: 1 } });
    if (p === "/api/v1/learning/review/queue") return respond(route, { items: [{ entryId, kind: "WORD", word: "Xin chào", definition: entries[0].definition, topicId, topicName: catObj.name, dueAt: new Date().toISOString(), videoUrl: entries[0].videoUrl, thumbnailUrl: entries[0].thumbnailUrl }], summary: { dueWords: 1, dueSentences: 0, totalDue: 1 }, totalDue: 1 });
    if (p === "/api/v1/learning/mistakes") return respond(route, { items: [{ entryId, word: "Xin chào", definition: entries[0].definition, topicId, topicName: catObj.name, wrongCount: 2, lastWrongAt: new Date().toISOString(), videoUrl: entries[0].videoUrl, thumbnailUrl: entries[0].thumbnailUrl }], total: 1, pagination: { page: 1, pages: 1, total: 1 } });
    if (p.includes(`/learning/quizzes/${quizId}`)) return respond(route, { _id: quizId, topicId, status: "DRAFT", kind: "VIDEO_CHOICE", answers: [""], questions: [{ entryId, prompt: "Ký hiệu này có nghĩa là gì?", videoUrl: entries[0].videoUrl, thumbnailUrl: entries[0].thumbnailUrl, imageUrls: [], answerMasked: false, answerMaskKind: null, options: [{ value: "a", label: "Xin chào" }, { value: "b", label: "Cảm ơn" }] }], result: null, libraryChanged: false, grading: false, createdAt: new Date().toISOString() });
    if (p === "/api/v1/rewards") return respond(route, { enabled: true, streakDays: 4, next: null, catalog: [], grants: [] });
    if (p === "/api/v1/admin/dictionary/content-review") return respond(route, { items: [{ _id: entryId, id: entryId, word: "Xin chào", definition: entries[0].definition, usageExample: entries[0].usageExample, categoryId: topicId, categoryName: catObj.name, status: "PUBLISHED", contentSource: "AI_DRAFT", videoUrl: entries[0].videoUrl, thumbnailUrl: entries[0].thumbnailUrl, referenceMissing: false, priority: 0, priorityReason: "REPORTED", provenance: { originalSource: "AI_DRAFT", sourceRef: "import-v1", importedAt: new Date().toISOString() }, editorialReview: { status: "UNREVIEWED", version: 1, checklist: { meaning: false, example: false, videoMatch: false, rights: false }, note: "" }, mediaRights: { state: "UNKNOWN", evidenceRef: "" } }], nextCursor: null, total: 1 });
    if (p === "/api/v1/admin/users") return respond(route, { items: [], pagination: { page: 1, pages: 1, total: 0 } });
    return respond(route, {});
  });
}

const routes = [
  { name: "landing", url: "/", ready: "h1", publicSeo: true, expectLd: "WebSite" },
  { name: "dictionary", url: "/tu-dien", ready: "h1", publicSeo: true, expectLd: "WebSite" },
  { name: "dictionary-detail", url: `/tu-dien/${entryId}`, ready: "video", publicSeo: true, expectLd: "DefinedTerm" },
  { name: "shared-collection", url: `/bo-suu-tap/chia-se/${shareCode}`, ready: "h1" },
  { name: "login", url: "/dang-nhap", ready: 'input[type="password"]' },
  { name: "register", url: "/dang-ky", ready: 'input[type="password"]' },
  { name: "review-today", url: "/app/tu-dien/on-tap/hom-nay", ready: '[data-testid="app-shell"]', auth: true },
  { name: "mistakes-notebook", url: "/app/tu-dien/so-loi", ready: '[data-testid="app-shell"]', auth: true },
  { name: "rewards", url: "/app/phan-thuong", ready: '[data-testid="app-shell"]', auth: true },
  { name: "profile-privacy", url: "/app/ho-so?muc=quyen-rieng-tu", ready: 'button:has-text("Xóa vĩnh viễn tài khoản")', auth: true, testDeletionDialog: true },
  { name: "admin-content-review", url: "/app/quan-tri/duyet-noi-dung", ready: '[data-testid="app-shell"]', auth: true, admin: true },
  { name: "admin-users", url: "/app/quan-tri/nguoi-dung", ready: '[data-testid="app-shell"]', auth: true, admin: true },
];

(async () => {
  const robotsTxt = await (await fetch(`${origin}/robots.txt`)).text();
  assert.match(robotsTxt, /^Disallow:\s*\//im, "robots.txt must disallow crawling while WEBSITE_INDEXABLE=false");
  assert.equal(/^Allow:/im.test(robotsTxt), false, "robots.txt must not allow routes while WEBSITE_INDEXABLE=false");
  assert.equal(/^Sitemap:/im.test(robotsTxt), false, "robots.txt must not advertise sitemap while WEBSITE_INDEXABLE=false");

  const browser = await chromium.launch({ headless: true, executablePath: chrome });
  try {
    for (const theme of ["light", "dark"]) {
      for (const spec of routes) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: theme, reducedMotion: "reduce" });
        await context.addInitScript((t) => localStorage.setItem("signvoice-theme", t), theme);
        if (spec.auth) await installMocks(context, !!spec.admin);
        else {
          await context.route("**/api/v1/auth/oauth/providers", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { google: true, facebook: false } }) }));
          await context.route("**/sign-media/**", (r) => r.fulfill({ status: 200, contentType: r.request().url().endsWith(".mp4") ? "video/mp4" : "image/jpeg", body: r.request().url().endsWith(".mp4") ? signMp4 : signJpg }));
        }
        const page = await context.newPage();
        await page.goto(`${origin}${spec.url}`, { waitUntil: "domcontentloaded", timeout: 25000 });
        await page.locator(spec.ready).first().waitFor({ timeout: 15000 });
        await page.waitForTimeout(350);

        // SEO + Semantic structure checks
        const meta = await page.evaluate(() => {
          const q = (s) => document.querySelector(s);
          const qa = (s) => [...document.querySelectorAll(s)];
          const hs = qa("h1,h2,h3,h4,h5,h6")
            .filter((h) => h.offsetParent !== null || getComputedStyle(h).display !== "none")
            .map((h) => Number(h.tagName[1]));
          return {
            lang: document.documentElement.lang,
            title: document.title,
            description: q('meta[name="description"]')?.getAttribute("content") ?? "",
            canonical: q('link[rel="canonical"]')?.getAttribute("href") ?? "",
            ogImage: q('meta[property="og:image"]')?.getAttribute("content") ?? "",
            twitterCard: q('meta[name="twitter:card"]')?.getAttribute("content") ?? "",
            ldTypes: qa('script[type="application/ld+json"]').map((s) => JSON.parse(s.textContent)["@type"]),
            imgsMissingAlt: qa("img").filter((i) => !i.hasAttribute("alt")).length,
            mainCount: qa("main").length,
            headings: hs,
          };
        });
        assert.equal(meta.lang, "vi", `${spec.name}/${theme}: lang=vi`);
        assert.ok(meta.title.includes("SignVoice"), `${spec.name}/${theme}: branded title (${meta.title})`);
        assert.ok(meta.description.length > 10, `${spec.name}/${theme}: meta description`);
        assert.equal(meta.imgsMissingAlt, 0, `${spec.name}/${theme}: all images have alt`);
        assert.equal(meta.mainCount, 1, `${spec.name}/${theme}: single main landmark`);
        assert.equal(meta.headings.filter((l) => l === 1).length, 1, `${spec.name}/${theme}: single h1 (${JSON.stringify(meta.headings)})`);
        for (let i = 1; i < meta.headings.length; i++) {
          assert.ok(meta.headings[i] <= meta.headings[i - 1] + 1, `${spec.name}/${theme}: no heading skip (${JSON.stringify(meta.headings)})`);
        }
        if (spec.publicSeo) {
          assert.ok(meta.canonical.startsWith("https://signvoice.id.vn"), `${spec.name}: canonical on signvoice.id.vn`);
          assert.ok(meta.ogImage.includes("share.png"), `${spec.name}: og:image share.png`);
          assert.equal(meta.twitterCard, "summary_large_image", `${spec.name}: twitter card`);
        }
        if (spec.expectLd) {
          assert.ok(meta.ldTypes.includes(spec.expectLd), `${spec.name}: JSON-LD ${spec.expectLd}`);
        }

        // Permanent deletion dialog keyboard trap + Esc + focus return
        if (spec.testDeletionDialog) {
          const trigger = page.getByRole("button", { name: "Xóa vĩnh viễn tài khoản" });
          await trigger.focus();
          await page.keyboard.press("Enter");
          await page.locator('[role="dialog"]').waitFor({ timeout: 5000 });
          await page.keyboard.press("Escape");
          assert.equal(await page.locator('[role="dialog"]').count(), 0, `${spec.name}/${theme}: Esc closes deletion dialog`);
          assert.equal(await trigger.evaluate((el) => el === document.activeElement), true, `${spec.name}/${theme}: focus returns to deletion trigger`);
        }

        // Axe WCAG 2.2 AA
        await page.addScriptTag({ content: axeSource });
        const violations = await page.evaluate(async () =>
          (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations,
        );
        assert.deepEqual(violations.map((v) => v.id), [], `${spec.name}/${theme}: 0 axe WCAG 2.2 AA violations`);

        // Touch targets >= 24px
        const smallTargets = await page.locator('button,a,input:not([type="hidden"]),select,textarea,summary').evaluateAll((els) =>
          els.flatMap((el) => {
            const label = el.matches('input[type="radio"],input[type="checkbox"]') ? el.labels?.[0] : null;
            const r = (label || el).getBoundingClientRect();
            const cs = getComputedStyle(el);
            if (cs.visibility === "hidden" || cs.display === "none" || r.width <= 0 || r.height <= 0 || el.disabled) return [];
            if (el.tagName === "A" && el.closest("p,li,blockquote") && cs.display === "inline") return [];
            return r.width < 24 || r.height < 24 ? [{ tag: el.tagName, w: Math.round(r.width), h: Math.round(r.height), text: (el.textContent || "").trim().slice(0, 30) }] : [];
          }),
        );
        assert.deepEqual(smallTargets, [], `${spec.name}/${theme}: all touch targets >= 24px`);

        // 200% text resize & 320px 400% reflow without horizontal overflow
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${spec.name}/${theme}: no 200% text overflow`);
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        await page.setViewportSize({ width: 320, height: 640 });
        await page.waitForTimeout(100);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${spec.name}/${theme}: no 320px reflow overflow`);

        console.log(`PASS [${spec.name}/${theme}]`);
        await context.close();
      }
    }
    console.log("ALL A11Y + SEO REGRESSION CHECKS PASSED");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
