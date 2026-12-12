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
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      await response.arrayBuffer();
      if (response.ok) return;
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
      thumbnailUrl: `/sign-media/${sha}-1.jpg`,
      imageUrls: [`/sign-media/${sha}-1.jpg`, `/sign-media/${sha}-2.jpg`],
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
      thumbnailUrl: `/sign-media/${sha}-2.jpg`,
      imageUrls: [`/sign-media/${sha}-2.jpg`],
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
      thumbnailUrl: `/sign-media/${sha}-1.jpg`,
      imageUrls: [`/sign-media/${sha}-1.jpg`],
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

async function checkContrast(page, selectors, { reportOnly = false } = {}) {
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
    function backgroundsOf(el) {
      let node = el;
      const layers = [];
      while (node) {
        const style = getComputedStyle(node);
        const stops = style.backgroundImage.match(/\brgba?\([^)]+\)/g);
        // The overview uses opaque sRGB gradient stops. Check the least favorable stop.
        if (stops?.length && stops.every((stop) => rgba(stop)[3] === 255)) {
          layers.push(stops.map(rgba));
          break;
        }
        const [r, g, b, a] = rgba(style.backgroundColor);
        if (a > 0) layers.push([[r, g, b, a]]);
        if (a === 255) break;
        node = node.parentElement;
      }
      let backgrounds = [[255, 255, 255]];
      for (const colors of layers.reverse()) {
        backgrounds = backgrounds.flatMap((under) => colors.map((color) => {
          const alpha = color[3] / 255;
          return under.map((channel, i) => color[i] * alpha + channel * (1 - alpha));
        }));
      }
      return backgrounds;
    }
    const targets = new Map();
    if (sels) {
      for (const sel of sels) {
        const el = document.querySelector(sel);
        if (!el) throw new Error(`Missing contrast target: ${sel}`);
        targets.set(el, { text: sel });
      }
    } else {
      for (const root of document.querySelectorAll("main, [data-testid=app-header], [role=dialog]")) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const el = node.parentElement;
          const text = node.textContent.trim();
          if (!text || el.closest("script, style, option, svg, [hidden]") ||
              (el.closest('[aria-hidden="true"]') && !el.matches(".collection-field-count"))) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          if (range.getClientRects().length) {
            const previous = targets.get(el)?.text;
            targets.set(el, { text: previous ? `${previous} ${text}` : text });
          }
        }
        for (const el of root.querySelectorAll("input:not([type=hidden]), textarea, select")) {
          if (!el.getClientRects().length) continue;
          if (el.value) targets.set(el, { text: el.getAttribute("aria-label") || "Field value" });
          else if (el.placeholder) targets.set(el, { text: el.placeholder, pseudo: "::placeholder" });
        }
        for (const control of root.querySelectorAll("button[aria-label], a[aria-label]")) {
          if (control.textContent.trim() || !control.getClientRects().length) continue;
          const icon = control.querySelector("svg");
          if (icon) targets.set(icon, { text: control.getAttribute("aria-label"), icon: true });
        }
      }
    }
    return [...targets].flatMap(([el, { text, pseudo, icon }]) => {
      if (!sels && (getComputedStyle(el).visibility !== "visible" ||
          el.closest(":disabled, [aria-disabled=true], [inert]"))) return [];
      const style = getComputedStyle(el, pseudo);
      const [fr, fg, fb, alpha] = rgba(style.color);
      const opacity = (alpha / 255) * Number(style.opacity);
      const contrast = backgroundsOf(el).map(([br, bg, bb]) => {
        const l1 = luminance(fr * opacity + br * (1 - opacity), fg * opacity + bg * (1 - opacity), fb * opacity + bb * (1 - opacity));
        const l2 = luminance(br, bg, bb);
        return { background: [br, bg, bb], ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) };
      }).sort((a, b) => a.ratio - b.ratio)[0];
      const size = parseFloat(style.fontSize);
      const minimum = size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      const control = el.closest("a, button, summary, label, input, textarea, select");
      const kind = icon ? "icon"
        : el.closest(".hub-tabs a, .lib-chip, .lib-badge") ? "chip"
        : control?.matches(".bg-primary, [data-variant=default], .home-primary-button") ? "primary"
          : control?.matches("[data-slot=button]") ? "secondary"
            : control?.tagName === "A" ? "link"
              : control?.matches("button, summary") ? "button" : "label";
      return [{ text, kind, minimum: icon ? 4.5 : minimum, foreground: style.color, ...contrast }];
    });
  }, selectors);
  assert.ok(ratios.length, "Expected visible contrast targets");
  const failed = ratios.filter((item) => item.ratio < item.minimum);
  if (!reportOnly) assert.deepEqual(failed, [], `AA contrast failed: ${JSON.stringify(failed)}`);
  return ratios;
}

