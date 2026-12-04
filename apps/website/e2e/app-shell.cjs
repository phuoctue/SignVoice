const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { join } = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN;
assert.match(site ?? "", /^http:\/\/127\.0\.0\.1:\d+$/, "Use the isolated standard local launcher");
assert.equal(process.env.WEB_AUTH_DISPOSABLE_DATABASE, "1", "Requires a disposable local database");
const app = site + "/app";
const login = site + "/dang-nhap?returnTo=%2Fapp";
const name = process.env.HOME_SCREENSHOT_DIR || process.env.HOME_FIX1_SCREENSHOT_DIR ? "Minh Anh" : "APP-0 Test Account";
const email = `minh.anh+${randomUUID().slice(0, 8)}@example.invalid`;
const password = `A1${randomUUID()}`;
const accountApi = "/api/v1/auth/";
let step = "browser startup";

async function checkHome(page) {
  const topic = "51a110ca1d1c700000000001";
  const activeDay = "21/11/2026";
  const insights = {
    today: { date: "2026-11-21", newWords: 3, reviewed: 2 },
    goals: { newWords: 5, reviewWords: 10 },
    activity: Array.from({ length: 7 }, (_, index) => ({
      date: index === 0 ? null : index === 1 ? {} : `2026-11-${15 + index}`,
      learned: index === 6 ? 3 : 0, reviewed: index === 6 ? 2 : 0,
    })),
  };
  let release;
  const loading = new Promise((resolve) => { release = resolve; });
  let releaseDictionary;
  const loadingDictionary = new Promise((resolve) => { releaseDictionary = resolve; });
  let releaseHistory;
  const loadingHistory = new Promise((resolve) => { releaseHistory = resolve; });
  let releasePoster;
  const loadingPoster = new Promise((resolve) => { releasePoster = resolve; });
  let mode = "loading";
  const captures = process.env.HOME_SCREENSHOT_DIR;
  const fixCaptures = process.env.HOME_FIX1_SCREENSHOT_DIR;
  const captureHistory = async (name) => {
    if (!fixCaptures) return;
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await page.getByTestId("home-history").screenshot({
      path: join(fixCaptures, `HOME-fix1-history-${name}.png`),
    });
  };
  const capture = (name) => captures && page.screenshot({ path: join(captures, `HOME-${name}.png`) });
  const routes = "**/api/v1/{learning/insights?*,learning/progress?*,dictionary/popular?*,conversations?*}";
  const poster = `/sign-media/${"1".repeat(64)}.jpg`;
  const serve = async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    assert.equal(request.method(), "GET");
    if (mode === "loading" && pathname === "/api/v1/learning/insights") await loading;
    if (mode === "loading" && pathname === "/api/v1/conversations") await loadingHistory;
    if (mode === "dictionary-loading" && pathname === "/api/v1/dictionary/popular") await loadingDictionary;
    if (mode === "error" || (mode === "background-error" && pathname.startsWith("/api/v1/learning/"))) {
      await route.fulfill({ status: 503, json: { success: false } });
      return;
    }
    const empty = mode === "empty";
    const data = {
      "/api/v1/learning/insights": empty ? { ...insights, activity: [] } : insights,
      "/api/v1/learning/progress": empty
        ? { items: [], summary: { remembered: 0, review: 0 } }
        : { items: [{ topic: { _id: topic }, summary: { learning: 3 } }], summary: { remembered: 7, review: 2 } },
      "/api/v1/dictionary/popular": empty ? [] : [
        { _id: topic, word: "Xin chào" },
        { _id: "51a110ca1d1c700000000002", word: "Cảm ơn" },
        { _id: "51a110ca1d1c700000000003", word: "Tạm biệt", thumbnailUrl: site + poster },
      ],
      "/api/v1/conversations": { items: empty ? [] : [
        { _id: topic, direction: "SIGN_TO_SPEECH", content: "<b>Hội thoại thử</b>", createdAt: "2026-11-21T14:00:00Z" },
      ] },
    }[pathname];
    await route.fulfill({ json: { success: true, data } });
  };
  await page.route(routes, serve);
  await page.route(site + poster, async (route) => {
    await loadingPoster;
    await route.fulfill({ path: join(__dirname, "fixtures", "sign.jpg") });
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  if (captures) await page.clock.setFixedTime(new Date(2026, 10, 21, 20));
  try {
    step = "Home shows progress and skeleton while insights are pending";
    await page.reload();
    await page.getByTestId("home-skeleton").waitFor();
    assert.equal(await page.getByTestId("home-progress").getAttribute("aria-label"), "Đang tải tổng quan");
    await page.getByRole("progressbar", { name: "Đang tải lịch sử hội thoại" }).waitFor();
    assert.equal(await page.getByTestId("home-history-empty").count(), 0);
    await capture("desktop-loading-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("desktop-loading-dark");
    await page.emulateMedia({ colorScheme: "light" });
    mode = "ready";
    release();
    releaseHistory();
    await page.getByTestId("home-goals").waitFor();
    step = "Home displays read-only data and the matching Flutter study route";
    assert.equal(await page.getByTestId("home-continue").getAttribute("href"), `/app/tu-dien/chu-de/${topic}?study=1`);
    await page.getByText("Đã học 3/5 từ mới", { exact: true }).waitFor();
    assert.equal(await page.getByTestId("home-remembered").textContent(), "7");
    const chart = page.getByTestId("home-activity");
    assert.equal(await chart.getByRole("button", { name: /Chưa có ngày/ }).count(), 2);
    assert.equal(await chart.getByRole("button", { name: new RegExp(activeDay) }).getAttribute("aria-pressed"), "true");
    const dayBefore = chart.getByRole("button", { name: /20\/11\/2026/ });
    await dayBefore.focus();
    await page.keyboard.press("Enter");
    assert.equal(await dayBefore.getAttribute("aria-pressed"), "true");
    await chart.getByRole("button", { name: new RegExp(activeDay) }).click();
    const tile = page.getByTestId("home-dictionary").getByRole("link", { name: "Tạm biệt", exact: true });
    await tile.scrollIntoViewIfNeeded();
    await tile.getByText("Đang tải ảnh", { exact: true }).waitFor();
    releasePoster();
    await tile.getByText("Đang tải ảnh", { exact: true }).waitFor({ state: "hidden" });
    assert.equal(await tile.locator("img").getAttribute("src"), poster);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByText("<b>Hội thoại thử</b>", { exact: true }).waitFor();
    assert.equal(await page.locator("b").filter({ hasText: "Hội thoại thử" }).count(), 0);
    await capture("desktop-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("desktop-dark");
    await page.emulateMedia({ colorScheme: "light" });

    step = "Home background refresh failures stay inline without toast";
    const toasts = page.locator("[data-sonner-toast]");
    await page.clock.setFixedTime(new Date((await page.evaluate(() => Date.now())) + 31_000));
    mode = "background-error";
    for (const event of ["visibilitychange", "focus"]) {
      const response = page.waitForResponse((result) => new URL(result.url()).pathname === "/api/v1/learning/insights");
      await page.evaluate((event) => {
        (event === "focus" ? window : document).dispatchEvent(new Event(event));
      }, event);
      assert.equal((await response).status(), 503);
      await page.getByTestId("home-error").getByRole("status").waitFor();
      assert.equal(await toasts.count(), 0);
    }
    await page.getByTestId("home-goals").waitFor();

    step = "Home mobile dictionary loading and recovery";
    await page.emulateMedia({ colorScheme: "dark" });
    mode = "dictionary-loading";
    await page.setViewportSize({ width: 390, height: 844 });
    // Resizing preserves the dictionary; a new document starts a fresh mobile read.
    await page.reload();
    await page.getByTestId("home-features").waitFor();
    await page.getByTestId("home-dictionary-loading").waitFor();
    await capture("mobile-loading-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await capture("mobile-loading-light");
    mode = "ready";
    releaseDictionary();
    await page.getByTestId("home-dictionary").getByRole("link", { name: "Xin chào", exact: true }).waitFor();
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("mobile-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await capture("mobile-light");

    step = "Home errors keep Flutter's retry affordance and announce the error";
    mode = "error";
    await page.reload();
    await page.getByTestId("home-dictionary-error").waitFor();
    const historyError = page.getByTestId("home-history-error");
    const historyRetry = historyError.getByRole("button", { name: "Thử lại" });
    assert.equal(await historyError.getByRole("alert").textContent(), "Không thể tải dữ liệu. Vui lòng thử lại.");
    assert.equal(await page.getByTestId("home-history-empty").count(), 0);
    await captureHistory("mobile");
    await capture("mobile-error-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("mobile-error-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByTestId("home-error").waitFor();
    assert.equal(await toasts.count(), 0);
    await captureHistory("desktop");
    await capture("desktop-error-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("desktop-error-dark");
    await page.emulateMedia({ colorScheme: "light" });

    step = "Home recovers from errors and displays empty learning, dictionary and history";
    mode = "ready";
    await historyRetry.focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.getByTestId("home-history").evaluate((element) => element === document.activeElement), true);
    await page.getByText("<b>Hội thoại thử</b>", { exact: true }).waitFor();
    assert.equal(await historyError.count(), 0);
    mode = "empty";
    await page.getByTestId("home-error").getByRole("button", { name: "Thử lại" }).click();
    assert.equal(await page.getByRole("region", { name: "Tiến độ học tập" }).evaluate((element) => element === document.activeElement), true);
    await page.getByTestId("home-dictionary-error").getByRole("button", { name: "Thử lại" }).click();
    await page.getByText("Chưa có hoạt động trong kỳ.").waitFor();
    await page.getByText("Chưa có ký hiệu được xuất bản.").waitFor();
    assert.equal(await page.getByTestId("home-remembered").textContent(), "0");
    await page.reload();
    await page.getByTestId("home-history-empty").waitFor();
    await capture("desktop-empty-light");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture("desktop-empty-dark");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByText("Chưa có lịch sử hội thoại").waitFor();
    await page.getByText("Chưa có ký hiệu được xuất bản.").waitFor();
    await capture("mobile-empty-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await capture("mobile-empty-light");
    console.log("PASS Home loading, API data, retry, error, and empty states");
  } finally {
    release();
    releaseHistory();
    releaseDictionary();
    releasePoster();
    await page.unroute(routes, serve);
    await page.unroute(site + poster);
    await page.setViewportSize({ width: 1280, height: 720 });
  }
}

const responseFor = (page, endpoint) =>
  page.waitForResponse((response) => new URL(response.url()).pathname === accountApi + endpoint);

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.W3_CHROME, ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  const errors = [];
  let rejectedRequests = 0;
  const track = (page) => {
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(30000);
    page.on("pageerror", () => errors.push("uncaught page error"));
    page.on("console", (event) => {
      if (event.type() !== "error") return;
      const location = event.location().url;
      if (location === site + accountApi + "refresh" && /Failed to load resource:.*(?:400|401)/.test(event.text())) {
        rejectedRequests++;
      } else if (["Home errors keep Flutter's retry affordance and announce the error",
          "Home background refresh failures stay inline without toast"].includes(step) &&
          location.startsWith(site + "/api/v1/") && /Failed to load resource:.*503/.test(event.text())) {
        rejectedRequests++;
      } else {
        errors.push(event.text().startsWith("Failed to load resource") ? "unexpected resource error" : "console error");
      }
    });
    return page;
  };
  try {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = track(await context.newPage());
    step = "logged out, private document has no account content and replaces the entry";
    await page.goto(site + "/");
    const document = await page.goto(app, { waitUntil: "commit" });
    assert.equal(document.headers()["cache-control"], "no-store");
    assert.doesNotMatch(await document.text(), /app-shell|app-display-name|APP-0 Test Account/);
    step = "logged-out redirect reaches the Next sign-in page";
    await page.waitForURL((url) => url.pathname === "/dang-nhap" && url.searchParams.get("returnTo") === "/app",
      { waitUntil: "commit" });
    step = "logged-out Back leaves the replaced app entry";
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(site + "/", { waitUntil: "commit" });

    step = "create exactly one account through registration";
    await page.goto(site + "/dang-ky?returnTo=%2Fapp");
    await page.getByLabel("Tên hiển thị").fill(name);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByLabel("Nhập lại mật khẩu").fill(password);
    const [registered] = await Promise.all([responseFor(page, "register"), page.getByTestId("auth-submit").click()]);
    assert.equal(registered.status(), 201);
    console.log("Created 1 disposable registered account");
    await page.waitForURL(login);
    await page.getByTestId("auth-notice").waitFor();

    step = "login and verify the guard waits for /me";
    let allowUser;
    const waiting = new Promise((resolve) => { allowUser = resolve; });
    await page.route("**/api/v1/auth/me", async (route) => {
      await waiting;
      await route.continue();
    }, { times: 1 });
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    const homeReads = [];
    const countRead = (request) => {
      const { pathname } = new URL(request.url());
      if (/^\/api\/v1\/(?:learning\/|dictionary\/popular|conversations)/.test(pathname)) homeReads.push(pathname);
    };
    page.on("request", countRead);
    const homeRead = Promise.all(
      ["learning/insights", "learning/progress", "dictionary/popular", "conversations"].map((endpoint) =>
        page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/" + endpoint),
      ),
    );
    const [signedIn] = await Promise.all([responseFor(page, "login"), page.getByTestId("auth-submit").click()]);
    assert.equal(signedIn.status(), 200);
    await page.waitForURL(app);
    await page.getByTestId("app-loading").waitFor();
    // The first reads finish beside /me, and none of them is shown before it answers.
    await homeRead;
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId("app-shell").count(), 0);
    assert.equal(await page.getByTestId("app-home").count(), 0);
    assert.equal((await page.locator("body").innerText()).includes(name), false);
    // The frame is already there, but nothing in it can be used or names an account or a role.
    const preview = page.locator(".app-session-preview");
    assert.deepEqual(await preview.locator(".app-sidebar .app-preview-nav li").allTextContents(), ["Trang chủ", "Giao tiếp", "Từ điển", "Hội thoại"]);
    assert.equal(await preview.locator("a, button, input, [tabindex]").count(), 0);
    assert.equal(Math.round((await preview.locator(".app-sidebar").boundingBox()).width), 256);
    allowUser();
    await page.getByTestId("app-display-name").waitFor();
    assert.equal(await page.getByTestId("app-display-name").textContent(), name);
    const links = await page.getByTestId("app-nav").getByRole("link").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    assert.deepEqual(links, ["/app", "/app/giao-tiep", "/app/tu-dien", "/app/hoi-thoai"]);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((key) => /(?:access|refresh)_token/.test(key))), false);
    assert.deepEqual((await homeRead).map((response) => response.status()), [200, 200, 200, 200]);
    await page.getByTestId("home-goals").waitFor();
    page.off("request", countRead);
    assert.equal(homeReads.length, 4, `Each first read is sent once: ${homeReads}`);
    await page.getByRole("button", { name: "Bỏ qua hướng dẫn", exact: true }).click();
    await checkHome(page);

    step = "desktop sidebar brand, labels, daily goal and padding";
    const sidebar = page.locator('[data-testid="app-shell"] aside');
    assert.equal(Math.round((await sidebar.boundingBox()).width), 256);
    assert.equal(await sidebar.locator(".app-brand svg.lucide-hand").count(), 1);
    assert.equal(await sidebar.locator(".app-brand").getAttribute("href"), "/");
    assert.deepEqual(await page.getByTestId("app-nav").getByRole("link").allTextContents(), ["Trang chủ", "Giao tiếp", "Từ điển", "Hội thoại"]);
    // Home shares its own read, so the card costs no extra request there.
    await page.getByTestId("app-goal").getByText(/^Đã học \d+\/\d+ ký hiệu mới$/).waitFor();
    assert.equal(await page.getByTestId("app-main").evaluate((el) => getComputedStyle(el).paddingLeft), "32px");

    step = "header links to the dictionary beside the bell and has no theme toggle";
    const headerActions = page.locator('[data-testid="app-header"] .app-header-actions');
    assert.equal(await headerActions.getByRole("button", { name: /Chế độ/ }).count(), 0);
    const dictionaryLink = headerActions.getByRole("link", { name: "Khám phá từ điển", exact: true });
    assert.equal(await dictionaryLink.getAttribute("href"), "/app/tu-dien/kham-pha");

    step = "notifications open below the bell without leaving the page";
    const bell = page.getByTestId("app-notifications");
    assert.ok((await dictionaryLink.boundingBox()).x < (await bell.boundingBox()).x);
    await bell.press("Enter");
    const inbox = page.getByRole("dialog", { name: "Thông báo" });
    await inbox.getByRole("link", { name: "Xem tất cả" }).waitFor();
    assert.equal(page.url(), app);
    assert.equal(await bell.getAttribute("aria-expanded"), "true");
    assert.ok((await inbox.boundingBox()).y >= (await bell.boundingBox()).y + (await bell.boundingBox()).height);
    assert.equal(Math.round((await inbox.boundingBox()).width), 440);
    await page.keyboard.press("Escape");
    await inbox.waitFor({ state: "detached" });
    assert.equal(await bell.evaluate((button) => button === document.activeElement), true);
    await bell.click();
    await inbox.getByRole("button", { name: "Đóng" }).click();
    await inbox.waitFor({ state: "detached" });
    await bell.click();
    await page.getByTestId("app-main").click({ position: { x: 5, y: 5 } });
    await inbox.waitFor({ state: "detached" });

    step = "account dropdown items, keyboard navigation, focus return, and sonner notify";
    const accountTrigger = page.getByTestId("app-account-menu");
    await accountTrigger.focus();
    await page.keyboard.press("Enter");
    await page.getByTestId("app-logout").waitFor({ state: "visible" });
    const menu = page.getByRole("menu");
    await menu.getByText(email, { exact: true }).waitFor();
    assert.equal(await menu.getByText(name, { exact: true }).count(), 1);
    assert.equal(await menu.locator('a[href^="mailto:"]').count(), 0);
    assert.equal(await page.evaluate((email) => [
      location.href, JSON.stringify(history.state), ...Object.values(localStorage), ...Object.values(sessionStorage),
    ].some((value) => value?.includes(email)), email), false);
    if (process.env.HOME_FIX1_SCREENSHOT_DIR) {
      await page.getByTestId("home-goals").waitFor();
      await page.screenshot({ path: join(process.env.HOME_FIX1_SCREENSHOT_DIR, "HOME-fix1-avatar-email.png") });
    }
    const menuItems = await page.locator('[role="menu"] [role="menuitem"]').evaluateAll((nodes) =>
      nodes.map((node) => ({
        text: node.textContent.trim(),
        href: node.getAttribute("href"),
        icon: node.querySelector("svg")?.getAttribute("data-icon") ?? null,
      })),
    );
    assert.deepEqual(menuItems, [
      { text: "Hồ sơ", href: "/app/ho-so", icon: "person_outline" },
      { text: "Lịch sử", href: "/app/hoi-thoai", icon: "history" },
      { text: "Cài đặt giọng nói", href: "/app/ho-so/giong-doc", icon: "headphones_outlined" },
      { text: "Giao diện & Trợ năng", href: "/app/ho-so/giao-dien", icon: "accessibility_new_outlined" },
      { text: "Đăng xuất", href: null, icon: "logout" },
    ]);
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(() => document.activeElement?.getAttribute("href") === "/app/hoi-thoai");
    await page.keyboard.press("Escape");
    await page.getByTestId("app-logout").waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-testid") === "app-account-menu");
    const appContrast = await page.evaluate(() => {
      const canvas = document.createElement("canvas").getContext("2d");
      function rgba(color) {
        canvas.clearRect(0, 0, 1, 1);
        canvas.fillStyle = color;
        canvas.fillRect(0, 0, 1, 1);
        return Array.from(canvas.getImageData(0, 0, 1, 1).data);
      }
      function luminance(r, g, b) {
        const lin = [r, g, b].map((c) => c / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722;
      }
      function bgOf(el) {
        let node = el;
        const layers = [];
        while (node) {
          const [r, g, b, a] = rgba(getComputedStyle(node).backgroundColor);
          if (a > 0) layers.push([r, g, b, a / 255]);
          if (a === 255) break;
          node = node.parentElement;
        }
        let out = [255, 255, 255];
        for (const [r, g, b, a] of layers.reverse()) {
          out = [Math.round(r * a + out[0] * (1 - a)), Math.round(g * a + out[1] * (1 - a)), Math.round(b * a + out[2] * (1 - a))];
        }
        return out;
      }
      return [".app-brand", '[data-testid="app-account-menu"]', '[data-testid="app-nav"] a[aria-current="page"]', '[data-testid="app-nav"] a:not([aria-current])', '[data-testid="app-display-name"]'].map((sel) => {
        const el = document.querySelector(sel);
        const [fr, fg, fb] = rgba(getComputedStyle(el).color);
        const [br, bg, bb] = bgOf(el);
        const l1 = luminance(fr, fg, fb);
        const l2 = luminance(br, bg, bb);
        return { sel, ratio: Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2)) };
      });
    });
    assert.ok(appContrast.every((item) => item.ratio >= 4.5), `AA contrast failed: ${JSON.stringify(appContrast)}`);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    const toaster = page.locator('[data-sonner-toaster]');
    await toaster.waitFor({ state: "attached" });
    await page.getByText("Mất kết nối mạng. Vui lòng kiểm tra đường truyền của bạn.").waitFor({ state: "visible" });
    assert.equal(await page.locator('section[aria-label="Thông báo"]').getAttribute("aria-live"), "polite");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByText("Đã khôi phục kết nối mạng.").waitFor({ state: "visible" });

    step = "mobile header text-only brand, bottom navigation bar layout, icons, and AA contrast";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('[data-testid="app-shell"] aside') === null);
    await page.getByTestId("app-account-menu").click();
    await page.getByRole("menu").getByText(email, { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    assert.equal((await page.locator('[data-testid="app-header"] .app-brand').textContent()).trim(), "SignVoice");
    assert.deepEqual(await page.getByTestId("app-nav").getByRole("link").allTextContents(), ["Trang chủ", "Từ điển", "Lịch sử", "Cá nhân"]);
    await bell.click();
    const inboxBox = await inbox.boundingBox();
    assert.ok(inboxBox.x >= 0 && inboxBox.x + inboxBox.width <= 390, `The popover stays on screen: ${JSON.stringify(inboxBox)}`);
    await page.keyboard.press("Escape");
    const mobileLinks = await page.getByTestId("app-nav").getByRole("link").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    assert.deepEqual(mobileLinks, ["/app", "/app/tu-dien", "/app/hoi-thoai", "/app/ho-so"]);
    const mobileMetrics = await page.evaluate(() => {
      const nav = document.querySelector('[data-testid="app-nav"]').getBoundingClientRect();
      const main = document.querySelector('[data-testid="app-main"]');
      return {
        navHeight: Math.round(nav.height),
        navBottom: Math.round(nav.bottom),
        viewportHeight: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        mainPadding: getComputedStyle(main).paddingLeft,
      };
    });
    assert.equal(mobileMetrics.navHeight, 72);
    assert.equal(mobileMetrics.navBottom, 844);
    assert.equal(mobileMetrics.scrollWidth, 390);
    assert.equal(mobileMetrics.mainPadding, "20px");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForFunction(() => document.querySelector('[data-testid="app-shell"] aside') !== null);

    step = "show the legacy staff link on desktop and mobile from the existing role hint";
    await page.evaluate(() => localStorage.setItem("flutter.user_role", JSON.stringify("STAFF")));
    await page.reload();
    const administration = page.getByTestId("app-nav").getByRole("link", { name: "Quản trị" });
    assert.equal(await administration.getAttribute("href"), "/app/quan-tri");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('[data-testid="app-shell"] aside') === null);
    assert.equal(await administration.getAttribute("href"), "/app/quan-tri");
    await page.evaluate(() => localStorage.setItem("flutter.user_role", JSON.stringify("USER")));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.reload();
    await page.getByTestId("app-display-name").waitFor();
    assert.equal(await administration.count(), 0);

    step = "archive a signed-in Next document and observe bfcache restoration";
    const archived = track(await context.newPage());
    await archived.addInitScript(() => {
      window.addEventListener("pageshow", (event) => {
        if (event.persisted && location.pathname === "/app") {
          sessionStorage.setItem("app0-cached-cover", document.documentElement.style.display);
        }
      });
    });
    await archived.goto(app);
    await archived.getByTestId("app-display-name").waitFor();
    // Chrome can evict no-store documents on cookie rotation. Exercise the persisted
    // browser lifecycle explicitly as well as making a real Back traversal below.
    step = "persisted document stays covered until a new session check";
    const covered = await archived.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      return getComputedStyle(document.documentElement).display;
    });
    assert.equal(covered, "none");
    const rechecked = responseFor(archived, "me");
    await archived.evaluate(() => {
      setTimeout(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), 0);
    });
    assert.equal((await rechecked).status(), 200);
    await archived.getByTestId("app-display-name").waitFor();
    await archived.evaluate(() => sessionStorage.removeItem("app0-cached-cover"));
    step = "archive the signed-in document before logout in another tab";
    await archived.getByTestId("app-account-menu").click();
    await archived.goto(site + "/");
    // The archived tab rotated the shared cookie, so reverify the active document.
    await page.bringToFront();
    await page.reload();
    await page.getByTestId("app-display-name").waitFor();

    step = "logout revokes the current session and purges protected history";
    await page.getByTestId("app-account-menu").click();
    const [logout] = await Promise.all([responseFor(page, "logout"), page.getByTestId("app-logout").click()]);
    assert.equal(logout.status(), 200);
    step = "logout reloads the landing document";
    await page.waitForURL(site + "/", { waitUntil: "commit" });
    await page.locator(".hero h1").waitFor();
    step = "logout removes the protected entry from browser history";
    const history = await context.newCDPSession(page);
    const { entries } = await history.send("Page.getNavigationHistory");
    assert.ok(entries.every((entry) => new URL(entry.url).pathname !== "/app"));
    assert.equal(await page.evaluate(() => localStorage.getItem("flutter.user_role")), null);
    step = "Back from the logout landing keeps account content absent";
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(site + "/", { waitUntil: "commit" });
    assert.equal(await page.getByTestId("app-display-name").count(), 0);
    assert.equal(await page.getByText(email, { exact: true }).count(), 0);

    step = "Back into the archived tab forces a fresh guard before account data";
    await archived.bringToFront();
    await archived.goBack({ waitUntil: "commit" });
    await archived.waitForURL(login);
    await archived.getByTestId("auth-form").waitFor();
    assert.equal(await archived.getByTestId("app-display-name").count(), 0);
    const cachedCover = await archived.evaluate(() => sessionStorage.getItem("app0-cached-cover"));
    if (cachedCover !== null) assert.equal(cachedCover, "none");
    console.log(`Persisted lifecycle concealed and rechecked; Chromium Back ${cachedCover === null ? "loaded a fresh document" : "restored a concealed document"}`);

    step = "invalid shared hint without a refresh cookie displays the expiry notice";
    await page.bringToFront();
    await page.evaluate(() => localStorage.setItem("flutter.user_role", JSON.stringify("USER")));
    const [refresh] = await Promise.all([responseFor(page, "refresh"), page.goto(app, { waitUntil: "commit" })]);
    assert.equal(refresh.status(), 400);
    await page.waitForURL(login + "&reason=expired");
    await page.getByText("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.").waitFor();
    assert.equal(await page.getByTestId("app-display-name").count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("flutter.user_role")), null);

    step = "guest login and app visits stay in Next behind the trial gate";
    const guestContext = await browser.newContext({ reducedMotion: "reduce" });
    const guestPage = track(await guestContext.newPage());
    await guestPage.goto(login);
    await guestPage.getByTestId("auth-guest").click();
    const [guest] = await Promise.all([responseFor(guestPage, "guest"), guestPage.getByTestId("auth-confirm-guest").click()]);
    assert.equal(guest.status(), 201);
    console.log("Created 1 disposable guest");
    await guestPage.waitForURL(app);
    await guestPage.getByTestId("guest-banner").waitFor();
    await guestPage.goto(app + "/hoi-thoai");
    await guestPage.locator('[data-testid="guest-lock"][data-access="account"]').waitFor();

    step = "browser diagnostics";
    assert.deepEqual(errors, []);
    console.log(`PASS app guard, login, logout, Back, rejected session and guest; 0 uncaught/console errors, ${rejectedRequests} expected HTTP rejection diagnostics`);
  } catch (error) {
    console.error(`FAIL ${step}`, error);
    throw error;
  } finally {
    for (const context of browser.contexts()) await context.close();
    await browser.close();
  }
}

run().catch((error) => {
  const operation = /^(?:page|locator)\.\w+/.exec(error.message)?.[0];
  console.error(`FAIL ${step} (${error.name}${operation ? ` in ${operation}` : ""})`);
  process.exitCode = 1;
});
