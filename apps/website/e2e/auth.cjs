const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN;
assert.match(site ?? "", /^http:\/\/127\.0\.0\.1:\d+$/, "Use the isolated standard local launcher");
assert.equal(process.env.WEB_AUTH_DISPOSABLE_DATABASE, "1", "This test creates one user and one guest in a disposable database");
let step;

const authResponse = (page, endpoint, action) => Promise.all([
  page.waitForResponse((response) => new URL(response.url()).pathname === `/api/v1/auth/${endpoint}`),
  action(),
]).then(([response]) => response);
const enableFlutterSemantics = (page) => page.locator("flt-semantics-placeholder").first()
  .evaluate((element) => element.click(), { timeout: 30000 });

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.W3_CHROME, ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const email = `web-auth-${randomUUID()}@example.invalid`;
    const password = `A1${randomUUID()}`;
    const name = "Web Auth Throwaway";

    step = "landing login link";
    await page.goto(site + "/");
    await page.locator('a.mast-login[href="/dang-nhap"]').click();
    await page.getByTestId("auth-form").waitFor();
    step = "switch to registration without reloading";
    await page.evaluate(() => { window.webAuthTestDocument = true; });
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByTestId("auth-switch").click();
    await page.waitForURL(site + "/dang-ky");
    assert.equal(await page.getByTestId("auth-shell").getAttribute("data-mode"), "register");
    assert.equal(await page.evaluate(() => window.webAuthTestDocument), true);
    assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), email);
    step = "switch back to login and leave with Back";
    await page.getByTestId("auth-switch").click();
    await page.waitForURL(site + "/dang-nhap");
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(site + "/", { waitUntil: "commit" });

    step = "forgot password and disabled providers";
    const forgotPage = await page.goto(site + "/quen-mat-khau");
    assert.match(forgotPage.headers()["cache-control"] ?? "", /no-store/);
    await page.getByLabel("Email", { exact: true }).fill(email);
    const forgot = await authResponse(page, "forgot-password", () => page.getByTestId("auth-submit").click());
    assert.equal(forgot.status(), 200);
    await page.getByText("Nếu email này có tài khoản, bạn sẽ nhận được liên kết đặt lại mật khẩu.").waitFor();
    await page.getByRole("link", { name: "Về trang đăng nhập" }).click();
    await page.getByText("Facebook hiện chưa sẵn sàng.").waitFor();
    assert.equal(await page.getByTestId("auth-facebook").isDisabled(), true);

    step = "registration requires explicit login";
    await page.goto(site + "/dang-ky");
    await page.getByLabel("Tên hiển thị").fill(name);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByLabel("Nhập lại mật khẩu").fill(password);
    const register = await authResponse(page, "register", () => page.getByTestId("auth-submit").click());
    assert.equal(register.status(), 201);
    console.log("Created 1 disposable account");
    await page.waitForURL(site + "/dang-nhap");
    await page.getByTestId("auth-notice").waitFor();
    assert.equal(await page.getByLabel("Mật khẩu", { exact: true }).inputValue(), "");
    assert.equal(await page.evaluate(() => localStorage.getItem("flutter.user_role")), null);

    step = "invalid email login";
    await page.goto(site + "/");
    const loginPage = await page.goto(site + "/dang-nhap?returnTo=%2Fprofile");
    assert.match(loginPage.headers()["cache-control"] ?? "", /no-store/);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password + "x");
    await page.getByTestId("auth-show-password").click();
    assert.equal(await page.getByLabel("Mật khẩu", { exact: true }).getAttribute("type"), "text");
    await page.getByTestId("auth-show-password").click();
    const failure = await authResponse(page, "login", () => page.getByTestId("auth-submit").click());
    assert.equal(failure.status(), 401);
    await page.getByText("Email hoặc mật khẩu không đúng.").waitFor();

    step = "successful email login and Flutter cookie refresh";
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    const refresh = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/auth/refresh" &&
      response.request().method() === "POST");
    const login = await authResponse(page, "login", () => page.getByTestId("auth-submit").click());
    assert.equal(login.status(), 200);
    assert.equal((await refresh).status(), 200);
    await page.waitForURL(site + "/legacy-web#/profile");
    await enableFlutterSemantics(page);
    await page.getByRole("img", { name: new RegExp(name) }).first().waitFor({ timeout: 30000 });
    assert.equal(await page.evaluate(() => {
      return typeof JSON.parse(localStorage.getItem("flutter.user_id")) === "string" &&
        JSON.parse(localStorage.getItem("flutter.user_role")) === "USER" &&
        !Object.keys(localStorage).some((key) => /(?:access|refresh)_token/.test(key));
    }), true);

    step = "Flutter logout and Back";
    const signedIn = await page.getByRole("button", { name: "Đăng xuất", exact: true }).first();
    await signedIn.click();
    await page.getByText("Đăng xuất?", { exact: true }).waitFor();
    await page.waitForTimeout(300);
    const logout = await authResponse(page, "logout", () => page.getByRole("button", { name: "Đăng xuất", exact: true }).last().click());
    assert.equal(logout.status(), 200);
    await page.waitForURL(site + "/legacy-web#/login");
    await page.waitForFunction(() => document.documentElement.style.display !== "none" && document.querySelector("flt-semantics-placeholder"));
    assert.equal(await page.evaluate(() => localStorage.getItem("flutter.user_role")), null);
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(site + "/", { waitUntil: "commit" });
    await page.locator("h1").first().waitFor();
    assert.doesNotMatch(await page.locator("body").ariaSnapshot(), /Web Auth Throwaway/);

    for (const [query, destination] of [["", "/app"], ["?returnTo=%2Fdashboard", "/app"],
      ["?returnTo=%2Fdictionary", "/legacy-web#/dictionary"], ["?returnTo=%2F%2Fexternal.invalid", "/app"]]) {
      step = `email login landing ${query || "default"}`;
      const loginContext = await browser.newContext({ reducedMotion: "reduce" });
      const loginTab = await loginContext.newPage();
      await loginTab.goto(site + "/dang-nhap" + query);
      await loginTab.getByLabel("Email", { exact: true }).fill(email);
      await loginTab.getByLabel("Mật khẩu", { exact: true }).fill(password);
      const response = await authResponse(loginTab, "login", () => loginTab.getByTestId("auth-submit").click());
      assert.equal(response.status(), 200);
      await loginTab.waitForURL(site + destination);
      if (destination === "/app") await loginTab.getByTestId("app-display-name").waitFor();
      if (!query) {
        step = "signed-in user returns to Next Home from login";
        await loginTab.goto(site + "/dang-nhap");
        await loginTab.waitForURL(site + "/app");
        await loginTab.getByTestId("app-display-name").waitFor();
      }
      await loginContext.close();
    }

    for (const [provider, returnTo, destination] of [["google", "", "/app"], ["facebook", "/dictionary", "/legacy-web#/dictionary"],
      ["google", "/dashboard", null]]) {
      step = `${provider} OAuth ${destination ?? "cancelled"}`;
      const oauthContext = await browser.newContext({ reducedMotion: "reduce" });
      const oauthTab = await oauthContext.newPage();
      await oauthTab.route(site + "/api/v1/auth/oauth/providers", (route) =>
        route.fulfill({ json: { success: true, data: { google: true, facebook: true } } }));
      await oauthTab.route(site + `/api/v1/auth/oauth/${provider}/start`, async (route) => {
        // Stand in for the external provider and backend callback. Complete and refresh the real test session.
        if (destination) {
          const session = await oauthContext.request.post(site + "/api/v1/auth/login", { data: { email, password } });
          assert.equal(session.status(), 200);
        }
        await route.fulfill({ status: 303,
          headers: { location: site + "/#/oauth-complete" + (destination ? "" : "?error=OAUTH_CANCELLED") } });
      });
      const loginUrl = site + "/dang-nhap" + (returnTo ? `?${new URLSearchParams({ returnTo })}` : "");
      await oauthTab.goto(loginUrl);
      const clickProvider = () => oauthTab.getByTestId(`auth-${provider}`).click();
      if (destination) {
        const complete = await authResponse(oauthTab, "oauth/complete", clickProvider);
        assert.equal(complete.status(), 200);
        await oauthTab.waitForURL(site + destination);
        if (destination === "/app") await oauthTab.getByTestId("app-display-name").waitFor();
      } else {
        await clickProvider();
        await oauthTab.getByText("Bạn đã hủy đăng nhập. Có thể thử lại hoặc dùng email.").waitFor();
        assert.equal(oauthTab.url(), loginUrl);
      }
      await oauthContext.close();
    }

    step = "guest consent and Flutter handoff";
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const guestPage = await guestContext.newPage();
    await guestPage.goto(site + "/dang-nhap");
    await guestPage.getByTestId("auth-guest").click();
    await guestPage.getByRole("dialog", { name: "Dùng thử SignVoice trong 10 phút" }).waitFor();
    await guestPage.getByRole("button", { name: "Để sau" }).click();
    assert.equal(await guestPage.evaluate(() => localStorage.getItem("flutter.signvoice_guest_grant_pending")), null);
    await guestPage.getByTestId("auth-guest").click();
    const guest = await authResponse(guestPage, "guest", () => guestPage.getByTestId("auth-confirm-guest").click());
    assert.equal(guest.status(), 201);
    console.log("Created 1 disposable guest");
    await guestPage.waitForURL(site + "/legacy-web#/dashboard");
    await enableFlutterSemantics(guestPage);
    await guestPage.getByRole("button", { name: "Menu tài khoản" }).click();
    const guestData = guestPage.getByLabel("Dữ liệu khách và thời hạn", { exact: true });
    await guestData.waitFor();
    assert.equal(await guestPage.getByLabel("Lịch học", { exact: true }).count(), 0);
    assert.equal(await guestPage.getByLabel("Hồ sơ", { exact: true }).count(), 0);
    await guestData.click();
    await guestPage.waitForURL(site + "/legacy-web#/profile");
    assert.equal(await guestPage.evaluate(() => localStorage.getItem("flutter.signvoice_guest_grant_pending")), null);
    console.log("PASS mode history, forgot password, registration, signed-in landing, OAuth completion, Flutter handoff, logout and Back, guest consent");
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  const operation = /^(?:page|locator)\.\w+/.exec(error.message)?.[0];
  console.error(`FAIL ${step ?? "browser startup"} (${error.name}${operation ? ` in ${operation}` : ""})`);
  process.exitCode = 1;
});
