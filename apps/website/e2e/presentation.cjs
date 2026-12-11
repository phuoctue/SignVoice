// Anonymous, read-only presentation acceptance. APIs and media are local fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { fixtures } = require("./web-performance.cjs");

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
const imageDir = process.env.TEACHP0_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";
const words = ["Mẹ", "Cha"].map((word, index) => ({
  _id: String(index + 2).repeat(24), word, definition: index ? "Người cha trong gia đình." : "Người mẹ trong gia đình.",
  categoryId: { _id: topic, name: "Gia đình" }, videoUrl: `/sign-media/${"b".repeat(64)}.mp4`,
  reviewStatus: index ? undefined : "UNREVIEWED", contentSource: "AI_DRAFT",
  meaningEn: { text: index ? "Father" : "Mother", source: index ? "EDITOR" : "AI_DRAFT", status: index ? "APPROVED" : "DRAFT", updatedAt: "2026-12-10T00:00:00Z" },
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
  fs.mkdirSync(imageDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const kind of ["shared", "topic"]) for (const [width, height, theme] of [[390, 844, "light"], [390, 844, "dark"], [360, 640, "light"], [1440, 900, "light"]]) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce" });
      const page = await context.newPage();
      const writes = [];
      await context.route("**/api/**", route => {
        if (route.request().method() !== "GET") writes.push(route.request().method());
        return route.fulfill({ json: kind === "topic" ? { success: true, data: words, pagination: { total: 2 } } : { success: true, data: { collection: { _id: topic, name: "Gia đình" }, items: words, pagination: { total: 2, pages: 1, page: 1 } } } });
      });
      await context.route("**/sign-media/**", route => route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" }));
      const url = kind === "shared" ? `${origin}/bo-suu-tap/chia-se/${code}?follow=1&sign=2` : `${origin}/tu-dien/trinh-chieu?categoryId=${topic}&follow=1&sign=2`;
      await page.goto(url);
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
      assert.equal(await page.locator(".present-settings").isVisible(), false);
      assert.equal(await page.locator(".present-share").count(), 0);
      assert.equal(await page.locator("video").evaluate(video => video.autoplay), false);
      for (const selector of ["video", ".present-word h2", ".present-navigation button"]) {
        for (const element of await page.locator(selector).all()) {
          const box = await element.boundingBox();
          assert.ok(box.y >= 0 && box.y + box.height <= height, `${width}: ${selector} fits viewport`);
          if (selector.includes("button")) assert.ok(box.height >= 44);
        }
      }
      await audit(page, `T3/${width}/${theme}`);
      await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
      await page.screenshot({ path: path.join(imageDir, `T3-VI-${kind}-${width}-${theme}.png`), fullPage: true });
      await page.getByRole("button", { name: "Ký hiệu trước", exact: true }).click();
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get("sign"), "1");
      await page.reload();
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      await page.goto(url.replace("sign=2", "sign=99999"));
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get("sign"), "2");
      if (kind === "shared") await page.getByRole("link", { name: "Lưu bản sao để ôn", exact: true }).waitFor();
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `T3/${width}/${theme}/200%`);
      const teacherUrl = url.replace("follow=1&sign=2", kind === "shared" ? "present=1" : "");
      await page.goto(teacherUrl);
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      await page.locator("h1").focus();
      await page.keyboard.press("ArrowRight");
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      await page.locator(".present-footer details > summary").click();
      const studentLink = await page.locator(".present-share a").getAttribute("href");
      assert.equal(new URL(studentLink, origin).href, url);
      await page.goto(new URL(studentLink, origin).href);
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      assert.deepEqual(writes, []);
      await context.close();
      console.log(`PASS T3/${kind}/${width}/${theme}: viewport, deep link, reload, clamp, read-only, reduced motion, axe, 200%`);
    }
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
      await context.addInitScript(() => {
        Math.random = () => 0;
        Object.defineProperty(navigator, "connection", { value: { saveData: true, effectiveType: "2g" } });
      });
      const page = await context.newPage();
      await page.clock.install();
      let status = 200;
      const reads = [];
      let releaseNext;
      const nextReady = new Promise(resolve => { releaseNext = resolve; });
      await context.route("**/api/**", async route => {
        const number = Number(new URL(route.request().url()).searchParams.get("page") || 1);
        reads.push(number);
        if (number === 2) await nextReady;
        const items = Array.from({ length: number === 3 ? 5 : 10 }, (_, index) => ({
          _id: (number * 10 + index).toString(16).padStart(24, "0"), word: `Sign ${(number - 1) * 10 + index + 1}`,
          videoUrl: `/sign-media/${String(number * 10 + index).padStart(64, "0")}.mp4`,
        }));
        await route.fulfill({ status, json: { success: status === 200, data: { collection: { _id: topic, name: "Fixture" }, items, pagination: { total: 25, pages: 3, page: number } } } });
      });
      const videos = [];
      await context.route("**/sign-media/**", route => {
        videos.push(route.request().url());
        return route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" });
      });
      await page.goto(`${origin}/bo-suu-tap/chia-se/${code}?present=1`);
      await page.getByTestId("present-term").waitFor();
      await page.waitForFunction(() => document.querySelector(".present-media video")?.readyState >= 1);
      assert.equal(new Set(videos).size, 1, "data saver does not preload the next video");
      await page.locator("h1").focus();
      for (let n = 0; n < 10; n++) await page.keyboard.press("PageDown");
      await page.clock.fastForward(3_001);
      await page.getByText(/Mạng đang chậm/).waitFor();
      assert.equal(await page.getByTestId("present-term").innerText(), "Sign 10", "slow boundary keeps the slide");
      releaseNext();
      await page.getByTestId("present-term").filter({ hasText: "Sign 11" }).waitFor();
      await page.keyboard.press("PageUp");
      await page.getByTestId("present-term").filter({ hasText: /^Sign 10$/ }).waitFor();
      assert.ok((await page.locator(".present-share a").getAttribute("href")).endsWith("sign=10"), "sharing after crossing backwards uses the last sign on the previous page");
      await page.keyboard.press("PageDown");
      await page.getByTestId("present-term").filter({ hasText: /^Sign 11$/ }).waitFor();
      await page.getByRole("button", { name: "Tải trước cả bộ", exact: true }).click();
      await page.getByText("Đã tải 25/25", { exact: true }).waitFor();
      assert.deepEqual(reads, [1, 2, 3], "preload reads each page once without boundary revalidation");
      await page.evaluate(() => {
        window.testHidden = true;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => window.testHidden });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.clock.fastForward(240_000);
      await page.evaluate(() => { window.testHidden = false; document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
      assert.equal(reads.length, 3, "short tab switches do not refresh");
      await page.evaluate(() => { window.testHidden = true; document.dispatchEvent(new Event("visibilitychange")); });
      await page.clock.fastForward(300_000);
      const returned = page.waitForResponse(response => response.url().includes("/api/v1/shared-collections/"));
      await page.evaluate(() => { window.testHidden = false; document.dispatchEvent(new Event("visibilitychange")); });
      await returned;
      assert.equal(reads.length, 4, `returning after five minutes revalidates: ${JSON.stringify(reads)}`);
      await context.setOffline(true);
      await page.getByText(/Đang mất mạng/).waitFor();
      assert.equal(await page.getByTestId("present-term").innerText(), "Sign 11");
      await page.screenshot({ path: path.join(imageDir, "T4-network-offline.png"), fullPage: true });
      await context.setOffline(false);
      status = 429;
      await page.clock.fastForward(5_001);
      await page.getByRole("button", { name: "Làm mới nội dung", exact: true }).click();
      await page.getByText(/Chưa tải được nội dung mới/).waitFor();
      assert.equal(await page.getByTestId("present-term").innerText(), "Sign 11");
      await page.getByRole("button", { name: "Làm mới nội dung", exact: true }).click();
      assert.equal(reads.length, 5, "manual refresh cannot bypass 429 cooldown");
      await page.clock.fastForward(60_000);
      status = 404;
      await page.getByRole("button", { name: "Làm mới nội dung", exact: true }).click();
      await page.locator(".present-state[role=alert]").waitFor();
      assert.equal(await page.getByTestId("present-term").count(), 0, "404 clears loaded slides");
      await audit(page, "T4/390/offline-429-404");
      status = 200;
      reads.length = 0;
      await page.goto(`${origin}/bo-suu-tap/chia-se/${code}`);
      await page.getByTestId("shared-public-words").waitFor();
      await page.getByRole("button", { name: "Trang sau", exact: true }).click();
      await page.getByText("Sign 11", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Trang trước", exact: true }).click();
      await page.getByText("Sign 1", { exact: true }).waitFor();
      assert.deepEqual(reads, [1, 2], "shared catalogue also reuses session pages");
      await page.clock.fastForward(5_001);
      status = 404;
      await page.getByRole("button", { name: "Làm mới nội dung", exact: true }).click();
      await page.locator(".shared-problem [role=alert]").waitFor();
      assert.equal(await page.getByTestId("shared-public-words").count(), 0, "catalogue clears revoked pages");
      await context.close();
      console.log("PASS T4: slow boundary, preload all, data saver, shared slide/catalogue cache, five-minute return, offline, 429 cooldown, 404");
    }
    if (process.argv.includes("--follow-along")) return;
    if (process.env.T4_ONLY) return;
    const focusViewports = process.env.T1_BEFORE ? [[1440, 900], [390, 844]] : [[1366, 768], [1280, 720], [1920, 1080], [1440, 900], [390, 844]];
    for (const [width, height] of process.env.T1_SKIP_FOCUS || process.argv.includes("--presentation") ? [] : focusViewports) for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      let releaseNext;
      let nextRequested;
      const requested = new Promise(resolve => { nextRequested = resolve; });
      const ready = new Promise(resolve => { releaseNext = resolve; });
      await context.route("**/api/**", async route => {
        assert.equal(route.request().method(), "GET");
        const number = Number(new URL(route.request().url()).searchParams.get("page") || 1);
        if (number === 2) { nextRequested(); await ready; }
        const items = Array.from({ length: number === 3 ? 5 : 10 }, (_, i) => ({
          ...words[0], _id: (number * 10 + i).toString(16).padStart(24, "0"), word: `Ký hiệu ${(number - 1) * 10 + i + 1}`,
          definition: "", instructionText: "", reviewStatus: undefined, contentSource: "HUMAN", meaningEn: undefined,
        }));
        await route.fulfill({ json: { success: true, data: { collection: { _id: topic, name: "Gia đình" }, items, pagination: { total: 25, pages: 3, page: number } } } });
      });
      await context.route("**/sign-media/**", route => route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" }));
      await page.goto(`${origin}/bo-suu-tap/chia-se/${code}?present=1`);
      await page.getByTestId("present-term").waitFor();
      await page.getByRole("button", { name: "Chế độ lớp học", exact: true }).click();
      await page.waitForFunction(() => document.querySelector(".present-media video")?.readyState >= 2);
      await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
      if (process.env.T1_BEFORE) {
        await page.screenshot({ path: path.join(imageDir, `T1-VI-${width}-${theme}-before.png`), fullPage: true });
        console.log("BASELINE", width, theme, await page.evaluate(() => ({ height: innerHeight, scrollHeight: document.documentElement.scrollHeight })));
        await context.close();
        continue;
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), `T1 ${width}/${theme}: fits viewport`);
      const bounds = await page.locator(".present-media video").boundingBox();
      const stage = await page.locator(".present-stage").boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= height, "whole video above fold");
      assert.ok(bounds.height >= stage.height * .6, "video uses at least 60% of stage height");
      if (width === 390) {
        const term = await page.getByTestId("present-term").boundingBox();
        assert.ok(bounds.y >= term.y + term.height, "mobile video follows the word");
      }
      await audit(page, `T1 ${width}/${theme}`);
      await page.screenshot({ path: path.join(imageDir, `T1-VI-${width}-${theme}-focus.png`), fullPage: true });
      await page.locator(".present-exit").focus();
      for (const selector of ["[data-answers-hidden]", '[aria-controls="present-settings"]', ".present-link-chip summary"]) {
        await page.keyboard.press("Tab");
        assert.ok(await page.evaluate(selector => document.activeElement.matches(selector), selector), `header focus order: ${selector}`);
      }
      await page.locator("h1").focus();
      for (let i = 0; i < 6; i++) await page.keyboard.press("PageDown");
      assert.equal(await page.locator(".present-navigation [role=status]").innerText(), "Ký hiệu 7/25");
      await page.keyboard.press("PageDown");
      await requested;
      assert.equal(await page.locator(".present-navigation [role=status]").innerText(), "Ký hiệu 8/25");
      await page.keyboard.press("PageDown"); await page.keyboard.press("PageDown");
      await page.keyboard.press("PageDown");
      assert.equal(await page.getByTestId("present-term").innerText(), "Ký hiệu 10", "slow page keeps current sign visible");
      releaseNext();
      await page.getByTestId("present-term").filter({ hasText: "Ký hiệu 11" }).waitFor();
      await page.keyboard.press("PageUp");
      await page.getByTestId("present-term").filter({ hasText: "Ký hiệu 10" }).waitFor();
      await page.evaluate(() => {
        window.presentationBlanks = 0;
        window.presentationLoadingFlashes = 0;
        new MutationObserver(() => {
          if (!document.querySelector('[data-testid="present-term"]')) window.presentationBlanks++;
          if (document.querySelector('.present-stage[aria-busy="true"]')) window.presentationLoadingFlashes++;
        }).observe(document.querySelector(".presentation"), { childList: true, subtree: true, attributes: true });
      });
      await page.keyboard.press("PageDown");
      await page.getByTestId("present-term").filter({ hasText: "Ký hiệu 11" }).waitFor();
      assert.equal(await page.evaluate(() => window.presentationBlanks), 0, "cached page transition never blanks the stage");
      assert.equal(await page.evaluate(() => window.presentationLoadingFlashes), 0, "prefetched page never shows a loading state");
      await page.keyboard.press("c");
      await page.getByRole("checkbox", { name: "Chữ cực lớn", exact: true }).waitFor();
      await audit(page, `T1 ${width}/${theme}/settings`);
      await page.keyboard.press("c");
      assert.equal(await page.getByRole("checkbox", { name: "Chữ cực lớn", exact: true }).isVisible(), false);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `T1 ${width}/${theme}/200%`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS T1 ${width}x${height}/${theme}: viewport, video, clicker, page boundary, settings shortcut, 200%, axe`);
    }
    if (process.env.T1_ONLY || process.env.T1_BEFORE) return;
    // T2: create a collection, add a library sign, then prepare and present using the keyboard.
    for (const locale of process.argv.includes("--presentation") ? [] : ["vi", "en"]) for (const width of [390, 1440]) for (const theme of ["light", "dark"]) {
      const copy = require(`../messages/${locale}/appDictionary.ts`).default;
      const prefix = locale === "en" ? "/en" : "";
      const ownerPath = `${prefix}/app/tu-dien/bo-suu-tap/${topic}`;
      const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
      await context.addInitScript(value => localStorage.setItem("signvoice-theme", value), theme);
      await fixtures(context);
      let created = false, populated = false, sharing = false;
      const writes = [];
      await context.route("**/api/v1/sign-collections{,/**,?*}", async route => {
        const req = route.request(), url = new URL(req.url());
        const base = "/api/v1/sign-collections";
        const collection = { _id: topic, name: "Bộ dạy thử", wordCount: populated ? 2 : 0, libraryWordCount: populated ? 2 : 0, personalWordCount: 0, shareCode: sharing ? code : "" };
        if (req.method() !== "GET") writes.push(`${req.method()} ${url.pathname}`);
        if (url.pathname === base && req.method() === "POST") {
          created = true;
          return route.fulfill({ json: { success: true, data: { _id: topic } } });
        }
        if (url.pathname === base) return route.fulfill({ json: { success: true, data: { items: created ? [collection] : [], pagination: { total: created ? 1 : 0, page: 1, pages: 1 } } } });
        if (url.pathname.endsWith("/share")) {
          assert.equal(req.method(), "POST");
          sharing = req.postDataJSON().enabled;
          return route.fulfill({ json: { success: true, data: { shareCode: sharing ? code : "", discoveryRequested: false } } });
        }
        if (url.pathname.endsWith("/entries")) {
          assert.deepEqual(req.postDataJSON().entryIds, [words[0]._id]);
          populated = true;
          return route.fulfill({ json: { success: true, data: {} } });
        }
        const items = populated || url.pathname.endsWith("/candidates") ? words : [];
        return route.fulfill({ json: { success: true, data: { collection, items, pagination: { total: items.length, page: 1, pages: 1 } } } });
      });
      await context.route("**/sign-media/**", route => route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" }));
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      async function enter(locator) { await locator.focus(); await page.keyboard.press("Enter"); }
      await page.goto(`${origin}${prefix}/app/tu-dien/bo-suu-tap`);
      await enter(page.getByRole("button", { name: copy.createCollection, exact: true }));
      await page.getByRole("textbox", { name: copy.collectionNameLabel, exact: true }).fill("Bộ dạy thử");
      await enter(page.getByRole("button", { name: copy.saveCollection, exact: true }));
      await page.waitForURL(origin + ownerPath);
      await page.getByText(copy.collectionEmptyHint, { exact: true }).waitFor();
      await enter(page.getByRole("button", { name: copy.shareCollectionAction, exact: true }));
      const dialog = page.getByRole("dialog");
      await dialog.getByText(copy.shareEmptyWarning, { exact: true }).waitFor();
      for (const label of [copy.presentAction, copy.enableSharing]) {
        const button = dialog.getByRole("button", { name: label, exact: true });
        assert.equal(await button.isDisabled(), true);
        assert.equal(await button.getAttribute("aria-describedby"), "collection-share-empty");
      }
      await audit(page, `T2/${locale}/${width}/${theme}/empty`);
      await enter(dialog.getByRole("button", { name: copy.close, exact: true }));
      await enter(page.getByRole("button", { name: copy.addWords, exact: true }));
      await enter(page.getByRole("link", { name: copy.chooseFromLibrary, exact: true }));
      await page.getByRole("checkbox", { name: "Mẹ", exact: true }).focus();
      await page.keyboard.press("Space");
      await enter(page.locator(".collection-picker-footer button"));
      await page.waitForURL(origin + ownerPath);
      await enter(page.getByRole("button", { name: copy.shareCollectionAction, exact: true }));
      await dialog.getByText(copy.sharePublicWarning, { exact: true }).waitFor();
      const guide = dialog.getByRole("link", { name: copy.teacherGuideTitle, exact: true });
      assert.equal(await guide.getAttribute("href"), `${prefix}/huong-dan-giao-vien`);
      assert.equal(await dialog.getByRole("link", { name: copy.presentAction, exact: true }).getAttribute("href"), ownerPath + "?present=1");
      assert.equal(sharing, false, "presenting does not require public sharing");
      await enter(dialog.getByRole("link", { name: copy.presentAction, exact: true }));
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      await enter(page.locator(".present-exit"));
      await page.waitForURL(origin + ownerPath);
      await enter(page.getByRole("button", { name: copy.shareCollectionAction, exact: true }));
      await enter(dialog.getByRole("button", { name: copy.enableSharing, exact: true }));
      await dialog.locator(".collection-visible-code code").filter({ hasText: code }).waitFor();
      assert.equal(await dialog.locator("details").count(), 0);
      await enter(dialog.getByRole("button", { name: copy.copyLink, exact: true }));
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${origin}${prefix}/bo-suu-tap/chia-se/${code}`);
      await audit(page, `T2/${locale}/${width}/${theme}/share`);
      await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
      await page.getByText(locale === "vi" ? "Đã sao chép liên kết." : "Link copied.", { exact: true }).waitFor({ state: "hidden" });
      await dialog.evaluate(element => { element.scrollTop = 0; });
      if (locale === "vi") {
        await page.screenshot({ path: path.join(imageDir, `T2-VI-${width}-${theme}-share.png`), fullPage: true });
        if (width === 1440 && theme === "light") await dialog.screenshot({ path: path.join(imageDir, "T2-VI-share-detail.png") });
      }
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `T2/${locale}/${width}/${theme}/share/200%`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      await enter(guide);
      await page.getByRole("heading", { name: copy.teacherPrepTitle, exact: true }).waitFor();
      assert.equal(await page.locator(".teacher-guide-prep li").count(), 4);
      for (const key of ["teacherGuideRegionalBody", "teacherGuideGrammarBody", "teacherGuideExpertBody"]) await page.getByText(copy[key], { exact: true }).waitFor();
      await audit(page, `T2/${locale}/${width}/${theme}/guide`);
      if (locale === "vi") await page.screenshot({ path: path.join(imageDir, `T2-VI-${width}-${theme}-guide.png`), fullPage: true });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `T2/${locale}/${width}/${theme}/guide/200%`);
      await page.goto(`${origin}${prefix}/app/tu-dien`);
      // TODO(teacher-only guide redesign): restore entry-point coverage once the teacher journey is defined.
      console.log(`SKIP T2 ${locale}/${width}/${theme}: teacher-guide link on dictionary pending teacher-only redesign`);
      if (locale === "vi") await page.screenshot({ path: path.join(imageDir, `T2-VI-${width}-${theme}-hub.png`), fullPage: true });
      assert.deepEqual(writes, [`POST /api/v1/sign-collections`, `POST /api/v1/sign-collections/${topic}/entries`, `POST /api/v1/sign-collections/${topic}/share`]);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS T2 ${locale}/${width}/${theme}: create, empty reason, add, keyboard share/present, visible code, locale/host, guide, 200%, axe`);
    }
    if (process.env.T2_ONLY) return;
    const remembered = await browser.newContext();
    await remembered.addCookies([{ name: "signvoice-locale", value: "en", url: origin }]);
    const guide = await remembered.newPage();
    await remembered.route("**/api/**", route => route.fulfill({ status: 404, body: "local fixture only" }));
    await guide.goto(`${origin}/huong-dan-giao-vien`);
    assert.equal(await guide.locator("html").getAttribute("lang"), "vi", "Vietnamese guide URL overrides a remembered English locale");
    await remembered.close();
    for (const locale of process.env.PRESENTOWN_ONLY ? [] : ["vi", "en"]) for (const width of [390, 1440]) for (const kind of ["shared", "topic"]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "no-preference" });
      await context.addInitScript(() => { Math.random = () => 0; });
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
          collection: { _id: topic, name: "Gia đình", userId: "private-owner" }, items: words,
          pagination: { total: 2, pages: 1, page: 1 },
        } : words, pagination: { total: 2, limit: 20, skip: 0 } };
        await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(status === 200 ? body : { success: false }) });
      });
      let mediaReady = false;
      await context.route("**/sign-media/**", route => mediaReady
        ? route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" })
        : route.fulfill({ status: 404, body: "fixture media failure" }));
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
      const english = page.locator(".present-options input[type=checkbox]");
      assert.equal(await english.isChecked(), false, `${label}: English meanings default off`);
      assert.equal(await page.locator(".english-meaning-text").count(), 0);
      assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
      assert.equal(await page.locator("h1").evaluate(element => element === document.activeElement), true, "entry focus");
      assert.equal((await page.locator("main").innerText()).includes("private-"), false);
      const regressionFailures = [];
      if (await page.evaluate(() => window.motionFlashes) !== 0) regressionFailures.push("NIT-4: reduced-motion note flashed");
      const toggle = page.locator(".presentation button[data-answers-hidden]");
      if (await toggle.getAttribute("aria-pressed") !== null) regressionFailures.push("NIT-3: changing label also exposes pressed state");
      const before = await toggle.innerText();
      await toggle.click();
      assert.notEqual(await toggle.innerText(), before);
      assert.equal(await page.getByTestId("present-term").innerText() === "Mẹ", false);
      assert.equal((await page.locator(".present-stage").innerText()).includes(words[0].definition), false);
      assert.equal(await page.locator(".english-meaning-text").count(), 0);
      await toggle.click();
      await english.check();
      await page.getByText("Mother", { exact: true }).waitFor();
      await page.getByTestId("vsl-disclaimer").waitFor();
      await english.uncheck();
      assert.equal(await page.locator(".english-meaning-text").count(), 0);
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

      if (locale === "vi") {
        const classroom = page.getByRole("button", { name: "Chế độ lớp học", exact: true });
        await classroom.focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("c");
        assert.equal(await classroom.getAttribute("aria-pressed"), "true");
        assert.equal(await english.isChecked(), false, "classroom mode keeps English meanings off");
        assert.equal(await page.locator(".english-meaning-text").count(), 0);
        await english.check();
        await page.getByText("Mother", { exact: true }).waitFor();
        await page.getByTestId("vsl-disclaimer").waitFor();
        const large = page.getByRole("checkbox", { name: "Chữ cực lớn", exact: true });
        const contrast = page.getByRole("checkbox", { name: "Tương phản cao", exact: true });
        assert.equal(await large.isChecked(), true);
        assert.equal(await contrast.isChecked(), true);
        await page.locator(".present-link-chip summary").click();
        const share = page.locator(".present-link-chip .present-share");
        await share.waitFor();
        assert.equal(await share.locator("code").count(), kind === "shared" ? 1 : 0);
        if (kind === "shared") assert.equal(await share.locator("code").innerText(), code);
        const studentUrl = kind === "shared" ? `${origin}${prefix}/bo-suu-tap/chia-se/${code}?follow=1&sign=1` : `${origin}${prefix}/tu-dien/trinh-chieu?categoryId=${topic}&follow=1&sign=1`;
        assert.equal(await share.locator("a").getAttribute("href"), new URL(studentUrl).pathname + new URL(studentUrl).search);
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await share.getByRole("button").click();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), studentUrl);
        await page.locator(".present-warnings summary").focus();
        await page.keyboard.press("Enter");
        await page.getByText("Cần chuyên gia kiểm tra · Đối chiếu nội dung trước khi dạy.", { exact: true }).waitFor();
        await page.getByText(/Nghĩa tiếng Anh có bản dịch máy\/bản nháp/).waitFor();
        await large.uncheck();
        assert.equal(await page.locator("main").getAttribute("data-large-text"), "false");
        await large.check();
        await contrast.uncheck();
        assert.equal(await page.locator("main").getAttribute("data-high-contrast"), "false");
        await contrast.check();
        mediaReady = true;
        await page.locator(".present-media button").click();
        await page.waitForFunction(() => document.querySelector(".present-media video")?.readyState >= 2);
        await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
        for (const theme of ["light", "dark"]) {
          const currentTheme = await page.evaluate(() => document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
          if (currentTheme !== theme) await page.getByRole("button", { name: "Đổi giao diện sáng hoặc tối" }).click();
          assert.equal(await page.locator("main").evaluate(element => getComputedStyle(element).backgroundColor), theme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)");
          await audit(page, `${label}/classroom/${theme}`);
          await page.locator("h1").focus();
          await page.screenshot({ path: path.join(imageDir, `TEACHP0-VI-${width}-${theme}-${kind}.png`), fullPage: true });
        }
        await toggle.click();
        assert.equal((await page.locator(".present-stage").innerText()).includes(words[0].definition), false);
        assert.equal(await page.locator(".english-meaning-text").count(), 0);
        assert.equal(await page.locator(".present-media figcaption").innerText(), "Đoán ký hiệu");
        await page.locator("h1").focus();
        await page.keyboard.press("ArrowRight");
        await page.locator(".present-warnings summary").click();
        await page.getByText(/Nội dung gốc từ AI/).waitFor();
        assert.equal(await page.locator(".present-warnings").getByText(/Cần chuyên gia/).count(), 0);
        await page.keyboard.press("ArrowLeft");
        await toggle.click();
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        await audit(page, `${label}/classroom/200%`);
        await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        await classroom.click();
        assert.equal(await classroom.getAttribute("aria-pressed"), "false");
        assert.equal(await page.locator(".present-classroom-options").count(), 0);
        assert.equal(await page.locator("main").getAttribute("data-large-text"), "false");
        assert.equal(await page.locator("main").getAttribute("data-high-contrast"), "false");
      }

      // Initial 429 can be retried, while revoked 404 has no retry.
      status = 429;
      await page.reload();
      await page.locator(".present-state[role=alert] button").waitFor();
      await audit(page, `${label}/429`);
      status = 200;
      await page.clock.fastForward(75_000);
      if (kind === "shared") await page.locator(".present-state button").click();
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      // Shared viewers do not poll. Explicit revalidation still retains stale slides and clears 404.
      status = 429;
      const count = requests;
      await page.clock.fastForward(60_000);
      if (kind === "shared") {
        assert.equal(requests, count, "students do not poll");
        await page.locator(".present-network button").last().click();
      }
      await page.waitForFunction(() => document.querySelector(".present-status[role=status]"));
      assert.equal(requests, count + 1);
      assert.equal(await page.getByTestId("present-term").innerText(), "Mẹ");
      status = 404;
      await page.clock.fastForward(75_000);
      if (kind === "shared") await page.locator(".present-network button").last().click();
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
    for (const width of [390, 1440]) for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, colorScheme: theme, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
      await fixtures(context);
      let sharing = false;
      let denied = false;
      const writes = [];
      const ownerPath = `/app/tu-dien/bo-suu-tap/${topic}`;
      await context.route("**/api/v1/sign-collections/**", async route => {
        const request = route.request();
        const url = new URL(request.url());
        assert.ok(request.headers().authorization, "owner reads require the authenticated session");
        if (request.method() !== "GET") writes.push(request.method() + " " + url.pathname);
        if (denied) return route.fulfill({ status: 403, json: { success: false } });
        if (url.pathname.endsWith("/share")) {
          assert.equal(request.method(), "POST");
          sharing = request.postDataJSON().enabled;
          return route.fulfill({ json: { success: true, data: { shareCode: sharing ? code : "", discoveryRequested: false } } });
        }
        return route.fulfill({ json: { success: true, data: {
          collection: { _id: topic, name: "Gia đình", wordCount: 3, libraryWordCount: 2, personalWordCount: 1, shareCode: sharing ? code : "" },
          items: [...words.map(word => ({ ...word, reviewStatus: word.reviewStatus ? "CHANGES_REQUESTED" : undefined, isPersonal: false, personalNote: "private-note" })),
            { _id: "9".repeat(24), word: "private-personal", isPersonal: true, definition: "private-definition" }],
          pagination: { total: 3, pages: 1, page: 1 },
        } } });
      });
      await context.route("**/sign-media/**", route => route.fulfill({ path: path.join(__dirname, "fixtures/sign.mp4"), contentType: "video/mp4" }));
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(origin + ownerPath);
      await page.getByRole("link", { name: "Trình chiếu", exact: true }).click();
      await page.getByTestId("present-term").filter({ hasText: "Mẹ" }).waitFor();
      assert.equal(await page.getByTestId("presentation").getAttribute("data-classroom"), "true");
      await page.locator(".present-warnings summary").click();
      await page.getByText("Cần chuyên gia kiểm tra · Đối chiếu nội dung trước khi dạy.", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Cài đặt · C", exact: true }).click();
      assert.equal(await page.getByRole("checkbox", { name: "Chữ cực lớn", exact: true }).isChecked(), true);
      await page.locator(".present-link-chip summary").click();
      const share = page.locator(".present-link-chip .present-share");
      await share.getByText("Bật chia sẻ để học viên cùng mở", { exact: true }).waitFor();
      assert.equal(await share.locator("a, code").count(), 0, "unshared owner URL must never be offered to students");
      assert.equal((await page.getByTestId("presentation").innerText()).includes("private-"), false);
      assert.deepEqual(writes, [], "entering presentation never enables sharing");
      await page.waitForFunction(() => document.querySelector(".present-media video")?.readyState >= 2);
      await audit(page, `owner/${width}/${theme}/unshared`);
      await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
      await page.screenshot({ path: path.join(imageDir, `PRESENTOWN-VI-${width}-${theme}-unshared.png`), fullPage: true });
      await page.getByRole("button", { name: "Toàn màn hình", exact: true }).click();
      await page.waitForFunction(() => Boolean(document.fullscreenElement));
      await share.getByRole("button", { name: "Bật chia sẻ", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      assert.equal(await page.evaluate(() => document.fullscreenElement), null, "share dialog is visible after leaving fullscreen");
      assert.deepEqual(writes, [], "opening the existing share dialog does not enable sharing");
      await dialog.getByRole("button", { name: "Bật chia sẻ", exact: true }).click();
      await dialog.getByRole("button", { name: "Sao chép liên kết", exact: true }).waitFor();
      await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
      await share.locator("code").filter({ hasText: code }).waitFor();
      await share.getByRole("button", { name: "Sao chép liên kết", exact: true }).click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${origin}/bo-suu-tap/chia-se/${code}?follow=1&sign=1`);
      await audit(page, `owner/${width}/${theme}/shared`);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `owner/${width}/${theme}/200%`);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      await page.screenshot({ path: path.join(imageDir, `PRESENTOWN-VI-${width}-${theme}-shared.png`), fullPage: true });
      await page.locator("h1").focus();
      await page.keyboard.press("ArrowRight");
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      assert.equal(await page.locator(".present-navigation button").last().isDisabled(), true, "personal words are excluded from navigation");
      await page.locator(".present-exit").click();
      await page.waitForURL(origin + ownerPath);
      await page.getByRole("link", { name: "Trình chiếu", exact: true }).waitFor();
      await page.goto(`${origin}${ownerPath}?present=1`);
      await page.getByTestId("present-term").waitFor();
      await page.locator(".present-link-chip summary").click();
      await share.locator("code").waitFor();
      denied = true;
      await page.reload();
      await page.locator(".present-state[role=alert]").waitFor();
      assert.equal(await page.getByTestId("present-term").count(), 0, "denied owner data is cleared");
      assert.equal(await page.locator(".present-link-chip .present-share").count(), 0);
      assert.deepEqual(writes, [`POST /api/v1/sign-collections/${topic}/share`]);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS PRESENTOWN VI/${width}/${theme}: owner entry, private data excluded, sharing opt-in, copy, exit, denied access, axe`);
    }
    for (const width of [390, 1440]) for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, reducedMotion: "reduce" });
      await context.addInitScript(value => localStorage.setItem("signvoice-theme", value), theme);
      const page = await context.newPage();
      await context.route("**/api/**", route => route.fulfill({ status: 404, body: "local fixture only" }));
      await page.goto(`${origin}/huong-dan-giao-vien`);
      await page.getByRole("heading", { name: "Hướng dẫn cho giáo viên", exact: true }).waitFor();
      assert.equal(await page.locator(".teacher-guide-steps > li").count(), 3);
      assert.equal(await page.getByRole("link", { name: "Mở bộ sưu tập của tôi", exact: true }).getAttribute("href"), "/app/tu-dien/bo-suu-tap");
      await audit(page, `guide/${width}/${theme}`);
      await page.addStyleTag({ content: "nextjs-portal { display: none; }" });
      await page.screenshot({ path: path.join(imageDir, `TEACHP0-VI-${width}-${theme}-guide.png`), fullPage: true });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await audit(page, `guide/${width}/${theme}/200%`);
      await context.close();
      console.log(`PASS teacher guide VI/${width}/${theme}: content, links, 200% text, axe`);
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
