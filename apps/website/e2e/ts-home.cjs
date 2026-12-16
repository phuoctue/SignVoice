// Home-only fixture audit; no backend or database is contacted.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
function findModule(name) {
  const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, "node_modules", name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || findModule("playwright"));
const { fixtures } = require("./web-performance.cjs");
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3477";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname));
const insights = "/api/v1/learning/insights?days=7&page=1";
const progress = "/api/v1/learning/progress?page=1&stage=ALL";
const queue = "/api/v1/learning/review/queue";
const popular = "/api/v1/dictionary/popular?limit=6";
const conversations = "/api/v1/conversations?page=1&limit=20";
const pageReads = [insights, progress, queue, popular, conversations];

(async () => {
  const browser = await chromium.launch({ headless: true,
    executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  try {
    for (const scenario of ["mobile", "keyboard", "offline", "new-user", "desktop", "no-observer"]) {
      const context = await browser.newContext({ viewport: { width: scenario === "desktop" ? 1440 : 360, height: 800 } });
      try {
        await fixtures(context);
        if (scenario === "no-observer") await context.addInitScript(() => { delete window.IntersectionObserver; });
        // A caught-up learner requires no cursor, long-streak or REVIEW enrichment.
        await context.route("**/api/v1/learning/progress?**", route => {
          const summary = { total: 34, remembered: 34, learning: 0, review: 0, sentenceReview: 0 };
          return route.fulfill({ json: { success: true, data: {
            items: scenario === "new-user" ? [] : [{ topic: { _id: "0000000000000000000007d0", name: "Giao tiếp" }, summary }],
            summary: scenario === "new-user" ? { total: 0, remembered: 0, learning: 0, review: 0, sentenceReview: 0 } : summary,
            pagination: { page: 1, pages: 1, total: scenario === "new-user" ? 0 : 1 },
          } } });
        });
        if (scenario === "new-user") await context.route("**/api/v1/learning/insights?**", route => route.fulfill({
          json: { success: true, data: { today: { newWords: 0, reviewedWords: 0 },
            goals: { newWords: 5, reviewWords: 5 }, activity: [], items: [], daily: [] } },
        }));
        const reads = [], errors = [];
        const page = await context.newPage();
        page.on("pageerror", error => errors.push(error.message));
        page.on("request", request => {
          const url = new URL(request.url());
          if (request.method() === "GET" && url.pathname.startsWith("/api/v1/")) reads.push(url.pathname + url.search);
        });
        await page.goto(site + "/app");
        await page.getByTestId("app-home").waitFor();
        await page.waitForTimeout(1200);
        const counted = () => reads.filter(p => pageReads.includes(p));
        if (["mobile", "keyboard", "offline"].includes(scenario)) {
          assert.deepEqual(counted(), [insights, progress, queue], `${scenario}: core order/count`);
          assert.ok(await page.locator(".home-features").boundingBox(), "communication cards retained");
        }
        if (scenario === "keyboard") {
          // Tab through the real links; their focus scrolls the section into view.
          for (let i = 0; i < 40; i++) {
            await page.keyboard.press("Tab");
            if (await page.locator('.home-dictionary a:focus').count()) break;
          }
          assert.equal(await page.locator('.home-dictionary a:focus').count(), 1);
          await page.waitForFunction(() => !document.querySelector('[data-testid="home-dictionary-loading"]'));
          assert.equal(await page.locator('.home-dictionary a:focus').count(), 1, "loading keeps focus");
        }
        if (scenario === "offline") {
          // Routed fixtures bypass Chromium's offline network; fail these transports explicitly.
          await context.route("**/api/v1/dictionary/popular?**", route => route.abort("internetdisconnected"));
          await context.route("**/api/v1/conversations?**", route => route.abort("internetdisconnected"));
          await context.setOffline(true);
          await page.getByTestId("home-history").scrollIntoViewIfNeeded();
          await page.getByTestId("home-dictionary").scrollIntoViewIfNeeded();
          await page.getByTestId("home-dictionary-error").waitFor({ timeout: 20000 });
          await page.getByTestId("home-history-error").waitFor({ timeout: 20000 });
          await context.setOffline(false);
          await context.unroute("**/api/v1/dictionary/popular?**");
          await context.unroute("**/api/v1/conversations?**");
          await page.getByTestId("home-dictionary-error").getByRole("button").click();
          await page.waitForFunction(() => !document.querySelector('[data-testid="home-dictionary-loading"]'));
          assert.equal(await page.getByTestId("home-dictionary-error").count(), 0, "dictionary retry recovers");
        } else {
          if (scenario === "new-user") {
            assert.ok(reads.some(p => p.startsWith("/api/v1/learning/topics?")), "new learner still reads starter topics");
          }
          if (scenario === "desktop" || scenario === "no-observer") {
            assert.equal(counted().length, 5, `${scenario}: eager fallback`);
          }
          await page.getByTestId("home-history").scrollIntoViewIfNeeded();
          await page.getByTestId("home-dictionary").scrollIntoViewIfNeeded();
          await page.waitForTimeout(500);
          assert.equal(counted().length, 5, `${scenario}: total after scrolling`);
          assert.equal(new Set(counted()).size, 5, `${scenario}: no duplicate calls`);
          // The session guard intentionally reloads BFCache pages to verify access.
          // Count the new document separately: each path must still be read once.
          const beforeRestore = counted().length;
          await Promise.all([page.waitForEvent("load"), page.evaluate(() => {
            window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
          })]);
          await page.getByTestId("app-home").waitFor();
          await page.getByTestId("home-history").scrollIntoViewIfNeeded();
          await page.getByTestId("home-dictionary").scrollIntoViewIfNeeded();
          await page.waitForTimeout(500);
          const restored = counted().slice(beforeRestore);
          assert.equal(restored.length, 5, `${scenario}: restored document count`);
          assert.equal(new Set(restored).size, 5, `${scenario}: restore does not duplicate`);
        }
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ scenario, pageReads: counted(), extraReads: reads.filter(p => !pageReads.includes(p)) }));
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
