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

module.exports = { checkBrowserHistory, checkGuestLogoutHistory };
