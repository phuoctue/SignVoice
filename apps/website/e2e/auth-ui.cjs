const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const os = require("node:os");
const path = require("node:path");

const playwrightPath = process.env.W3_PLAYWRIGHT;
const { chromium } = require(playwrightPath || "playwright");
const root = path.resolve(__dirname, "../../..");
const backend = createRequire(path.join(root, "backend/package.json"));
const chrome = process.env.W3_CHROME;
const lighthouse = process.env.W3_LIGHTHOUSE;
const output = process.env.W3_OUTPUT_DIR && path.resolve(process.env.W3_OUTPUT_DIR);
const copyOutput = process.env.AUTH_UI_COPY_DIR && path.resolve(process.env.AUTH_UI_COPY_DIR);
const localSite = process.env.W3_LOCAL_ORIGIN;
const mongoBinary = process.env.MONGOMS_SYSTEM_BINARY;
const flutter = path.resolve(process.env.W3_FLUTTER_WEB || path.join(root, "build/web"));
const runAuthE2e = process.env.RUN_AUTH_E2E === "1";
const sectionCaptureStyle = ".site-header, .skip { visibility: hidden !important; }";
const fullCreditText = "Nguồn video tham khảo: QIPEDC, KhangCN/Video_VSL (Apache 2.0) và namwu/ViSignLanguage-Video (CC BY 4.0).";

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on("error", reject);
  });
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      /* server starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Listener did not become ready: ${url}`);
}

function saveShot(file, buffer) {
  if (output) {
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, file), buffer);
  }
  if (copyOutput) {
    fs.mkdirSync(copyOutput, { recursive: true });
    fs.writeFileSync(path.join(copyOutput, file), buffer);
  }
}

async function capture(target, file, options = {}) {
  if (!output && !copyOutput) return;
  const buffer = await target.screenshot({ animations: "disabled", ...options });
  saveShot(file, buffer);
}

// Reported after every other check: a shift depends on machine speed and must not hide the rest of the matrix.
const layoutShifts = [];
function assertNoLayoutShift() {
  assert.deepEqual(layoutShifts, []);
}

/** Runs in the page. Records which elements moved so a rare shift can be traced from the log alone. */
function observeLayoutShift() {
  window.visualShift = 0;
  window.shiftSources = [];
  const rect = (box) => [box.x, box.y, box.width, box.height].map(Math.round).join(",");
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (entry.hadRecentInput) continue;
      window.visualShift += entry.value;
      for (const { node, previousRect, currentRect } of entry.sources) {
        const element = node instanceof Element ? node : node?.parentElement;
        window.shiftSources.push(`${Math.round(entry.startTime)} ms ${element ? `${element.tagName.toLowerCase()}.${element.className}` : "removed node"} ${rect(previousRect)} -> ${rect(currentRect)}`);
      }
    }
  }).observe({ type: "layout-shift", buffered: true });
}

async function measureContrast(page) {
  return page.evaluate(() => {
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
    function effectiveBg(el) {
      let node = el;
      const layers = [];
      while (node) {
        const bg = getComputedStyle(node).backgroundColor;
        const [r, g, b, a] = rgba(bg);
        if (a > 0) layers.push([r, g, b, a / 255]);
        if (a === 255) break;
        node = node.parentElement;
      }
      let out = [255, 255, 255];
      for (const [r, g, b, a] of layers.reverse()) {
        out = [
          Math.round(r * a + out[0] * (1 - a)),
          Math.round(g * a + out[1] * (1 - a)),
          Math.round(b * a + out[2] * (1 - a)),
        ];
      }
      return out;
    }

    const selectors = [
      ["h1", "#auth-heading"],
      ["subtitle", ".auth-subtitle"],
      ["tabLogin", '[data-testid="auth-tab-login"]'],
      ["tabRegister", '[data-testid="auth-tab-register"]'],
      ["emailLabel", 'label[for="auth-email"]'],
      ["emailInput", "#auth-email"],
      ["forgotLink", ".auth-forgot-row a"],
      ["submitBtn", '[data-testid="auth-submit"]'],
      ["mobileTextSwitch", '[data-testid="auth-mobile-text-switch"]'],
      ["guestBtn", '[data-testid="auth-guest"]'],
      ["switchTitle", ".auth-switch-title"],
      ["switchBtn", '[data-testid="auth-switch"]'],
    ];

    return selectors.map(([name, selector]) => {
      const el = document.querySelector(selector);
      if (!el || el.getClientRects().length === 0) return { name, ratio: 99, skipped: true };
      const style = getComputedStyle(el);
      const [fr, fg, fb] = rgba(style.color);
      const [br, bg, bb] = effectiveBg(el);
      const l1 = luminance(fr, fg, fb);
      const l2 = luminance(br, bg, bb);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return { name, ratio: Number(ratio.toFixed(2)) };
    });
  });
}

