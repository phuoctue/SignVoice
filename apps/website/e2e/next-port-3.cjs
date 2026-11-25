const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:45124";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const shotDir = process.env.NEXT_PORT_3_SCREENSHOTS;
const hub = "/app/tu-dien";
const collections = hub + "/bo-suu-tap";
const collectionId = "100000000000000000000001";
const entryId = "100000000000000000000002";
const userId = "100000000000000000000004";
const noticeId = "100000000000000000000005";
const code = "d".repeat(32);
const avatar = "a".repeat(64);
const media = "/sign-media/" + avatar;
const sign = {
  _id: entryId, word: "Xin chào", categoryId: { name: "Giao tiếp" },
  definition: "Dùng để chào hỏi khi gặp mặt.", personalNote: "Luyện chào hỏi",
  stage: "LEARNING", thumbnailUrl: media + "-1.jpg", videoUrl: media + ".mp4", imageUrls: [],
};
const profilePath = "/app/ho-so";
const fixtures = path.join(__dirname, "fixtures");
const signApi = "/sign-collections/" + collectionId;

async function fixturesFor(context) {
  const user = { _id: userId, id: userId, displayName: "Minh Anh", email: "next-port-3@example.invalid", role: "USER", accountType: "LOCAL", isGuest: false };
  const collection = {
    _id: collectionId, name: "Giao tiếp hằng ngày", description: "Ký hiệu dùng để chào hỏi", wordCount: 1,
    libraryWordCount: 1, discoverable: false, discoveryRequested: false, moderationState: "CLEAR", personalWordCount: 0,
  };
  const notice = { _id: noticeId, title: "Lịch học hôm nay", body: "Đã đến giờ luyện ký hiệu.", kind: "REVIEW", read: false, route: "/learn?tab=1" };
  const state = { authenticated: true, existing: true, favorites: [sign], notice, collection, user,
    settings: { notificationsEnabled: true, avatarColor: 0 }, errors: new Set(), dataDeleted: false,
    historyDeleted: false, passwordChanged: false, undoCalls: 0, pending: undefined };
  let member = true;
  await context.addInitScript(({ userId }) => {
    if (location.origin === "null") return;
    if (!sessionStorage.getItem("e2e-started")) {
      localStorage.setItem("flutter.user_id", JSON.stringify(userId));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      sessionStorage.setItem("e2e-started", "1");
    }
  }, { userId });
  await context.route("**/sign-media/*", (route) => route.fulfill({ path: path.join(fixtures, route.request().url().endsWith(".mp4") ? "sign.mp4" : "sign.jpg") }));
  await context.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const api = url.pathname.slice(7);
    const method = request.method();
    const find = (rows) => ({ items: rows, pagination: { page: 1, pages: 1, total: rows.length } });
    const reply = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
    const deny = (status, code) => route.fulfill({ status, json: { success: false, error: { code } } });
    if (state.pending?.path === api) await state.pending.wait;
    if (state.errors.has(api)) return deny(503, "UNAVAILABLE");
    if (api === "/auth/logout") { state.authenticated = false; return reply(null); }
    if (api === "/auth/login") { state.authenticated = true; return reply({ user, tokens: { accessToken: "fixture-bearer", refreshToken: "fixture-refresh" } }); }
    if (api === "/auth/refresh") return state.authenticated ? reply({ accessToken: "fixture-bearer" }) : deny(401, "UNAUTHORIZED");
    if (api === "/auth/oauth/providers") return reply({ google: false, facebook: false });
    if (api === "/dictionary/" + entryId) return reply(sign);
    if (!state.authenticated) return deny(401, "UNAUTHORIZED");
    assert.equal(request.headers().authorization, "Bearer fixture-bearer", api);
    if (api === "/auth/me") return reply(user);
    if (api === "/users/profile") {
      if (method === "PATCH") {
        const body = request.postDataJSON();
        if (body.email) {
          assert.equal(body.currentPassword, "Current123!");
          user.email = body.email;
        }
        user.displayName = body.displayName;
      }
      return reply(user);
    }
    if (api === "/users/settings") {
      if (method === "PATCH") Object.assign(state.settings, request.postDataJSON());
      return reply(state.settings);
    }
    if (api === "/users/notifications") return reply({ items: state.notice ? [state.notice] : [], unread: state.notice && !state.notice.read ? 1 : 0 });
    if (api === "/users/notifications/" + noticeId && method === "PATCH") {
      assert.deepEqual(request.postDataJSON(), { read: true });
      notice.read = true;
      return reply(notice);
    }
    if (api === "/users/data" && method === "DELETE") {
      assert.deepEqual(request.postDataJSON(), { confirm: true });
      state.dataDeleted = true;
      return reply({ deleted: {} });
    }
    if (api === "/users/sessions") {
      return reply([
        { _id: "100000000000000000000011", current: true, deviceInfo: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1", lastUsedAt: "2026-11-25T04:30:00.000Z" },
        { _id: "100000000000000000000012", current: false, deviceInfo: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36", lastUsedAt: "2026-11-24T10:15:00.000Z" },
      ]);
    }
    if (api === "/conversations" && method === "DELETE") { state.historyDeleted = true; return reply({ deletedCount: 1 }); }
    if (api === "/auth/change-password" || api === "/auth/set-password") {
      assert.equal(method, "POST");
      const expected = api.endsWith("/set-password") ? { newPassword: "NewPassword321!" }
        : { currentPassword: "Current123!", newPassword: "NewPassword321!" };
      assert.deepEqual(request.postDataJSON(), expected);
      state.passwordChanged = true;
      state.authenticated = false;
      return reply({ message: "Đã lưu." });
    }
    if (api === "/favorites") return reply(state.favorites.map((entry) => ({ entryId: entry._id, entry })));
    if (api === "/favorites/" + entryId && method === "DELETE") {
      state.favorites = [];
      return reply({ message: "Đã bỏ yêu thích." });
    }
    if (api === "/sign-collections") {
      if (method === "POST") {
        const body = request.postDataJSON();
        assert.equal(body.name, "Bộ ôn mới");
        Object.assign(collection, body, { wordCount: 0, libraryWordCount: 0, shareCode: "" });
        state.existing = true;
        member = false;
        return reply(collection, 201);
      }
      return reply(find(state.existing ? [collection] : []));
    }
    if (api === signApi) {
      if (!state.existing) return deny(404, "NOT_FOUND");
      if (method === "PATCH") { Object.assign(collection, request.postDataJSON()); return reply(collection); }
      if (method === "DELETE") { state.existing = false; return reply({ deleted: true }); }
      const items = member && (!url.searchParams.get("search") || sign.word.toLowerCase().includes(url.searchParams.get("search").toLowerCase())) ? [sign] : [];
      return reply({ ...find(items), collection, summary: { review: 0, total: collection.wordCount } });
    }
    if (api === signApi + "/candidates") return reply({ ...find([{ ...sign, inCollection: member }]), collection });
    if (api === signApi + "/entries" && method === "POST") {
      assert.deepEqual(request.postDataJSON(), { entryIds: [entryId] });
      member = true;
      collection.wordCount = collection.libraryWordCount = 1;
      return reply(collection);
    }
    if (api === signApi + "/entries/" + entryId && method === "DELETE") {
      member = false;
      collection.wordCount = collection.libraryWordCount = 0;
      return reply(collection);
    }
    if (api === signApi + "/share" || api === signApi + "/discovery") {
      const { enabled } = request.postDataJSON();
      if (api.endsWith("/share")) {
        collection.shareCode = enabled ? code : "";
        if (!enabled) collection.discoverable = collection.discoveryRequested = false;
      } else {
        collection.discoverable = collection.discoveryRequested = enabled;
        if (enabled) collection.shareCode = code;
      }
      return reply(collection);
    }
    if (api.startsWith("/learning/") && method !== "GET") assert.fail("A redesigned learning route attempted a mutation: " + api);
    if (api === "/learning/topics") return reply(find([]));
    if (api === "/learning/progress") return reply({ items: [], summary: {} });
    if (api === "/learning/insights") return reply({});
    if (api === "/sign-notes/" + entryId) return reply({ text: "" });
    return reply([]);
  });
  return state;
}

