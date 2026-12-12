// NEXT-PORT-16: the public, read-only page for a shared collection, against stack.cjs (real proxy, API and database).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN;
assert.ok(site && new URL(site).hostname === "127.0.0.1", "Use a loopback stack");
assert.equal(process.env.WEB_AUTH_DISPOSABLE_DATABASE, "1", "This suite registers an account");
const images = process.env.PORT16_IMAGE_DIR;
// Seeded by stack.cjs.
const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
const blocked = "b1b2c3d4e5f60718293a4b5c6d7e8f90";
const shared = `/bo-suu-tap/chia-se/${code}`;
const inApp = `/app/tu-dien/bo-suu-tap/chia-se/${code}`;
const api = "**/api/v1/shared-collections/**";
const photo = `/sign-media/${"c".repeat(64)}.jpg`;
const fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));

async function open(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "vi-VN", reducedMotion: "reduce", ...options });
  const page = await context.newPage();
  const errors = [];
  const external = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", (request) => { if (!/^(?:data|blob):/.test(request.url()) && new URL(request.url()).origin !== site) external.push(request.url()); });
  return { context, page, errors, external };
}

const words = (page) => page.getByTestId("shared-public-words").locator("li");

/** A collection with hostile text, an inline avatar and managed photos. */
function hostile() {
  const id = (index) => `51a110ca1d1c7000000002${String(index).padStart(2, "0")}`;
  return { success: true, data: {
    collection: { _id: id(99), name: "Gia đình <img src=x onerror=alert(1)>", description: "<script>alert(1)</script> Các từ thân thuộc",
      avatarImage: `data:image/jpeg;base64,${fixture.toString("base64")}`, userId: "owner-secret", shareCode: code },
    items: Array.from({ length: 6 }, (_, index) => ({
      _id: id(index), word: ["Mẹ", "Bố", "Anh", "Chị", "Ông", "Bà"][index], definition: "<b>Người thân</b> trong gia đình.", usageExample: "Mẹ của tôi.",
      videoUrl: index ? "https://external.invalid/v.mp4" : `/sign-media/${"d".repeat(64)}.mp4`,
      thumbnailUrl: index === 5 ? "https://external.invalid/p.jpg" : photo, imageUrls: ["data:image/png;base64,AAAA", photo], notes: "owner-secret",
    })),
    pagination: { page: 1, pages: 1, total: 6 },
  } };
}

async function mock(page, body, status = 200) {
  await page.route(api, (route) => route.fulfill({ status, json: body }));
  await page.route("**/sign-media/**", (route) => route.fulfill({ status: 200, contentType: "image/jpeg", body: fixture }));
}