async function runMatrixChecks(browser, site, onWidthDone) {
  const viewports = [320, 360, 390, 430, 641, 680, 720, 767, 768, 820, 1024, 1440, 1920];
  for (const width of viewports) {
    const height = width >= 900 ? 920 : 844;
    for (const colorScheme of ["light", "dark"]) {
      for (const reducedMotion of ["no-preference", "reduce"]) {
        if (![320, 390, 768, 1440].includes(width) && reducedMotion === "reduce") continue;
        const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion });
        try {
          const page = await context.newPage();
          const errors = [];
          page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
          page.on("console", (msg) => {
            if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
          });
          await page.addInitScript(observeLayoutShift);

          for (const route of ["/dang-nhap", "/dang-ky", "/quen-mat-khau"]) {
            await page.goto(site + route, { waitUntil: "networkidle" });
            await page.getByTestId("auth-form").waitFor();
            const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
            assert.equal(scrollWidth, width, `horizontal overflow on ${route} at ${width} (${colorScheme}, ${reducedMotion}): ${scrollWidth}`);
            const { cls, sources } = await page.evaluate(() => ({ cls: window.visualShift, sources: window.shiftSources }));
            if (cls !== 0) layoutShifts.push(`CLS ${cls.toFixed(4)} on ${route} at ${width} (${colorScheme}, ${reducedMotion}): ${sources.join("; ")}`);

            // Footer must carry full credit on every auth page
            assert.ok((await page.locator("footer").innerText()).includes(fullCreditText), `missing full footer credit on ${route}`);

            if (route === "/dang-nhap" || route === "/dang-ky") {
              // No subtitle on login or register, no SignVoice text under brand panel icon, no visible Facebook unavailable line
              assert.equal(await page.locator(".auth-subtitle").count(), 0, `unexpected subtitle on ${route}`);
              assert.equal(await page.locator(".auth-brand-name").count(), 0, `unexpected SignVoice text in switch panel on ${route}`);
              assert.doesNotMatch(await page.locator(".auth-switch-panel").innerText(), /SignVoice/);
              const fbUnavailable = page.locator("#auth-facebook-unavailable");
              if ((await fbUnavailable.count()) > 0) {
                const box = await fbUnavailable.boundingBox();
                assert.ok(box && box.width <= 2 && box.height <= 2, "Facebook unavailable note must be sr-only, not a visible line");
              }

              const modeTabs = page.getByTestId("auth-mode-tabs");
              const tabLogin = page.getByTestId("auth-tab-login");
              const tabRegister = page.getByTestId("auth-tab-register");
              const mobileTextSwitch = page.getByTestId("auth-mobile-text-switch");
              const switchPanel = page.locator(".auth-switch-panel");
              if (width <= 767) {
                assert.equal(await modeTabs.isVisible(), true, `mobile mode tabs must be visible at ${width}`);
                assert.equal(await mobileTextSwitch.isVisible(), true, `mobile text switch must be visible at ${width}`);
                assert.equal(await switchPanel.isVisible(), false, `bottom brand switch panel must be hidden on mobile at ${width}`);
                const tabsBox = await modeTabs.boundingBox();
                const loginBox = await tabLogin.boundingBox();
                const registerBox = await tabRegister.boundingBox();
                const textSwitchBox = await mobileTextSwitch.boundingBox();
                assert.ok(tabsBox && tabsBox.y >= 0 && tabsBox.y + tabsBox.height <= height, `mode tabs must be visible without scrolling at ${width}`);
                assert.ok(loginBox && loginBox.height >= 44 && loginBox.width >= 44, `login tab touch target < 44px at ${width}`);
                assert.ok(registerBox && registerBox.height >= 44 && registerBox.width >= 44, `register tab touch target < 44px at ${width}`);
                assert.ok(textSwitchBox && textSwitchBox.height >= 44, `mobile text switch touch target < 44px at ${width}`);
                assert.equal(await tabLogin.getAttribute("aria-pressed"), route === "/dang-nhap" ? "true" : "false");
                assert.equal(await tabRegister.getAttribute("aria-pressed"), route === "/dang-ky" ? "true" : "false");
              } else {
                assert.equal(await modeTabs.isVisible(), false, `mobile mode tabs must be hidden at ${width}`);
                assert.equal(await mobileTextSwitch.isVisible(), false, `mobile text switch must be hidden at ${width}`);
                assert.equal(await switchPanel.isVisible(), true, `brand switch panel must be visible at ${width}`);
              }

              if (reducedMotion === "no-preference" && [320, 360, 390, 430, 768, 1440].includes(width)) {
                const contrast = await measureContrast(page);
                for (const item of contrast) {
                  assert.ok(item.ratio >= 4.5, `AA contrast failed for ${item.name} on ${route} at ${width} ${colorScheme}: ${item.ratio}`);
                }
              }
            } else {
              assert.equal(await page.locator(".auth-subtitle").count(), 1, "forgot-password keeps its helpful subtitle");
              assert.equal(await page.getByTestId("auth-mode-tabs").count(), 0, "forgot-password must not render mode tabs");
              assert.equal(await page.getByTestId("auth-mobile-text-switch").count(), 0, "forgot-password must not render mobile text switch");
            }

            if (route === "/dang-nhap") {
              const expectedBg = colorScheme === "dark" ? "rgb(5, 7, 26)" : "rgb(248, 250, 252)";
              assert.equal(await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor), expectedBg);
              if (width === 1440 && reducedMotion === "no-preference") {
                const headerBox = await page.locator("header.site-header").boundingBox();
                assert.ok(headerBox && headerBox.height >= 76 && headerBox.height <= 88, `expected 76-88px auth header height, got ${headerBox?.height}`);
                if (colorScheme === "dark") {
                  await capture(page.locator("header.site-header"), "polish12-header-after-auth-dark-1440.png");
                }
              }
            }

            if (reducedMotion === "no-preference" && [320, 360, 390, 430, 768, 1440].includes(width)) {
              const slug = route === "/dang-nhap" ? "login" : route === "/dang-ky" ? "register" : "forgot";
              if (slug !== "forgot" || [390, 768, 1440].includes(width)) {
                await capture(page, `authmobile-${slug}-${colorScheme}-${width}.png`);
              }
              if (route === "/dang-nhap" && [320, 390, 768, 1440].includes(width)) {
                await capture(page, `auth2-login-${colorScheme}-${width}.png`);
              } else if (route !== "/dang-nhap" && (width === 1440 || width === 768 || width === 390)) {
                if (slug === "register" || width !== 768) {
                  await capture(page, `auth2-${slug}-${colorScheme}-${width}.png`);
                }
              }
            }
          }

          assert.deepEqual(errors, [], `Console/page errors at ${width} ${colorScheme} ${reducedMotion}`);
        } finally {
          await context.close();
        }
      }
    }
    if (onWidthDone) await onWidthDone();
  }
  console.log("PASS matrix 320/360/390/430/768/1440 x light/dark x reduced-motion on/off: 0 console errors, no overflow, AA contrast, copy/balance");
}

