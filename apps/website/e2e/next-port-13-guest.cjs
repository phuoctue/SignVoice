// NEXT-PORT-13: guest area. Runs against a Next.js listener with intercepted API fixtures; nothing reaches a real API.
const assert = require("node:assert/strict");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:45213";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const shotDir = process.env.NEXT_PORT_13_SCREENSHOTS;
const guestId = "51a110ca1d1c700000000013";
const nextGuestId = "51a110ca1d1c700000000014";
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
  async "guest login enters Next and the clock uses server time only"(browser) {
    const { page, last, done, hints } = await open(browser, { hint: null, api: {
      "/auth/guest": (route, state) => { state.me = person(guestId, true); return ok({ user: state.me, tokens: {} }, 201)(route); },
    } });
    // A client clock three years off must not change the countdown.
    await page.addInitScript(() => { const now = Date.now; Date.now = () => now() - 3 * 365 * 86400e3; });
    await page.goto(`${site}/dang-nhap`);
    await page.getByTestId("auth-guest").click();
    await page.getByTestId("auth-confirm-guest").click();
    await page.waitForURL(`${site}/app`);
    await page.getByTestId("guest-banner").getByText(/còn 8:(1|2)\d/).first().waitFor();
    assert.equal(last("/auth/guest").bearer, undefined);
    assert.deepEqual(await hints(), [JSON.stringify(guestId), '"USER"']);
    assert.equal(await page.getByTestId("app-notifications").count(), 0);
    assert.equal(await page.getByTestId("app-display-name").textContent(), "bạn");
    await done();
  },

  async "a delayed status response cannot extend an expired guest trial"(browser) {
    let replyToFirstStatus;
    const inFlight = new Promise((resolve) => { replyToFirstStatus = resolve; });
    let acceptResponse;
    const canRespond = new Promise((resolve) => { acceptResponse = resolve; });
    let statusCalls = 0;
    const { page, done } = await open(browser, { api: {
      "/guest-trial/status": async (route) => {
        if (++statusCalls > 1) return ok(status("retained"))(route);
        replyToFirstStatus();
        await canRespond;
        return ok(status("active", 4000))(route);
      },
    } });
    await page.clock.install();
    await page.goto(`${site}/app/giao-tiep`);
    await inFlight;
    await page.clock.fastForward(5000);
    acceptResponse();
    await page.getByRole("heading", { name: "Tiếp tục cùng SignVoice" }).or(page.getByTestId("communicate-page")).waitFor();
    assert.equal(await page.getByTestId("communicate-page").count(), 0);
    assert.equal(await page.getByTestId("guest-banner").count(), 0);
    await done();
  },

  async "guest conversion placeholders meet AA in both themes"(browser) {
    const { page, done } = await open(browser);
    await page.goto(`${site}/app/ho-so/chuyen-tai-khoan`);
    const field = page.locator(".guest-field input[name=email]:enabled");
    await field.waitFor();
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      const ratio = await field.evaluate((element) => {
        const canvas = document.createElement("canvas").getContext("2d");
        function rgba(color) {
          canvas.clearRect(0, 0, 1, 1);
          canvas.fillStyle = color;
          canvas.fillRect(0, 0, 1, 1);
          return Array.from(canvas.getImageData(0, 0, 1, 1).data);
        }
        function luminance(channels) {
          const linear = channels.map((channel) => channel / 255)
            .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
          return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
        }
        const background = rgba(getComputedStyle(element).backgroundColor).slice(0, 3);
        const placeholder = getComputedStyle(element, "::placeholder");
        const color = rgba(placeholder.color);
        const opacity = color[3] / 255 * Number(placeholder.opacity);
        const front = luminance(background.map((channel, index) => channel * (1 - opacity) + color[index] * opacity));
        const back = luminance(background);
        return (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
      });
      assert.ok(ratio >= 4.5, `${colorScheme} guest placeholder contrast ${ratio.toFixed(2)}:1`);
    }
    await done();
  },

  async "an ending trial unmounts the tool, keeps the draft and blocks further use"(browser) {
    let ended = false;
    const { page, count, done } = await open(browser, { trial: () => ended ? status("retained") : status("active", 6000) });
    await page.goto(`${site}/app/giao-tiep/giong-noi-thanh-ky-hieu`);
    await page.getByTestId("communicate-textarea").waitFor();
    await page.getByTestId("communicate-textarea").fill("Xin chào bạn");
    ended = true;
    await page.getByTestId("guest-lock").waitFor({ timeout: 15000 });
    assert.equal(await page.getByTestId("communicate-textarea").count(), 0);
    await page.getByTestId("guest-draft").getByText("Xin chào bạn").waitFor();
    await page.getByTestId("guest-replace").waitFor();
    assert.ok(count("/guest-trial/status") >= 2, "the server confirms the end");
    await page.getByRole("link", { name: "Xem từ điển công khai" }).click();
    await page.waitForURL(`${site}/app/tu-dien/kham-pha`);
    assert.equal(await page.getByTestId("guest-lock").count(), 0);
    await done();
  },

  async "a server denial locks the screen before the local clock ends"(browser) {
    let denied = false;
    const { page, done } = await open(browser, { trial: () => denied ? status("retained") : status("active"), api: {
      "/sign-sequence": (route) => { denied = true; return fail(403, "GUEST_TRIAL_EXPIRED")(route); },
    } });
    await page.goto(`${site}/app/giao-tiep/giong-noi-thanh-ky-hieu`);
    await page.getByTestId("communicate-textarea").fill("Xin chào");
    await page.getByTestId("communicate-submit").click();
    await page.getByTestId("guest-lock").waitFor();
    await done();
  },

  async "account, admin and password screens never mount or call their APIs"(browser) {
    const { page, state, done } = await open(browser);
    for (const path of ["hoi-thoai", "quan-tri", "quan-tri/tai-khoan", "ho-so/mat-khau", "ho-so/chinh-sua", "ho-so/quyen-rieng-tu", "thong-bao", "tu-dien/yeu-thich", "tu-dien/bo-suu-tap"]) {
      state.seen.length = 0;
      await page.goto(`${site}/app/${path}`);
      await page.locator('[data-testid="guest-lock"][data-access="account"]').waitFor();
      await page.waitForTimeout(300);
      assert.deepEqual([...new Set(state.seen.map((entry) => entry.path))].sort(), ["/auth/me", "/auth/refresh", "/guest-trial/status"], path);
    }
    await done();
  },

  async "an unreachable status keeps trial screens closed"(browser) {
    let down = true;
    const { page, done } = await open(browser, { api: { "/guest-trial/status": (route) => down ? fail(503, "TRIAL_UNAVAILABLE")(route) : ok(status("active"))(route) } });
    await page.goto(`${site}/app/giao-tiep`);
    await page.getByTestId("guest-retry").waitFor();
    assert.equal(await page.getByTestId("communicate-page").count(), 0);
    assert.equal(await page.getByTestId("guest-discard").count(), 0);
    down = false;
    await page.getByTestId("guest-retry").click();
    await page.getByTestId("communicate-page").waitFor();
    await done();
  },

  async "discard needs consent, confirms its owner and leaves no history"(browser) {
    const run = await open(browser, { api: {
      "/guest-data/discard": (route, current) => { current.me = null; return ok({ discarded: true })(route); },
    } });
    const { page, last, count, hints, done, state } = run;
    await page.goto(`${site}/app`);
    await page.getByTestId("app-home").waitFor();
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-discard").click();
    await page.getByRole("button", { name: "Hủy" }).click();
    assert.equal(count("/guest-data/discard"), 0);
    assert.equal(count("/users/profile"), 0, "the guest profile needs no profile read");
    await page.getByTestId("guest-discard").click();
    state.seen.length = 0;
    await page.getByTestId("guest-confirm").click();
    await arrived(page, "/dang-nhap?reason=guest-discarded");
    await page.getByText("Đã xóa dữ liệu khách theo xác nhận của máy chủ.").waitFor();
    assert.deepEqual(state.seen.slice(0, 2).map((entry) => entry.path), ["/auth/me", "/guest-data/discard"]);
    assert.deepEqual(last("/guest-data/discard").body, { expectedDataVersion: 3, confirmDiscard: true });
    assert.deepEqual(await hints(), [null, null]);
    await noProtectedHistory(run);
    await done();
  },

  async "an unanswered or rejected discard is never reported as deleted"(browser) {
    for (const [reply, text, blocked] of [
      [fail(409, "GUEST_DATA_CHANGED"), "Chưa xóa dữ liệu.", false], [fail(500, "X"), "Chưa xác nhận được việc xóa dữ liệu.", true],
      [(route) => route.abort(), "Chưa xác nhận được việc xóa dữ liệu.", true],
    ]) {
      const { page, hints, done } = await open(browser, { api: { "/guest-data/discard": reply } });
      await page.goto(`${site}/app/ho-so`);
      await page.getByTestId("guest-discard").click();
      await page.getByTestId("guest-confirm").click();
      await page.getByText(text).waitFor();
      assert.equal(await page.getByTestId("guest-discard").count(), blocked ? 0 : 1);
      assert.equal((await hints())[0], JSON.stringify(guestId));
      if (blocked) {
        await page.getByTestId("guest-reconcile").click();
        await page.getByTestId("guest-discard").waitFor();
      }
      await done();
    }
    const { page, done } = await open(browser, { api: { "/guest-data/discard": (route, state) => { state.me = null; return fail(401, "AUTH_SESSION_INVALID")(route); } } });
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-discard").click();
    await page.getByTestId("guest-confirm").click();
    await page.getByText("Mất phiên không chứng minh dữ liệu đã được xóa.").waitFor();
    assert.ok(page.url().includes("reason=guest-discard-unknown"));
    await done();
  },

  async "a session that now belongs to someone else is never discarded"(browser) {
    const { page, count, done, state } = await open(browser);
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-discard").click();
    state.me = person(nextGuestId, true);
    await page.getByTestId("guest-confirm").click();
    await arrived(page, "/");
    assert.equal(count("/guest-data/discard"), 0);
    await done();
  },

  async "a new trial swaps identity once and records conflicts"(browser) {
    const { page, last, count, hints, done } = await open(browser, { trial: () => status("retained"), api: {
      "/auth/guest": (route, state) => { state.me = person(nextGuestId, true); return ok({ user: state.me, tokens: {} }, 201)(route); },
    } });
    await page.goto(`${site}/app/giao-tiep`);
    await page.getByTestId("guest-replace").click();
    await page.getByRole("heading", { name: "Bỏ dữ liệu và bắt đầu lượt mới?" }).waitFor();
    await page.getByTestId("guest-confirm").click();
    await page.waitForURL(`${site}/app`);
    const { body, bearer } = last("/auth/guest");
    assert.equal(count("/auth/guest"), 1);
    assert.equal(bearer, "Bearer fixture-bearer");
    assert.deepEqual(Object.keys(body).sort(), ["confirmDiscard", "deviceKey", "expectedDataVersion", "expectedLastGrantAt", "requestKey"]);
    assert.equal(body.expectedLastGrantAt, status("retained").startedAt);
    assert.equal(body.expectedDataVersion, 3);
    await page.getByTestId("app-shell").waitFor();
    assert.deepEqual(await hints(), [JSON.stringify(nextGuestId), '"USER"']);
    assert.equal(await page.evaluate(() => localStorage.getItem("flutter.signvoice_guest_grant_pending")), null);
    await done();

    const conflict = await open(browser, { trial: () => status("retained"), api: {
      "/auth/guest": fail(409, "GUEST_TRIAL_COOLDOWN", { nextTrialAvailableAt: "2031-05-07T03:00:00.000Z" }),
    } });
    await conflict.page.goto(`${site}/app/ho-so`);
    await conflict.page.getByTestId("guest-replace").click();
    await conflict.page.getByTestId("guest-confirm").click();
    await conflict.page.getByText("Thử lại lúc 10:00 07/05/2031").waitFor();
    assert.equal(await conflict.page.evaluate(() => localStorage.getItem("flutter.signvoice_guest_grant_pending")), null);
    assert.equal((await conflict.hints())[0], JSON.stringify(guestId));
    await conflict.done();

    // A lost answer keeps one request key for the retry and needs separate consent after logout.
    const lost = await open(browser, { trial: () => status("retained"), api: { "/auth/guest": (route) => route.abort() } });
    await lost.page.goto(`${site}/app/ho-so`);
    for (let attempt = 0; attempt < 2; attempt++) {
      await lost.page.getByTestId("guest-replace").click();
      await lost.page.getByTestId("guest-confirm").click();
      await lost.page.getByText("Chưa xác nhận được lượt mới.").waitFor();
      await lost.page.getByTestId("guest-reconcile").click();
      await lost.page.getByTestId("guest-replace").waitFor();
    }
    const keys = lost.state.seen.filter((entry) => entry.path === "/auth/guest").map((entry) => entry.body.requestKey);
    assert.equal(keys.length, 2);
    assert.equal(keys[0], keys[1]);
    await lost.page.getByTestId("guest-logout").click();
    await lost.page.getByTestId("guest-confirm").click();
    await arrived(lost.page, "/");
    await lost.page.goto(`${site}/dang-nhap`);
    await lost.page.getByTestId("auth-guest").click();
    await lost.page.getByTestId("auth-confirm-guest").click();
    await lost.page.getByRole("button", { name: /Bắt đầu yêu cầu riêng mới/ }).waitFor();
    assert.equal(lost.count("/auth/guest"), 2, "the old replacement is not resent without its session");
    await lost.done();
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
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-register-fresh").waitFor();
    assert.equal(await page.getByTestId("guest-convert").count(), 0);
    await page.getByTestId("guest-register-fresh").click();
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

  async "existing-account login warns, survives failure and replaces the guest"(browser) {
    let accept = false;
    const { page, hints, count, done } = await open(browser, { api: {
      "/auth/login": (route, state) => {
        if (!accept) return fail(401, "AUTH_INVALID_CREDENTIALS")(route);
        state.me = person(accountId, false);
        return ok({ user: state.me, tokens: {} })(route);
      },
    } });
    // Without the guest's own request, the login page still returns a signed-in guest to the app.
    await page.goto(`${site}/dang-nhap?reason=guest-converted`);
    await page.waitForURL(`${site}/app`);
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-login").click();
    await page.getByTestId("auth-guest-notice").waitFor();
    assert.equal(await page.getByTestId("auth-guest").isDisabled(), true);
    await page.getByLabel("Email", { exact: true }).fill("account@example.invalid");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture123");
    await page.getByTestId("auth-submit").click();
    await page.getByTestId("auth-error").waitFor();
    assert.equal((await hints())[0], JSON.stringify(guestId), "a failed login keeps the guest");
    // A cancelled provider login keeps the warning and never opens a second grant over this guest.
    await page.evaluate(() => sessionStorage.setItem("signvoice.next-oauth-return", ""));
    await page.goto(`${site}/dang-nhap?oauth=OAUTH_CANCELLED`);
    await page.getByText("Bạn đã hủy đăng nhập.").waitFor();
    await page.getByTestId("auth-guest-notice").waitFor();
    assert.equal(await page.getByTestId("auth-guest").isDisabled(), true);
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-login").click();
    await page.getByLabel("Email", { exact: true }).fill("account@example.invalid");
    await page.getByLabel("Mật khẩu", { exact: true }).fill("Fixture123");
    accept = true;
    await page.getByTestId("auth-submit").click();
    await page.waitForURL(`${site}/app/ho-so`);
    await page.getByText("Minh Anh").first().waitFor();
    assert.equal((await hints())[0], JSON.stringify(accountId));
    assert.equal(await page.getByTestId("guest-panel").count(), 0);
    assert.equal(count("/guest-data/discard"), 0);
    // The permission was for that guest only.
    await page.goto(`${site}/dang-nhap`);
    await page.waitForURL(`${site}/app`);
    await page.goto(`${site}/app/ho-so/chuyen-tai-khoan`);
    await page.waitForURL(`${site}/app/ho-so`);
    await done();
  },

  async "leaving guest mode warns, signs out and clears Back"(browser) {
    const run = await open(browser);
    const { page, count, hints, done } = run;
    await page.goto(`${site}/app`);
    await page.getByTestId("app-home").waitFor();
    await page.getByTestId("app-account-menu").click();
    await page.getByTestId("app-logout").click();
    await page.getByRole("heading", { name: "Thoát chế độ khách?" }).waitFor();
    await page.getByRole("button", { name: "Ở lại" }).click();
    assert.equal(count("/auth/logout"), 0);
    await page.getByTestId("app-account-menu").click();
    await page.getByTestId("app-logout").click();
    await page.getByTestId("guest-confirm").click();
    await arrived(page, "/");
    assert.equal(count("/auth/logout"), 1);
    assert.deepEqual(await hints(), [null, null]);
    await noProtectedHistory(run);
    await done();
  },

  async "another tab's login closes the guest"(browser) {
    const { page, context, done } = await open(browser);
    await page.goto(`${site}/app/ho-so`);
    await page.getByTestId("guest-panel").waitFor();
    const other = await context.newPage();
    await other.goto(`${site}/robots.txt`);
    await other.evaluate((id) => localStorage.setItem("flutter.user_id", JSON.stringify(id)), accountId);
    await arrived(page, "/");
    assert.equal(await page.getByTestId("guest-panel").count(), 0);
    await done();
  },

  async "an ending trial stops the guest's camera and stream"(browser) {
    let ended = false;
    const run = await open(browser, { trial: () => ended ? status("retained") : status("active", 25_000), api: {
      "/guest-trial/ai-ticket": ok({ ticket: "fixture.fake.signature" }),
    } });
    const { page, context, count, last, done } = run;
    const socket = { opened: 0, closed: 0, search: "" };
    await context.routeWebSocket("**/sign-ai/v1/stream*", (stream) => {
      socket.opened++;
      socket.search = new URL(stream.url()).search;
      stream.onClose(() => { socket.closed++; });
      stream.onMessage((message) => {
        if (typeof message === "string") stream.send(JSON.stringify({ type: "ready", stream_protocol: 2 }));
      });
    });
    await page.addInitScript(() => {
      const native = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.guestTracks = [];
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const stream = await native(constraints);
        window.guestTracks.push(...stream.getTracks());
        return stream;
      };
    });
    await page.goto(`${site}/app/giao-tiep/ky-hieu-thanh-giong-noi`);
    await page.getByRole("button", { name: "Cho phép camera", exact: true }).click();
    await page.waitForFunction(() => window.guestTracks.some((track) => track.readyState === "live"));
    for (let attempt = 0; socket.opened === 0 && attempt < 40; attempt++) await page.waitForTimeout(250);
    assert.equal(socket.opened, 1);
    assert.equal(socket.search, "", "the ticket never travels in the URL");
    assert.equal(last("/guest-trial/ai-ticket").bearer, "Bearer fixture-bearer");
    ended = true;
    await page.getByTestId("guest-lock").waitFor({ timeout: 40_000 });
    assert.equal(await page.evaluate(() => window.guestTracks.every((track) => track.readyState === "ended")), true, "camera tracks stop with the trial");
    for (let attempt = 0; socket.closed === 0 && attempt < 20; attempt++) await page.waitForTimeout(250);
    assert.equal(socket.closed, socket.opened, "the stream closes with the trial");
    const tickets = count("/guest-trial/ai-ticket");
    await page.waitForTimeout(3000);
    assert.equal(count("/guest-trial/ai-ticket"), tickets, "a locked guest requests no further ticket");
    await done();
  },

  async "a permanent account sees no guest interface"(browser) {
    const { page, count, done } = await open(browser, { hint: accountId });
    await page.goto(`${site}/app`);
    await page.getByTestId("app-home").waitFor();
    await page.getByTestId("app-notifications").waitFor();
    assert.equal(await page.locator('[data-testid^="guest-"]').count(), 0);
    assert.equal(count("/guest-trial/status"), 0);
    await done();
  },
};

