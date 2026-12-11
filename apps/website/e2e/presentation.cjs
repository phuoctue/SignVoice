// Anonymous, read-only presentation acceptance. APIs and media are local fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function installed(name) {
  const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, "node_modules", name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || installed("playwright"));
const axe = fs.readFileSync(process.env.W3_AXE || installed("axe-core/axe.min.js"), "utf8");
const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3199";
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname), "loopback only");
const code = "a".repeat(32);
const topic = "1".repeat(24);
const words = ["Mẹ", "Cha"].map((word, index) => ({
  _id: String(index + 2).repeat(24), word, definition: `Definition ${index}`,
  categoryId: { _id: topic, name: "Family" }, videoUrl: `/sign-media/${"b".repeat(64)}.mp4`,
  meaningEn: { text: index ? "Father" : "Mother", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00Z" },
  notes: "private-notes", updatedBy: "private-reviewer",
}));

async function audit(page, label) {
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => (await window.axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
  })).violations.map(value => ({ id: value.id, targets: value.nodes.map(node => node.target) })));
  assert.deepEqual(violations, [], `${label}: axe`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no horizontal overflow`);
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const locale of ["vi", "en"]) for (const width of [390, 1440]) for (const kind of ["shared", "topic"]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "no-preference" });
      const page = await context.newPage();
      await page.clock.install();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      let status = 200;
      let requests = 0;
      const writes = [];
      await context.route("**/api/**", async route => {
        const request = route.request();
        if (request.method() !== "GET") writes.push(request.method() + " " + request.url());
        assert.equal(request.headers().authorization, undefined, "anonymous request");
        assert.equal(request.headers().cookie, undefined, "credentials omitted");
        requests++;
        const body = { success: true, data: kind === "shared" ? {
          collection: { _id: topic, name: "Family", userId: "private-owner" }, items: words,
          pagination: { total: 2, pages: 1, page: 1 },
        } : words, pagination: { total: 2, limit: 20, skip: 0 } };
        await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(status === 200 ? body : { success: false }) });
      });
      await context.route("**/sign-media/**", route => route.fulfill({ status: 404, body: "fixture media failure" }));
      // Observe the first commit too: checking after hydration alone misses the reduced-motion flash.
      await context.addInitScript(() => {
        window.motionFlashes = 0;
        new MutationObserver(records => {
          for (const record of records) for (const node of record.addedNodes) {
            if (node instanceof Element && (node.matches(".present-motion-note") || node.querySelector(".present-motion-note")) &&
                !matchMedia("(prefers-reduced-motion: reduce)").matches) window.motionFlashes++;
          }
        }).observe(document, { childList: true, subtree: true });
      });
      const prefix = locale === "en" ? "/en" : "";
      const url = origin + prefix + (kind === "shared" ? `/bo-suu-tap/chia-se/${code}?present=1` : `/tu-dien/trinh-chieu?categoryId=${topic}`);
      const label = `${locale}/${width}/${kind}`;
      await page.goto(url);
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
      assert.equal(await page.locator("h1").evaluate(element => element === document.activeElement), true, "entry focus");
      assert.equal((await page.locator("main").innerText()).includes("private-"), false);
      const regressionFailures = [];
      if (await page.evaluate(() => window.motionFlashes) !== 0) regressionFailures.push("NIT-4: reduced-motion note flashed");
      const toggle = page.locator(".present-options button");
      if (await toggle.getAttribute("aria-pressed") !== null) regressionFailures.push("NIT-3: changing label also exposes pressed state");
      const before = await toggle.innerText();
      await toggle.click();
      assert.notEqual(await toggle.innerText(), before);
      assert.equal(await page.getByTestId("present-term").innerText() === "Mẹ", false);
      assert.equal((await page.locator(".present-stage").innerText()).includes("Definition 0"), false);
      assert.equal(await page.locator(".english-meaning-text").count(), 0);
      await toggle.click();
      await page.locator("input[type=checkbox]").check();
      await page.getByText("Mother", { exact: true }).waitFor();
      await page.locator("h1").focus();
      await page.keyboard.press("ArrowRight");
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      await page.keyboard.press("PageUp");
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      // Check media retry remounts the video after a local failure.
      await page.locator(".present-media [role=alert]").waitFor();
      await page.evaluate(() => { window.mediaAttempts = 0; new MutationObserver(records => {
        for (const record of records) for (const node of record.addedNodes) if (node instanceof HTMLVideoElement || node instanceof Element && node.querySelector("video")) window.mediaAttempts++;
      }).observe(document.querySelector(".present-media"), { childList: true, subtree: true }); });
      await page.locator(".present-media button").click();
      await page.waitForFunction(() => window.mediaAttempts > 0);
      await audit(page, label);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `${label}/200% text`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      if (width === 1440) {
        // 720 CSS pixels gives the desktop reflow of a 1440px window at 200% browser zoom.
        await page.setViewportSize({ width: 720, height: 500 });
        await audit(page, `${label}/200% desktop zoom reflow`);
        await page.setViewportSize({ width, height: 1000 });
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.locator(".present-motion-note").waitFor();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.locator(".present-motion-note").waitFor({ state: "detached" });
      await page.locator("h1").focus();
      await page.keyboard.press("Escape");
      // Escape must not navigate, including after the browser has left full screen.
      await page.waitForTimeout(200);
      if (page.url() !== url) regressionFailures.push("NIT-1: Escape exited presentation");
      assert.deepEqual(regressionFailures, [], label);

      // Initial 429 can be retried, while revoked 404 has no retry.
      status = 429;
      await page.reload();
      await page.locator(".present-state[role=alert] button").waitFor();
      await audit(page, `${label}/429`);
      status = 200;
      await page.locator(".present-state button").click();
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      // SF-1 remains fixed: revalidation preserves the slide, then revocation clears it.
      status = 429;
      const count = requests;
      await page.clock.fastForward(60_000);
      await page.waitForFunction(() => document.querySelector(".present-options [role=status]"));
      assert.equal(requests, count + 1);
      assert.equal(await page.getByTestId("present-term").innerText(), "Mẹ");
      status = 404;
      await page.clock.fastForward(60_000);
      await page.locator(".present-state[role=alert]").waitFor();
      assert.equal(await page.locator(".present-state button").count(), 0);
      assert.equal(await page.getByTestId("present-term").count(), 0);
      await page.clock.resume();
      await audit(page, `${label}/404`);
      assert.deepEqual(writes, [], "viewer never writes");
      assert.deepEqual(errors, [], "no browser exceptions");
      await page.locator(".present-exit").click();
      await page.waitForURL(value => !value.searchParams.has("present") && !value.pathname.endsWith("trinh-chieu"));
      await context.close();
      console.log(`PASS ${label}: keyboard, hidden answers, motion, media retry, 429/404, noindex/read-only, 200% text, axe`);
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