async function runTransitionAndInteractiveChecks(browser, site) {
  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 920 },
      colorScheme: "dark",
      reducedMotion: "no-preference",
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (err) => errors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(msg.text());
      });

      await page.goto(`${site}/`);
      await page.locator('a.mast-login[href="/dang-nhap"]').click();
      await page.getByTestId("auth-form").waitFor();

      const emailInput = page.getByLabel("Email", { exact: true });
      await emailInput.fill("motion-check@example.com");
      const historyBefore = await page.evaluate(() => history.length);

      const startBox = await page.locator(".auth-form-panel").boundingBox();
      const startSwitchBox = await page.locator(".auth-switch-panel").boundingBox();
      assert.ok(startBox && startSwitchBox);
      assert.ok(startBox.x < startSwitchBox.x, "login starts with form left and panel right");

      await capture(page, "auth2-transition-start.png");
      await page.getByTestId("auth-switch").click();
      await page.waitForURL(`${site}/dang-ky`);
      assert.equal(await page.getByTestId("auth-shell").getAttribute("data-mode"), "register");
      assert.equal(await page.evaluate(() => history.length), historyBefore, "switchMode must not add history entries");

      await page.waitForFunction(() => {
        const val = Number.parseFloat(document.querySelector(".auth-card")?.style.getPropertyValue("--auth-t") || "0");
        return val >= 0.36;
      });
      const midState = await page.evaluate(() => {
        const card = document.querySelector(".auth-card");
        const formPanel = document.querySelector(".auth-form-panel");
        const switchPanel = document.querySelector(".auth-switch-panel");
        return {
          t: Number.parseFloat(card.style.getPropertyValue("--auth-t")),
          opacity: Number.parseFloat(getComputedStyle(formPanel).opacity),
          inert: formPanel.hasAttribute("inert"),
          switchLeftRadius: Number.parseFloat(getComputedStyle(switchPanel).borderTopLeftRadius),
          switchRightRadius: Number.parseFloat(getComputedStyle(switchPanel).borderTopRightRadius),
        };
      });
      assert.ok(midState.t >= 0.35 && midState.t < 0.9, `expected mid-flight t, got ${midState.t}`);
      assert.equal(midState.inert, true, "form must be inert while moving");
      assert.ok(midState.opacity <= 0.6, `expected low/zero opacity near midpoint, got ${midState.opacity}`);
      if (output || copyOutput) {
        const raw = await page.screenshot();
        saveShot("auth2-transition-mid.png", raw);
      }

      await page.waitForFunction(() => !document.querySelector(".auth-form-panel").hasAttribute("inert"));
      const endBox = await page.locator(".auth-form-panel").boundingBox();
      const endSwitchBox = await page.locator(".auth-switch-panel").boundingBox();
      assert.ok(endBox.x > endSwitchBox.x, "register ends with panel left and form right");
      assert.equal(await page.locator("#auth-heading").innerText(), "Tạo tài khoản");
      assert.equal(await emailInput.inputValue(), "motion-check@example.com", "email input preserved across transition");
      await capture(page, "auth2-transition-end.png");

      await page.getByTestId("auth-switch").click();
      await page.waitForTimeout(200);
      await page.getByTestId("auth-switch").click();
      await page.waitForFunction(() => !document.querySelector(".auth-form-panel").hasAttribute("inert"));
      assert.equal(await page.getByTestId("auth-shell").getAttribute("data-mode"), "register");
      assert.equal(await page.evaluate(() => history.length), historyBefore, "reversal must not add history entries");

      await page.goBack({ waitUntil: "commit" });
      await page.waitForURL(`${site}/`, { waitUntil: "commit" });

      await page.goto(`${site}/dang-nhap`, { waitUntil: "networkidle" });
      const toggleBtn = page.getByTestId("auth-show-password");
      assert.equal(await toggleBtn.getAttribute("aria-label"), "Hiện mật khẩu");
      assert.equal(await toggleBtn.getAttribute("aria-pressed"), "false");
      await toggleBtn.click();
      assert.equal(await toggleBtn.getAttribute("aria-label"), "Ẩn mật khẩu");
      assert.equal(await toggleBtn.getAttribute("aria-pressed"), "true");
      assert.equal(await page.locator("#auth-password").getAttribute("type"), "text");

      await page.getByTestId("auth-submit").click();
      assert.equal(await page.locator("#auth-email").getAttribute("aria-invalid"), "true");
      await page.locator("#auth-error-email").waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), "auth-email");

      await page.getByRole("button", { name: "Chế độ tối" }).click();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      assert.equal(await page.locator("body").evaluate((b) => getComputedStyle(b).backgroundColor), "rgb(248, 250, 252)");

      await page.getByTestId("auth-guest").click();
      await page.getByRole("dialog", { name: "Dùng thử SignVoice trong 10 phút" }).waitFor();
      await page.getByRole("button", { name: "Để sau" }).click();

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }

  {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 920 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await page.goto(`${site}/dang-nhap`, { waitUntil: "networkidle" });
      const historyBefore = await page.evaluate(() => history.length);
      await page.getByTestId("auth-switch").click();
      assert.equal(await page.getByTestId("auth-shell").getAttribute("data-mode"), "register");
      assert.equal(await page.locator("#auth-heading").innerText(), "Tạo tài khoản");
      assert.equal(await page.locator(".auth-form-panel").evaluate((el) => el.hasAttribute("inert")), false);
      assert.equal(await page.evaluate(() => history.length), historyBefore);
    } finally {
      await context.close();
    }
  }
  console.log("PASS desktop 650ms transition, midpoint swap, reversal, reduced-motion immediate swap, eye toggle, inline validation, theme toggle");
}

async function runOAuthBackCheck(browser, site) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const returnKey = "signvoice.next-oauth-return";
    const providerUrl = "http://oauth-provider.test/authorize";
    const userId = "1123456789abcdef01234567";
    await page.route(site + "/api/v1/auth/oauth/providers", (route) =>
      route.fulfill({ json: { success: true, data: { google: true, facebook: false } } }));
    await page.route(site + "/api/v1/auth/oauth/google/start", (route) =>
      route.fulfill({ status: 302, headers: { location: providerUrl } }));
    await page.route(providerUrl, (route) =>
      route.fulfill({ contentType: "text/html", body: `<a href="${site}/#/oauth-complete">Continue</a>` }));
    await page.route(site + "/api/v1/auth/oauth/complete", (route) =>
      route.fulfill({ json: { success: true, data: { user: { id: userId, role: "USER" } } } }));
    await page.route(site + "/app", (route) => route.fulfill({ body: "App" }));

    const loginUrl = site + "/dang-nhap";
    const startOAuth = async () => {
      await page.getByTestId("auth-google").click();
      await page.waitForURL(providerUrl);
    };
    await page.goto(loginUrl);
    await startOAuth();
    await page.goBack();
    await page.waitForURL(loginUrl);
    await page.getByTestId("auth-google").waitFor();
    await page.waitForFunction((key) => sessionStorage.getItem(key) === null, returnKey, { timeout: 5000 });

    await startOAuth();
    await page.getByRole("link", { name: "Continue" }).click();
    await page.waitForURL(site + "/app");
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("flutter.user_id"))), userId);
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), returnKey), null);
  } finally {
    await context.close();
  }
  console.log("PASS OAuth Back clears the return key and a subsequent OAuth completes in Next");
}

