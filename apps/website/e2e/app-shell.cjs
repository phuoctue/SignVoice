const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN;
assert.match(site ?? "", /^http:\/\/127\.0\.0\.1:\d+$/, "Use the isolated standard local launcher");
assert.equal(process.env.WEB_AUTH_DISPOSABLE_DATABASE, "1", "Requires a disposable local database");
const app = site + "/app";
const login = site + "/dang-nhap?returnTo=%2Fapp";
const name = "APP-0 Test Account";
const email = `app0-${randomUUID()}@example.invalid`;
const password = `A1${randomUUID()}`;
const accountApi = "/api/v1/auth/";
let step = "browser startup";

const responseFor = (page, endpoint) =>
  page.waitForResponse((response) => new URL(response.url()).pathname === accountApi + endpoint);

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.W3_CHROME, ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  const errors = [];
  let rejectedRequests = 0;
  const track = (page) => {
    page.on("pageerror", () => errors.push("uncaught page error"));
    page.on("console", (event) => {
      if (event.type() !== "error") return;
      const location = event.location().url;
      if (location === site + accountApi + "refresh" && /Failed to load resource:.*(?:400|401)/.test(event.text())) {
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
    await page.goBack({ waitUntil: "commit" });

    step = "login and verify the guard waits for /me";
    await page.goto(login);
    let allowUser;
    const waiting = new Promise((resolve) => { allowUser = resolve; });
    await page.route("**/api/v1/auth/me", async (route) => {
      await waiting;
      await route.continue();
    }, { times: 1 });
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    const [signedIn] = await Promise.all([responseFor(page, "login"), page.getByTestId("auth-submit").click()]);
    assert.equal(signedIn.status(), 200);
    await page.waitForURL(app);
    await page.getByTestId("app-loading").waitFor();
    assert.equal(await page.getByTestId("app-shell").count(), 0);
    allowUser();
    assert.equal(await page.getByTestId("app-display-name").textContent(), name);
    const links = await page.getByTestId("app-nav").getByRole("link").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    assert.deepEqual(links, ["/app", "/legacy-web#/communicate", "/legacy-web#/dictionary", "/legacy-web#/history"]);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).some((key) => /(?:access|refresh)_token/.test(key))), false);

    step = "desktop sidebar collapse/expand persistence, brand logo, icons, and padding";
    const sidebar = page.locator('[data-testid="app-shell"] aside');
    assert.equal(Math.round((await sidebar.boundingBox()).width), 80);
    assert.equal(await sidebar.locator('.app-brand svg[data-icon="sign_language"]').count(), 1);
    assert.equal(await sidebar.locator(".app-brand img").count(), 0);
    assert.equal(await sidebar.locator('.app-brand svg[data-icon="sign_language"]').evaluate((el) => getComputedStyle(el.parentElement).backgroundColor), "rgba(0, 0, 0, 0)");
    assert.deepEqual(
      await page.locator('[data-testid="app-nav"] a svg').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-icon"))),
      ["dashboard", "forum_outlined", "menu_book_outlined", "history"],
    );
    assert.equal(await page.evaluate(() => localStorage.getItem("web_sidebar_expanded")), null);
    assert.equal(await page.getByTestId("app-main").evaluate((el) => getComputedStyle(el).paddingLeft), "32px");
    await page.getByTestId("app-sidebar-toggle").click();
    await page.waitForFunction(() => Math.round(document.querySelector('[data-testid="app-shell"] aside').getBoundingClientRect().width) === 248);
    assert.equal(await page.evaluate(() => localStorage.getItem("web_sidebar_expanded")), "true");
    await page.reload();
    await page.getByTestId("app-display-name").waitFor();
    assert.equal(Math.round((await sidebar.boundingBox()).width), 248);
    await page.getByTestId("app-sidebar-toggle").click();
    await page.waitForFunction(() => Math.round(document.querySelector('[data-testid="app-shell"] aside').getBoundingClientRect().width) === 80);
    assert.equal(await page.evaluate(() => localStorage.getItem("web_sidebar_expanded")), "false");
    await page.evaluate(() => localStorage.removeItem("web_sidebar_expanded"));

    step = "account dropdown items, keyboard navigation, theme toggle, focus return, and sonner notify";
    const accountTrigger = page.getByTestId("app-account-menu");
    await accountTrigger.focus();
    await page.keyboard.press("Enter");
    await page.getByTestId("app-logout").waitFor({ state: "visible" });
    const menuItems = await page.locator('[role="menu"] [role="menuitem"]').evaluateAll((nodes) =>
      nodes.map((node) => ({
        text: node.textContent.trim(),
        href: node.getAttribute("href"),
        icon: node.querySelector("svg")?.getAttribute("data-icon") ?? null,
      })),
    );
    assert.deepEqual(menuItems, [
      { text: "Hồ sơ", href: "/legacy-web#/profile", icon: "person_outline" },
      { text: "Lịch học", href: "/legacy-web#/study-reminder", icon: "event_note_outlined" },
      { text: "Cài đặt giọng nói", href: "/legacy-web#/S27", icon: "headphones_outlined" },
      { text: "Giao diện & Trợ năng", href: "/legacy-web#/S28", icon: "accessibility_new_outlined" },
      { text: "Giao diện tối", href: null, icon: "dark_mode_outlined" },
      { text: "Đăng xuất", href: null, icon: "logout" },
    ]);
    await page.keyboard.press("ArrowDown");
    await page.waitForFunction(() => document.activeElement?.getAttribute("href") === "/legacy-web#/study-reminder");
    await page.getByTestId("app-theme-toggle").click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    await page.getByTestId("app-account-menu").click();
    assert.equal((await page.getByTestId("app-theme-toggle").textContent()).trim(), "Giao diện sáng");
    await page.getByTestId("app-theme-toggle").click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");
    await page.evaluate(() => { delete document.documentElement.dataset.theme; localStorage.removeItem("signvoice-theme"); });
    await accountTrigger.focus();
    await page.keyboard.press("Enter");
    await page.getByTestId("app-logout").waitFor({ state: "visible" });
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
    assert.equal(await page.locator('[data-testid="app-header"] .app-brand img, [data-testid="app-header"] .app-brand svg').count(), 0);
    assert.equal((await page.locator('[data-testid="app-header"] .app-brand').textContent()).trim(), "SignVoice");
    assert.deepEqual(
      await page.locator('[data-testid="app-nav"] a svg').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-icon"))),
      ["home", "menu_book_outlined", "history", "person_outline"],
    );
    const mobileLinks = await page.getByTestId("app-nav").getByRole("link").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    assert.deepEqual(mobileLinks, ["/app", "/legacy-web#/dictionary", "/legacy-web#/history", "/legacy-web#/profile"]);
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
    assert.equal(mobileMetrics.navHeight, 73);
    assert.equal(mobileMetrics.navBottom, 844);
    assert.equal(mobileMetrics.scrollWidth, 390);
    assert.equal(mobileMetrics.mainPadding, "20px");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForFunction(() => document.querySelector('[data-testid="app-shell"] aside') !== null);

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

    step = "Back into the archived tab forces a fresh guard before account data";
    await archived.goBack({ waitUntil: "commit" });
    await archived.waitForURL(login);
    await archived.getByTestId("auth-form").waitFor();
    assert.equal(await archived.getByTestId("app-display-name").count(), 0);
    const cachedCover = await archived.evaluate(() => sessionStorage.getItem("app0-cached-cover"));
    if (cachedCover !== null) assert.equal(cachedCover, "none");
    console.log(`Persisted lifecycle concealed and rechecked; Chromium Back ${cachedCover === null ? "loaded a fresh document" : "restored a concealed document"}`);

    step = "invalid shared hint without a refresh cookie displays the expiry notice";
    await page.evaluate(() => localStorage.setItem("flutter.user_role", JSON.stringify("USER")));
    const [refresh] = await Promise.all([responseFor(page, "refresh"), page.goto(app, { waitUntil: "commit" })]);
    assert.equal(refresh.status(), 400);
    await page.waitForURL(login + "&reason=expired");
    await page.getByText("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.").waitFor();
    assert.equal(await page.getByTestId("app-display-name").count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("flutter.user_role")), null);

    step = "guest login and app visits stay on Flutter";
    const guestContext = await browser.newContext({ reducedMotion: "reduce" });
    const guestPage = track(await guestContext.newPage());
    await guestPage.goto(login);
    await guestPage.getByTestId("auth-guest").click();
    const [guest] = await Promise.all([responseFor(guestPage, "guest"), guestPage.getByTestId("auth-confirm-guest").click()]);
    assert.equal(guest.status(), 201);
    console.log("Created 1 disposable guest");
    await guestPage.waitForURL(site + "/legacy-web#/dashboard", { waitUntil: "commit" });
    await guestPage.goto(app, { waitUntil: "commit" });
    await guestPage.waitForURL(site + "/legacy-web#/dashboard", { waitUntil: "commit" });
    assert.equal(await guestPage.getByTestId("app-display-name").count(), 0);

    step = "browser diagnostics";
    assert.deepEqual(errors, []);
    console.log(`PASS app guard, login, logout, Back, rejected session and guest; 0 uncaught/console errors, ${rejectedRequests} expected HTTP rejection diagnostics`);
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  const operation = /^(?:page|locator)\.\w+/.exec(error.message)?.[0];
  console.error(`FAIL ${step} (${error.name}${operation ? ` in ${operation}` : ""})`);
  process.exitCode = 1;
});
