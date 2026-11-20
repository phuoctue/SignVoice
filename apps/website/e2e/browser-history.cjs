const assert = require("node:assert/strict");

async function checkBrowserHistory(page, site) {
  const devtools = await page.context().newCDPSession(page);
  const currentIndex = async () => (await devtools.send("Page.getNavigationHistory")).currentIndex;
  for (const entry of ["home", "login"]) {
    await page.goto(site + "/");
    const index = await currentIndex();
    if (entry === "login") {
      await page.locator('.mast a[href="/dang-nhap"]').click();
      await page.waitForURL(site + "/dang-nhap");
      await page.getByTestId("auth-form").waitFor();
    } else {
      await page.locator('a[href="/legacy-web#/home"]').first().click();
      await page.waitForURL("**/legacy-web#/login");
      await page.locator("flt-semantics-placeholder").first().waitFor({ state: "attached" });
    }
    assert.equal(await currentIndex(), index + 1,
      `${entry} should add only one browser history entry`);
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(site + "/", { waitUntil: "commit" });
    assert.equal(await currentIndex(), index);
    await page.locator(".hero h1").waitFor();
  }
  await page.locator(".desktop-navigation a[href='/tu-dien']").click();
  await page.waitForURL(site + "/tu-dien", { waitUntil: "commit" });
  const entry = page.locator(".entry h3 a").first();
  const href = await entry.getAttribute("href");
  await entry.click();
  await page.waitForURL(site + href);
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(site + "/tu-dien", { waitUntil: "commit" });
  await entry.waitFor();
}

async function checkGuestLogoutHistory(page, site, fromDictionary = false) {
  const publicPath = fromDictionary ? "/tu-dien" : "/";
  await page.goto(site + "/");
  if (fromDictionary) await page.locator('.desktop-navigation a[href="/tu-dien"]').click();
  await page.locator('.mast a[href="/dang-nhap"]').click();
  const semantics = () => page.locator("flt-semantics-placeholder").first()
    .evaluate(element => element.click(), { timeout: 30000 });
  const text = value => page.getByText(value, { exact: true }).first();
  await page.getByTestId("auth-guest").click();
  await page.getByTestId("auth-confirm-guest").click();
  await page.waitForURL("**/legacy-web#/dashboard", { timeout: 30000 });
  await semantics();
  const account = page.getByRole("button", { name: "Menu tài khoản" });
  await account.waitFor({ timeout: 30000 });
  await text("Mở từ điển").click();
  await page.waitForURL("**/legacy-web#/dictionary");
  const archived = fromDictionary ? await page.context().newPage() : null;
  if (archived) {
    await archived.addInitScript(() => window.addEventListener("pageshow", event => {
      if (event.persisted) sessionStorage.setItem("test-bfcache-cover", document.documentElement.style.display);
    }));
    const response = await archived.goto(site + "/legacy-web#/profile");
    assert.equal(response.headers()["cache-control"], "no-store");
    await archived.locator("flt-semantics-placeholder").first()
      .evaluate(element => element.click(), { timeout: 30000 });
    await archived.getByRole("button", { name: "Menu tài khoản" }).waitFor({ timeout: 30000 });
    await archived.goto(site + "/tu-dien");
    // Reboot the active tab with the cookie rotated by the archived tab.
    await page.reload();
    await semantics();
  }
  if (fromDictionary) {
    await page.bringToFront();
    await page.goto(site + "/legacy-web#/profile", { waitUntil: "commit" });
    await text("Thoát chế độ khách").click();
  } else {
    const bounds = await account.boundingBox({ timeout: 30000 });
    assert.ok(bounds);
    await account.click();
    // CanvasKit does not expose this nested popup in the DOM.
    await page.waitForTimeout(350);
    await page.mouse.click(bounds.x - 120, bounds.y + 318);
  }
  await text("Thoát chế độ khách?").waitFor();
  // The semantics bounds can lead the painted Flutter dialog during its transition.
  await page.waitForTimeout(300);
  const [logout] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/logout"),
    page.getByRole("button", { name: "Đăng xuất", exact: true }).last().click(),
  ]);
  assert.ok(logout.ok(), "The guest session must be signed out on the server");
  await page.waitForURL(url => url.hash === "#/login", { timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.style.display !== "none" &&
    document.querySelector("flt-semantics-placeholder"), null, { timeout: 30000 });
  const devtools = await page.context().newCDPSession(page);
  const { entries } = await devtools.send("Page.getNavigationHistory");
  const flutterEntries = entries.map(entry => new URL(entry.url)).filter(url => url.pathname === "/legacy-web");
  assert.ok(flutterEntries.every(url => url.hash === "#/login"), "Only signed-out Flutter entries may remain after logout");
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(site + publicPath, { waitUntil: "commit" });
  if (fromDictionary) {
    await page.goBack({ waitUntil: "commit" });
    await page.waitForURL(site + "/", { waitUntil: "commit" });
  }
  if (archived) {
    const browser = await archived.context().newCDPSession(archived);
    const historySize = async () => (await browser.send("Page.getNavigationHistory")).entries.length;
    const before = await historySize();
    await archived.goBack({ waitUntil: "commit" });
    await archived.waitForURL(url => url.hash.startsWith("#/login?returnTo="), { timeout: 30000, waitUntil: "commit" });
    await archived.locator("flt-semantics-placeholder").first()
      .evaluate(element => element.click(), { timeout: 30000 });
    await archived.getByText("Khám phá bản dùng thử", { exact: true }).first().waitFor({ timeout: 30000 });
    assert.equal(await archived.getByRole("button", { name: "Menu tài khoản" }).count(), 0);
    const cover = await archived.evaluate(() => sessionStorage.getItem("test-bfcache-cover"));
    if (cover !== null) assert.equal(cover, "none", "The cached document must be covered before restoring auth");
    assert.equal(await historySize(), before, "The protected deep-link redirect must replace its history entry");
    await archived.close();
  }
}