async function runMobileSwitchChecks(browser, site, onWidthDone) {
  for (const width of [320, 360, 390, 430]) {
    for (const colorScheme of ["light", "dark"]) {
      for (const reducedMotion of ["no-preference", "reduce"]) {
        const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme, reducedMotion });
        try {
          const page = await context.newPage();
          const errors = [];
          page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
          page.on("console", (msg) => {
            if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
          });

          await page.goto(`${site}/`, { waitUntil: "networkidle" });
          await page.locator('a.mast-login[href="/dang-nhap"]').click();
          await page.getByTestId("auth-form").waitFor();

          const historyBefore = await page.evaluate(() => history.length);
          const emailInput = page.getByLabel("Email", { exact: true });
          await emailInput.fill("mobile-switch@example.com");
          await page.locator("header .brand").focus();

          let reachedLoginTab = false;
          for (let i = 0; i < 10; i++) {
            await page.keyboard.press("Tab");
            const active = await page.evaluate(() => document.activeElement?.getAttribute("data-testid"));
            if (active === "auth-tab-login") {
              reachedLoginTab = true;
              break;
            }
          }
          assert.equal(reachedLoginTab, true, `auth-tab-login must be reachable by Tab at ${width} ${colorScheme} ${reducedMotion}`);
          const loginFocusWidth = await page.getByTestId("auth-tab-login").evaluate((el) => Number.parseFloat(getComputedStyle(el).outlineWidth));
          assert.ok(loginFocusWidth >= 2, `visible focus ring required on auth-tab-login, got ${loginFocusWidth}px`);

          await page.keyboard.press("Tab");
          assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "auth-tab-register");
          const regFocusWidth = await page.getByTestId("auth-tab-register").evaluate((el) => Number.parseFloat(getComputedStyle(el).outlineWidth));
          assert.ok(regFocusWidth >= 2, `visible focus ring required on auth-tab-register, got ${regFocusWidth}px`);

          if (width === 390 && colorScheme === "dark" && reducedMotion === "no-preference") {
            await capture(page, "authmobile-focus-dark-390.png");
          }

          await page.keyboard.press("Enter");
          await page.waitForURL(`${site}/dang-ky`);
          assert.equal(await page.getByTestId("auth-shell").getAttribute("data-mode"), "register");
          assert.equal(await page.getByTestId("auth-tab-login").getAttribute("aria-pressed"), "false");
          assert.equal(await page.getByTestId("auth-tab-register").getAttribute("aria-pressed"), "true");
          assert.equal(await page.locator("#auth-heading").innerText(), "Tạo tài khoản");
          assert.equal(await emailInput.inputValue(), "mobile-switch@example.com");
          assert.equal(await page.evaluate(() => history.length), historyBefore, "mobile segmented switch must not add history entries");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          assert.equal(await page.locator(".auth-form-panel").evaluate((el) => el.hasAttribute("inert")), false);

          await page.getByTestId("auth-mobile-text-switch").focus();
          await page.keyboard.press("Enter");
          await page.waitForURL(`${site}/dang-nhap`);
          assert.equal(await page.getByTestId("auth-shell").getAttribute("data-mode"), "login");
          assert.equal(await page.getByTestId("auth-tab-login").getAttribute("aria-pressed"), "true");
          assert.equal(await page.getByTestId("auth-tab-register").getAttribute("aria-pressed"), "false");
          assert.equal(await page.locator("#auth-heading").innerText(), "Tiếp tục hành trình cùng SignVoice");
          assert.equal(await page.evaluate(() => history.length), historyBefore, "mobile text switch must not add history entries");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

          await page.goBack({ waitUntil: "commit" });
          await page.waitForURL(`${site}/`, { waitUntil: "commit" });
          assert.deepEqual(errors, [], `Console/page errors in mobile switch checks at ${width} ${colorScheme} ${reducedMotion}`);
        } finally {
          await context.close();
        }
      }
    }
    if (onWidthDone) await onWidthDone();
  }
  console.log("PASS mobile <=767px segmented & text switch at 320/360/390/430 x light/dark x reduced-motion on/off: keyboard reachable, visible focus, no new history entry, one Back leaves");
}

async function assertHeaderNoOverlapOrWrap(page, width) {
  const check = await page.evaluate((vw) => {
    const brand = document.querySelector(".site-header .brand")?.getBoundingClientRect();
    const actions = document.querySelector(".site-header .mast-actions")?.getBoundingClientRect();
    const desktopNav = document.querySelector(".site-header .desktop-navigation");
    const desktopVisible = desktopNav && getComputedStyle(desktopNav).display !== "none";
    const navLinks = desktopVisible
      ? Array.from(desktopNav.querySelectorAll("a")).map((a) => a.getBoundingClientRect())
      : [];
    return { brand, actions, desktopVisible, navLinks, scrollWidth: document.documentElement.scrollWidth, vw };
  }, width);
  assert.equal(check.scrollWidth, width, `scrollWidth ${check.scrollWidth} !== ${width}`);
  assert.ok(check.brand.left >= 0 && check.actions.right <= width, `header controls out of bounds at ${width}`);
  if (check.desktopVisible) {
    assert.equal(check.navLinks.length >= 5, true);
    assert.ok(check.brand.right <= check.navLinks[0].left + 0.5, `brand overlaps nav at ${width}: ${check.brand.right} > ${check.navLinks[0].left}`);
    for (let i = 0; i < check.navLinks.length; i++) {
      assert.ok(check.navLinks[i].height <= 50, `nav link wrapped at ${width}: height ${check.navLinks[i].height}`);
      if (i + 1 < check.navLinks.length) {
        assert.ok(check.navLinks[i].right <= check.navLinks[i + 1].left + 0.5, `nav links overlap at ${width}`);
      }
    }
    const lastLink = check.navLinks[check.navLinks.length - 1];
    assert.ok(lastLink.right <= check.actions.left + 0.5, `nav overlaps actions at ${width}: ${lastLink.right} > ${check.actions.left}`);
  }
}

