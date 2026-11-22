const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const os = require("node:os");
const { runLearningHubChecks } = require("./learning-hub.cjs");
const path = require("node:path");

const playwrightPath = process.env.W3_PLAYWRIGHT;
const { chromium } = require(playwrightPath || "playwright");
const root = path.resolve(__dirname, "../../..");
const backend = createRequire(path.join(root, "backend/package.json"));
const chrome = process.env.W3_CHROME;
const mongoBinary = process.env.MONGOMS_SYSTEM_BINARY;
const flutter = path.resolve(process.env.W3_FLUTTER_WEB || path.join(root, "build/web"));
const captureDir = process.env.LIB_SCREENSHOT_DIR && path.resolve(process.env.LIB_SCREENSHOT_DIR);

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
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Listener did not become ready: ${url}`);
}

function saveShot(page, name) {
  if (!captureDir) return;
  fs.mkdirSync(captureDir, { recursive: true });
  return page.screenshot({ path: path.join(captureDir, name), animations: "disabled" });
}

async function seedLibrary(site, mongoose) {
  const { Category } = backend("./dist/models/Category.model.js");
  const { DictionaryEntry } = backend("./dist/models/DictionaryEntry.model.js");
  const createdBy = new mongoose.Types.ObjectId();
  const mediaDir = path.join(root, ".runtime/sign-library-media");
  fs.mkdirSync(mediaDir, { recursive: true });

  const videoFixture = path.join(__dirname, "fixtures/sign.mp4");
  const imgFixture = path.join(__dirname, "fixtures/sign.jpg");
  const sha = createHash("sha256").update(fs.readFileSync(videoFixture)).digest("hex");
  const files = [`${sha}.mp4`, `${sha}-1.jpg`, `${sha}-2.jpg`];
  const created = [];
  for (const file of files) {
    const target = path.join(mediaDir, file);
    if (!fs.existsSync(target)) {
      fs.copyFileSync(file.endsWith(".mp4") ? videoFixture : imgFixture, target);
      created.push(target);
    }
  }

  const catComm = await Category.create({
    name: "Giao tiếp",
    slug: "giao-tiep",
    description: "Chào hỏi hàng ngày",
    sortOrder: 1,
    wordCount: 15,
    status: "ACTIVE",
  });
  const catFamily = await Category.create({
    name: "Gia đình",
    slug: "gia-dinh",
    description: "Người thân",
    sortOrder: 2,
    wordCount: 10,
    status: "ACTIVE",
  });

  const entries = [
    {
      word: "Xin chào",
      categoryId: catComm._id,
      createdBy,
      definition: "Dùng để chào hỏi khi gặp mặt.",
      usageExample: "Xin chào, tôi là Minh.",
      notes: "Đưa bàn tay phải lên ngang mặt, vẫy nhẹ.\nNguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.",
      difficulty: "BEGINNER",
      videoUrl: `${site}/sign-media/${sha}.mp4`,
      thumbnailUrl: `${site}/sign-media/${sha}-1.jpg`,
      imageUrls: [`${site}/sign-media/${sha}-1.jpg`, `${site}/sign-media/${sha}-2.jpg`],
      status: "PUBLISHED",
      publishedAt: new Date(Date.now() - 1000),
    },
    {
      word: "<b>Ký hiệu thử</b>",
      categoryId: catFamily._id,
      createdBy,
      definition: "<script>alert(1)</script> Nghĩa văn bản thuần.",
      usageExample: "<i>Ví dụ an toàn</i>",
      notes: "Giữ ký hiệu rõ ràng.",
      difficulty: "BEGINNER",
      videoUrl: `${site}/sign-media/${sha}.mp4`,
      thumbnailUrl: `${site}/sign-media/${sha}-2.jpg`,
      imageUrls: [`${site}/sign-media/${sha}-2.jpg`],
      status: "PUBLISHED",
      publishedAt: new Date(Date.now() - 2000),
    },
  ];
  for (let i = 3; i <= 25; i++) {
    entries.push({
      word: `Từ mẫu ${String(i).padStart(2, "0")}`,
      categoryId: i % 2 === 0 ? catFamily._id : catComm._id,
      createdBy,
      definition: `Định nghĩa mẫu số ${i}`,
      usageExample: `Ví dụ mẫu ${i}`,
      difficulty: "BEGINNER",
      videoUrl: `${site}/sign-media/${sha}.mp4`,
      thumbnailUrl: `${site}/sign-media/${sha}-1.jpg`,
      imageUrls: [`${site}/sign-media/${sha}-1.jpg`],
      status: "PUBLISHED",
      publishedAt: new Date(Date.now() - i * 1000),
    });
  }
  const inserted = await DictionaryEntry.insertMany(entries);
  return {
    greetingId: String(inserted[0]._id),
    htmlId: String(inserted[1]._id),
    catCommId: String(catComm._id),
    catFamilyId: String(catFamily._id),
    cleanupMedia: () => {
      for (const file of created) fs.rmSync(file, { force: true });
    },
  };
}

async function checkContrast(page, selectors) {
  const ratios = await page.evaluate((sels) => {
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
    return sels.map((sel) => {
      const el = document.querySelector(sel);
      const [fr, fg, fb] = rgba(getComputedStyle(el).color);
      const [br, bg, bb] = bgOf(el);
      const l1 = luminance(fr, fg, fb);
      const l2 = luminance(br, bg, bb);
      return { sel, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) };
    });
  }, selectors);
  assert.ok(ratios.every((item) => item.ratio >= 4.5), `AA contrast failed: ${JSON.stringify(ratios)}`);
}

async function runLibraryChecks(browser, site, seed) {
  const email = `lib.test+${randomUUID().slice(0, 8)}@example.invalid`;
  const password = `A1${randomUUID()}`;
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errors = [];
  let allow503 = false;
  let rejected503 = 0;

  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (allow503 && /503/.test(msg.text())) {
      rejected503++;
      return;
    }
    errors.push(`console.error: ${msg.text()}`);
  });
  const detailAuthHeaders = [];
  page.on("request", (req) => {
    const pathname = new URL(req.url()).pathname;
    if (pathname === `/api/v1/dictionary/${seed.greetingId}` && req.method() === "GET") {
      detailAuthHeaders.push(req.headers().authorization ?? null);
    }
  });

  try {
    // 1. Logged-out guard check on the flat catalog
    const unauth = await page.goto(`${site}/app/tu-dien/kham-pha`, { waitUntil: "commit" });
    assert.equal(unauth.headers()["cache-control"], "no-store");
    await page.waitForURL((url) => url.pathname === "/dang-nhap", { waitUntil: "commit" });

    // 2. Register & sign in
    await page.goto(`${site}/dang-ky?returnTo=%2Fapp%2Ftu-dien%2Fkham-pha`);
    await page.getByLabel("Tên hiển thị").fill("Minh Anh");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByLabel("Nhập lại mật khẩu").fill(password);
    await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/register"),
      page.getByTestId("auth-submit").click(),
    ]);
    await page.waitForURL((url) => url.pathname === "/dang-nhap");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/login"),
      page.getByTestId("auth-submit").click(),
    ]);
    await page.waitForURL(`${site}/app/tu-dien/kham-pha`);

    // 3. Initial list load + HTML escaping + nav active state
    await page.getByTestId("library-grid").waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);
    assert.equal(await page.getByTestId("library-count").textContent(), "1–20 / 25 ký hiệu");
    assert.equal(await page.getByTestId("app-nav").locator('a[href="/app/tu-dien"]').getAttribute("aria-current"), "page");
    await page.getByText("<b>Ký hiệu thử</b>", { exact: true }).waitFor();
    assert.equal(await page.locator("b").filter({ hasText: "Ký hiệu thử" }).count(), 0);
    assert.ok((await page.getByTestId("library-attribution").textContent()).includes("QIPEDC"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440);
    const listSelectors = [".lib-header h1", ".lib-subtitle", ".lib-chip", ".lib-card-word", ".lib-card-topic", ".lib-preview-btn", ".lib-count"];
    await checkContrast(page, listSelectors);
    await saveShot(page, "LIB-desktop-light.png");
    await saveShot(page, "LIB-fix1-desktop-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page, listSelectors);
    await saveShot(page, "LIB-desktop-dark.png");
    await page.emulateMedia({ colorScheme: "light" });

    // Mobile list screenshots (AppShell switches layout at 900px, remounting children)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("library-grid").waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] img[data-ready="true"]').length >= 1);
    assert.equal(await page.getByTestId("app-nav").locator('a[href="/app/tu-dien"]').getAttribute("aria-current"), "page");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await saveShot(page, "LIB-mobile-light.png");
    await saveShot(page, "LIB-fix1-mobile-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await saveShot(page, "LIB-mobile-dark.png");
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByTestId("library-grid").waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);

    // 4. Pagination (page 2 + jump back to 1)
    await page.getByTestId("library-pagination").getByRole("button", { name: "2", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 5);
    assert.equal(await page.getByTestId("library-count").textContent(), "21–25 / 25 ký hiệu");
    await page.getByTestId("library-page-input").fill("1");
    await page.getByTestId("library-page-input").press("Enter");
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);

    // 5. Search + "/" keyboard shortcut + sort + category dialog
    await page.locator("h1").click();
    await page.keyboard.press("/");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "library-search");
    await page.getByTestId("library-search").fill("Xin chào");
    await page.getByTestId("library-search").press("Enter");
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 1);
    await page.getByRole("button", { name: "Xóa tìm kiếm" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);

    // Sort dialog a11y: inert background, focus trap, "/" does NOT focus search while dialog is open, Esc returns focus
    await page.getByTestId("library-sort-select").click();
    await page.getByRole("dialog", { name: "Chọn sắp xếp" }).waitFor();
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-testid="app-shell"]')?.inert)), true);
    await page.keyboard.press("/");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), null);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]'))), true);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog", { name: "Chọn sắp xếp" }).waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "library-sort-select");

    await page.getByTestId("library-category-select").click();
    await page.getByRole("option", { name: "Gia đình" }).click();
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "library-category-select");
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 12);
    await page.getByRole("button", { name: "Gia đình", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);

    // Inline video preview button test
    await page.getByRole("button", { name: "Xem trước video Xin chào" }).click();
    await page.locator('video[aria-label="Xem trước video Xin chào"]').waitFor();
    await page.getByRole("button", { name: "Dừng xem trước Xin chào" }).click();

    // 6. Favorite toggle on list + persistence
    const favBtn = page.getByRole("button", { name: "Yêu thích Xin chào" });
    const [favPost] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/favorites" && r.request().method() === "POST"),
      favBtn.click(),
    ]);
    assert.equal(favPost.status(), 201);
    assert.equal(await page.getByRole("button", { name: "Bỏ yêu thích Xin chào" }).getAttribute("aria-pressed"), "true");
    const [favDel] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/favorites/${seed.greetingId}` && r.request().method() === "DELETE"),
      page.getByRole("button", { name: "Bỏ yêu thích Xin chào" }).click(),
    ]);
    assert.equal(favDel.status(), 200);

    // A click during the initial favorites load preserves the existing hearts.
    const existingFavorites = ["<b>Ký hiệu thử</b>", "Từ mẫu 03"];
    for (const word of existingFavorites) {
      await page.getByRole("button", { name: `Yêu thích ${word}`, exact: true }).click();
      await page.getByRole("button", { name: `Bỏ yêu thích ${word}`, exact: true }).waitFor();
    }
    let releaseFavorites;
    const favoritesGate = new Promise((resolve) => { releaseFavorites = resolve; });
    await page.route("**/api/v1/favorites?*", async (route) => {
      const response = await route.fetch();
      await favoritesGate;
      await route.fulfill({ response });
    }, { times: 1 });
    try {
      await page.reload();
      await favBtn.click();
    } finally {
      releaseFavorites();
    }
    for (const word of [...existingFavorites, "Xin chào"]) {
      const heart = page.getByRole("button", { name: `Bỏ yêu thích ${word}`, exact: true });
      await heart.waitFor();
      assert.equal(await heart.getAttribute("aria-pressed"), "true");
    }
    await saveShot(page, "LIB-fix2-favorites-during-load.png");

    // 7. Empty state
    await page.getByTestId("library-search").fill("khongtontaikyhieu999");
    await page.getByTestId("library-search").press("Enter");
    await page.getByTestId("library-empty").waitFor();
    await saveShot(page, "LIB-empty-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await saveShot(page, "LIB-empty-dark.png");
    await page.emulateMedia({ colorScheme: "light" });
    await page.getByRole("button", { name: "Xóa tìm kiếm" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);

    // 8. Error state + no toast on background/read error + retry
    allow503 = true;
    await page.route("**/api/v1/dictionary?*", (route) => route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
    await page.getByTestId("library-refresh").click();
    await page.getByTestId("library-error").waitFor();
    assert.equal(await page.locator("[data-sonner-toast]").count(), 0);
    await saveShot(page, "LIB-error-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await saveShot(page, "LIB-error-dark.png");
    await page.emulateMedia({ colorScheme: "light" });
    allow503 = false;
    await page.getByTestId("library-error").getByRole("button", { name: "Thử lại" }).click();
    await page.getByTestId("library-grid").waitFor();

    // 9. Detail screen (/app/tu-dien/[id]) via clicking card image + video dialog + note dialog + QIPEDC attribution
    const mediaBox = await page.locator("article.lib-card", { hasText: "Xin chào" }).locator(".lib-preview-media").boundingBox();
    assert.ok(mediaBox);
    await page.mouse.click(mediaBox.x + mediaBox.width / 2, mediaBox.y + mediaBox.height / 2);
    await page.waitForURL(`${site}/app/tu-dien/${seed.greetingId}`);
    const detailHeading = page.getByTestId("app-header").getByRole("heading", { name: "Xin chào" });
    await detailHeading.waitFor();
    assert.equal(await detailHeading.evaluate((heading) => getComputedStyle(heading).fontSize), "18px");
    await page.getByTestId("library-detail").waitFor();
    assert.ok(detailAuthHeaders.length >= 1 && detailAuthHeaders.every((h) => h === null), `Expected no Authorization header on public detail fetch, got: ${JSON.stringify(detailAuthHeaders)}`);
    assert.equal(await page.getByTestId("app-nav").locator('a[href="/app/tu-dien"]').getAttribute("aria-current"), "page");
    assert.ok((await page.getByTestId("detail-attribution").textContent()).includes("QIPEDC"));
    const guidance = page.locator("section").filter({ has: page.getByRole("heading", { name: "Hướng dẫn thực hiện" }) });
    await guidance.getByText(/^Nguồn: KhangCN\/Video_VSL/).waitFor();
    const sourceDetails = page.locator(".lib-source-details");
    await sourceDetails.locator("summary").click();
    assert.equal(await sourceDetails.getByRole("link", { name: "Apache 2.0" }).getAttribute("href"), "/sign-media/license/apache-2.0");
    await sourceDetails.locator("summary").click();
    assert.equal(await page.locator(`a[href="/legacy-web#/collections/save/${seed.greetingId}"]`).count(), 1);
    await saveShot(page, "LIB-detail-desktop-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await saveShot(page, "LIB-detail-desktop-dark.png");
    await page.emulateMedia({ colorScheme: "light" });

    // Video modal + close button initial focus + Tab trap + inert + Escape focus return
    await page.getByTestId("detail-video-button").click();
    await page.getByTestId("detail-video-dialog").waitFor();
    assert.ok((await page.getByTestId("detail-video-dialog").textContent()).includes("QIPEDC"));
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Đóng");
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-testid="app-shell"]')?.inert)), true);
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="detail-video-dialog"]'))), true);
    await saveShot(page, "LIB-fix1-video-dialog.png");
    await page.keyboard.press("Escape");
    await page.getByTestId("detail-video-dialog").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-testid="app-shell"]')?.inert)), false);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "detail-video-button");

    // Sign note dialog: GET error disables save + barrierDismissible:false + retry + focus textarea
    let notePutCount = 0;
    const onNotePut = (req) => {
      if (new URL(req.url()).pathname === `/api/v1/sign-notes/${seed.greetingId}` && req.method() === "PUT") {
        notePutCount++;
      }
    };
    page.on("request", onNotePut);
    allow503 = true;
    await page.route(`**/api/v1/sign-notes/${seed.greetingId}`, (route) => {
      if (route.request().method() === "GET") {
        return route.fulfill({ status: 503, json: { success: false } });
      }
      return route.continue();
    }, { times: 1 });
    await page.getByTestId("detail-note-button").click();
    await page.getByTestId("detail-note-dialog").waitFor();
    await page.getByTestId("detail-note-dialog").getByRole("alert").waitFor();
    assert.equal(await page.getByRole("button", { name: "Lưu ghi chú" }).isDisabled(), true);
    assert.equal(await page.getByLabel("Cách nhớ, ngữ cảnh hoặc từ hay nhầm").isDisabled(), true);
    await page.mouse.click(10, 10);
    assert.equal(await page.getByTestId("detail-note-dialog").isVisible(), true);
    await saveShot(page, "LIB-fix1-note-error.png");
    assert.equal(notePutCount, 0);
    allow503 = false;
    await page.getByRole("button", { name: "Tải lại ghi chú" }).click();
    await page.waitForFunction(() => {
      const ta = document.querySelector('[data-testid="detail-note-dialog"] textarea');
      return Boolean(ta && !ta.disabled && document.activeElement === ta);
    });
    const noteDialog = page.getByTestId("detail-note-dialog");
    const noteHeading = noteDialog.getByRole("heading", { name: "Ghi chú của bạn" });
    assert.deepEqual(await noteHeading.evaluate((heading) => {
      const style = getComputedStyle(heading);
      return [style.fontSize, style.fontWeight];
    }), ["24px", "500"]);
    await saveShot(page, "LIB-fix2-note-title.png");
    const notifications = page.getByRole("region", { name: "Thông báo", exact: true });
    assert.equal(await notifications.getAttribute("aria-live"), "polite");
    assert.equal(await notifications.evaluate((region) => Boolean(region.closest("[inert]"))), false);

    const textarea = page.getByLabel("Cách nhớ, ngữ cảnh hoặc từ hay nhầm");
    const noteDraft = "Ghi chú kiểm thử E2E";
    const saveButton = noteDialog.getByRole("button", { name: "Lưu ghi chú" });
    const isNotePut = (response) => new URL(response.url()).pathname === `/api/v1/sign-notes/${seed.greetingId}` && response.request().method() === "PUT";
    await textarea.fill(noteDraft);
    allow503 = true;
    await page.route(`**/api/v1/sign-notes/${seed.greetingId}`, (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      return route.fulfill({ status: 503, json: { success: false } });
    }, { times: 1 });
    const [failedPut] = await Promise.all([page.waitForResponse(isNotePut), saveButton.click()]);
    assert.equal(failedPut.status(), 503);
    await noteDialog.getByRole("alert").waitFor();
    allow503 = false;
    assert.equal(await textarea.inputValue(), noteDraft);
    assert.equal(await textarea.isEnabled(), true);
    assert.equal(await saveButton.isEnabled(), true);
    assert.equal(await noteDialog.getByRole("button", { name: "Tải lại ghi chú" }).count(), 0);
    await saveShot(page, "LIB-fix2-note-put-error.png");

    const [retriedPut] = await Promise.all([page.waitForResponse(isNotePut), saveButton.click()]);
    assert.equal(retriedPut.ok(), true);
    assert.equal(notePutCount, 2);
    assert.deepEqual(retriedPut.request().postDataJSON(), { text: noteDraft });
    await notifications.getByText("Đã lưu ghi chú.", { exact: true }).waitFor();
    assert.match(await notifications.ariaSnapshot(), /Đã lưu ghi chú\./);
    await page.getByTestId("detail-note-dialog").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "detail-note-button");
    page.off("request", onNotePut);

    // Reopen note dialog resets stale text while loading and ignores aborted stale GET
    let delayedResolve;
    const delayedGate = new Promise((resolve) => { delayedResolve = resolve; });
    await page.route(`**/api/v1/sign-notes/${seed.greetingId}`, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await delayedGate;
      await route.fulfill({ status: 200, json: { success: true, data: { text: "STALE_NOTE_TEXT" } } }).catch(() => {});
    }, { times: 1 });
    await page.getByTestId("detail-note-button").click();
    await page.getByTestId("detail-note-dialog").waitFor();
    assert.equal(await page.getByLabel("Cách nhớ, ngữ cảnh hoặc từ hay nhầm").inputValue(), "");
    assert.equal(await page.getByLabel("Cách nhớ, ngữ cảnh hoặc từ hay nhầm").isDisabled(), true);
    await page.keyboard.press("Escape");
    await page.getByTestId("detail-note-dialog").waitFor({ state: "hidden" });
    await page.getByTestId("detail-note-button").click();
    await page.waitForFunction(() => {
      const ta = document.querySelector('[data-testid="detail-note-dialog"] textarea');
      return Boolean(ta && !ta.disabled);
    });
    assert.equal(await page.getByLabel("Cách nhớ, ngữ cảnh hoặc từ hay nhầm").inputValue(), "Ghi chú kiểm thử E2E");
    delayedResolve();
    await page.waitForTimeout(150);
    assert.equal(await page.getByLabel("Cách nhớ, ngữ cảnh hoặc từ hay nhầm").inputValue(), "Ghi chú kiểm thử E2E");
    await page.getByRole("button", { name: "Hủy" }).click();
    await page.getByTestId("detail-note-dialog").waitFor({ state: "hidden" });

    // Mobile detail
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await saveShot(page, "LIB-detail-mobile-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await saveShot(page, "LIB-detail-mobile-dark.png");
    await page.emulateMedia({ colorScheme: "light" });

    // HTML safety on detail
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(`${site}/app/tu-dien/${seed.htmlId}`);
    await page.getByTestId("library-detail").waitFor();
    await page.getByRole("heading", { name: "<b>Ký hiệu thử</b>" }).waitFor();
    await page.getByText("<script>alert(1)</script> Nghĩa văn bản thuần.").waitFor();
    assert.equal(await page.locator("script").filter({ hasText: "alert(1)" }).count(), 0);

    // Flutter reference screenshots if Flutter build exists
    if (captureDir && fs.existsSync(path.join(flutter, "main.dart.js"))) {
      await page.goto(`${site}/legacy-web#/dictionary/browse`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2500);
      await saveShot(page, "LIB-flutter-desktop-light.png");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(800);
      await saveShot(page, "LIB-flutter-mobile-light.png");
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.goto(`${site}/legacy-web#/dictionary/${seed.greetingId}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2500);
      await saveShot(page, "LIB-flutter-detail-desktop-light.png");
    }

    assert.deepEqual(errors, []);
    console.log(`PASS library E2E (list, search, filter, sort, pagination, favorites, detail, video, note, empty, error without toast, HTML escaping, ${rejected503} expected 503 diagnostics, 0 errors)`);
  } finally {
    await context.close();
  }
}

async function run() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-lib-e2e-"));
  const apiPort = await findFreePort();
  const nextPort = await findFreePort();
  const site = `http://127.0.0.1:${apiPort}`;
  const nextOrigin = `http://127.0.0.1:${nextPort}`;
  const safeEnv = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(apiPort),
    HOST: "127.0.0.1",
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
    JWT_ACCESS_SECRET: "lib-e2e-fixture-access-secret-32-chars",
    JWT_REFRESH_SECRET: "lib-e2e-fixture-refresh-secret-32-chars",
    SESSION_CHAIN_MODE: "compat",
    SESSION_CHAIN_CONTROL_DB: "signvoice_test_control",
    SESSION_CHAIN_CONTROL_COLLECTION: "transitions",
  };
  Object.assign(process.env, safeEnv);
  const { MongoMemoryReplSet } = backend("mongodb-memory-server-core");
  const mongoose = backend("mongoose");
  const mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1, name: "rs0", ip: "127.0.0.1" },
    binary: { version: "7.0.24", systemBinary: mongoBinary },
  });
  let ingress;
  let next;
  let seed;
  try {
    fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE, "");
    if (fs.existsSync(path.join(flutter, "main.dart.js"))) {
      fs.cpSync(flutter, process.env.WEB_BUILD_DIR, { recursive: true });
    } else {
      fs.mkdirSync(process.env.WEB_BUILD_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.WEB_BUILD_DIR, "index.html"), "<!doctype html><html><body></body></html>");
    }
    await mongoose.connect(mongo.getUri("signvoice_lib_e2e"));
    seed = await seedLibrary(site, mongoose);

    const { createApp } = backend("./dist/app.js");
    let app = await createApp();
    ingress = createServer({ keepAliveTimeout: 30_000 }, (req, res) => app(req, res)).listen(apiPort, "127.0.0.1");
    await once(ingress, "listening");
    next = spawn(
      process.execPath,
      [require.resolve(path.join(root, "node_modules/next/dist/bin/next")), "start", "--hostname", "127.0.0.1", "--port", String(nextPort)],
      {
        cwd: path.join(root, "apps/website"),
        stdio: "inherit",
        windowsHide: true,
        env: { ...safeEnv, API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: "false" },
      },
    );
    await waitFor(`${nextOrigin}/health`);

    const browser = await chromium.launch({
      executablePath: chrome,
      ignoreDefaultArgs: ["--disable-back-forward-cache"],
    });
    try {
      await runLibraryChecks(browser, site, seed);
      // Each suite gets its own production proxy limiter on the disposable origin.
      app = await createApp();
      await runLearningHubChecks({ browser, site, seed, backend, checkContrast });
    } finally {
      await browser.close();
    }

    app = await createApp();
    const appShell = spawn(process.execPath, [path.join(__dirname, "app-shell.cjs")], {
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
    const [shellCode] = await once(appShell, "exit");
    assert.equal(shellCode, 0, "e2e/app-shell.cjs failed");
  } finally {
    seed?.cleanupMedia?.();
    if (next && next.exitCode === null) {
      const closed = once(next, "exit");
      next.kill();
      await closed;
    }
    if (ingress) await new Promise((resolve) => ingress.close(resolve));
    await mongoose.disconnect().catch(() => {});
    await mongo.stop({ doCleanup: true }).catch(() => {});
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
