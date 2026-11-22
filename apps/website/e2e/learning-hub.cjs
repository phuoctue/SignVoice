const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const hubPath = "/app/tu-dien";
const browsePath = `${hubPath}/kham-pha`;
const topicsPath = "**/api/v1/learning/topics?*";
const topicText = "<b>Chủ đề mẫu</b>";
const notificationsPath = "/api/v1/users/notifications";

async function expectBadge(page) {
  const badge = page.getByTestId("app-notifications").locator(".app-notification-badge");
  await badge.waitFor();
  assert.equal(await badge.textContent(), "23");
}

async function checkNotificationPolling(context, site) {
  const page = await context.newPage();
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(+now + 1_000));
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
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(`${site}/dang-nhap?returnTo=${encodeURIComponent(hubPath)}`);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByTestId("auth-submit").click();
    await page.waitForURL(site + hubPath);

    const tabs = page.getByRole("navigation", { name: "Trung tâm học" });
    await tabs.waitFor();
    assert.deepEqual(await tabs.getByRole("link").evaluateAll((links) => links.map((link) => [
      link.textContent, link.getAttribute("href"), link.getAttribute("aria-current"),
    ])), [
      ["Khám phá", hubPath, "page"],
      ["Đang học", "/legacy-web#/learn?tab=1", null],
      ["Bộ sưu tập", "/legacy-web#/learn?tab=2", null],
      ["Tiến độ", "/legacy-web#/learn/insights", null],
      ["Lịch sử học tập", "/legacy-web#/learn/history", null],
    ]);
    const cards = page.getByTestId("hub-topics");
    const enrolled = cards.getByRole("link").filter({ hasText: "Giao tiếp" });
    await enrolled.getByText("Đã nhớ 1/13 từ").waitFor();
    await enrolled.getByText("1 người đã tham gia").waitFor();
    await enrolled.getByText("13 từ", { exact: true }).waitFor();
    await enrolled.getByText("Đang học", { exact: true }).waitFor();
    assert.equal(await enrolled.getAttribute("href"), `/legacy-web#/learn/topic/${seed.catCommId}`);
    await enrolled.locator("img").waitFor();
    await page.waitForFunction(() => document.querySelector(".hub-photo img")?.naturalWidth > 0);
    await expectBadge(page);
    assert.equal(await page.getByTestId("app-notifications").getAttribute("href"), "/legacy-web#/notifications");
    assert.equal(await page.getByRole("link", { name: "Ký hiệu yêu thích" }).getAttribute("href"), "/legacy-web#/favorites");

    const contrast = [".app-learning-hub h1", ".hub-intro", ".hub-tabs a", ".hub-tabs a:nth-child(2)", ".hub-search input",
      ".hub-card h2", ".hub-card strong", ".hub-learners", ".hub-card .lib-badge", ".hub-card small", ".app-notification-badge"];
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      await page.getByText("Đã nhớ 1/13 từ").waitFor();
      await page.getByRole("link", { name: "Thông báo, 23 chưa đọc" }).waitFor();
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await checkContrast(page, contrast);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
        assert.equal(await tabs.getByRole("link").count(), viewport.width >= 900 ? 5 : 3);
        assert.equal(await page.getByRole("button", { name: "Làm mới" }).count(), 1);
      }
    }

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
    await page.setViewportSize({ width: 390, height: 844 });
    await expectBadge(page);
    assert.equal(await page.getByTestId("app-notifications").count(), 1);
    assert.equal(await page.getByTestId("app-account-menu").count(), 1);
    await page.goto(site + hubPath);
    await expectBadge(page);
    await page.getByRole("link", { name: "Khám phá ký hiệu", exact: true }).click();
    await page.waitForURL(site + browsePath);
    await page.getByTestId("library-grid").waitFor();
    await expectBadge(page);
    await page.goto(site + `${hubPath}/${seed.greetingId}`);
    await page.getByTestId("library-detail").waitFor();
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
    await page.getByRole("alert").filter({ hasText: "Chưa tải được nội dung." }).waitFor();
    assert.equal(await page.locator("[data-sonner-toast]").count(), 0);
    await page.getByRole("button", { name: "Thử lại" }).click();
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
    await page.waitForURL(`${site}/legacy-web#/learn?tab=1`);
    assert.deepEqual(errors, []);
    await checkNotificationPolling(context, site);
    console.log("PASS learning hub E2E (responsive tabs, topic media and progress, badges on four routes, hidden polling and backoff, search, pagination, inline 503, AA, escaped text)");
  } finally {
    await context.close();
  }
}

module.exports = { runLearningHubChecks };