async function screenshots(browser) {
  for (const colorScheme of ["light", "dark"]) {
    for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 1100 }]]) {
      for (const [kind, shots] of [
        ["active", [["/app", "home"], ["/app/giao-tiep", "giao-tiep"], ["/app/ho-so", "ho-so"], ["/app/hoi-thoai", "can-tai-khoan"], ["/app/ho-so/chuyen-tai-khoan", "chuyen-tai-khoan"]]],
        ["retained", [["/app/giao-tiep", "khoa"], ["/app/ho-so", "ho-so-het-luot"]]], ["expired", [["/app/ho-so", "ho-so-het-han"]]],
      ]) {
        const { page, context } = await open(browser, { viewport, colorScheme, trial: () => status(kind) });
        const shot = (label) => page.screenshot({ path: `${shotDir}/NEXT-PORT-13-${label}-${name}-${colorScheme}-next.png` });
        for (const [path, label] of shots) {
          await page.goto(site + path);
          await page.locator('[data-testid="guest-panel"], [data-testid="guest-banner"], [data-testid="guest-convert-page"]').first().waitFor();
          await page.waitForTimeout(1200);
          await shot(label);
          if (label !== "ho-so") continue;
          for (const [button, dialog] of [["guest-discard", "hop-bo"], ["guest-logout", "hop-thoat"]]) {
            await page.getByTestId(button).click();
            await page.waitForTimeout(300);
            await shot(dialog);
            await page.keyboard.press("Escape");
          }
          await page.getByTestId("guest-login").click();
          await page.getByTestId("auth-guest-notice").waitFor();
          await page.waitForTimeout(800);
          await shot("dang-nhap");
        }
        await context.close();
      }
    }
  }
}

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
    if (shotDir) await screenshots(browser);
  } finally {
    await browser.close();
  }
  process.exitCode = failed ? 1 : 0;
})();
