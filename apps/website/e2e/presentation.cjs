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
  categoryId: { _id: topic, name: "Gia đình" }, videoUrl: `/sign-media/65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470.mp4`,
  reviewStatus: index ? undefined : "UNREVIEWED", contentSource: "AI_DRAFT",
  meaningEn: { text: index ? "Father" : "Mother", source: index ? "EDITOR" : "AI_DRAFT", status: index ? "APPROVED" : "DRAFT", updatedAt: "2026-12-10T00:00:00Z" },
  notes: "private-notes", captionRegion: "top", updatedBy: "private-reviewer",
}));

async function audit(page, label) {
  await page.evaluate(axe);
  const violations = await page.evaluate(async () => (await window.axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
  })).violations.map(value => ({ id: value.id, targets: value.nodes.map(node => node.target) })));
  assert.deepEqual(violations, [], `${label}: axe`);
  const overflow = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
    elements: [...document.querySelectorAll("body *")].map(element => ({ tag: element.tagName, className: element.className?.baseVal ?? element.className, right: element.getBoundingClientRect().right, width: element.getBoundingClientRect().width })).filter(element => element.right > innerWidth + 1) }));
  if (overflow.scrollWidth > overflow.width + 1) {
    console.error(label, JSON.stringify(overflow));
    await page.screenshot({ path: path.join(imageDir, "TEACHUI-overflow.png"), fullPage: true });
  }
  assert.ok(overflow.scrollWidth <= overflow.width + 1, `${label}: no horizontal overflow`);
}

