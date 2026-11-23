const assert = require("node:assert/strict");

async function checkBrowserHistory(page, site) {
  const devtools = await page.context().newCDPSession(page);
  const currentIndex = async () => (await devtools.send("Page.getNavigationHistory")).currentIndex;
  for (const [entry, selector] of [["guest", 'main a[href="/dang-nhap"]'], ["login", '.mast a[href="/dang-nhap"]']]) {
    await page.goto(site + "/");
    const index = await currentIndex();
    await page.locator(selector).first().click();
    await page.waitForURL(site + "/dang-nhap");
    await page.getByTestId("auth-form").waitFor();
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
  const historyOf = async tab => {
    const session = await tab.context().newCDPSession(tab);
    return () => session.send("Page.getNavigationHistory");
  };
  const readHistory = await historyOf(page);
  const before = (await readHistory()).entries.length;
  await page.goto(site + "/");
  if (fromDictionary) await page.locator('.desktop-navigation a[href="/tu-dien"]').click();
  await page.locator('.mast a[href="/dang-nhap"]').click();
  await page.getByTestId("auth-guest").click();
  await page.getByTestId("auth-confirm-guest").click();
  await page.waitForURL(site + "/app", { timeout: 30000 });
  await page.getByTestId("app-home").waitFor({ timeout: 30000 });
  await page.getByTestId("guest-banner").waitFor();
  // Chrome rarely caches a no-store document, so exercise the persisted lifecycle explicitly as well as through Back below.
  const covered = await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    return getComputedStyle(document.documentElement).display;
  });
  assert.equal(covered, "none", "A guest document entering the cache must be covered");
  const rechecked = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/me");
  await page.evaluate(() => { setTimeout(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), 0); });
  assert.equal((await rechecked).status(), 200, "A restored document must verify the session again");
  await page.getByTestId("guest-banner").waitFor({ timeout: 30000 });
  const signedIn = await readHistory();
  assert.equal(new URL(signedIn.entries[signedIn.currentIndex].url).pathname, "/app");
  assert.equal(signedIn.entries.length, before + (fromDictionary ? 3 : 2), "Guest login must replace the sign-in entry");

  const archived = fromDictionary ? await page.context().newPage() : null;
  if (archived) {
    await archived.addInitScript(() => window.addEventListener("pageshow", event => {
      if (event.persisted) sessionStorage.setItem("test-bfcache-cover", document.documentElement.style.display);
    }));
    const response = await archived.goto(site + "/app/ho-so");
    assert.equal(response.headers()["cache-control"], "no-store");
    await archived.getByTestId("guest-remaining").waitFor({ timeout: 30000 });
    await archived.goto(site + "/tu-dien");
    await archived.locator(".entry").first().waitFor();
    // Reboot the active tab with the cookie rotated by the archived tab.
    await page.bringToFront();
    await page.reload();
    await page.getByTestId("guest-banner").waitFor({ timeout: 30000 });
    await page.getByTestId("app-account-menu").click();
    await page.getByRole("menuitem", { name: "Dữ liệu khách và thời hạn" }).click();
    await page.waitForURL(site + "/app/ho-so");
    await page.getByTestId("guest-remaining").waitFor({ timeout: 30000 });
    await page.getByTestId("guest-logout").click();
  } else {
    await page.getByTestId("app-account-menu").click();
    await page.getByTestId("app-logout").click();
  }
  const inApp = (await readHistory()).entries.length;
  const [logout] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/logout"),
    page.getByTestId("guest-confirm").click(),
  ]);
  assert.ok(logout.ok(), "The guest session must be signed out on the server");
  await page.waitForURL(site + "/", { timeout: 30000, waitUntil: "commit" });
  // The purge replaces the current entry, pushes the landing page and reloads the replaced entry through one Back.
  await page.waitForFunction(() => performance.getEntriesByType("navigation")[0]?.type !== undefined && document.readyState === "complete" &&
    document.documentElement.style.display !== "none" && document.querySelector(".hero h1"), null, { timeout: 15000 });
  await page.waitForTimeout(2000);
  const signedOut = await readHistory();
  const paths = signedOut.entries.map(entry => new URL(entry.url).pathname);
  assert.equal(paths[signedOut.currentIndex], "/");
  assert.equal(signedOut.entries.length, inApp + 1, "Only the landing page may follow the purged entry");
  assert.deepEqual(paths.slice(signedOut.currentIndex), ["/", "/"], "Forward must not reach a guest screen");
  assert.equal(await page.evaluate(() => localStorage.getItem("flutter.user_role")), null);
  const isProtected = path => path === "/app" || path.startsWith("/app/");
  // Only the screens left inside the app before the one that signed out may remain, and each is checked below.
  assert.deepEqual(paths.filter(isProtected), fromDictionary ? ["/app"] : []);
  const guestScreen = tab => tab.locator('[data-testid="app-shell"], [data-testid^="guest-"]').count();

  for (let index = signedOut.currentIndex - 1; paths[index] !== "blank" && index >= 0; index--) {
    await page.goBack({ waitUntil: "commit" });
    if (isProtected(paths[index])) {
      await page.waitForURL(url => url.pathname === "/dang-nhap", { timeout: 30000, waitUntil: "commit" });
      await page.getByTestId("auth-form").waitFor();
      assert.equal((await readHistory()).entries.length, signedOut.entries.length, "The protected redirect must replace its history entry");
    } else {
      await page.waitForURL(site + paths[index], { waitUntil: "commit" });
    }
    assert.equal(await guestScreen(page), 0, `Back to ${paths[index]} must not restore a guest screen`);
  }

  if (archived) {
    const readArchived = await historyOf(archived);
    const size = (await readArchived()).entries.length;
    await archived.goBack({ waitUntil: "commit" });
    await archived.waitForURL(url => url.pathname === "/dang-nhap" && url.searchParams.get("returnTo") === "/app/ho-so",
      { timeout: 30000, waitUntil: "commit" });
    await archived.getByTestId("auth-guest").waitFor({ timeout: 30000 });
    assert.equal(await guestScreen(archived), 0);
    const cover = await archived.evaluate(() => sessionStorage.getItem("test-bfcache-cover"));
    if (cover !== null) assert.equal(cover, "none", "The cached document must be covered before restoring auth");
    assert.equal((await readArchived()).entries.length, size, "The protected deep-link redirect must replace its history entry");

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
    .every(entry => /^#\/login(?:\?returnTo=S25)?$/.test(new URL(entry.url).hash)), "Only signed-out Flutter entries may remain");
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
