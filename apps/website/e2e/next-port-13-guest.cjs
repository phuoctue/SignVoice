// NEXT-PORT-13: guest area. Runs against a Next.js listener with intercepted API fixtures; nothing reaches a real API.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:45213";
const shotDir = process.env.NOG1_SCREENSHOTS;
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const guestId = "51a110ca1d1c700000000013";
const accountId = "51a110ca1d1c700000000015";
const iso = (time) => new Date(time).toISOString();
const HOUR = 3600e3;

function status(kind, remainingMs = 501_000) {
  // Deliberately far from the browser's clock: the page may only use differences between server times.
  const now = Date.parse("2031-05-06T03:00:00.000Z");
  const started = kind === "active" ? now + remainingMs - 600e3 : kind === "retained" ? now - 30 * HOUR : now - 8 * 24 * HOUR;
  return {
    state: kind === "active" ? "active" : "expired", serverNow: iso(now), startedAt: iso(started), expiresAt: iso(started + 600e3), durationSeconds: 600,
    nextTrialAvailableAt: iso(started + 24 * HOUR), dataRetainedUntil: iso(started + 7 * 24 * HOUR), dataVersion: 3,
    dataState: kind === "active" ? "trial_active" : kind,
    allowedActions: ["status", "auth_me", "refresh", "logout", ...(kind === "expired" ? [] : ["convert"]), "discard", ...(kind === "active" ? [] : ["new_trial"])],
  };
}

const ok = (data, code = 200) => (route) => route.fulfill({ status: code, json: { success: true, data } });
const fail = (code, error, data) => (route) => route.fulfill({ status: code, json: { success: false, error: { code: error }, data } });
const person = (id, isGuest) => ({ id, _id: id, displayName: isGuest ? "Guest_fixture" : "Minh Anh", role: "USER", isGuest, accountType: isGuest ? "GUEST" : "LOCAL", status: "ACTIVE" });