async function checkAppNavigation(page, site, seed) {
  let refresh = 0;
  let me = 0;
  const reads = new Map();
  const trackRead = (request) => {
    if (request.method() !== "GET" || !new URL(request.url()).pathname.startsWith("/api/v1/")) return;
    let finish;
    const done = new Promise((resolve) => { finish = resolve; });
    reads.set(request, { done, finish });
  };
  const finishRead = (request) => { reads.get(request)?.finish(); reads.delete(request); };
  const settleReads = async () => {
    await page.waitForFunction(() => {
      const main = document.querySelector("main");
      return main?.textContent.trim() && !main.querySelector('[aria-busy=true], [role=progressbar]:not([aria-valuenow])');
    });
    // A visible shell is not completion: background progress and notification reads can still be active.
    while (reads.size) await Promise.all([...reads.values()].map((read) => read.done));
  };
  const count = (request) => {
    const { pathname } = new URL(request.url());
    if (pathname === "/api/v1/auth/refresh" && request.method() === "POST") refresh++;
    if (pathname === "/api/v1/auth/me" && request.method() === "GET") me++;
  };
  page.on("request", count);
  page.on("request", trackRead);
  page.on("requestfinished", finishRead);
  page.on("requestfailed", finishRead);
  try {
    await page.goto(site + "/app");
    await page.getByTestId("home-goals").waitFor();
    await settleReads();
    assert.deepEqual({ refresh, me }, { refresh: 1, me: 1 });
    await page.evaluate(() => {
      document.documentElement.dataset.appNavigation = "ready";
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="app-loading"]')) {
          document.documentElement.dataset.appNavigation = "loading";
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const check = async (path) => {
      await page.waitForURL(site + path);
      await page.getByTestId("app-shell").waitFor();
      await settleReads();
      assert.deepEqual({ refresh, me }, { refresh: 1, me: 1 }, path);
      assert.equal(await page.locator("html").getAttribute("data-app-navigation"), "ready", path);
    };
    const nav = page.getByTestId("app-nav");
    const header = page.getByTestId("app-header");
    await nav.locator('a[href="/app/tu-dien"]').click();
    await check("/app/tu-dien");
    await header.getByRole("link", { name: "Khám phá từ điển" }).click();
    await check("/app/tu-dien/kham-pha");
    const detailPath = `/app/tu-dien/${seed.greetingId}`;
    await page.getByTestId("library-grid").locator(`a[href="${detailPath}"]`).click();
    await check(detailPath);
    await nav.locator('a[href="/app"]').click();
    await check("/app");
    await page.goBack();
    await check(detailPath);
    await page.goForward();
    await check("/app");
    await page.setViewportSize({ width: 390, height: 844 });
    await nav.getByRole("link", { name: "Học tập", exact: true }).click();
    await check("/app/tu-dien");
    await nav.getByRole("link", { name: "Trang chủ", exact: true }).click();
    await check("/app");
    await page.setViewportSize({ width: 1440, height: 960 });
    await nav.getByRole("link", { name: "Học tập", exact: true }).click();
    await header.getByRole("link", { name: "Khám phá từ điển" }).click();
    await check("/app/tu-dien/kham-pha");
    console.log("PASS app navigation, Back/Forward and mobile tabs share one refresh and /me check");
  } finally {
    page.off("request", count);
    page.off("request", trackRead);
    page.off("requestfinished", finishRead);
    page.off("requestfailed", finishRead);
  }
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
    await page.getByRole("button", { name: "Bỏ qua hướng dẫn", exact: true }).click();
    await page.getByTestId("library-grid").waitFor();
    await page.waitForLoadState("networkidle");
    await checkAppNavigation(page, site, seed);

    // 3. Initial list load + HTML escaping + nav active state
    await page.getByTestId("library-grid").waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);
    assert.equal(await page.getByTestId("library-count").textContent(), "1–20 / 25 ký hiệu");
    assert.equal(await page.getByTestId("app-nav").locator('a[href="/app/tu-dien"]').getAttribute("aria-current"), "page");
    await page.getByText("<b>Ký hiệu thử</b>", { exact: true }).waitFor();
    assert.equal(await page.locator("b").filter({ hasText: "Ký hiệu thử" }).count(), 0);
    assert.ok((await page.getByTestId("library-attribution").textContent()).includes("QIPEDC"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440);
    const listSelectors = [
      ".app-brand", ".app-nav-sidebar[aria-current=page]", ".app-nav-sidebar:not([aria-current])",
      ".app-page-title-fallback",
      ".lib-header h1", ".lib-subtitle", ".lib-chip", ".lib-card-word", ".lib-card-topic", ".lib-preview-btn", ".lib-count",
    ];
    await checkContrast(page, listSelectors);
    await saveShot(page, "LIB-desktop-light.png");
    await saveShot(page, "LIB-fix1-desktop-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page, listSelectors);
    await saveShot(page, "LIB-desktop-dark.png");
    await page.emulateMedia({ colorScheme: "light" });

    // Mobile list screenshots (AppShell switches layout at 900px, remounting children)
    await page.evaluate(() => {
      window.libraryResizeMetrics = [];
      const sample = () => window.libraryResizeMetrics.push({ width: innerWidth, scroll: document.documentElement.scrollWidth,
        outside: [...document.querySelectorAll("body *")].filter(element => element.getBoundingClientRect().right > innerWidth + 1)
          .map(element => ({ tag: element.tagName, className: element.className, right: element.getBoundingClientRect().right })) });
      window.addEventListener("resize", () => { sample(); requestAnimationFrame(sample); }, { once: true });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("library-grid").waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] img[data-ready="true"]').length >= 1);
    assert.equal(await page.getByTestId("app-nav").locator('a[href="/app/tu-dien"]').getAttribute("aria-current"), "page");
    const mobileOverflow = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      outside: [...document.querySelectorAll("body *")].filter(element => element.getBoundingClientRect().right > innerWidth)
        .map(element => ({ tag: element.tagName, className: element.className, right: element.getBoundingClientRect().right })),
    }));
    assert.equal(mobileOverflow.width, 390, JSON.stringify(mobileOverflow.outside));
    await page.waitForFunction(() => window.libraryResizeMetrics.length >= 2);
    const resizeMetrics = await page.evaluate(() => window.libraryResizeMetrics);
    assert.deepEqual(resizeMetrics.filter(metric => metric.scroll > metric.width), [], "the shell fits before React applies the mobile layout");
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

    // 5. Search + "/" keyboard shortcut + sort + category listbox
    await page.locator("h1").click();
    await page.keyboard.press("/");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-testid")), "library-search");
    await page.getByTestId("library-search").fill("Xin chào");
    await page.getByTestId("library-search").press("Enter");
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 1);
    await page.getByRole("button", { name: "Xóa tìm kiếm" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="library-grid"] article').length === 20);

    // The sort list opens right below its button: arrow keys move, Esc returns focus, an outside press closes it
    const sort = page.getByTestId("library-sort-select");
    const sortList = page.getByRole("listbox", { name: "Sắp xếp" });
    await sort.press("ArrowDown");
    await sortList.waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    const sortBox = await sort.boundingBox();
    const listBox = await page.locator(".lib-select-panel").boundingBox();
    assert.ok(listBox.y >= sortBox.y + sortBox.height && listBox.y < sortBox.y + sortBox.height + 12, "The list opens right below its button");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-selected")), "true");
    await page.keyboard.press("End");
    assert.equal(await sortList.getByRole("option").last().evaluate((option) => option === document.activeElement), true);
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowDown");
    assert.equal(await sortList.getByRole("option").nth(1).evaluate((option) => option === document.activeElement), true);
    await sort.click();
    await sortList.waitFor({ state: "detached" });
    await sort.click();
    await page.locator("h1").click();
    await sortList.waitFor({ state: "detached" });
    await sort.press("Enter");
    await page.keyboard.press("Escape");
    await sortList.waitFor({ state: "detached" });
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

    // 9. Detail screen (/app/tu-dien/[id]) via clicking card image + inline video + collapsed source/license + note dialog
    const mediaBox = await page.locator("article.lib-card", { hasText: "Xin chào" }).locator(".lib-preview-media").boundingBox();
    assert.ok(mediaBox);
    await page.mouse.click(mediaBox.x + mediaBox.width / 2, mediaBox.y + mediaBox.height / 2);
    await page.waitForURL(`${site}/app/tu-dien/${seed.greetingId}`);
    const detailHeading = page.getByTestId("app-header").getByRole("heading", { name: "Xin chào" });
    await detailHeading.waitFor();
    assert.equal(await detailHeading.evaluate((heading) => getComputedStyle(heading).fontSize), "20px");
    await page.getByTestId("library-detail").waitFor();
    assert.ok(detailAuthHeaders.length >= 1 && detailAuthHeaders.every((h) => h === null), `Expected no Authorization header on public detail fetch, got: ${JSON.stringify(detailAuthHeaders)}`);
    assert.equal(await page.getByTestId("app-nav").locator('a[href="/app/tu-dien"]').getAttribute("aria-current"), "page");
    const guidance = page.locator("section").filter({ has: page.getByRole("heading", { name: "Hướng dẫn thực hiện" }) });
    assert.equal(await guidance.getByText(/^Nguồn:/).count(), 0);
    assert.equal(await page.locator(".lib-source-details").count(), 0);
    const detailSource = (await page.getByTestId("detail-attribution").textContent()).trim();
    assert.equal(detailSource, "Nguồn: KhangCN/Video_VSL");
    assert.doesNotMatch(detailSource, /giấy phép|https?:\/\/|SHA256|H\.264|Nhãn theo nguồn/i);
    assert.equal(await page.getByTestId("detail-gallery-zoom").count(), 0);
    assert.equal(await page.getByTestId("image-lightbox").count(), 0);
    const mainImage = page.getByTestId("detail-gallery-image");
    const firstSrc = await mainImage.getAttribute("src");
    const thumbs = page.getByTestId("detail-step-thumb");
    assert.equal(await thumbs.count(), 2);
    assert.equal(await thumbs.nth(0).getAttribute("aria-current"), "true");
    await thumbs.nth(1).click();
    assert.equal(await page.getByTestId("image-lightbox").count(), 0);
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await thumbs.nth(1).getAttribute("aria-current"), "true");
    assert.notEqual(await mainImage.getAttribute("src"), firstSrc);
    await page.getByText("Ảnh 2/2", { exact: true }).waitFor();
    await page.keyboard.press("ArrowLeft");
    assert.equal(await thumbs.nth(0).getAttribute("aria-current"), "true");
    assert.equal(await mainImage.getAttribute("src"), firstSrc);
    await page.keyboard.press("ArrowRight");
    assert.equal(await thumbs.nth(1).getAttribute("aria-current"), "true");
    await page.keyboard.press("ArrowLeft");
    assert.equal(await thumbs.nth(0).getAttribute("aria-current"), "true");
    assert.equal(await page.locator(`a[href="/app/tu-dien/bo-suu-tap/them/${seed.greetingId}"]`).count(), 1);
    await checkContrast(page);
    await saveShot(page, "LIB-detail-desktop-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await saveShot(page, "LIB-detail-desktop-dark.png");
    await page.emulateMedia({ colorScheme: "light" });

    // Inline video inside page (no modal dialog / overlay) + close video returns to gallery & focus
    await page.getByTestId("detail-video-button").click();
    const inlineVideo = page.getByTestId("detail-inline-video");
    await inlineVideo.waitFor();
    assert.match(await inlineVideo.getAttribute("src"), /^\/sign-media\/.+\.mp4$/);
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await page.evaluate(() => Boolean(document.querySelector('[data-testid="app-shell"]')?.inert)), false);
    await saveShot(page, "LIB-fix1-video-inline.png");
    await page.getByTestId("detail-video-close").click();
    await page.getByTestId("detail-gallery").waitFor();
    assert.equal(await page.getByTestId("detail-inline-video").count(), 0);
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

    // HTML safety on detail + ?from= safe return / open-redirect guard
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(`${site}/app/tu-dien/${seed.htmlId}`);
    await page.getByTestId("library-detail").waitFor();
    await page.getByRole("heading", { name: "<b>Ký hiệu thử</b>" }).waitFor();
    await page.getByText("<script>alert(1)</script> Nghĩa văn bản thuần.").waitFor();
    assert.equal(await page.locator("script").filter({ hasText: "alert(1)" }).count(), 0);

    await page.goto(`${site}/app/tu-dien/${seed.greetingId}?from=${encodeURIComponent("/app/giao-tiep/giong-noi-thanh-ky-hieu")}`);
    await page.getByTestId("detail-back").getByText("Quay lại Giao tiếp").waitFor();
    await page.getByTestId("detail-back").click();
    await page.waitForURL(`${site}/app/giao-tiep/giong-noi-thanh-ky-hieu`);

    await page.goto(`${site}/app/tu-dien/${seed.greetingId}?from=${encodeURIComponent("https://evil.example/app/giao-tiep")}`);
    await page.getByTestId("detail-back").getByText("Quay lại Học tập").waitFor();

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
    for (const route of ['/', '/app', '/app/tu-dien', `/app/tu-dien/chu-de/${seed.catCommId}`]) await waitFor(nextOrigin + route);

    const browser = await chromium.launch({
      executablePath: chrome,
      ignoreDefaultArgs: ["--disable-back-forward-cache"],
    });
    try {
      if (process.env.LIB_LEARNING_HUB_ONLY !== "1") await runLibraryChecks(browser, site, seed);
      // Each suite gets its own production proxy limiter on the disposable origin.
      app = await createApp();
      await runLearningHubChecks({ browser, site, seed, backend, checkContrast });
    } catch (error) {
      console.error(error);
      throw error;
    } finally {
      for (const context of browser.contexts()) await context.close();
      await browser.close();
    }

    // run-all.cjs runs app-shell.cjs as its own suite.
    if (process.env.LIB_SKIP_APP_SHELL === "1") return;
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