async function run() {
  fs.mkdirSync(imageDir, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
  try {
    for (const kind of process.argv.includes("--teachui-only") ? [] : ["shared", "topic"]) for (const [width, height, theme] of [[390, 844, "light"], [390, 844, "dark"], [360, 640, "light"], [1440, 900, "light"]]) {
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
      assert.equal(await page.locator(".present-share").count(), 0, "public viewers have no classroom sharing tools");
      await page.goto(url);
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      assert.deepEqual(writes, []);
      await context.close();
      console.log(`PASS T3/${kind}/${width}/${theme}: viewport, deep link, reload, clamp, read-only, reduced motion, axe, 200%`);
    }
    if (!process.argv.includes("--teachui-only")) {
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
      assert.equal(await page.locator(".present-navigation [role=status]").innerText(), "Ký hiệu 10/25");
      await page.keyboard.press("PageDown");
      await page.getByTestId("present-term").filter({ hasText: /^Sign 11$/ }).waitFor();
      await page.getByRole("button", { name: "Cài đặt · C", exact: true }).click();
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

    await require('./presentation-live.cjs').liveFollow(browser, origin, fixtures, audit);
    if (process.argv.includes("--follow-along")) return;
    // The public guide is now an introduction; the private guide is covered below.
    console.log("SKIP T2 legacy guide/dictionary entry: moved to teacher-only /app/giao-vien/huong-dan (covered by TEACHUI)");
    for (const width of [1440, 390].filter(value => !process.env.TEACHUI_WIDTH || value === Number(process.env.TEACHUI_WIDTH))) for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: "reduce" });
      await fixtures(context);
      let teacher = true;
      let shared = false;
      const writes = [];
      const session = 'c'.repeat(32), presentationPositions = [];
      let liveState, ended = false;
      await context.route('**/api/v1/presentations**', route => {
        const request = route.request();
        if (request.method() === 'DELETE') {ended = true; return route.fulfill({status: 204});}
        if (request.method() === 'POST') ended = false;
        const body = request.postDataJSON();
        presentationPositions.push(body.position);
        liveState = {...liveState, ...body, version: (liveState?.version ?? 0) + 1};
        return route.fulfill({status: request.method() === 'POST' ? 201 : 200, json: {success: true,
          data: {id: session, ...require('./presentation-question.cjs').publicQuestion(liveState, words, code, session)}}});
      });
      await context.route("**/api/v1/auth/me", route => route.fulfill({ json: { success: true, data: {
        id: (9999).toString(16).padStart(24, "0"), displayName: "Giáo viên", isGuest: false, role: "USER", permissions: teacher ? ["teacher:use"] : [],
      } } }));
      await context.route("**/api/v1/teachers/me", route => route.fulfill({json: {success: true, data: null}}));
      await context.route('**/api/v1/teachers/onboarding', route => route.fulfill({json: {success: true, data: {understood: false}}}));
      await context.route("**/api/v1/sign-collections**", route => {
        const req = route.request();
        const url = new URL(req.url());
        assert.ok(req.headers().authorization, "owner reads require a verified session");
        if (req.method() !== "GET") writes.push(req.method() + " " + url.pathname);
        if (url.pathname.endsWith("/share")) {
          shared = req.postDataJSON().enabled;
          return route.fulfill({ json: { success: true, data: { shareCode: shared ? code : "", discoveryRequested: false } } });
        }
        const collection = { _id: topic, name: "Gia đình", wordCount: 3, libraryWordCount: 2, personalWordCount: 1, shareCode: shared ? code : "" };
        const data = url.pathname === "/api/v1/sign-collections" ? { items: [collection], pagination: { total: 1, page: 1, pages: 1 } } : {
          collection, items: [...words.map(word => ({ ...word, isPersonal: false })), { _id: "9".repeat(24), word: "private-personal", isPersonal: true }], pagination: { total: 3, page: 1, pages: 1 },
        };
        return route.fulfill({ json: { success: true, data } });
      });
      await context.route("**/api/v1/shared-collections/**", route => {
        if (new URL(route.request().url()).pathname.endsWith('/events')) return route.fulfill({contentType: 'text/event-stream',
          body: ended ? 'event: ended\ndata: {}\n\n' : `event: position\ndata: ${JSON.stringify(require('./presentation-question.cjs').publicQuestion(liveState, words, code, session))}\n\n`});
        return route.fulfill({ json: { success: true, data: { collection: { _id: topic, name: "Gia đình" }, items: words, pagination: { total: 2, page: 1, pages: 1 } } } });
      });
      await context.route('**/api/v1/collection-teaching/**', route => {
        const req = route.request(), p = new URL(req.url()).pathname;
        assert.ok(req.headers().authorization, 'teaching reads require a verified session');
        if (p.endsWith('/owned')) return route.fulfill({json: {success: true, data: {items: [{_id: topic, name: 'Gia đình', wordCount: 3, libraryWordCount: 2, personalWordCount: 1, shareCode: shared ? code : ''}], pagination: {total: 1, page: 1, pages: 1}}}});
        if (p.endsWith('/permissions')) {
          assert.equal(req.method(), 'PATCH'); assert.deepEqual(req.postDataJSON(), {allowSaveForLearning: false, allowTeaching: false});
          writes.push(`PATCH ${p}`); return route.fulfill({json: {success: true, data: {allowSaveForLearning: false, allowTeaching: false}}});
        }
        if (p.endsWith('/granted')) return route.fulfill({json: {success: true, data: {items: [], page: 1, pages: 1}}});
        return route.fulfill({json: {success: true, data: {collection: {_id: topic, name: 'Gia đình', wordCount: 2, libraryWordCount: 2, shareCode: shared ? code : ''}, items: words, pagination: {total: 2, page: 1, pages: 1}, readOnly: false, attribution: '', shareCode: shared ? code : ''}}});
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const shot = async name => {
        await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
        await page.addStyleTag({ content: "nextjs-portal { display:none; }" });
        await audit(page, `TEACHUI/${width}/${theme}/${name}`);
        await page.screenshot({ path: path.join(imageDir, `TEACHUI-VI-${width}-${theme}-${name}.png`), fullPage: true });
        if (["prepare", "mask-hidden", "private-guide", "access-denied"].includes(name)) {
          await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
          await audit(page, `TEACHUI/${width}/${theme}/${name}/200%`);
          await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        }
      };
      await page.goto(`${origin}/app/giao-vien`);
      await page.getByRole("heading", { name: "Bộ dạy học của tôi", exact: true }).waitFor();
      await page.getByRole("link", { name: "Giáo viên", exact: true }).waitFor();
      await shot("overview");
      await page.getByRole("link", { name: "Dạy bộ này", exact: true }).click();
      await page.getByRole("checkbox", { name: "Cha", exact: true }).waitFor();
      await page.getByRole("checkbox", { name: "Mẹ", exact: true }).uncheck();
      await page.getByText("Đã chọn 1/2 ký hiệu", { exact: true }).waitFor();
      await page.getByRole("checkbox", { name: "Cha", exact: true }).uncheck();
      assert.equal(await page.getByRole("button", { name: "Bắt đầu trình chiếu", exact: true }).isDisabled(), true);
      await page.getByRole("checkbox", { name: "Cha", exact: true }).check();
      await page.getByRole("radio", { name: /Đố lớp/ }).check();
      await page.getByRole("checkbox", { name: "Chia sẻ cho học viên", exact: true }).check();
      await shot("prepare");
      await page.getByRole("button", { name: "Bắt đầu trình chiếu", exact: true }).click();
      await page.getByTestId("presentation").getByTestId("present-answer-mask").first().waitFor();
      await page.waitForFunction(() => document.querySelector(".present-media video")?.readyState >= 2);
      assert.equal(await page.getByRole("button", { name: "Ký hiệu tiếp", exact: true }).isDisabled(), true, "deselected signs never appear");
      assert.equal(await page.locator(".present-settings").isVisible(), false);
      assert.equal(await page.getByTestId("presentation").getAttribute("data-classroom"), "true");
      assert.equal((await page.getByTestId("presentation").innerText()).includes("private-personal"), false);
      await shot("mask-hidden");
      const boxes = await page.locator(".present-navigation > *").evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
      assert.ok(Math.max(...boxes) - Math.min(...boxes) < 20, "one compact control row");
      await page.getByRole("button", { name: "Hiện đáp án", exact: true }).click();
      await page.getByTestId("present-term").filter({ hasText: "Cha" }).waitFor();
      assert.equal(await page.getByTestId("present-answer-mask").count(), 0);
      await page.locator("h1").focus();
      await page.keyboard.press("ArrowLeft");
      assert.equal(await page.getByTestId("present-answer-mask").count(), 0, "clicker at the lesson boundary keeps the revealed answer");
      await shot("mask-revealed");
      await page.getByRole("button", { name: "Ẩn đáp án", exact: true }).click();
      await page.getByRole("button", { name: "Mã cho học viên", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Bật chia sẻ", exact: true }).click();
      assert.deepEqual(writes, [], "share toggle and presentation entry never enable public sharing");
      await page.getByRole("dialog").getByRole("button", { name: "Bật chia sẻ", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Sao chép liên kết", exact: true }).waitFor();
      await page.getByRole("dialog").getByRole("button", { name: "Đóng", exact: true }).click();
      await page.getByRole("button", { name: "Mã cho học viên", exact: true }).click();
      const link = await page.locator(".present-share a").getAttribute("href");
      assert.equal(new URL(link, origin).searchParams.get("mode"), "quiz");
      assert.equal(new URL(link, origin).searchParams.get('sign'), null, 'quiz link never discloses the source position');
      assert.equal(new URL(link, origin).searchParams.get('session'), session);
      assert.ok(presentationPositions.includes(2), 'private teacher synchronization retains source position after filtering');
      await shot("student-code");
      await page.getByRole("dialog").getByRole("button", { name: "Đóng", exact: true }).click();
      await page.getByRole("button", { name: "Cài đặt · C", exact: true }).click();
      await page.getByRole("button", { name: "Tải trước cả bộ", exact: true }).waitFor();
      await page.getByRole("button", { name: "Làm mới nội dung", exact: true }).waitFor();
      await shot("settings");
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: "Kết thúc", exact: true }).click();
      await page.getByRole("heading", { name: "Ký hiệu trong buổi dạy", exact: true }).waitFor();
      await page.goto(`${origin}/app/giao-vien`);
      await page.locator('.teacher-last-session').waitFor();
      // History can hydrate before the collection request that drives the progress steps.
      await page.locator('.teacher-steps li:nth-child(2)[data-complete="true"]').waitFor();
      assert.equal(await page.locator('.teacher-steps li').nth(1).getAttribute('data-complete'), 'true', 'a successfully loaded teacher presentation updates device history');
      await page.goto(`${origin}/app/tu-dien/bo-suu-tap/${topic}?present=1`);
      await page.waitForURL(/app\/giao-vien\/chuan-bi/);
      await page.goto(`${origin}/app/giao-vien/huong-dan`);
      await page.getByRole("heading", { name: "Chuẩn bị trong 5 phút", exact: true }).waitFor();
      await shot("private-guide");
      await page.goto(new URL(link, origin).href);
      await page.waitForFunction(() => document.querySelector('.present-stage')?.textContent.includes('kết thúc'));
      assert.equal(await page.getByRole("button", { name: "Mã cho học viên", exact: true }).count(), 0);
      assert.equal(await page.locator('video, .present-navigation button, .present-quiz-choices').count(), 0, 'ended session never falls back to local video, reveal or navigation');
      await shot("student-ended");
      teacher = false;
      await page.goto(`${origin}/app/giao-vien/huong-dan`);
      await page.getByTestId("teacher-access-denied").waitFor();
      assert.equal(await page.getByRole("heading", { name: "Chuẩn bị trong 5 phút", exact: true }).count(), 0);
      assert.equal(await page.getByRole("link", { name: "Giáo viên", exact: true }).count(), 0);
      assert.equal(await page.getByRole("link", { name: "Đăng ký làm giáo viên", exact: true }).getAttribute("href"), "/app/ho-so/giao-vien");
      await shot("access-denied");
      await page.goto(`${origin}/app/tu-dien/bo-suu-tap/${topic}?present=1`);
      await page.getByTestId('teacher-access-denied').waitFor();
      assert.equal(await page.getByTestId('presentation').count(), 0);
      assert.equal(await page.getByRole("button", { name: "Ẩn đáp án", exact: true }).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Mã cho học viên", exact: true }).count(), 0);
      await shot("view-only");
      await page.goto(`${origin}/huong-dan-giao-vien`);
      await page.getByRole("heading", { name: "SignVoice cho giáo viên", exact: true }).waitFor();
      const teacherSignin = page.getByRole('link', {name: 'Đăng nhập để đăng ký', exact: true});
      const teacherSigninUrl = new URL(await teacherSignin.getAttribute('href'), origin);
      assert.equal(teacherSigninUrl.pathname, '/dang-nhap');
      assert.equal(teacherSigninUrl.searchParams.get('returnTo'), '/app/ho-so/giao-vien');
      assert.equal(await page.locator('.teacher-guide-steps li').count(), 3);
      assert.equal(await page.getByRole("heading", { name: "Chuẩn bị trong 5 phút", exact: true }).count(), 0);
      await shot("public-intro");
      assert.deepEqual(errors, []);
      assert.deepEqual(writes, [`POST /api/v1/sign-collections/${topic}/share`]);
      await context.close();
      console.log(`PASS TEACHUI VI/${width}/${theme}: permissions, selection, teacher entry, mask, reveal, student quiz, private guide, public intro, one control row, sharing opt-in, axe`);
    }
    await require('./collection-teaching.cjs').collectionTeaching(browser, origin, fixtures, audit);
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