async function assertSimulationHeadCentered(page, width) {
  const checks = await page.evaluate(() => {
    const pairs = [
      ["hero", ".demo-frame", ".demo-frame .hand-face-head", ".demo-frame .hand-face-shoulders"],
      ["camera", ".mockup-viewport", ".mockup-viewport .hand-face-head", ".mockup-viewport .hand-face-shoulders"],
      ["quiz", ".mockup-quiz-sim-box", ".mockup-quiz-sim-box .hand-face-head", ".mockup-quiz-sim-box .hand-face-shoulders"],
    ];
    return pairs.map(([name, containerSel, headSel, shouldersSel]) => {
      const container = document.querySelector(containerSel)?.getBoundingClientRect();
      const head = document.querySelector(headSel)?.getBoundingClientRect();
      const shoulders = document.querySelector(shouldersSel)?.getBoundingClientRect();
      const containerCx = container ? container.left + container.width / 2 : NaN;
      const headCx = head ? head.left + head.width / 2 : NaN;
      const shouldersCx = shoulders ? shoulders.left + shoulders.width / 2 : NaN;
      return {
        name,
        headDiff: Math.abs(headCx - containerCx),
        shouldersDiff: Math.abs(shouldersCx - containerCx),
      };
    });
  });
  for (const item of checks) {
    assert.ok(item.headDiff <= 4, `${item.name} head off-centre at ${width}px: diff ${item.headDiff.toFixed(2)}px > 4px`);
    assert.ok(item.shouldersDiff <= 4, `${item.name} shoulders off-centre at ${width}px: diff ${item.shouldersDiff.toFixed(2)}px > 4px`);
  }
  if ([1440, 768, 390, 320].includes(width)) {
    console.log(`HEAD_CENTRE ${width}px:`, JSON.stringify(checks.map((c) => ({
      name: c.name,
      headDiffPx: Number(c.headDiff.toFixed(2)),
      shouldersDiffPx: Number(c.shouldersDiff.toFixed(2)),
    }))));
  }
}

