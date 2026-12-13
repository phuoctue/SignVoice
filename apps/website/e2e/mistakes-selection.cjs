// Local API fixtures only; never connects to a database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const npxDir = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
function findNpxModule(name) {
  if (!fs.existsSync(npxDir)) return undefined;
  for (const entry of fs.readdirSync(npxDir)) {
    const candidate = path.join(npxDir, entry, "node_modules", name);
    if (fs.existsSync(candidate)) return candidate;
  }
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || findNpxModule("playwright") || "playwright");
const chromePath = process.env.W3_CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find(fs.existsSync);
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3212";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname));
const screenshotDir = process.env.P2_SCREENSHOTS || "";
const id = (number) => number.toString(16).padStart(24, "0");
const user = { _id: id(100), id: id(100), displayName: "P2 Fixture", role: "USER",
  email: "p2@example.invalid", accountType: "LOCAL", status: "ACTIVE", isGuest: false };
const items = Array.from({ length: 21 }, (_, index) => ({
  entryId: id(index + 1), word: index === 0 || index === 20 ? "Xin chào" : `Từ ${index + 1}`,
  topicId: id(index === 20 ? 102 : 101), topicName: index === 20 ? "Trang hai" : "Trang một",
  attempts: 2, misses: 1, missRate: 50, resolved: false, latestMatched: false,
  lastWrongAt: "2026-12-13T00:00:00.000Z", lastReviewedAt: null,
  definition: "", notes: "", usageExample: "", imageUrls: [],
}));