async function checkRegisteredLogoutHistory(page, site, expire = false) {
  const id = "000000000000000000000001";
  const code = "1".repeat(32);
  const user = {
    _id: "000000000000000000000002", displayName: "History Fixture Account",
    email: "history@example.invalid", role: "USER", accountType: "LOCAL",
    status: "ACTIVE", isGuest: false, createdAt: "2026-01-01T00:00:00Z",
  };
  const sign = { _id: id, word: "History Fixture Sign", definition: "Public definition", imageUrls: [] };
  const shared = { name: "History Fixture Shared Collection", description: "Public collection" };
  const privateCollection = { _id: "000000000000000000000003", name: "History Fixture Private Collection" };
  const anonymousRequests = [];
  let expired = false;
  let signedOut = false;
  let auditingPublicRoutes = false;
  await page.context().route("**/api/v1/**", async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname.slice("/api/v1".length);
    if (auditingPublicRoutes) anonymousRequests.push(pathname);
    const respond = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
    if (pathname === "/auth/login") {
      assert.equal(request.method(), "POST");
      assert.equal(request.postDataJSON().email, user.email);
      return respond({ user, tokens: { accessToken: "history-fixture", refreshToken: "history-refresh-fixture" } });
    }
    if (pathname === "/auth/logout") {
      assert.equal(request.method(), "POST");
      signedOut = true;
      return respond(null);
    }
    if (pathname === "/auth/me") {
      if (!expired && !signedOut) return respond(user);
      signedOut = true;
      return route.fulfill({ status: 401, json: { success: false, error: { code: "UNAUTHORIZED", message: "Expired fixture" } } });
    }
    if (pathname === "/users/bootstrap") {
      return respond({ profile: user, settings: { notificationsEnabled: false },
        conversations: { items: [], total: 0 }, favorites: [{ entryId: id }] });
    }
    if (pathname === `/dictionary/${id}` || pathname === `/shared-collections/${code}`) {
      assert.equal(request.headers().authorization, undefined, "Public requests must omit account credentials");
      return respond(pathname.startsWith("/dictionary/")
        ? sign
        : { collection: shared, items: [sign], pagination: { pages: 1, total: 1 } });
    }
    if (pathname === "/sign-collections") {
      return respond({ items: [privateCollection], pagination: { pages: 1, total: 1 } });
    }
    if (pathname === "/auth/oauth/providers") return respond({ google: false, facebook: false });
    if (pathname === "/library/version") return respond({ revision: "history-fixture" });
    return respond({ items: [], pagination: { pages: 1, total: 0 } });
  });

  const semantics = () => page.locator("flt-semantics-placeholder").first()
    .evaluate(element => element.click(), { timeout: 30000 });
  const appUrl = hash => `${site}/legacy-web#${hash}`;
  const button = name => page.getByRole("button", { name, exact: true });
  const accountMenu = page.getByRole("button", { name: /^Menu tài khoản/ });
  async function assertAnonymous() {
    assert.equal(await accountMenu.count(), 0);
    const snapshot = await page.locator("body").ariaSnapshot();
    assert.ok(!snapshot.includes(user.displayName), "The previous account name must stay hidden");
    assert.ok(!snapshot.includes(privateCollection.name), "Private collection names must stay hidden");
  }
  await page.goto(site + "/");
  await page.goto(appUrl("/login"));
  await semantics();
  await page.getByRole("textbox", { name: "email@example.com" }).click();
  await page.keyboard.insertText(user.email);
  await page.getByRole("textbox", { name: "Tối thiểu 8 ký tự" }).click();
  await page.keyboard.insertText("fixture-password-1");
  await button("Đăng nhập").click();
  await page.waitForURL(appUrl("/dashboard"));
  await accountMenu.waitFor();
  await page.goto(appUrl(`/dictionary/${id}`), { waitUntil: "commit" });
  await button("Bỏ yêu thích").waitFor();
  expired = expire;
  await page.goto(appUrl("/profile"), { waitUntil: "commit" });
  if (!expire) {
    await page.getByRole("img", { name: new RegExp(user.displayName) }).first().waitFor();
    await button("Đăng xuất").click();
    await page.getByText("Đăng xuất?", { exact: true }).waitFor();
    await page.waitForTimeout(300);
    await button("Đăng xuất").last().click();
  }
  await page.waitForURL(appUrl("/login"), { timeout: 15000, waitUntil: "commit" });
  await page.waitForFunction(() => document.documentElement.style.display !== "none" &&
    document.querySelector("flt-semantics-placeholder"));
  assert.equal(signedOut, true);
  const browser = await page.context().newCDPSession(page);
  const { entries } = await browser.send("Page.getNavigationHistory");
  assert.ok(entries.filter(entry => new URL(entry.url).pathname === "/legacy-web")
    .every(entry => new URL(entry.url).hash === "#/login"), "The signed-in history must be purged");
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL(site + "/", { waitUntil: "commit" });
  await page.locator(".hero h1").waitFor();
  await assertAnonymous();

  if (expire) return;
  auditingPublicRoutes = true;
  await page.goto(appUrl(`/dictionary/${id}`));
  await semantics();
  await page.getByRole("banner", { name: sign.word, exact: true }).waitFor();
  await button("Yêu thích").waitFor();
  assert.equal(await button("Bỏ yêu thích").count(), 0);
  await assertAnonymous();

  await page.goto(appUrl(`/collections/shared/${code}`), { waitUntil: "commit" });
  await page.getByRole("group", { name: new RegExp(shared.name) }).waitFor();
  await button("Đăng nhập để lưu bộ").waitFor();
  await assertAnonymous();
  const privateRequests = anonymousRequests.filter(pathname => /^\/(?:users|favorites|sign-collections)(?:\/|$)/.test(pathname));
  assert.deepEqual(privateRequests, [], "Public screens must never fetch account data after logout");
}

module.exports = { checkBrowserHistory, checkGuestLogoutHistory, checkRegisteredLogoutHistory };