async function runLandingAndDictionaryChecks(browser, site) {
  for (const [width, height] of [
    [1920, 1080], [1440, 960], [1024, 900], [820, 1024], [768, 1024],
    [767, 1024], [720, 1024], [680, 960], [641, 960], [390, 844], [320, 844],
  ]) {
    for (const colorScheme of ["light", "dark"]) {
      if ([641, 680, 720, 767, 820, 1024, 1920].includes(width) && colorScheme === "light") continue;
      const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: "reduce" });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
        page.on("console", (msg) => {
          if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
        });
        await page.addInitScript(observeLayoutShift);
        await page.goto(`${site}/`, { waitUntil: "networkidle" });

        await assertHeaderNoOverlapOrWrap(page, width);
        await assertSimulationHeadCentered(page, width);
        const { cls, sources } = await page.evaluate(() => ({ cls: window.visualShift, sources: window.shiftSources }));
        if (cls !== 0) layoutShifts.push(`CLS ${cls.toFixed(4)} on / at ${width} (${colorScheme}): ${sources.join("; ")}`);

        if (width === 1440) {
          const headerMetrics = await page.evaluate(() => {
            const header = document.querySelector("header.site-header");
            const mast = document.querySelector(".site-header .mast");
            const logo = document.querySelector(".brand img");
            const navLink = document.querySelector(".desktop-navigation a");
            const toggle = document.querySelector(".theme-toggle");
            const login = document.querySelector(".mast-login");
            const pill = document.querySelector(".demo-frame .stage-demo-pill");
            return {
              headerHeight: header.getBoundingClientRect().height,
              mastWidth: mast.getBoundingClientRect().width,
              logoWidth: logo.getBoundingClientRect().width,
              navFontPx: Number.parseFloat(getComputedStyle(navLink).fontSize),
              toggleHeight: toggle.getBoundingClientRect().height,
              loginHeight: login.getBoundingClientRect().height,
              pillWidth: pill.getBoundingClientRect().width,
              pillHeight: pill.getBoundingClientRect().height,
            };
          });
          assert.ok(headerMetrics.headerHeight >= 76 && headerMetrics.headerHeight <= 88, `expected 76-88px header, got ${headerMetrics.headerHeight}`);
          assert.ok(headerMetrics.mastWidth > 1240, `expected wider desktop header container (>1240px), got ${headerMetrics.mastWidth}`);
          assert.ok(headerMetrics.logoWidth >= 36, `expected bigger logo mark (>=36px), got ${headerMetrics.logoWidth}`);
          assert.ok(headerMetrics.navFontPx >= 15.8, `expected >=16px nav link font, got ${headerMetrics.navFontPx}`);
          assert.ok(headerMetrics.toggleHeight >= 44 && headerMetrics.loginHeight >= 44, "expected >=44px theme toggle and login targets");
          assert.ok(headerMetrics.pillWidth >= 50 && headerMetrics.pillHeight <= 28, `expected horizontal Minh họa pill, got ${headerMetrics.pillWidth}x${headerMetrics.pillHeight}`);
          await capture(page.locator("header.site-header"), `polish12-header-after-landing-${colorScheme}-1440.png`);
        }

        // 1. No visible source-credit paragraphs inside <main> on landing; full credit in <footer>
        assert.equal(await page.locator(".proof-sources, .sample-credit").count(), 0, "landing must not repeat source-credit paragraphs inside main");
        assert.doesNotMatch(await page.locator("main").innerText(), /Nguồn video(?: mẫu)? tham khảo/);
        assert.ok((await page.locator("footer.site-footer").innerText()).includes(fullCreditText), "landing footer must carry full source credit with licenses");

        // 2. Hero-stage Xin chào 21-joint salute skeleton with centred face/head silhouette (no caption, small Minh họa badge, shared with camera & quiz mockups)
        assert.equal(await page.locator("#demo-word").innerText(), "Xin chào");
        assert.equal(await page.locator(".demo-caption").count(), 0, "demo-caption must be removed");
        assert.equal(await page.locator(".demo-frame .stage-demo-pill").innerText(), "Minh họa");
        assert.equal(await page.locator(".hand-face-head").count(), 3, "hero, camera mockup, and quiz mockup must all share the face/head silhouette");
        assert.equal(await page.locator(".hand-landmarks").count(), 3, "hero, camera mockup, and quiz mockup must all share the 21-joint hand simulation");
        const handGroup = page.locator(".demo-frame .hand-landmarks");
        assert.equal(await handGroup.evaluate((el) => getComputedStyle(el).animationName), "none");
        assert.equal(await handGroup.getAttribute("data-animating"), "false");

        // 3. Quan sát card uses nicer-framed chào mừng, while xin chào stays in quick-dict & #tu-dien-mau
        const stepExample = page.locator(".step-example");
        assert.equal(await stepExample.count(), 1);
        assert.match(await stepExample.innerText(), /chào mừng/i);
        assert.doesNotMatch(await stepExample.innerText(), /xin chào/i);
        const stepImg = stepExample.locator(".entry-preview");
        await stepImg.evaluate((img) => img.decode());
        assert.equal(await stepImg.evaluate((img) => getComputedStyle(img).objectPosition), "50% 18%");

        const quickDict = page.locator(".stage-quick-dict");
        assert.match(await quickDict.innerText(), /xin chào/i);

        if ([1440, 768, 390, 320].includes(width)) {
          await capture(page, `polish12-landing-${colorScheme}-${width}.png`);
        }

        const samples = page.locator("#tu-dien-mau");
        await samples.scrollIntoViewIfNeeded();
        await samples.locator(".entry-preview").evaluateAll((imgs) => Promise.all(imgs.map((img) => {
          img.loading = "eager";
          return img.decode();
        })));
        const sampleText = await samples.innerText();
        assert.match(sampleText, /xin chào/i);
        assert.match(sampleText, /cảm ơn/i);
        assert.match(sampleText, /tạm biệt/i);

        if (width === 1440 || width === 390) {
          await capture(page.locator(".story"), `polish12-cach-hoc-${colorScheme}-${width}.png`, { style: sectionCaptureStyle });
          await capture(samples, `polish12-samples-${colorScheme}-${width}.png`, { style: sectionCaptureStyle });
          await capture(page.locator(".feature-camera"), `polish12-camera-mockup-${colorScheme}-${width}.png`, { style: sectionCaptureStyle });
          await capture(page.locator(".feature-quiz"), `polish12-quiz-mockup-${colorScheme}-${width}.png`, { style: sectionCaptureStyle });
        }

        // Check detail & dictionary pages keep collapsed per-sign source info, enlarged header, no overflow, and full footer credit
        if (width === 1440 && colorScheme === "dark") {
          await samples.getByRole("link", { name: /xin chào/i }).first().click();
          await page.waitForURL("**/tu-dien/*");
          const sourceDetails = page.locator("details.source-details");
          assert.equal(await sourceDetails.count(), 1, "detail page must keep collapsed source-details");
          assert.equal(await sourceDetails.getAttribute("open"), null);
          assert.ok((await page.locator("footer.site-footer").innerText()).includes(fullCreditText));
          await capture(page.locator("header.site-header"), "polish12-header-after-detail-dark-1440.png");
          await capture(page, `polish12-detail-${colorScheme}-${width}.png`);
          await page.goto(`${site}/tu-dien`, { waitUntil: "networkidle" });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          await capture(page.locator("header.site-header"), "polish12-header-after-dictionary-dark-1440.png");
        }
        assert.deepEqual(errors, [], `Console/page errors on landing at ${width} ${colorScheme}`);
      } finally {
        await context.close();
      }
    }
  }

  // Verify live keyframe animation in no-preference mode, head centering, and capture 4 key poses of the Xin chào skeleton
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, colorScheme: "dark", reducedMotion: "no-preference" });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
      });
      await page.goto(`${site}/`, { waitUntil: "networkidle" });
      await assertSimulationHeadCentered(page, 1440);
      await page.waitForFunction(() => document.querySelector(".demo-frame .hand-landmarks")?.getAttribute("data-animating") === "true");
      const firstBones = await page.locator(".demo-frame .hand-bones").getAttribute("d");
      await page.waitForFunction(
        (prev) => document.querySelector(".demo-frame .hand-bones")?.getAttribute("d") !== prev,
        firstBones,
      );

      const demoFrame = page.locator(".demo-frame");
      const keyPoses = [
        ["polish12-hand-pose-1-rest.png", 0, 1],
        ["polish12-hand-pose-2-rise.png", 4, 5],
        ["polish12-hand-pose-3-forehead.png", 8, 10],
        ["polish12-hand-pose-4-salute.png", 14, 16],
      ];
      for (const [file, minPose, maxPose] of keyPoses) {
        await page.waitForFunction(
          ([lo, hi]) => {
            const idx = Number.parseInt(document.querySelector(".demo-frame .hand-landmarks")?.getAttribute("data-pose-index") || "-1", 10);
            return idx >= lo && idx <= hi;
          },
          [minPose, maxPose],
        );
        if (output || copyOutput) {
          const buf = await demoFrame.screenshot();
          saveShot(file, buf);
        }
      }
      assert.deepEqual(errors, [], "Console/page errors during live hand-demo animation");
    } finally {
      await context.close();
    }
  }
  console.log("PASS landing 320-1920 light+dark, centred head/shoulders (<=4px tolerance) + 21-joint Xin chào simulation across hero/camera/quiz, and polish12 captures");
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