async function run(browser, width) {
  console.log(`Checking ${width}px`);
  const context = await browser.newContext({ viewport: { width, height: 900 }, locale: "vi-VN" });
  context.setDefaultTimeout(15000);
  const posts = [];
  const unexpected = [];
  const errors = [];
  try {
    // Existing app-session fixtures seed identity hints; selections stay in React state.
    await context.addInitScript((uid) => {
      if (location.origin === "null") return;
      localStorage.setItem("flutter.user_id", JSON.stringify(uid));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
    }, user.id);
    await context.route("**/api/v1/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const api = url.pathname.slice(7);
      if (process.env.P2_DEBUG) console.log(req.method(), api, url.search);
      const reply = (data) => route.fulfill({ json: { success: true, data } });
      if (api === "/auth/refresh") return reply({ accessToken: "fixture-token" });
      if (api === "/auth/me" || api === "/users/profile") return reply(user);
      if (api === "/users/settings") return reply({ notificationsEnabled: true, avatarColor: 0 });
      if (api === "/users/me/deletion-request") return reply({ status: "NONE" });
      if (api === "/users/notifications") return reply({ items: [], unread: 0 });
      if (["/rewards", "/rewards/equipment", "/rewards/unseen", "/users/navigation-counts", "/realtime"].includes(api)) {
        return reply({ items: [], unseen: 0, unread: 0 });
      }
      if (api === "/learning/mistakes") {
        const page = Number(url.searchParams.get("page"));
        return reply({ items: page === 2 ? items.slice(20) : items.slice(0, 20), windowDays: 90,
          counts: { total: 21, unresolved: 21, resolved: 0 },
          pagination: { page, pageSize: 20, total: 21, totalPages: 2 } });
      }
      if (api === "/learning/mistakes/sentences") return reply({ items: [], windowDays: 7,
        counts: { total: 0, unresolved: 0, resolved: 0, unavailable: 0 },
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
      if (api === "/learning/mistakes/practice" && req.method() === "POST") {
        posts.push(req.postDataJSON());
        // Keep the notebook mounted to verify that a failed start preserves selections.
        return route.fulfill({ status: 503, json: { success: false, error: { code: "SERVICE_UNAVAILABLE" } } });
      }
      unexpected.push(`${req.method()} ${api}`);
      return route.fulfill({ status: 404, json: { success: false, error: { code: "FIXTURE_UNHANDLED" } } });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${site}/app/tu-dien/so-loi`, { waitUntil: "domcontentloaded" });
    console.log(`Loaded ${width}px notebook`);
    const rows = page.getByTestId("mistakes-list");
    const selected = page.getByTestId("mistakes-selected-list");
    const waitPage = async (count) => {
      if (process.env.P2_DEBUG) console.log("Waiting for page rows", count);
      await page.waitForFunction((n) => document.querySelectorAll('[data-testid="mistakes-list"] input').length === n,
        count, { timeout: 15000, polling: 100 });
    };
    const countSelected = async (count) => {
      if (process.env.P2_DEBUG) console.log("Waiting for selections", count);
      await page.waitForFunction((n) => document.querySelectorAll('[data-testid="mistakes-selected-list"] li').length === n,
        count, { timeout: 15000, polling: 100 });
    };
    await waitPage(20).catch(async (error) => {
      console.error({ url: page.url(), body: await page.locator("body").innerText(), unexpected, errors });
      throw error;
    });
    const storageBefore = await page.evaluate(() => ({ ...localStorage }));
    await rows.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: "Trang sau", exact: true }).click();
    await waitPage(1);
    await rows.getByRole("checkbox").check();
    await countSelected(2);
    assert.deepEqual(await selected.locator("li").evaluateAll((els) => els.map((el) => el.dataset.entryId)), [id(1), id(21)]);
    assert.equal(await selected.getByText("Xin chào", { exact: true }).count(), 2);
    await page.getByTestId("mistakes-filter-all").click();
    await countSelected(2);
    const remove = selected.getByRole("button", { name: "Bỏ chọn từ Xin chào, chủ đề Trang một", exact: true });
    await page.keyboard.press("Tab");
    await remove.focus();
    const focus = await remove.evaluate((el) => ({ active: document.activeElement === el,
      style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth }));
    assert.ok(focus.active && focus.style !== "none" && parseFloat(focus.width) >= 2, "Visible keyboard focus");
    if (screenshotDir) {
      fs.mkdirSync(screenshotDir, { recursive: true });
      await page.screenshot({ path: path.join(screenshotDir, `P2-${width}.png`), fullPage: true });
    }
    await page.keyboard.press("Enter");
    await countSelected(1);
    assert.equal(await page.locator("#mistakes-selection-heading").evaluate((el) => document.activeElement === el), true);
    assert.equal(await rows.getByRole("checkbox").isChecked(), true);
    await page.getByTestId("mistakes-practice-btn").click();
    await page.getByTestId("mistakes-start-error").waitFor();
    assert.deepEqual(posts, [{ entryIds: [id(21)], limit: 1 }]);
    await countSelected(1);
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), storageBefore, "Selection never writes localStorage");

    await selected.getByRole("button").focus();
    await page.keyboard.press("Space");
    await countSelected(0);
    assert.equal(await page.locator("#mistakes-heading").evaluate((el) => document.activeElement === el), true);
    await page.getByRole("button", { name: "Trang trước", exact: true }).click();
    await waitPage(20);
    await page.getByRole("button", { name: "Chọn trang này", exact: true }).click();
    await countSelected(20);
    await page.getByRole("button", { name: "Trang sau", exact: true }).click();
    await waitPage(1);
    assert.equal(await rows.getByRole("checkbox").isDisabled(), true, "21st word disabled");
    await page.getByRole("button", { name: "Chọn trang này", exact: true }).click();
    await countSelected(20);
    await page.getByTestId("mistakes-practice-btn").click();
    await page.waitForFunction(() => document.querySelector('[data-testid="mistakes-practice-btn"]')?.disabled === false);
    assert.deepEqual(posts[1], { entryIds: items.slice(0, 20).map((item) => item.entryId), limit: 20 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    assert.equal(overflow, false, "No horizontal overflow");
    await page.reload();
    await waitPage(20);
    await countSelected(0);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, [], "All API requests handled by fixtures");
    console.log(`PASS ${width}px: cross-page duplicate names, keyboard removal/focus, filters, POST, 20 limit, reload, storage`);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  try { for (const width of [360, 1280]) await run(browser, width); }
  finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
