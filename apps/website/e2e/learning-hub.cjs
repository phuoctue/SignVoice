const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const hubPath = "/app/tu-dien";
const browsePath = `${hubPath}/kham-pha`;
const topicsPath = "**/api/v1/learning/topics?*";
const topicText = "<b>Chủ đề mẫu</b>";
const notificationsPath = "/api/v1/users/notifications";

async function expectBadge(page) {
  const badge = page.getByTestId("app-notifications").locator(".app-notification-badge");
  await badge.waitFor();
  assert.equal(await page.getByTestId("app-notifications").getAttribute("aria-label"), "Thông báo, 23 chưa đọc");
}

async function checkNotificationPolling(context, site) {
  const page = await context.newPage();
  const now = new Date();
  // Install in the past so setup latency cannot overtake the pause point before navigation.
  await page.clock.install({ time: new Date(+now - 86_400_000) });
  await page.clock.pauseAt(now);
  await page.addInitScript(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
  });
  let calls = 0;
  await page.route(`**${notificationsPath}`, (route) => {
    calls++;
    if (calls < 4) return route.fulfill({ status: 503, json: { success: false } });
    return route.fulfill({ json: { success: true, data: { unread: 23, items: [] } } });
  });
  const visible = (show) => page.evaluate((show) => {
    Object.defineProperty(document, "hidden", { configurable: true, value: !show });
    document.dispatchEvent(new Event("visibilitychange"));
  }, show);
  const response = () => page.waitForResponse((result) => new URL(result.url()).pathname === notificationsPath);
  async function advance(ms, status) {
    const [result] = await Promise.all([response(), page.clock.runFor(ms)]);
    assert.equal(result.status(), status);
    await result.finished();
    await page.evaluate(() => {});
  }
  try {
    await page.goto(site + hubPath);
    await page.getByTestId("app-notifications").waitFor();
    await page.clock.fastForward(181_000);
    assert.equal(calls, 0);
    const [first] = await Promise.all([response(), visible(true)]);
    assert.equal(first.status(), 503);
    await first.finished();
    await page.evaluate(() => {});

    await page.clock.runFor(31_000);
    await visible(false);
    await visible(true);
    await page.clock.runFor(88_000);
    assert.equal(calls, 1, "visibility changes must respect backoff");
    await advance(1_000, 503);
    await page.clock.runFor(239_000);
    assert.equal(calls, 2);
    await advance(1_000, 503);
    await page.clock.runFor(299_000);
    assert.equal(calls, 3);
    await advance(1_000, 200);
    await expectBadge(page);

    await visible(false);
    await page.clock.fastForward(120_000);
    assert.equal(calls, 4, "polling must stop while hidden");
    const [resumed] = await Promise.all([response(), visible(true)]);
    await resumed.finished();
    await page.evaluate(() => {});
    await visible(false);
    await visible(true);
    await page.clock.runFor(59_000);
    assert.equal(calls, 5, "a recently refreshed tab must not poll again");
    await advance(1_000, 200);
    assert.equal(calls, 6, "success restores the 60-second interval");
  } finally {
    await page.close();
  }
}