async function runLighthouseAudits(site) {
  if (!lighthouse) return;
  const scores = { performance: [], accessibility: [], "best-practices": [], seo: [] };
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-lh-auth-"));
  try {
    for (let runIndex = 1; runIndex <= 3; runIndex++) {
      const outfile = path.join(tmpDir, `lh-auth-${runIndex}.json`);
      const audit = spawn(
        process.execPath,
        [
          lighthouse,
          `${site}/dang-nhap`,
          "--quiet",
          `--chrome-path=${chrome}`,
          "--chrome-flags=--headless=new --no-sandbox",
          "--only-categories=performance,accessibility,seo,best-practices",
          "--output=json",
          `--output-path=${outfile}`,
        ],
        { env: { ...process.env, CHROME_PATH: chrome }, stdio: "inherit", windowsHide: true },
      );
      const deadline = setTimeout(() => audit.kill(), 90000);
      try {
        assert.equal((await once(audit, "exit"))[0], 0, `Lighthouse run ${runIndex} exited non-zero`);
      } finally {
        clearTimeout(deadline);
      }
      const { categories, audits } = JSON.parse(fs.readFileSync(outfile, "utf8"));
      const runScores = Object.fromEntries(Object.entries(categories).map(([k, v]) => [k, Math.round(v.score * 100)]));
      if (runIndex === 1) {
        const failedSeo = (categories.seo?.auditRefs || [])
          .filter((ref) => audits[ref.id] && audits[ref.id].score !== null && audits[ref.id].score < 1)
          .map((ref) => ({ id: ref.id, weight: ref.weight, score: audits[ref.id].score, title: audits[ref.id].title }));
        console.log("Lighthouse SEO non-100 audits:", JSON.stringify(failedSeo));
      }
      console.log(`Lighthouse mobile run ${runIndex}/3 (/dang-nhap):`, JSON.stringify(runScores));
      for (const key of Object.keys(scores)) scores[key].push(runScores[key]);
    }
    const medians = Object.fromEntries(Object.entries(scores).map(([k, arr]) => [k, median(arr)]));
    console.log("Lighthouse mobile 3-run median (/dang-nhap):", JSON.stringify(medians));
    assert.ok(medians.performance >= 90, `Median Performance ${medians.performance} < 90`);
    assert.ok(medians.accessibility >= 95, `Median Accessibility ${medians.accessibility} < 95`);
    assert.ok(medians["best-practices"] >= 95, `Median Best Practices ${medians["best-practices"]} < 95`);
    if (medians.seo < 95) {
      console.warn(`WARN Median SEO ${medians.seo} < 95 (expected: auth routes are intentionally noindex/disallowed in robots.txt)`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function seedReferenceSamples(site) {
  const { DictionaryEntry } = backend("./dist/models/DictionaryEntry.model.js");
  const { Category } = backend("./dist/models/Category.model.js");
  const commId = "1123456789abcdef01234567";
  await Category.findOneAndUpdate(
    { _id: commId },
    { $set: { name: "Giao tiếp và câu hỏi", slug: "tham-khao-giao-tiep-va-cau-hoi", status: "ACTIVE" } },
    { upsert: true },
  );

  const libFile = path.join(root, ".runtime/speech-sign-library/shared-20261024/library.json");
  const wanted = ["chào mừng", "tạm biệt", "chúc mừng", "giúp đỡ", "cảm ơn", "xin chào"];
  const copied = [];
  let rows = fs.existsSync(libFile) ? JSON.parse(fs.readFileSync(libFile, "utf8")) : undefined;
  if (!rows) {
    // Without the reference library, the same words use the generated fixture media.
    const video = path.join(__dirname, "fixtures/sign.mp4");
    const image = path.join(__dirname, "fixtures/sign.jpg");
    const sha = createHash("sha256").update(fs.readFileSync(video)).digest("hex");
    const mediaDir = path.join(root, ".runtime/sign-library-media");
    fs.mkdirSync(mediaDir, { recursive: true });
    for (const name of [`${sha}.mp4`, ...[1, 2, 3, 4, 5].map((n) => `${sha}-${n}.jpg`)]) {
      const target = path.join(mediaDir, name);
      if (fs.existsSync(target)) continue;
      fs.copyFileSync(name.endsWith(".mp4") ? video : image, target);
      copied.push(target);
    }
    rows = wanted.map((word) => ({ word, source: "KhangCN/Video_VSL", source_url: "https://fixture.invalid/source", license: "apache-2.0", media_id: sha, source_sha256: sha }));
  }
  const docs = [];
  for (const [idx, word] of wanted.entries()) {
    const row = rows.find((r) => r.word.toLowerCase() === word);
    if (!row) continue;
    const kf = row.keyframe_index || 3;
    const sourceNote = row.source === "user_Dataset.tgz"
      ? "Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz). Archive không kèm văn bản giấy phép riêng."
      : `Nguồn: ${row.source} (${row.source_url}); giấy phép ${row.license}. Văn bản giấy phép: ${site}/sign-media/license/${row.license}.`;
    docs.push({
      word: row.word,
      categoryId: commId,
      createdBy: "2123456789abcdef01234567",
      difficulty: "BEGINNER",
      status: "PUBLISHED",
      publishedAt: new Date(2026, 0, 20 - idx),
      viewCount: 100 - idx * 10,
      definition: `Mẫu ký hiệu tham khảo cho “${row.word}”, theo nhãn trong dataset nguồn.`,
      videoUrl: `${site}/sign-media/${row.media_id}.mp4`,
      thumbnailUrl: `${site}/sign-media/${row.media_id}-${kf}.jpg`,
      imageUrls: [1, 2, 3, 4, 5].map((n) => `${site}/sign-media/${row.media_id}-${n}.jpg`),
      notes: `${sourceNote} Video bỏ âm thanh, chuyển H.264; 5 ảnh theo thứ tự thời gian. ${row.alias_of ? `Cụm hiển thị dùng chung mẫu “${row.alias_of}”. ` : ""}SHA256 gốc: ${row.source_sha256}.`,
      tags: ["mau-tham-khao"],
    });
  }
  if (docs.length) {
    await DictionaryEntry.insertMany(docs);
    await DictionaryEntry.init();
  }
  return () => { for (const file of copied) fs.rmSync(file, { force: true }); };
}

async function runWithOrigin(site) {
  const browser = await chromium.launch({
    executablePath: chrome,
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  try {
    await runOAuthBackCheck(browser, site);
    await runMatrixChecks(browser, site);
    await runMobileSwitchChecks(browser, site);
    await runTransitionAndInteractiveChecks(browser, site);
    await runLandingAndDictionaryChecks(browser, site);
  } finally {
    await browser.close();
  }
  await runLighthouseAudits(site);
  assertNoLayoutShift();
}

async function runStandalone() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-auth-ui-"));
  const apiPort = await findFreePort();
  const nextPort = await findFreePort();
  const site = `http://127.0.0.1:${apiPort}`;
  const nextOrigin = `http://127.0.0.1:${nextPort}`;
  const allow = /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$/i;
  const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => allow.test(key)));
  process.env = {
    ...safeEnv,
    NODE_ENV: "test",
    ...(mongoBinary && { MONGOMS_SYSTEM_BINARY: mongoBinary }),
    MONGOMS_RUNTIME_DOWNLOAD: "false",
    PORT: String(apiPort),
    SERVE_WEB: "true",
    WEB_BUILD_DIR: path.join(scratch, "flutter-web"),
    SIGNVOICE_ENV_FILE: path.join(scratch, "empty.env"),
    NEXT_PROXY_ENABLED: "true",
    NEXT_PROXY_ORIGIN: nextOrigin,
    PUBLIC_ORIGIN: site,
    CORS_ALLOWED_ORIGINS: site,
    OAUTH_FRONTEND_ORIGIN: site,
    PASSWORD_RESET_ORIGIN: site,
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: "fixture",
    SMTP_PASS: "fixture",
    SMTP_FROM: "no-reply@example.invalid",
    AI_PUBLIC_PROXY: "false",
    ANDROID_APP_LINK_SHA256: Array(32).fill("AA").join(":"),
    SWAGGER_ENABLED: "false",
    JWT_ACCESS_SECRET: "auth-ui-fixture-access-secret-32-chars",
    JWT_REFRESH_SECRET: "auth-ui-fixture-refresh-secret-32-chars",
    SESSION_CHAIN_MODE: "compat",
    SESSION_CHAIN_CONTROL_DB: "signvoice_test_control",
    SESSION_CHAIN_CONTROL_COLLECTION: "transitions",
  };
  const { MongoMemoryReplSet } = backend("mongodb-memory-server-core");
  const mongoose = backend("mongoose");
  const mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1, name: "rs0", ip: "127.0.0.1", dbPath: scratch },
    binary: { version: "7.0.24", systemBinary: mongoBinary },
  });
  let ingress;
  let next;
  let cleanupMedia;
  try {
    fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE, "");
    if (fs.existsSync(path.join(flutter, "main.dart.js"))) {
      fs.cpSync(flutter, process.env.WEB_BUILD_DIR, { recursive: true });
    } else {
      fs.mkdirSync(process.env.WEB_BUILD_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.WEB_BUILD_DIR, "index.html"), "<!doctype html><html><body></body></html>");
    }
    const mongodPid = mongo.servers?.[0]?.instanceInfo?.instance?.mongodProcess?.pid;
    await mongoose.connect(mongo.getUri("signvoice_auth_ui"));
    cleanupMedia = await seedReferenceSamples(site);

    const { createApp } = backend("./dist/app.js");
    let currentApp = await createApp();
    ingress = createServer({ keepAliveTimeout: 30_000 }, (req, res) => currentApp(req, res)).listen(apiPort, "127.0.0.1");
    await once(ingress, "listening");
    next = spawn(
      process.execPath,
      [require.resolve(path.join(root, "node_modules/next/dist/bin/next")), "start", "--hostname", "127.0.0.1", "--port", String(nextPort)],
      {
        cwd: path.join(root, "apps/website"),
        stdio: "inherit",
        windowsHide: true,
        env: { ...safeEnv, NODE_ENV: "production", API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: "true" },
      },
    );
    console.log("Started isolated servers:", { mongodPid, nextPid: next.pid, site, nextOrigin });
    await waitFor(`${nextOrigin}/health`);

    const browser = await chromium.launch({
      executablePath: chrome,
      ignoreDefaultArgs: ["--disable-back-forward-cache"],
    });
    try {
      await runOAuthBackCheck(browser, site);
      await runMatrixChecks(browser, site, async () => { currentApp = await createApp(); });
      currentApp = await createApp();
      await runMobileSwitchChecks(browser, site, async () => { currentApp = await createApp(); });
      currentApp = await createApp();
      await runTransitionAndInteractiveChecks(browser, site);
      currentApp = await createApp();
      await runLandingAndDictionaryChecks(browser, site);
    } finally {
      await browser.close();
    }
    currentApp = await createApp();
    await runLighthouseAudits(site);

    if (runAuthE2e) {
      currentApp = await createApp();
      const authE2e = spawn(process.execPath, [path.join(__dirname, "auth.cjs")], {
        stdio: "inherit",
        windowsHide: true,
        env: {
          ...safeEnv,
          W3_LOCAL_ORIGIN: site,
          WEB_AUTH_DISPOSABLE_DATABASE: "1",
          ...(playwrightPath && { W3_PLAYWRIGHT: playwrightPath }),
          ...(chrome && { W3_CHROME: chrome }),
        },
      });
      const [code] = await once(authE2e, "exit");
      assert.equal(code, 0, "e2e/auth.cjs failed");
    }
    assertNoLayoutShift();
  } finally {
    if (next && next.exitCode === null) {
      const closed = once(next, "exit");
      next.kill();
      await closed;
      console.log("Stopped Next PID:", next.pid);
    }
    if (ingress) {
      ingress.closeAllConnections();
      await new Promise((resolve) => ingress.close(resolve));
    }
    await mongoose.disconnect().catch(() => {});
    await mongo.stop();
    cleanupMedia?.();
    fs.rmSync(scratch, { recursive: true, force: true });
    console.log("Cleaned isolated workspace:", scratch);
  }
}

(localSite ? runWithOrigin(localSite) : runStandalone()).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