async function open(browser, { trial = () => status("active"), api = {}, hint = guestId, viewport = { width: 1440, height: 1000 }, colorScheme = "light" } = {}) {
  const context = await browser.newContext({ viewport, colorScheme, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", reducedMotion: "reduce" });
  const state = { me: hint && person(hint, hint !== accountId), seen: [], errors: [] };
  await context.addInitScript((id) => {
    if (location.protocol === "about:") return;
    if (id && !sessionStorage.getItem("e2e-started")) {
      localStorage.setItem("flutter.user_id", JSON.stringify(id));
      localStorage.setItem("flutter.user_role", '"USER"');
    }
    sessionStorage.setItem("e2e-started", "1");
  }, hint);
  await context.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(7);
    state.seen.push({ path, url: request.url(), method: request.method(), body: request.postDataJSON(), bearer: request.headers().authorization });
    if (api[path]) return api[path](route, state);
    if (path === "/auth/refresh") return state.me ? ok({ accessToken: "fixture-bearer" })(route) : fail(401, "AUTH_SESSION_INVALID")(route);
    if (path === "/auth/me") return ok(state.me)(route);
    if (path === "/users/profile") return ok(state.me)(route);
    if (path === "/guest-trial/status") return ok(trial())(route);
    if (path === "/auth/oauth/providers") return ok({ google: true, facebook: false })(route);
    if (path === "/auth/logout") { state.me = null; return ok({})(route); }
    return ok({ items: [], unread: 0, page: 1, pages: 1, total: 0 })(route);
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => state.errors.push(error.message));
  const count = (path) => state.seen.filter((entry) => entry.path === path).length;
  const last = (path) => state.seen.filter((entry) => entry.path === path).at(-1);
  const hints = () => page.evaluate(() => [localStorage.getItem("flutter.user_id"), localStorage.getItem("flutter.user_role")]);
  async function clean() {
    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
    assert.ok(!stored.includes("fixture-bearer"), "access token must stay in memory");
  }
  async function done() {
    if (page.url().startsWith(site)) await clean();
    assert.ok(state.seen.every((entry) => !entry.url.includes("deviceKey")), "the install identifier stays out of URLs");
    assert.deepEqual(state.errors, []);
    await context.close();
  }
  return { page, context, state, count, last, hints, clean, done };
}

// A signed-out page is reached through replace, push, Back and reload; wait for the last of them.
async function arrived(page, path) {
  await page.waitForURL(site + path);
  await page.waitForTimeout(2500);
  assert.equal(page.url(), site + path);
}

async function noProtectedHistory({ page, clean }) {
  await clean();
  for (let step = 0; step < 3; step++) {
    await page.goBack({ waitUntil: "commit" }).catch(() => {});
    await page.waitForTimeout(400);
    assert.equal(await page.getByTestId("app-shell").count(), 0, "Back must not restore a protected screen");
  }
}

const tests = {
  async "normal login still opens the member home and profile"(browser) {
    const run = await open(browser, { hint: null, api: {
      "/auth/login": (route, state) => { state.me = person(accountId, false); return ok({ user: state.me, tokens: {} })(route); },
    } });
    await run.page.goto(site + "/dang-nhap");
    await run.page.getByLabel("Email", { exact: true }).fill("member@example.invalid");
    await run.page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture123");
    await run.page.getByTestId("auth-submit").click();
    await run.page.getByTestId("app-home").waitFor();
    await run.page.goto(site + "/app/ho-so");
    await run.page.getByRole("heading", { level: 2, name: "Cá nhân & Cài đặt", exact: true }).waitFor();
    assert.equal(await run.page.getByTestId("legacy-guest-notice").count(), 0);
    assert.equal(run.count("/guest-trial/status"), 0);
    assert.equal(run.count("/auth/guest"), 0);
    await run.done();
  },
  async "legacy notice fits mobile and desktop with large text and keyboard access"(browser) {
    for (const width of [390, 1440]) {
      const run = await open(browser, { viewport: { width, height: 1000 } });
      await run.page.goto(site + "/app");
      await run.page.getByTestId("legacy-guest-notice").waitFor();
      await run.page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      const register = run.page.getByTestId("guest-register");
      await register.focus();
      assert.equal(await register.evaluate((element) => element === document.activeElement), true);
      assert.ok((await register.boundingBox()).height >= 44);
      assert.equal(await run.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (shotDir) await run.page.screenshot({ path: `${shotDir}/legacy-guest-${width}.png`, fullPage: true });
      await run.page.keyboard.press("Enter");
      await run.page.getByTestId("guest-convert-page").waitFor();
      await run.done();
    }
  },
  async "signed-out auth and public pages never offer guest grants"(browser) {
    const run = await open(browser, { hint: null });
    for (const path of ["/dang-nhap", "/dang-ky", "/", "/tu-dien"]) {
      await run.page.goto(site + path);
      await run.page.locator("main").waitFor();
      assert.equal(await run.page.getByTestId("auth-guest").count(), 0);
      assert.equal(await run.page.locator("dialog").count(), 0);
      assert.doesNotMatch(await run.page.locator("body").innerText(), /dùng thử|phiên khách|10 phút/i);
    }
    assert.equal(run.count("/auth/guest"), 0);
    await run.done();
  },
  async "legacy guests see registration and logout without trial reads or protected children"(browser) {
    const run = await open(browser);
    for (const path of ["/app", "/app/giao-tiep", "/app/ho-so", "/app/tu-dien/dang-hoc"]) {
      await run.page.goto(site + path);
      await run.page.getByRole("heading", { name: "Chế độ khách đã ngừng hỗ trợ" }).waitFor();
      assert.equal(await run.page.getByTestId("guest-register").getAttribute("href"), "/app/ho-so/chuyen-tai-khoan");
      assert.equal(await run.page.getByTestId("app-home").count(), 0);
      assert.equal(await run.page.getByTestId("communicate-page").count(), 0);
      assert.equal(await run.page.locator('[role="timer"],dialog').count(), 0);
    }
    assert.equal(run.count("/guest-trial/status"), 0);
    assert.equal(run.count("/auth/guest"), 0);
    await run.page.getByTestId("guest-logout").click();
    await arrived(run.page, "/");
    assert.deepEqual(await run.hints(), [null, null]);
    await noProtectedHistory(run);
    await run.done();
  },
  async "legacy guests still browse the public dictionary"(browser) {
    const run = await open(browser);
    await run.page.goto(site + "/app/tu-dien/kham-pha");
    await run.page.getByTestId("app-shell").waitFor();
    assert.equal(await run.page.getByTestId("legacy-guest-notice").count(), 0);
    assert.equal(run.count("/guest-trial/status"), 0);
    assert.equal(run.count("/auth/guest"), 0);
    await run.done();
  },
  async "conversion sends only the strict body and signs the guest out"(browser) {
    let taken = true;
    const run = await open(browser, { api: {
      "/auth/convert-guest": (route, current) => {
        if (taken) return fail(409, "AUTH_EMAIL_ALREADY_EXISTS")(route);
        current.me = null;
        return ok({ user: person(guestId, false), loginRequired: true })(route);
      },
    } });
    const { page, last, count, hints, done, state } = run;
    await page.goto(`${site}/dang-ky`);
    await page.waitForURL(`${site}/app/ho-so/chuyen-tai-khoan`);
    await page.locator('[data-testid="guest-convert-page"][data-mode="convert"]').waitFor();
    const fill = async () => {
      await page.getByLabel("Họ và tên").fill("Minh Anh");
      await page.getByLabel("Email").fill("guest-fixture@example.invalid");
      await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture123");
      await page.getByLabel("Xác nhận mật khẩu", { exact: true }).fill("Fixture123");
    };
    await page.getByTestId("guest-convert-submit").click();
    await page.getByText("Vui lòng nhập email.").waitFor();
    assert.equal(count("/auth/convert-guest"), 0);
    await fill();
    await page.getByTestId("guest-convert-submit").click();
    await page.getByText("Email đã được dùng.").waitFor();
    assert.equal(await page.getByLabel("Mật khẩu", { exact: true }).inputValue(), "");
    assert.equal((await hints())[0], JSON.stringify(guestId));
    taken = false;
    await fill();
    await page.getByTestId("guest-convert-submit").click();
    await arrived(page, "/dang-nhap?reason=guest-converted");
    await page.getByText("Chuyển tài khoản thành công.").waitFor();
    const { body, bearer } = last("/auth/convert-guest");
    assert.deepEqual(body, { email: "guest-fixture@example.invalid", password: "Fixture123", displayName: "Minh Anh", requireLogin: true });
    assert.equal(bearer, "Bearer fixture-bearer");
    assert.ok(state.seen.every((entry) => !entry.url.includes("Fixture123") && !entry.url.includes("guest-fixture")));
    assert.deepEqual(await hints(), [null, null]);
    await noProtectedHistory(run);
    await done();
  },

  async "an unanswered conversion blocks a second attempt until checked"(browser) {
    const { page, count, done, state } = await open(browser, { api: { "/auth/convert-guest": (route, current) => { current.me = null; return route.abort(); } } });
    await page.goto(`${site}/app/ho-so/chuyen-tai-khoan`);
    await page.getByLabel("Họ và tên").fill("Minh Anh");
    await page.getByLabel("Email").fill("guest-fixture@example.invalid");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture123");
    await page.getByLabel("Xác nhận mật khẩu", { exact: true }).fill("Fixture123");
    await page.getByTestId("guest-convert-submit").click();
    await page.getByTestId("guest-convert-check").waitFor();
    assert.equal(await page.getByTestId("guest-convert-submit").isDisabled(), true);
    await page.route("**/api/v1/guest-trial/status", fail(401, "AUTH_SESSION_INVALID"));
    await page.getByTestId("guest-convert-check").click();
    await page.getByText("Nếu bạn đã tạo tài khoản, hãy đăng nhập bằng email này.").waitFor();
    assert.equal(count("/auth/convert-guest"), 1);
    assert.equal(state.seen.filter((entry) => entry.path === "/auth/register").length, 0);
    await done();
  },

  async "expired data offers only an unrelated account"(browser) {
    const { page, last, count, done } = await open(browser, { trial: () => status("expired"), api: {
      "/auth/register": (route, state) => { state.me = null; return ok({ user: person(accountId, false), loginRequired: true }, 201)(route); },
    } });
    await page.goto(`${site}/app/ho-so/chuyen-tai-khoan`);
    await page.locator('[data-mode="fresh"]').waitFor();
    await page.getByLabel("Họ và tên").fill("Minh Anh");
    await page.getByLabel("Email").fill("guest-fixture@example.invalid");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture123");
    await page.getByLabel("Xác nhận mật khẩu", { exact: true }).fill("Fixture123");
    await page.getByTestId("guest-convert-submit").click();
    await arrived(page, "/dang-nhap?reason=registered");
    assert.equal(last("/auth/register").bearer, undefined);
    assert.equal(count("/auth/convert-guest"), 0);
    await done();
  },

};

(async () => {
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.W3_CHROME, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  let failed = 0;
  try {
    for (const [name, run] of Object.entries(tests)) {
      if (process.argv[2] && !name.includes(process.argv[2])) continue;
      try {
        await run(browser);
        console.log(`PASS ${name}`);
      } catch (error) {
        failed++;
        console.error(`FAIL ${name}\n${error.stack}`);
      }
    }
  } finally {
    await browser.close();
  }
  process.exitCode = failed ? 1 : 0;
})();