function click(page, name) { return page.getByRole("button", { name, exact: true }).click(); }
function heading(page, name) { return page.getByRole("heading", { name, exact: true }).first().waitFor(); }
async function openMenu(page, menu, item) {
  await click(page, menu);
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

async function assertFocusAndHover(locator) {
  await locator.focus();
  assert.equal(await locator.evaluate((element) => element.matches(":focus-visible")), true);
  await locator.hover();
  const result = await locator.evaluate((element) => {
    const canvas = document.createElement("canvas").getContext("2d");
    function color(value) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = value;
      canvas.fillRect(0, 0, 1, 1);
      return canvas.getImageData(0, 0, 1, 1).data;
    }
    function background(node) {
      for (; node; node = node.parentElement) {
        const rgba = color(getComputedStyle(node).backgroundColor);
        if (rgba[3] === 255) return rgba;
      }
      return color(getComputedStyle(document.body).backgroundColor);
    }
    function contrast(a, b) {
      const luminance = (rgb) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const c = rgb[i] / 255;
        return sum + weight * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      }, 0);
      const values = [luminance(a), luminance(b)].sort((left, right) => right - left);
      return (values[0] + 0.05) / (values[1] + 0.05);
    }
    const style = getComputedStyle(element);
    return {
      outline: parseFloat(style.outlineWidth),
      outlineRatio: contrast(color(style.outlineColor), background(element.parentElement)),
      textRatio: contrast(color(style.color), background(element)),
    };
  });
  assert.ok(result.outline >= 2 && result.outlineRatio >= 3, JSON.stringify(result));
  assert.ok(result.textRatio >= 4.5, JSON.stringify(result));
}

