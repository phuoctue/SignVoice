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
    await archived.bringToFront();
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

/** Signs a registered account out of a disposable stack.cjs, or expires its session, and walks back through the whole history. */
async function checkRegisteredLogoutHistory(page, site, account, expire = false) {
  // Seeded by stack.cjs.
  const entryId = "0123456789abcdef01234567";
  const shareCode = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  const collection = `Private Collection ${expire ? "expired" : "logout"}`;
  const session = await page.context().newCDPSession(page);
  const readHistory = async () => {
    const { entries, currentIndex } = await session.send("Page.getNavigationHistory");
    return { paths: entries.map(entry => new URL(entry.url).pathname), currentIndex };
  };
  await page.addInitScript(() => window.addEventListener("pageshow", event => {
    if (event.persisted && location.pathname.startsWith("/app")) {
      sessionStorage.setItem("test-bfcache-cover", `${sessionStorage.getItem("test-bfcache-cover") ?? ""}${document.documentElement.style.display};`);
    }
  }));

  await page.goto(site + "/");
  await page.goto(site + "/dang-nhap");
  const atLogin = (await readHistory()).paths.length;
  await page.getByLabel("Email", { exact: true }).fill(account.email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(account.password);
  // The sign-in page itself also posts one refresh, so the token is read from the request of the app document.
  const verified = page.waitForRequest(request => new URL(request.url()).pathname === "/api/v1/auth/me" &&
    new URL(request.frame().url()).pathname === "/app" && Boolean(request.headers().authorization));
  await page.getByTestId("auth-submit").click();
  const headers = { Authorization: (await verified).headers().authorization };
  await page.waitForURL(site + "/app");
  await page.getByTestId("app-display-name").waitFor();
  const signedIn = (await readHistory()).paths;
  assert.equal(signedIn.length, atLogin, "Login must replace the sign-in entry");
  assert.ok(!signedIn.includes("/dang-nhap"));
  const userId = JSON.parse(await page.evaluate(() => localStorage.getItem("flutter.user_id")));
  for (const [path, data] of [["favorites", { entryId }], ["sign-collections", { name: collection }]]) {
    const created = await page.request.post(`${site}/api/v1/${path}`, { headers, data });
    assert.ok(created.ok(), `Private fixture ${path}: ${created.status()}`);
  }
  await page.goto(`${site}/app/tu-dien/${entryId}`);
  await page.getByRole("button", { name: "Bỏ yêu thích", exact: true }).waitFor();
  await page.goto(site + "/app/tu-dien/bo-suu-tap");
  await page.getByText(collection, { exact: true }).first().waitFor();
  await page.goto(site + "/app/ho-so");
  await page.getByRole("heading", { name: account.name }).waitFor();
  // Chrome rarely caches a no-store document, so exercise the persisted lifecycle explicitly as well as through Back below.
  const covered = await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    return getComputedStyle(document.documentElement).display;
  });
  assert.equal(covered, "none", "An account document entering the cache must be covered");
  const rechecked = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/me");
  await page.evaluate(() => { setTimeout(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })), 0); });
  assert.equal((await rechecked).status(), 200, "A restored document must verify the session again");
  await page.getByRole("heading", { name: account.name }).waitFor();
  // Keep only what a native restore records from here on.
  await page.evaluate(() => sessionStorage.removeItem("test-bfcache-cover"));
  const inApp = (await readHistory()).paths;

  if (expire) {
    await page.context().clearCookies();
    await page.reload({ waitUntil: "commit" });
  } else {
    await page.getByTestId("app-account-menu").click();
    const [logout] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/logout"),
      page.getByTestId("app-logout").click(),
    ]);
    assert.equal(logout.status(), 200);
  }
  const destination = expire ? "/dang-nhap" : "/";
  await page.waitForURL(url => url.pathname === destination, { timeout: 30000, waitUntil: "commit" });
  // The purge replaces the current entry, pushes the destination and reloads the replaced entry through one Back.
  await page.waitForFunction(selector => document.readyState === "complete" && document.documentElement.style.display !== "none" &&
    document.querySelector(selector), expire ? '[data-testid="auth-form"]' : ".hero h1", { timeout: 15000 });
  await page.waitForTimeout(2000);
  if (expire) assert.equal(new URL(page.url()).searchParams.get("reason"), "expired");

  const privateRequests = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.headers().authorization || /^\/api\/v1\/(?:users|favorites|sign-collections|auth\/(?:me|refresh))(?:\/|$)/.test(path)) {
      privateRequests.push(path);
    }
  });
  const assertAnonymous = async where => {
    const left = await page.evaluate(() => ({
      dom: [document.documentElement.outerHTML, ...[...document.querySelectorAll("input, textarea")].map(field => field.value)].join("\n"),
      storage: JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]),
      hints: [localStorage.getItem("flutter.user_role"), localStorage.getItem("flutter.user_id")],
      covers: sessionStorage.getItem("test-bfcache-cover"),
    }));
    for (const value of [account.name, account.email, userId, collection]) {
      assert.ok(!left.dom.includes(value), `${where}: account data left in the document`);
      assert.ok(!left.storage.includes(value), `${where}: account data left in storage`);
    }
    assert.doesNotMatch(left.storage, /(?:access|refresh)_?token|eyJ[\w-]+\./i, `${where}: token left in storage`);
    assert.deepEqual(left.hints, [null, null], `${where}: session hints left`);
    assert.match(left.covers ?? "", /^(?:none;)*$/, `${where}: a cached document must be covered before it is restored`);
    assert.equal(await page.getByTestId("app-shell").count(), 0, where);
    assert.ok(!(await page.context().cookies()).some(cookie => cookie.name === "signvoice_refresh"), `${where}: refresh cookie left`);
  };
  await assertAnonymous("sign-out");

  const signedOut = await readHistory();
  assert.equal(signedOut.paths.length, inApp.length + 1, "Only the sign-out page may follow the purged entry");
  assert.deepEqual(signedOut.paths.slice(signedOut.currentIndex), [destination, destination], "Forward must not reach an account screen");
  // The profile that signed out is gone; the screens visited before it stay in history and each is checked below.
  assert.deepEqual(inApp.slice(-4), ["/app", `/app/tu-dien/${entryId}`, "/app/tu-dien/bo-suu-tap", "/app/ho-so"]);
  assert.deepEqual(signedOut.paths.slice(0, signedOut.currentIndex), inApp.slice(0, -1));
  for (let index = signedOut.currentIndex - 1; index >= 0 && signedOut.paths[index] !== "blank"; index--) {
    const path = signedOut.paths[index];
    await page.goBack({ waitUntil: "commit" });
    if (path.startsWith("/app")) {
      await page.waitForURL(url => url.pathname === "/dang-nhap" && url.searchParams.get("returnTo") === path, { timeout: 30000, waitUntil: "commit" });
      await page.getByTestId("auth-form").waitFor();
    } else {
      await page.waitForURL(site + path, { waitUntil: "commit" });
      await page.locator(".hero h1").waitFor();
    }
    const now = await readHistory();
    assert.equal(now.paths.length, signedOut.paths.length, "A protected redirect must replace its history entry");
    assert.equal(now.currentIndex, index);
    await assertAnonymous(`Back to ${path}`);
  }
  assert.ok(!(await readHistory()).paths.some(path => path.startsWith("/app")), "No account entry may survive the walk back");

  await page.goto(`${site}/tu-dien/${entryId}`);
  await page.getByRole("heading", { level: 1, name: "Xin chào" }).waitFor();
  await assertAnonymous("public entry");
  await page.goto(`${site}/bo-suu-tap/chia-se/${shareCode}`);
  await page.getByRole("heading", { level: 1, name: "Chào hỏi hằng ngày" }).waitFor();
  await page.getByTestId("shared-public-login").waitFor();
  await assertAnonymous("shared collection");
  assert.equal(await page.getByRole("button", { name: "Bỏ yêu thích" }).count(), 0);
  assert.deepEqual(privateRequests, [], "Signed-out and public screens must never request account data");
  return await page.evaluate(() => sessionStorage.getItem("test-bfcache-cover") !== null);
}

module.exports = { checkBrowserHistory, checkGuestLogoutHistory, checkRegisteredLogoutHistory };