async function runLearningHubChecks({ browser, site, seed, backend, checkContrast }) {
  const email = `parity+${randomUUID()}@example.invalid`;
  const password = `A1${randomUUID()}`;
  const registration = await fetch(site + "/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, displayName: "Người học mẫu", requireLogin: true }),
  });
  assert.equal(registration.status, 201);
  const { User } = backend("./dist/models/User.model.js");
  const { UserNotification } = backend("./dist/models/Notification.model.js");
  const { TopicEnrollment, WordProgress } = backend("./dist/models/Learning.model.js");
  const user = await User.findOne({ email }).orFail();
  const userId = user._id;
  await Promise.all([
    TopicEnrollment.create({ userId, topicId: seed.catCommId }),
    WordProgress.create({ userId, topicId: seed.catCommId, entryId: seed.greetingId, stage: "REMEMBERED" }),
    UserNotification.insertMany(Array.from({ length: 23 }, (_, index) => ({
      userId,
      key: `hub-fixture-${index}`,
      kind: "TEST",
      title: "Thông báo mẫu",
      body: "Dữ liệu dùng trong kiểm thử.",
      route: "/notifications",
      expiresAt: new Date(Date.now() + 86_400_000),
    }))),
  ]);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const studyPath = `${hubPath}/chu-de/${seed.catCommId}?study=1`;
  const insightsPath = `${hubPath}/tien-do`;
  const historyPath = `${hubPath}/lich-su-hoc-tap`;
  const studyingPath = `${hubPath}/dang-hoc`;
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const desktop = { width: 1440, height: 900 };
  const mobile = { width: 390, height: 844 };
  const readings = [];
  const screenshots = process.env.W3_LEARN2_OUTPUT;
  async function measure(screen, shot, ready = async () => {}) {
    const initialViewport = page.viewportSize();
    const initialTheme = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const resize = async (viewport) => {
      await page.setViewportSize(viewport);
      await page.waitForFunction((desktop) =>
        document.querySelector('[data-testid="app-shell"]')?.classList.contains("flex-col") === !desktop,
      viewport.width >= 900);
      await page.waitForFunction(() => {
        const main = document.querySelector("main");
        // Determinate goal meters remain visible after loading completes.
        return main?.textContent.trim() && !main.querySelector('[aria-busy=true], [role=progressbar]:not([aria-valuenow])');
      });
      await ready();
    };
    const viewports = [["desktop", desktop], ["mobile", mobile]];
    if (initialViewport.width < 900) viewports.reverse();
    for (const [device, viewport] of viewports) {
      await resize(viewport);
      await page.mouse.move(0, 0);
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await Promise.allSettled(document.getAnimations().filter((animation) =>
            animation instanceof CSSTransition).map((animation) => animation.finished));
        });
        const ratios = await checkContrast(page, undefined, { reportOnly: true });
        readings.push({ screen, device, theme, ratios });
        if (screenshots && shot && theme === "dark") {
          await page.screenshot({ path: path.join(screenshots, `LEARN2-${shot}-${device}.png`), animations: "disabled" });
        }
      }
    }
    await resize(initialViewport);
    await page.emulateMedia({ colorScheme: initialTheme });
    if (screenshots) fs.writeFileSync(path.join(screenshots, "LEARN2-contrast.json"), JSON.stringify(readings, null, 2));
  }
  try {
    await page.goto(site + studyPath);
    await page.waitForURL((url) => url.pathname === "/dang-nhap" && url.searchParams.get("returnTo") === studyPath);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByTestId("auth-submit").click();
    await page.waitForURL(site + studyPath);
    await page.getByTestId("topic-study").waitFor();
    await page.getByRole("heading", { level: 1, name: /^Bài \d+ –/ }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Đang thiết kế lại" }).count(), 0);
    await measure("topic-study");
    await page.getByRole("link", { name: "Quay lại", exact: true }).click();
    await page.waitForURL(site + hubPath);

    const tabs = page.getByRole("navigation", { name: "Trung tâm học" });
    await tabs.waitFor();
    assert.deepEqual(await tabs.getByRole("link").evaluateAll((links) => links.map((link) => [
      link.textContent, link.getAttribute("href"), link.getAttribute("aria-current"),
    ])), [
      ["Khám phá", hubPath, "page"],
      ["Đang học", studyingPath, null],
      ["Bộ sưu tập", `${hubPath}/bo-suu-tap`, null],
      ["Tiến độ", insightsPath, null],
      ["Lịch sử học tập", historyPath, null],
    ]);
    const cards = page.getByTestId("hub-topics");
    const enrolled = cards.getByRole("link").filter({ hasText: "Giao tiếp" });
    await enrolled.getByText("Đã nhớ 1/13 từ").waitFor();
    await enrolled.getByText("1 người đã tham gia").waitFor();
    await enrolled.getByText("13 từ", { exact: true }).waitFor();
    await enrolled.getByText("Đang học", { exact: true }).waitFor();
    assert.equal(await enrolled.getAttribute("href"), `${hubPath}/chu-de/${seed.catCommId}`);
    await enrolled.locator("img").waitFor();
    await page.waitForFunction(() => document.querySelector(".hub-photo img")?.naturalWidth > 0);
    await expectBadge(page);
    assert.equal(await page.getByRole("link", { name: "Ký hiệu yêu thích" }).getAttribute("href"), "/app/tu-dien/yeu-thich");

    const contrast = [".app-learning-hub h1", ".hub-intro", ".hub-tabs a", ".hub-tabs a:nth-child(2)", ".hub-search input",
      ".hub-card h2", ".hub-card strong", ".hub-learners", ".hub-card .lib-badge", ".hub-card small"];
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.getByText("Đã nhớ 1/13 từ").waitFor();
      await page.getByRole("button", { name: "Thông báo, 23 chưa đọc" }).waitFor();
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await checkContrast(page, contrast);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
        assert.equal(await tabs.getByRole("link").count(), viewport.width >= 900 ? 5 : 3);
        assert.equal(await page.getByRole("button", { name: "Làm mới" }).count(), 1);
      }
    }
    await measure("learning-hub");

    await page.setViewportSize({ width: 1440, height: 900 });
    let releaseNotifications;
    const notificationsReady = new Promise((resolve) => { releaseNotifications = resolve; });
    await page.route(`**${notificationsPath}`, async (route) => {
      await notificationsReady;
      await route.continue();
    }, { times: 1 });
    try {
      await page.goto(site + "/app");
      await page.getByTestId("home-goals").waitFor();
      assert.equal(await page.locator(".app-notification-badge").count(), 0);
    } finally {
      releaseNotifications();
    }
    await expectBadge(page);
    await measure("overview");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectBadge(page);
    assert.equal(await page.getByTestId("app-notifications").count(), 1);
    assert.equal(await page.getByTestId("app-account-menu").count(), 1);
    await page.goto(site + hubPath);
    await expectBadge(page);
    await page.getByRole("link", { name: "Khám phá từ điển", exact: true }).click();
    await page.waitForURL(site + browsePath);
    await page.getByTestId("library-grid").waitFor();
    await measure("library");
    await expectBadge(page);
    await page.goto(site + `${hubPath}/${seed.greetingId}`);
    await page.getByTestId("library-detail").waitFor();
    await measure("sign-detail");
    await expectBadge(page);
    await page.getByRole("link", { name: "Quay lại", exact: true }).click();
    await page.waitForURL(site + browsePath);
    await page.getByRole("link", { name: "Quay lại", exact: true }).click();
    await page.waitForURL(site + hubPath);
    await page.getByText("Đã nhớ 1/13 từ").waitFor();

    const search = page.getByRole("searchbox", { name: "Tìm chủ đề bạn quan tâm" });
    await search.fill("Gia đình");
    await page.waitForFunction(() => Array.from(document.querySelectorAll(".hub-card h2")).map((node) => node.textContent).join() === "Gia đình");
    await search.fill("không có chủ đề này");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await page.getByText("Chưa tìm thấy kết quả").waitFor();

    const [longSearch] = await Promise.all([
      page.waitForResponse((result) => result.url().includes("search=" + "a".repeat(80))),
      search.fill("a".repeat(250)),
    ]);
    assert.equal(longSearch.status(), 200);
    assert.equal(new URL(longSearch.url()).searchParams.get("search"), "a".repeat(80));

    await page.route(topicsPath, (route) => route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
    await search.fill("");
    await page.getByRole("button", { name: "Tìm kiếm", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Chưa làm mới được chủ đề. Đang hiển thị danh sách đã tải." }).waitFor();
    assert.equal(await page.locator("[data-sonner-toast]").count(), 0);
    await page.locator(".hub-error-card").filter({ hasText: "Chưa làm mới được chủ đề." }).getByRole("button", { name: "Thử lại" }).click();
    await cards.getByText("Gia đình", { exact: true }).waitFor();

    await page.route(topicsPath, (route) => route.fulfill({ json: {
      success: true,
      data: { items: [{ _id: seed.catCommId, name: topicText, wordCount: 1 }], pagination: { page: 1, pages: 3, total: 25 } },
    } }), { times: 1 });
    await page.getByRole("button", { name: "Làm mới" }).click();
    await cards.getByRole("heading", { name: topicText, exact: true }).waitFor();
    assert.equal(await cards.locator("b").count(), 0);
    await page.getByText("25 chủ đề · 10 chủ đề/trang", { exact: true }).waitFor();
    await tabs.getByRole("link", { name: "Đang học", exact: true }).click();
    await page.waitForURL(site + studyingPath);
    await page.getByTestId("learn-studying").waitFor();
    await page.getByRole("heading", { level: 1, name: "Đang học", exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Đang thiết kế lại" }).count(), 0);
    await measure("studying");
    await page.goto(site + hubPath + "/on-tap");
    await page.getByTestId("review-hub").waitFor();
    await page.getByRole("heading", { level: 1, name: "Ôn tập ký hiệu", exact: true }).waitFor();
    await page.getByTestId("review-hub-empty").filter({ hasText: "Hôm nay không có từ cần ôn" }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Đang thiết kế lại" }).count(), 0);
    await measure("review-hub");
    for (const [path, heading] of [[insightsPath, "Thống kê & mục tiêu"], [historyPath, "Lịch sử học tập"]]) {
      await page.goto(site + path);
      await page.getByRole("heading", { level: 1, name: heading, exact: true }).waitFor();
      await page.waitForFunction(() => !document.querySelector("main [role=progressbar]:not([aria-valuenow])"));
      assert.equal(await page.getByRole("main").getByRole("alert").count(), 0);
      assert.equal(await page.getByRole("heading", { name: "Đang thiết kế lại" }).count(), 0);
      if (path !== insightsPath) continue;
      // A direct visit must not depend on styles that Home loaded earlier.
      const goals = await page.getByTestId("home-goals").evaluate((card) => [
        getComputedStyle(card).borderTopWidth, getComputedStyle(card.querySelector("h2")).fontSize,
      ]);
      assert.deepEqual(goals, ["1px", "22px"]);
    }
    await page.setViewportSize(desktop);
    await page.goto(site + hubPath + "/bo-suu-tap");
    const collectionList = page.getByTestId("collection-list");
    await collectionList.getByText("Bắt đầu với một bộ nhỏ", { exact: true }).waitFor();
    await measure("collections-empty");
    const shareDialog = page.getByRole("dialog", { name: "Nhận bộ sưu tập" });
    await collectionList.getByRole("button", { name: "Tôi có mã hoặc liên kết" }).click();
    await measure("share-dialog", undefined, async () => {
      if (!await shareDialog.isVisible()) await collectionList.getByRole("button", { name: "Tôi có mã hoặc liên kết" }).click();
      await shareDialog.waitFor();
    });
    await shareDialog.getByLabel("Liên kết hoặc mã chia sẻ").fill("javascript:alert(1)");
    await shareDialog.getByRole("button", { name: "Xem trước bộ sưu tập" }).click();
    await shareDialog.getByRole("alert").waitFor();
    await page.keyboard.press("Escape");
    await shareDialog.waitFor({ state: "detached" });
    assert.equal(await collectionList.getByRole("link", { name: "Khám phá bộ công khai" }).getAttribute("href"), "/app/tu-dien/bo-suu-tap/kham-pha");

    const signDetail = `${hubPath}/${seed.greetingId}`;
    await page.goto(site + browsePath);
    await page.locator(`a[href="${signDetail}"]`).first().click();
    await page.waitForURL(site + signDetail);
    await page.getByRole("link", { name: "Thêm vào bộ sưu tập" }).click();
    const picker = page.getByTestId("collection-save");
    await picker.getByText("Bạn chưa có bộ sưu tập", { exact: true }).waitFor();
    await measure("collection-picker");
    assert.equal(await page.getByRole("link", { name: "Quay lại", exact: true }).getAttribute("href"), signDetail);
    const create = picker.getByRole("button", { name: "Tạo bộ sưu tập" });
    await create.click();
    const editor = page.getByRole("dialog", { name: "Tạo bộ sưu tập" });
    await measure("create-dialog", "tao-bo-toi", async () => {
      if (!await editor.isVisible()) await create.click();
      await editor.waitFor();
    });
    const collectionName = "<b>Bộ học mẫu</b>";
    await editor.getByRole("textbox", { name: "Tên bộ", exact: true }).fill(collectionName);
    await editor.getByRole("textbox", { name: "Mô tả (không bắt buộc)" }).fill("Mô tả được giữ khi lưu lỗi");
    const avatar = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 40;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "red";
      ctx.fillRect(0, 0, 40, 40);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await editor.locator('input[type="file"]').setInputFiles({
      name: "fixture.png", mimeType: "image/png", buffer: Buffer.from(avatar, "base64"),
    });
    await editor.locator("canvas").waitFor({ state: "visible" });
    await page.route("**/api/v1/sign-collections", (route) =>
      route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
    await editor.getByRole("button", { name: "Lưu bộ" }).click();
    await editor.getByRole("alert").getByText(/Chưa (tạo|xác nhận) được bộ sưu tập/).waitFor();
    assert.equal(await editor.getByRole("textbox", { name: "Tên bộ", exact: true }).inputValue(), collectionName);
    await page.route("**/api/v1/sign-collections/*/entries", (route) => {
      assert.match(route.request().headers().authorization, /^Bearer /);
      assert.deepEqual(route.request().postDataJSON(), { entryIds: [seed.greetingId] });
      return route.fulfill({ status: 503, json: { success: false } });
    }, { times: 1 });
    await editor.getByRole("button", { name: "Lưu bộ" }).click();
    await picker.getByRole("alert").getByText("Chưa thêm được ký hiệu. Hãy thử lại.").waitFor();
    await picker.getByText(collectionName, { exact: true }).waitFor();
    assert.equal(await picker.locator("b").count(), 0);
    await picker.getByRole("button", { name: "Thử lưu lại" }).click();
    await page.waitForURL(site + signDetail);
    await page.getByTestId("library-detail").waitFor();
    await page.goBack();
    const backAfterSave = new URL(page.url()).pathname;
    await page.goto(site + "/app");
    await page.getByRole("link", { name: /Bộ sưu tập của bạn/ }).click();
    await page.waitForURL(site + `${hubPath}/bo-suu-tap`);
    const collectionRow = collectionList.getByRole("link", { name: /Bộ học mẫu/ });
    await collectionRow.getByText("1 ký hiệu · 0 cần ôn", { exact: true }).waitFor();
    await collectionRow.locator("canvas").waitFor({ state: "visible" });
    assert.equal(await collectionRow.count(), 1);
    assert.match(await collectionRow.getAttribute("href"), /^\/app\/tu-dien\/bo-suu-tap\/[a-f\d]{24}$/);
    await measure("collections", "bo-suu-tap-toi");
    const collectionPath = await collectionRow.getAttribute("href");
    await collectionRow.click();
    await page.waitForURL(site + collectionPath);
    await page.getByRole("link", { name: "Xin chào", exact: true }).waitFor();
    await page.getByRole("link", { name: "Quay lại", exact: true }).click();
    await collectionRow.waitFor();
    for (const reading of readings.filter(({ screen }) => screen === "collections")) {
      for (const [kind, text] of [["primary", "Tạo bộ sưu tập"], ["secondary", "Khám phá bộ công khai"], ["chip", "Bộ sưu tập"]]) {
        assert.ok(reading.ratios.some((sample) => sample.kind === kind && sample.text === text),
          `Missing ${text} contrast for ${reading.theme}/${reading.device}`);
      }
    }
    const showNoResults = async () => {
      const collectionSearch = collectionList.getByRole("searchbox");
      if (await collectionSearch.inputValue() !== "không có bộ này") await collectionSearch.fill("không có bộ này");
      await collectionList.getByRole("status").locator("h3").waitFor();
    };
    await showNoResults();
    const searchTitle = await collectionList.getByRole("status").locator("h3").textContent();
    await measure("collections-no-results", "tim-bo-khong-co-ket-qua", showNoResults);
    const failures = readings.flatMap(({ screen, device, theme, ratios }) =>
      ratios.filter(({ ratio, minimum }) => ratio < minimum).map(({ text, ratio, minimum }) => ({
        screen, device, theme, text, ratio, minimum,
      })));
    assert.equal(backAfterSave, browsePath, "Back after saving should reach the library");
    assert.equal(searchTitle, "Chưa tìm thấy bộ phù hợp");
    await collectionList.getByRole("status").getByText("Thử tên ngắn hơn hoặc từ khóa khác.").waitFor();

    const pickerPath = `${hubPath}/bo-suu-tap/them/${seed.greetingId}`;
    await page.goto(site + pickerPath);
    await picker.getByRole("button", { name: /Bộ học mẫu/ }).click();
    await page.waitForURL(site + signDetail);
    await page.goBack();
    await page.waitForURL(site + `${hubPath}/bo-suu-tap`);

    const retryEditor = page.getByRole("dialog", { name: "Tạo bộ sưu tập" });
    await collectionList.getByRole("button", { name: "Tạo bộ sưu tập" }).click();
    const lostResponseName = "Bộ có phản hồi bị mất";
    await retryEditor.getByRole("textbox", { name: "Tên bộ", exact: true }).fill(lostResponseName);
    let createPosts = 0;
    await page.route("**/api/v1/sign-collections", async (route) => {
      createPosts++;
      const response = await route.fetch();
      assert.equal(response.status(), 201);
      await route.abort();
    });
    const saveCollection = retryEditor.getByRole("button", { name: "Lưu bộ" });
    await saveCollection.click();
    await retryEditor.getByRole("alert").getByText(/Chưa xác nhận được bộ sưu tập/).waitFor();
    await saveCollection.click();
    await retryEditor.getByRole("alert").getByText(/Tên này có thể đã được lưu/).waitFor();
    assert.equal(createPosts, 1, "Retry must check the list before sending another create");
    await page.unroute("**/api/v1/sign-collections");
    await retryEditor.getByRole("button", { name: "Hủy" }).click();

    await page.goto(site + signDetail);
    await page.getByRole("link", { name: "Thêm vào bộ sưu tập" }).click();
    await page.waitForURL(site + pickerPath);
    // This success fixture resolves immediately; wait for the lazy toast host first.
    await page.getByRole("region", { name: "Thông báo", exact: true }).waitFor({ state: "attached" });
    await page.evaluate(() => { window.history.back = () => {}; });
    let saveRequests = 0;
    await page.route("**/api/v1/sign-collections/*/entries", (route) => {
      saveRequests++;
      assert.equal(route.request().method(), "POST");
      assert.deepEqual(route.request().postDataJSON(), { entryIds: [seed.greetingId] });
      return route.fulfill({ json: { success: true, data: {} } });
    }, { times: 1 });
    const existingCollection = picker.getByRole("button", { name: /Bộ học mẫu/ });
    const [saved] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" &&
        new URL(response.url()).pathname.endsWith("/entries")),
      page.locator('[data-sonner-toast][data-type="success"]')
        .getByText("Đã thêm ký hiệu vào bộ sưu tập.", { exact: true }).waitFor(),
      existingCollection.click(),
    ]);
    assert.equal(saved.status(), 200);
    assert.equal(saveRequests, 1);
    assert.equal(await existingCollection.isEnabled(), true, "A blocked navigation must release the save lock");
    assert.equal(page.url(), site + pickerPath);
    assert.deepEqual(errors, []);
    await checkNotificationPolling(context, site);
    // Last, so one contrast defect cannot hide the functional checks above.
    assert.deepEqual(failures, [], `AA contrast failed: ${JSON.stringify(failures)}`);
    console.log("PASS learning hub E2E (navigation, topic study, studying & review quiz hub, collections, create/save retry, avatar, focus, AA and escaped text)");
  } catch (error) {
    console.error(error);
    throw error;
  } finally {
    await context.close();
  }
}

module.exports = { runLearningHubChecks };