async function capture(browser, colorScheme) {
  const viewport = { width: 390, height: 844 };
  const context = await browser.newContext({ colorScheme, viewport, reducedMotion: "reduce", serviceWorkers: "block" });
  try {
    const state = await fixturesFor(context);
    const page = await context.newPage();
    const go = (route) => page.goto(site + route);
    const capture = async (name) => {
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width, name + " overflows");
      await page.screenshot({ path: path.join(shotDir, "NEXT-PORT-3-" + name + "-next-" + colorScheme + ".png"), animations: "disabled" });
    };
    await go(collections + "/" + collectionId);
    await heading(page, state.collection.name);
    const dictionaryLink = page.getByRole("link", { name: "Xin chào", exact: true });
    await dictionaryLink.waitFor();
    await assertFocusAndHover(dictionaryLink);
    await page.mouse.move(0, 0);
    await dictionaryLink.blur();
    await capture("collection-detail");
    await click(page, "Quản lý bộ"); await capture("collection-menu"); await page.keyboard.press("Escape");
    await openMenu(page, "Quản lý bộ", "Chỉnh sửa bộ");
    await heading(page, "Chỉnh sửa bộ"); await capture("collection-edit"); await page.keyboard.press("Escape");
    await openMenu(page, "Quản lý bộ", "Chia sẻ bộ");
    await heading(page, "Chia sẻ bộ sưu tập"); await capture("collection-share"); await click(page, "Đóng");
    await click(page, "Thêm từ"); await page.getByRole("link", { name: "Chọn từ thư viện" }).click();
    await page.getByRole("checkbox", { name: "Xin chào" }).waitFor(); await capture("picker-ready");
    await go(collections);
    await click(page, "Tạo bộ sưu tập"); await heading(page, "Tạo bộ sưu tập"); await capture("collection-create"); await page.keyboard.press("Escape");
    state.errors.add(signApi);
    await go(collections + "/" + collectionId);
    await page.getByRole("alert").filter({ hasText: "Chưa tải được bộ sưu tập" }).waitFor(); await capture("collection-error");
    state.errors.delete(signApi);
    let release;
    state.pending = { path: signApi, wait: new Promise((resolve) => { release = resolve; }) };
    try {
      await go(collections + "/" + collectionId);
      await page.getByRole("progressbar", { name: "Đang tải bộ sưu tập" }).waitFor(); await capture("collection-loading");
    } finally { state.pending = undefined; release(); }
    state.collection.wordCount = state.collection.libraryWordCount = 0;
    await openMenu(page, "Tùy chọn ký hiệu Xin chào", "Bỏ khỏi bộ"); await click(page, "Xóa");
    await heading(page, "Bộ sưu tập đang trống"); await capture("collection-empty");
    await go(hub + "/yeu-thich"); await page.getByRole("link", { name: "Xin chào" }).waitFor(); await capture("favorites");
    await click(page, "Bỏ yêu thích Xin chào"); await heading(page, "Chưa có ký hiệu yêu thích"); await capture("favorites-empty");
    state.errors.add("/favorites");
    await go(hub + "/yeu-thich"); await page.getByRole("alert").filter({ hasText: "Chưa tải được ký hiệu yêu thích" }).waitFor(); await capture("favorites-error");
    await go(profilePath); await heading(page, state.user.displayName); await capture("profile");
    await go(profilePath + "/chinh-sua"); await page.getByLabel("Họ và tên").waitFor(); await capture("profile-edit");
    await go(profilePath + "/mat-khau"); await page.getByLabel("Mật khẩu hiện tại", { exact: true }).waitFor(); await capture("account-password");
    await go(profilePath + "/giong-doc"); await page.getByLabel("Tốc độ đọc", { exact: false }).waitFor(); await capture("voice-settings");
    await page.getByRole("switch", { name: /Tự động phát/ }).click(); await page.waitForFunction(() => document.querySelector("#auto-speak")?.checked === true);
    assert.equal(state.settings.autoSpeak, true);
    await go(profilePath + "/giao-dien"); await page.getByRole("button", { name: "Tối", exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark"); assert.equal(state.settings.theme, "DARK");
    await page.getByRole("button", { name: "20", exact: true }).click(); await page.waitForFunction(() => document.querySelector('[aria-label="Cỡ chữ"] [aria-pressed="true"]')?.textContent === "20");
    await capture("appearance"); await page.getByRole("button", { name: "Hệ thống", exact: true }).click();
    await page.waitForFunction(() => !document.documentElement.dataset.theme); assert.equal(state.settings.theme, "SYSTEM");
    await go(profilePath + "/dong-bo"); await page.getByText("Tải gần nhất").waitFor(); await capture("sync");
    state.user.accountType = "GOOGLE";
    await go(profilePath + "/mat-khau"); await heading(page, "Tạo mật khẩu đăng nhập"); await page.getByLabel("Mật khẩu mới", { exact: true }).waitFor(); await capture("account-google-password");
    state.user.accountType = "LOCAL";
    await go(profilePath + "/quyen-rieng-tu"); await click(page, "Xóa lịch sử hội thoại"); await heading(page, "Xóa lịch sử?"); await capture("account-delete-confirm"); await click(page, "Hủy");
    await capture("account-data");
    await go("/app/thong-bao"); await page.getByText("Lịch học hôm nay", { exact: true }).waitFor(); await capture("notifications");
    state.notice = null;
    await go("/app/thong-bao"); await heading(page, "Chưa có thông báo"); await capture("notifications-empty");
    state.errors.add("/users/notifications");
    await go("/app/thong-bao"); await page.getByRole("alert").filter({ hasText: "Chưa tải được thông báo" }).waitFor(); await capture("notifications-error");
    await go(hub + "/on-tap"); await heading(page, "Đang thiết kế lại"); await capture("learning-placeholder");
  } finally {
    await context.close();
  }
}

async function exercise(browser) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: "block" });
  try {
    const state = await fixturesFor(context);
    state.existing = false;
    const page = await context.newPage();
    const go = (route) => page.goto(site + route);
    const collection = collections + "/" + collectionId;
    await go(collections);
    await click(page, "Tạo bộ sưu tập");
    await page.getByLabel("Tên bộ").fill("Bộ ôn mới");
    await click(page, "Lưu bộ");
    await page.waitForURL(site + collection);
    await heading(page, "Bộ sưu tập đang trống");
    await click(page, "Thêm từ");
    await page.getByRole("link", { name: "Chọn từ thư viện" }).click();
    await page.getByRole("checkbox", { name: "Xin chào" }).check();
    await click(page, "Thêm 1 ký hiệu");
    await page.waitForURL(site + collection);
    await page.getByRole("link", { name: "Xin chào", exact: true }).waitFor();
    const word = page.getByRole("link", { name: "Xin chào", exact: true });
    await word.focus();
    const [tab] = await Promise.all([context.waitForEvent("page"), word.click({ modifiers: ["Control"] })]);
    await tab.waitForURL(site + hub + "/" + entryId);
    await tab.close();
    assert.equal(page.url(), site + collection);
    await openMenu(page, "Quản lý bộ", "Chỉnh sửa bộ");
    await page.getByLabel("Tên bộ").fill("Giao tiếp đã sửa");
    await click(page, "Lưu bộ"); await heading(page, "Giao tiếp đã sửa");
    await openMenu(page, "Quản lý bộ", "Chia sẻ bộ");
    await click(page, "Bật chia sẻ");
    await page.getByText("Mã chia sẻ", { exact: true }).click();
    await page.getByText(code, { exact: true }).waitFor();
    const discovery = page.getByRole("switch", { name: "Hiện trong khám phá công khai" });
    await discovery.click();
    await heading(page, "Đăng bộ lên khám phá?");
    assert.equal(state.collection.discoverable, false);
    await click(page, "Đăng công khai");
    await discovery.waitFor();
    assert.equal(state.collection.discoverable, true);
    assert.equal(await discovery.isChecked(), true);
    await discovery.click();
    await page.waitForFunction(() => document.querySelector("#collection-discoverable")?.checked === false);
    assert.equal(state.collection.shareCode, code);
    await click(page, "Tắt mã chia sẻ");
    await page.getByRole("button", { name: "Bật chia sẻ" }).waitFor();
    assert.equal(state.collection.shareCode, "");
    await click(page, "Đóng");
    await page.getByRole("link", { name: "Ôn bộ này" }).click();
    await heading(page, "Đang thiết kế lại");
    await go(collection);
    await openMenu(page, "Tùy chọn ký hiệu Xin chào", "Bỏ khỏi bộ");
    await click(page, "Xóa"); await heading(page, "Bộ sưu tập đang trống");
    await openMenu(page, "Quản lý bộ", "Xóa bộ"); await click(page, "Xóa");
    await page.waitForURL(site + collections);
    assert.equal(state.existing, false);
    console.log("PASS collection create, add, detail, ctrl-click, edit, share, publish, unpublish, revoke, remove, delete");

    await go(hub + "/yeu-thich");
    await page.getByRole("link", { name: "Xin chào" }).waitFor();
    await page.keyboard.press("/");
    const search = page.getByRole("searchbox", { name: "Tìm kiếm ký hiệu" });
    assert.equal(await search.evaluate((el) => el === document.activeElement), true);
    await search.fill("không có");
    await heading(page, "Không tìm thấy ký hiệu");
    await search.fill("gặp mặt");
    await click(page, "Bỏ yêu thích Xin chào");
    await heading(page, "Không tìm thấy ký hiệu");
    await search.fill("");
    await heading(page, "Chưa có ký hiệu yêu thích");
    console.log("PASS favorites filter, shortcut and remove");

    await go("/app/thong-bao");
    const updates = page.getByRole("switch", { name: /Nhận cập nhật/ });
    await updates.waitFor();
    await page.waitForFunction(() => document.querySelector("#inbox-updates")?.checked);
    await updates.click();
    await page.waitForFunction(() => document.querySelector("#inbox-updates")?.checked === false);
    await page.getByRole("button", { name: /Lịch học hôm nay/ }).click();
    await heading(page, "Đang thiết kế lại");
    assert.equal(state.notice.read, true);
    await go(profilePath + "/chinh-sua");
    await page.getByLabel("Họ và tên").fill("Minh Anh Mới");
    await page.getByLabel("Email", { exact: true }).fill("new@example.invalid");
    await page.getByLabel("Mật khẩu hiện tại để đổi email").fill("Current123!");
    await click(page, "Màu đại diện 2");
    await click(page, "Lưu thay đổi");
    await page.getByText("Đã lưu hồ sơ trên máy chủ.").waitFor();
    assert.equal(state.user.displayName, "Minh Anh Mới");
    assert.equal(state.settings.avatarColor, 1);
    await go(profilePath + "/quyen-rieng-tu");
    await page.getByRole("link", { name: "Chính sách quyền riêng tư" }).waitFor();
    const expectedFrom = encodeURIComponent("/app/ho-so?muc=quyen-rieng-tu");
    assert.equal(await page.getByRole("link", { name: "Chính sách quyền riêng tư" }).getAttribute("href"), `/privacy?from=${expectedFrom}`);
    assert.equal(await page.getByRole("link", { name: "Hướng dẫn xóa dữ liệu" }).getAttribute("href"), `/data-deletion?from=${expectedFrom}`);
    assert.equal(await page.getByRole("button", { name: "Làm mới" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Thử thiết bị" }).count(), 0);
    assert.equal(await page.getByText("Camera và microphone chỉ được yêu cầu").count(), 0);
    const sessionsToggle = page.getByRole("button", { name: "Phiên đăng nhập", exact: true });
    assert.equal(await sessionsToggle.getAttribute("aria-expanded"), "false");
    await sessionsToggle.click();
    await page.getByText("iPhone · Safari", { exact: true }).waitFor();
    assert.equal(await sessionsToggle.getAttribute("aria-expanded"), "true");
    await sessionsToggle.click();
    await page.locator("#account-sessions-list").waitFor({ state: "detached" });
    assert.equal(await sessionsToggle.getAttribute("aria-expanded"), "false");
    await click(page, "Xóa lịch sử hội thoại"); await click(page, "Hủy");
    assert.notEqual(state.historyDeleted, true);
    await click(page, "Xóa lịch sử hội thoại"); await click(page, "Xóa lịch sử");
    await page.getByRole("status").filter({ hasText: "Đã xóa lịch sử hội thoại." }).waitFor();
    assert.equal(state.historyDeleted, true);
    console.log("PASS notification preferences/read, profile email proof and color, data confirmation");

    await go(profilePath + "/mat-khau");
    await page.getByLabel("Mật khẩu hiện tại", { exact: true }).fill("Current123!");
    await page.getByLabel("Mật khẩu mới", { exact: true }).fill("NewPassword321!");
    await page.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill("different1");
    await click(page, "Lưu mật khẩu mới");
    await page.getByRole("alert").filter({ hasText: "chưa khớp" }).waitFor();
    assert.equal(state.passwordChanged, false);
    await page.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill("NewPassword321!");
    await click(page, "Lưu mật khẩu mới");
    await page.waitForURL(site + "/dang-nhap");
    await page.goBack();
    await page.waitForURL(/\/dang-nhap/);
    assert.equal(await page.getByTestId("app-shell").count(), 0);
    assert.equal(state.passwordChanged, true);
    const googleContext = await browser.newContext({ serviceWorkers: "block" });
    try {
      const google = await fixturesFor(googleContext);
      google.user.accountType = "GOOGLE";
      const tab = await googleContext.newPage();
      await tab.goto(site + profilePath + "/mat-khau");
      await heading(tab, "Tạo mật khẩu đăng nhập");
      assert.equal(await tab.getByLabel("Mật khẩu hiện tại", { exact: true }).count(), 0);
      await tab.getByLabel("Mật khẩu mới", { exact: true }).fill("NewPassword321!");
      await tab.getByLabel("Nhập lại mật khẩu mới", { exact: true }).fill("NewPassword321!");
      await click(tab, "Tạo mật khẩu đăng nhập");
      await tab.waitForURL(site + "/dang-nhap");
      assert.equal(google.passwordChanged, true);
    } finally {
      await googleContext.close();
    }
    console.log("PASS local password change, Google password creation and Back purge");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.W3_CHROME });
  try {
    if (shotDir) {
      fs.mkdirSync(shotDir, { recursive: true });
      for (const colorScheme of ["light", "dark"]) await capture(browser, colorScheme);
    }
    await exercise(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