const tests = {
  async "an anonymous visitor reads the collection without sending credentials"(browser) {
    const { context, page, errors, external } = await open(browser);
    await context.addCookies([{ name: "signvoice_refresh", value: "fixture", url: site }]);
    const reads = [];
    page.on("request", (request) => { if (request.url().includes("/shared-collections/")) reads.push(request); });
    const response = await page.goto(site + shared);
    assert.equal(response.status(), 200);
    const headers = response.headers();
    assert.equal(headers["x-robots-tag"], "noindex, nofollow");
    assert.equal(headers["cache-control"], "no-store");
    assert.equal(headers["referrer-policy"], "no-referrer");
    await page.getByRole("heading", { level: 1, name: "Chào hỏi hằng ngày" }).waitFor();
    assert.match(await page.locator('meta[name="robots"]').getAttribute("content"), /noindex/);
    assert.equal(await page.title(), "Bộ sưu tập được chia sẻ | SignVoice");
    assert.ok(!(await response.text()).includes("Chào hỏi hằng ngày"), "the collection stays out of the HTML and its metadata");
    assert.equal(await words(page).count(), 10);
    await page.getByRole("status").getByText("12 ký hiệu công khai").waitFor();

    const summary = words(page).first().locator("summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    await words(page).first().getByRole("heading", { name: "Nghĩa" }).waitFor();
    assert.match(await words(page).first().getByRole("link", { name: "Xem trong từ điển" }).getAttribute("href"), /^\/tu-dien\/[a-f\d]{24}$/);

    await page.getByRole("button", { name: "Trang sau" }).click();
    await page.getByText("Trang 2/2").waitFor();
    assert.equal(await words(page).count(), 2);
    await page.waitForFunction(() => document.activeElement?.textContent === "Ký hiệu trong bộ");
    await page.getByRole("button", { name: "Trang trước" }).click();
    await page.getByText("Trang 1/2").waitFor();

    assert.deepEqual(reads.map(request => new URL(request.url()).searchParams.get("page")), ["1", "2"], "returning to page 1 uses the in-memory cache");
    for (const request of reads) {
      const sent = await request.allHeaders();
      assert.equal(sent.authorization, undefined);
      assert.equal(sent.cookie, undefined);
      assert.equal(sent.referer, undefined);
    }
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    await context.close();
  },

  async "the API answer holds no owner data"() {
    const body = await (await fetch(`${site}/api/v1/shared-collections/${code}`)).json();
    assert.deepEqual(Object.keys(body.data.collection).sort(), ["_id", "avatarImage", "description", "name", "wordCount"]);
    const allowed = ["_id", "categoryId", "definition", "imageUrls", "isPersonal", "mediaUnavailable", "thumbnailUrl", "usageExample", "videoUrl", "word", "thumbnailDataUrl", "signTemplate", "cameraExempt", "reviewStatus"];
    for (const item of body.data.items) {
      for (const key of Object.keys(item)) assert.ok(allowed.includes(key), key);
      assert.equal(item.signTemplate, null, "the external fixture video has no managed camera template");
      assert.equal(typeof item.cameraExempt, "boolean");
      assert.ok([null, "UNREVIEWED", "APPROVED", "CHANGES_REQUESTED"].includes(item.reviewStatus));
    }
  },

  async "saving a copy signs in and returns to the same collection in the app"(browser) {
    const { context, page } = await open(browser);
    const email = `shared-${Date.now()}@example.test`;
    const password = `Fixture${Date.now()}a`;
    const registered = await page.request.post(`${site}/api/v1/auth/register`, { data: { email, password, displayName: "Người xem", requireLogin: true } });
    assert.ok(registered.ok(), `register ${registered.status()}`);
    await page.goto(site + shared);
    await page.getByTestId("shared-public-login").click();
    await page.waitForURL(`${site}/dang-nhap?${new URLSearchParams({ returnTo: inApp })}`);
    await page.getByTestId("auth-form").locator("input[name=email]").fill(email);
    await page.getByTestId("auth-form").locator("input[name=password]").fill(password);
    await page.getByTestId("auth-submit").click();
    await page.waitForURL(site + inApp);
    await page.getByTestId("shared-import-button").click();
    await page.waitForURL(/\/app\/tu-dien\/bo-suu-tap\/[a-f\d]{24}$/);

    // A signed-in visitor of the public page skips the form.
    await page.goto(site + shared);
    await page.getByTestId("shared-public-login").click();
    await page.waitForURL(site + inApp);
    await page.getByTestId("collection-shared").waitFor();
    await context.close();
  },

  async "links shared by the Android app and old paths open the page"(browser) {
    const { context, page } = await open(browser);
    for (const link of [`/#/collections/shared/${code}`, `/#/collections/shared/${code}?source=share`, `/collections/shared/${code}`]) {
      await page.goto(site + link);
      await page.waitForURL(site + shared);
      await page.getByRole("heading", { level: 1, name: "Chào hỏi hằng ngày" }).waitFor();
      await page.goto("about:blank");
    }
    await page.goto(`${site}/#/collections/shared/${code}0`);
    await page.waitForURL((url) => url.pathname === "/dang-nhap" || (url.pathname === "/" && url.hash === ""));
    assert.ok(!page.url().includes(code));
    await context.close();
  },

  async "a withdrawn, blocked or invalid code shows nothing about a collection"(browser) {
    const { context, page } = await open(browser);
    for (const value of ["f".repeat(32), blocked]) {
      await page.goto(`${site}/bo-suu-tap/chia-se/${value}`);
      await page.getByText("Mã chia sẻ không còn hiệu lực.").waitFor();
      assert.equal(await words(page).count(), 0);
      assert.equal(await page.getByRole("button", { name: "Thử lại" }).count(), 0);
      assert.ok(!(await page.locator("body").innerText()).includes("Bộ bị chặn"));
    }
    for (const value of [code.toUpperCase(), `${code}0`, "x"]) {
      const response = await page.goto(`${site}/bo-suu-tap/chia-se/${value}`);
      assert.equal(await page.getByTestId("shared-public").count(), 0, value);
      assert.equal(response.headers()["x-robots-tag"], undefined);
    }
    await context.close();
  },

  async "limits and failures can be retried"(browser) {
    const { context, page } = await open(browser);
    let now = Date.now();
    await page.clock.setFixedTime(new Date(now));
    const answers = [[429, {}], [500, {}], [200, { success: true, data: { collection: {} } }]];
    const texts = ["Có quá nhiều lượt xem từ mạng của bạn", "Chưa tải được bộ sưu tập", "Chưa tải được bộ sưu tập"];
    await page.route(api, (route) => {
      const next = answers.shift();
      return next ? route.fulfill({ status: next[0], json: next[1] }) : route.continue();
    });
    await page.goto(site + shared);
    for (const text of texts) {
      await page.getByRole("alert").filter({ hasText: text }).waitFor();
      const left = answers.length;
      // The public cache backs off for up to five minutes after transient failures.
      await page.clock.setFixedTime(new Date(now += 300_000));
      await Promise.all([
        page.waitForResponse(response => response.url().includes("/shared-collections/")),
        page.getByRole("button", { name: "Thử lại" }).click(),
      ]);
      if (left) await page.waitForFunction(() => !document.querySelector(".shared-public [aria-busy=true]"));
    }
    await page.getByRole("heading", { level: 1, name: "Chào hỏi hằng ngày" }).waitFor();
    await context.close();
  },

  async "text is shown as text and only managed media is loaded"(browser) {
    const { context, page, errors, external } = await open(browser);
    await mock(page, hostile());
    page.on("dialog", () => errors.push("dialog"));
    await page.goto(site + shared);
    await page.getByRole("heading", { level: 1, name: "Gia đình <img src=x onerror=alert(1)>" }).waitFor();
    await page.getByRole("img", { name: /^Ảnh đại diện bộ/ }).waitFor();
    for (const summary of await words(page).locator("summary").all()) await summary.click();
    assert.equal(await page.locator(".shared-word-body b, .shared-public img[src='x'], .shared-description script").count(), 0);
    assert.equal(await page.locator(".shared-word-body video").count(), 1);
    const sources = await page.locator(".shared-public :is(img, video)").evaluateAll((media) => media.map((element) => element.getAttribute("src")));
    assert.ok(sources.every((source) => /^\/sign-media\/[a-f\d]{64}\.(?:jpg|mp4)$/.test(source)), sources.join(" "));
    assert.ok(!(await page.content()).includes("owner-secret"));
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    await context.close();
  },

  async "an empty collection and a browser without JavaScript get an explanation"(browser) {
    const { context, page } = await open(browser);
    const body = hostile();
    body.data.items = [];
    body.data.pagination.total = 0;
    await mock(page, body);
    await page.goto(site + shared);
    await page.getByTestId("shared-public-empty").waitFor();
    await context.close();
    const plain = await open(browser, { javaScriptEnabled: false });
    await plain.page.goto(site + shared);
    await plain.page.getByText("Trang này cần JavaScript để tải bộ sưu tập.").waitFor();
    const fallback = plain.page.getByRole("link", { name: "Mở từ điển ký hiệu", exact: true });
    assert.equal(await fallback.isVisible(), true);
    assert.equal(await fallback.getAttribute("href"), "/tu-dien");
    assert.equal(await words(plain.page).count(), 0);
    await plain.context.close();
  },

  async "layout, targets and contrast hold at every width in both themes"(browser) {
    for (const width of [320, 390, 768, 1440]) for (const colorScheme of ["light", "dark"]) {
      const { context, page, errors } = await open(browser, { viewport: { width, height: 900 }, colorScheme });
      const body = hostile();
      Object.assign(body.data.collection, { name: "Gia đình", description: "Các từ về người thân, dùng để luyện mỗi ngày." });
      for (const item of body.data.items) item.definition = "Người thân trong gia đình.";
      await mock(page, body);
      await page.goto(site + shared);
      await page.getByRole("img", { name: /^Ảnh đại diện bộ/ }).waitFor();
      await words(page).first().locator("summary").click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `overflow at ${width}`);
      const small = await page.locator(".shared-public :is(a, button, summary)").evaluateAll((controls) => controls
        .filter((control) => control.checkVisibility() && control.getBoundingClientRect().height < 43.5).map((control) => control.textContent));
      assert.deepEqual(small, [], `targets at ${width}`);
      const ratios = await page.locator(".shared-public").evaluate((root) => {
        const canvas = document.createElement("canvas").getContext("2d");
        function luminance(color) {
          canvas.clearRect(0, 0, 1, 1);
          canvas.fillStyle = color;
          canvas.fillRect(0, 0, 1, 1);
          const linear = Array.from(canvas.getImageData(0, 0, 1, 1).data).slice(0, 3).map((channel) => channel / 255)
            .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
          return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
        }
        return ["h1", ".shared-description", ".shared-count", ".shared-note", ".shared-report", ".button.primary", ".crumb", ".shared-word-name",
          ".shared-word-body p", ".shared-word-body a"].map((selector) => {
          let node = root.querySelector(selector);
          const { color } = getComputedStyle(node);
          let { backgroundColor } = getComputedStyle(node);
          while (backgroundColor === "rgba(0, 0, 0, 0)" && node.parentElement) {
            node = node.parentElement;
            ({ backgroundColor } = getComputedStyle(node));
          }
          const [high, low] = [luminance(color), luminance(backgroundColor)].sort((first, second) => second - first);
          return [selector, (high + 0.05) / (low + 0.05)];
        });
      });
      assert.deepEqual(ratios.filter(([, ratio]) => ratio < 4.5), [], `${colorScheme} contrast at ${width}`);
      if (images && (width === 390 || width === 1440)) {
        await page.waitForFunction(() => [...document.images].every((image) => image.loading === "lazy" || image.complete));
        await page.screenshot({ path: path.join(images, `NEXT-PORT-16-shared-${width === 390 ? "mobile" : "desktop"}-${colorScheme}.png`), fullPage: true });
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  },
};

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME });
  let failed = 0;
  try {
    for (const [name, run] of Object.entries(tests)) {
      try {
        await run(browser);
        console.log(`PASS ${name}`);
      } catch (error) {
        failed++;
        console.error(`FAIL ${name}\n${error.stack}`);
      }
    }
  } finally {
    await browser.close();
  }
  process.exitCode = failed ? 1 : 0;
})();
