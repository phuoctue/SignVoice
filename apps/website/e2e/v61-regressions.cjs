// Fixture-only regressions for V60-QA-01/02. No database or real account is used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");
const site = process.env.W3_LOCAL_ORIGIN;
assert.match(site ?? "", /^http:\/\/127\.0\.0\.1:\d+$/);
const prefix = "signvoice.home.learning.v1:";
const uid = "2123456789abcdef01234567";
const other = "3123456789abcdef01234567";
const images = process.env.V61_SCREENSHOTS;
const results = [];
const activity = Array.from({ length: 7 }, (_, i) => ({
  date: `2026-11-${23 + i}`, learned: i + 1, newWords: i + 1, reviewed: i,
}));
const insights = { today: activity[6], goals: { newWords: 5, reviewWords: 10 }, activity,
  weakWords: { items: [], pagination: { page: 1, pages: 1, total: 0 } } };
const progress = { summary: { total: 10, learning: 7, remembered: 2, review: 1 }, items: [],
  pagination: { page: 1, pages: 1, total: 0 } };

async function fixture(browser, width = 390, theme = "light") {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: "reduce" });
  const state = { expired: false, id: uid, logoutStatus: 200, deletionPending: false };
  await context.addInitScript(({ uid, theme }) => {
    if (location.origin === "null") return;
    if (!sessionStorage.getItem("v61-init")) {
      localStorage.setItem("flutter.user_id", JSON.stringify(uid));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      sessionStorage.setItem("v61-init", "1");
    }
    localStorage.setItem("signvoice-theme", theme);
    window.v61CLS = 0;
    new PerformanceObserver(list => {
      for (const shift of list.getEntries()) if (!shift.hadRecentInput) window.v61CLS += shift.value;
    }).observe({ type: "layout-shift", buffered: true });
  }, { uid, theme });
  await context.route("**/api/v1/**", route => {
    const api = new URL(route.request().url()).pathname.slice(7);
    const reply = data => route.fulfill({ json: { success: true, data } });
    if (state.expired && ["/auth/refresh", "/auth/me", "/learning/insights"].includes(api)) {
      return route.fulfill({ status: 401, json: { success: false, error: { code: "SESSION_EXPIRED" } } });
    }
    if (api === "/users/me/deletion-request") {
      if (route.request().method() === "POST") state.deletionPending = true;
      return reply(state.deletionPending ? { status: "PENDING", scheduledPurgeAt: "2026-12-18T00:00:00Z", remainingSeconds: 604800 } : { status: "NONE" });
    }
    if (api === "/auth/refresh") return reply({ accessToken: "fixture-bearer" });
    if (api === "/auth/logout" && state.logoutStatus !== 200) return route.fulfill({ status: 503, json: {} });
    if (api === "/auth/me" || api === "/users/profile") return reply({ id: state.id, _id: state.id,
      displayName: "V61 Fixture", email: "v61@example.invalid", role: "USER", isGuest: false, accountType: "LOCAL", status: "ACTIVE" });
    if (api === "/users/settings") return reply({ notificationsEnabled: true, avatarColor: 0 });
    if (api === "/users/sessions") return reply([{ _id: "4123456789abcdef01234567", current: true, deviceInfo: "Chrome", lastUsedAt: "2026-11-29T00:00:00Z" }]);
    if (api === "/users/sessions/4123456789abcdef01234567") return reply({ revokedCurrent: true });
    if (api === "/learning/insights") {
      const days = Number(new URL(route.request().url()).searchParams.get("days") || 7);
      return reply({ ...insights, activity: days === 30 ? Array.from({ length: 30 }, (_, i) => ({
        date: new Date(Date.UTC(2026, 10, i + 1)).toISOString().slice(0, 10), learned: i + 1, reviewed: i,
      })) : activity });
    }
    if (api === "/learning/progress") return reply(progress);
    if (api === "/learning/today") return reply({ ...insights, timeZone: "Asia/Ho_Chi_Minh" });
    return reply({ items: [], unread: 0, pagination: { page: 1, pages: 1, total: 0 } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  return { context, page, state, errors };
}
async function snapshotReady(page) {
  await page.goto(site + "/app");
  await page.waitForFunction(key => sessionStorage.getItem(key) !== null, prefix + uid);
  await page.evaluate(() => sessionStorage.setItem("unrelated", "keep"));
}
async function clean(page, label) {
  await page.waitForURL(url => ["/", "/dang-nhap"].includes(url.pathname));
  await page.waitForFunction(() => document.readyState === "complete" && document.documentElement.style.display !== "none" &&
    (document.querySelector(".hero h1") || document.querySelector('[data-testid="auth-form"]')));
  assert.deepEqual(await page.evaluate(prefix => Object.keys(sessionStorage).filter(k => k.startsWith(prefix)), prefix), [], label);
  assert.equal(await page.evaluate(() => sessionStorage.getItem("unrelated")), "keep");
  results.push({ scenario: label, passed: true });
}
async function privacy(browser) {
  for (const scenario of ["menu logout", "failed server logout", "profile logout", "expired request", "expired restore", "missing hints", "other-tab logout", "other-tab account switch", "account deletion", "current-session revocation"]) {
    const { context, page, state, errors } = await fixture(browser, 1280);
    try {
      await snapshotReady(page);
      if (scenario === "expired restore" || scenario === "missing hints") {
        if (scenario === "missing hints") await page.evaluate(() => { localStorage.removeItem("flutter.user_id"); localStorage.removeItem("flutter.user_role"); });
        state.expired = true;
        await page.reload();
      } else if (scenario.startsWith("other-tab")) {
        const second = await context.newPage();
        await second.goto(site + "/privacy");
        await second.evaluate(({ scenario, other }) => {
          if (scenario === "other-tab logout") { localStorage.removeItem("flutter.user_id"); localStorage.removeItem("flutter.user_role"); }
          else localStorage.setItem("flutter.user_id", JSON.stringify(other));
        }, { scenario, other });
      } else if (scenario === "expired request") {
        state.expired = true;
        await page.goto(site + "/app/tu-dien/tien-do");
      } else if (scenario === "account deletion" || scenario === "current-session revocation") {
        await page.goto(site + "/app/ho-so?muc=quyen-rieng-tu");
        if (scenario === "account deletion") {
          await page.getByRole("button", { name: "Xóa vĩnh viễn tài khoản", exact: true }).click();
          await page.getByLabel("M\u1eadt kh\u1ea9u hi\u1ec7n t\u1ea1i").fill("fixture-password");
          await page.getByRole("dialog").getByRole("textbox", { name: "Nhập XÓA để xác nhận", exact: true }).fill("XÓA");
          await page.getByRole("dialog").getByRole("button", { name: "Yêu cầu xóa sau 7 ngày", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "Tài khoản sẽ bị xóa vĩnh viễn" }).waitFor();
          assert.equal(state.deletionPending, true);
          assert.notEqual(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), null);
          results.push({ scenario: "pending deletion keeps own snapshot during grace period", passed: true });
          assert.deepEqual(errors, []);
          continue;
        } else {
          await page.getByRole("button", { name: "Phi\u00ean \u0111\u0103ng nh\u1eadp", exact: true }).click();
          await page.getByRole("button", { name: "Thu h\u1ed3i", exact: true }).click();
          await page.getByRole("dialog").getByRole("button", { name: "Thu h\u1ed3i", exact: true }).click();
        }
      } else if (scenario === "profile logout") {
        await page.goto(site + "/app/ho-so");
        await page.locator(".account-danger").click();
      } else {
        if (scenario === "failed server logout") state.logoutStatus = 503;
        await page.getByTestId("app-account-menu").click();
        await page.getByTestId("app-logout").click();
      }
      await clean(page, scenario);
      assert.deepEqual(errors, [], scenario);
      console.log("PASS", scenario);
    } finally { await context.close(); }
  }
  // A stale identity hint must never expose the previous account's snapshot on restore.
  const { context, page, state } = await fixture(browser);
  try {
    await snapshotReady(page);
    state.id = other;
    await page.reload();
    await page.waitForFunction(key => sessionStorage.getItem(key) !== null, prefix + other);
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), null);
    results.push({ scenario: "restored account switch", passed: true });
  } finally { await context.close(); }
}
// The public tab has no AppSessionGuard; only the root reconciler can purge it.
async function publicTabPrivacy(browser) {
  for (const [route, operation] of [["/privacy", "logout"], ["/privacy", "switch"], ["/privacy", "pending deletion then logout"], ["/", "logout"], ["/dat-lai-mat-khau", "logout"]]) {
    const { context, page, state, errors } = await fixture(browser, 1280);
    try {
      await snapshotReady(page);
      await page.goto(site + route);
      await page.waitForLoadState("networkidle");
      assert.equal(new URL(page.url()).pathname, route);
      const second = await context.newPage();
      await second.goto(site + "/app");
      await second.getByTestId("app-account-menu").waitFor();
      assert.notEqual(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), null, "snapshot survives opening the same account in another tab");
      if (operation === "switch") {
        state.id = other;
        await second.evaluate(other => localStorage.setItem("flutter.user_id", JSON.stringify(other)), other);
      } else if (operation === "pending deletion then logout") {
        await second.goto(site + "/app/ho-so?muc=quyen-rieng-tu");
        await second.getByRole("button", { name: "Xóa vĩnh viễn tài khoản", exact: true }).click();
        await second.getByLabel("M\u1eadt kh\u1ea9u hi\u1ec7n t\u1ea1i").fill("fixture-password");
        await second.getByRole("dialog").getByRole("textbox", { name: "Nhập XÓA để xác nhận", exact: true }).fill("XÓA");
        await second.getByRole("dialog").getByRole("button", { name: "Yêu cầu xóa sau 7 ngày", exact: true }).click();
        await second.getByRole("status").filter({ hasText: "Tài khoản sẽ bị xóa vĩnh viễn" }).waitFor();
        assert.notEqual(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), null);
        await second.getByTestId("app-account-menu").click();
        await second.getByTestId("app-logout").click();
        await second.waitForURL(url => ["/", "/dang-nhap"].includes(url.pathname));
      } else {
        await second.getByTestId("app-account-menu").click();
        await second.getByTestId("app-logout").click();
        await second.waitForURL(site + "/");
      }
      await page.waitForFunction(prefix => !Object.keys(sessionStorage).some(key => key.startsWith(prefix)), prefix);
      assert.equal(await page.evaluate(() => sessionStorage.getItem("unrelated")), "keep");
      assert.equal(new URL(page.url()).pathname, route, "public tab stays on its page");
      assert.deepEqual(errors, []);
      results.push({ scenario: `public ${route} other-tab ${operation}`, passed: true });
      console.log("PASS", `public ${route} other-tab ${operation}`);
    } finally { await context.close(); }
  }
}
// V65-WEB-01: the switch events arrive before the public root effect can subscribe.
async function prehydrationSwitch(browser) {
  const { context, page, state, errors } = await fixture(browser, 1280);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await snapshotReady(page);
    await page.reload();
    await page.waitForLoadState("networkidle");
    assert.notEqual(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), null, "protected refresh keeps own snapshot");
    const snapshot = await page.evaluate(key => sessionStorage.getItem(key), prefix + uid);
    await page.goto(site + "/");
    await page.waitForLoadState("networkidle");
    await page.reload();
    await page.waitForLoadState("networkidle");
    assert.equal(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), snapshot, "public refresh keeps own snapshot");
    const second = await context.newPage();
    await second.goto(site + "/app");
    await second.getByTestId("app-account-menu").waitFor();
    await page.addInitScript(() => {
      window.v66StorageEvents = 0;
      window.addEventListener("storage", () => { window.v66StorageEvents++; });
    });
    let held = 0;
    let markHeld;
    const scriptHeld = new Promise(resolve => { markHeld = resolve; });
    await page.route("**/_next/static/chunks/*.js", async route => { held++; markHeld(); await gate; await route.continue(); });
    const scriptRequested = page.waitForRequest("**/_next/static/chunks/*.js");
    // Observe the document and held scripts independently: Chromium may defer
    // the navigation acknowledgement while its preload requests are intercepted.
    const navigation = page.goto(site + "/", { waitUntil: "commit" });
    await page.waitForFunction(() => window.v66StorageEvents === 0);
    await scriptRequested;
    await scriptHeld;
    assert.ok(held > 0, "client scripts are held before hydration");
    state.id = other;
    await second.evaluate(other => {
      localStorage.removeItem("flutter.user_role");
      localStorage.removeItem("flutter.user_id");
      localStorage.removeItem("signvoice.member");
      localStorage.setItem("flutter.user_id", JSON.stringify(other));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
    }, other);
    await page.waitForFunction(() => window.v66StorageEvents === 5);
    assert.notEqual(await page.evaluate(key => sessionStorage.getItem(key), prefix + uid), null, "old snapshot exists before hydration");
    release();
    await navigation;
    await page.waitForLoadState("networkidle");
    await page.waitForFunction(prefix => !Object.keys(sessionStorage).some(key => key.startsWith(prefix)), prefix);
    await page.evaluate(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.deepEqual(await page.evaluate(prefix => Object.keys(sessionStorage).filter(key => key.startsWith(prefix)), prefix), []);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("unrelated")), "keep");
    assert.deepEqual(errors, []);
    results.push({ scenario: "pre-hydration account switch", heldScripts: held, storageEventsBeforeHydration: 5, passed: true });
    console.log("PASS pre-hydration account switch", { heldScripts: held, storageEventsBeforeHydration: 5 });
  } finally { release(); await context.close(); }
}
async function layout(browser) {
  for (const width of [320, 360, 390, 768]) for (const theme of ["light", "dark"]) {
    const { context, page, errors } = await fixture(browser, width, theme);
    try {
      await page.goto(site + "/app/tu-dien/tien-do");
      const buttons = page.locator(".home-chart-columns button");
      await buttons.last().waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      const metrics = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
        cls: window.v61CLS, theme: document.documentElement.dataset.theme }));
      results.push({ width, theme, ...metrics });
      if (images) { fs.mkdirSync(images, { recursive: true }); await page.screenshot({ path: path.join(images, `V61-progress-${width}-${theme}.png`), fullPage: true }); }
      console.log("LAYOUT", JSON.stringify(metrics));
      assert.equal(metrics.scrollWidth, width, `${width}/${theme}: document overflow`);
      assert.ok(metrics.cls <= 0.01, `${width}/${theme}: CLS ${metrics.cls}`);
      assert.equal(metrics.theme, theme);
      for (let i = 0; i < 7; i++) {
        assert.match(await buttons.nth(i).innerText(), /h\u1ecdc.*t\u1eeb.*\u00f4n.*t\u1eeb/s);
        await buttons.nth(i).focus();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "Focus/scroll must stay contained");
      }
      // Keep seven-day and thirty-day charts contained at both scroll ends.
      await page.getByLabel("Kho\u1ea3ng th\u1eddi gian").selectOption("30");
      await page.waitForFunction(() => document.querySelectorAll(".home-chart-columns button").length === 30);
      for (const edge of [0, 10000]) {
        await page.locator(".home-chart-columns").evaluate((el, x) => { el.scrollLeft = x; }, edge);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME });
  try {
    if (!process.argv.includes("--layout-only")) {
      await prehydrationSwitch(browser);
      await publicTabPrivacy(browser);
      await privacy(browser);
    }
    await layout(browser);
    console.log("PASS V61 privacy and progress regressions", JSON.stringify(results));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
