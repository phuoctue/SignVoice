const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const { createServer } = require("node:http");
const fs = require("node:fs");
const { createRequire } = require("node:module");
const { connect, createServer: createTcpServer } = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { checkBrowserHistory } = require("./browser-history.cjs");

const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");
const root = path.resolve(__dirname, "../../..");
const apiPort = Number(process.env.W3_API_PORT || "3001");
const nextPort = Number(process.env.W3_NEXT_PORT || "3002");
const localSite = process.env.W3_LOCAL_ORIGIN;
const realDictionary = process.env.W3_REAL_DICTIONARY === "1";
const site = localSite || "http://[::1]:" + apiPort;
const nextOrigin = "http://127.0.0.1:" + nextPort;
const backend = createRequire(path.join(root, "backend/package.json"));
const chrome = process.env.W3_CHROME;
const lighthouse = process.env.W3_LIGHTHOUSE;
const mongoBinary = process.env.MONGOMS_SYSTEM_BINARY;
const output = process.env.W3_OUTPUT_DIR && path.resolve(process.env.W3_OUTPUT_DIR);
const sectionCaptureStyle = ".site-header, .skip { visibility: hidden !important; }";
const scratch = localSite ? undefined : fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-w3-e2e-"));
const videoFixture = path.join(__dirname, "fixtures/sign.mp4");
const hash = createHash("sha256").update(fs.readFileSync(videoFixture)).digest("hex");
const mediaPath = "/sign-media/" + hash + ".mp4";
const mediaRoot = path.join(root, ".runtime/sign-library-media");
const mediaFile = path.join(mediaRoot, hash + ".mp4");
const poster = hash + "-2.jpg";
const copied = [];
const greeting = "0123456789abcdef01234567";
const mediaSign = "0123456789abcdef01234568";
const hiddenSign = "0123456789abcdef01234569";
const missingSign = "0123456789abcdef01234560";
const hiddenCategorySign = "0123456789abcdef0123456a";
const communication = "1123456789abcdef01234567";
const school = "1123456789abcdef01234568";
const hiddenCategory = "1123456789abcdef01234569";
const detail = "/tu-dien/" + greeting;
const browserAssets = {};

function mongoLatencyProxy(port, delay) {
  return createTcpServer(client => {
    const database = connect(port, "127.0.0.1");
    const timers = new Set();
    for (const [from, to] of [[client, database], [database, client]]) {
      from.setNoDelay(true);
      from.on("data", chunk => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (!to.destroyed) to.write(chunk);
        }, delay());
        timers.add(timer);
      });
      from.on("error", () => from.destroy());
      from.once("close", () => {
        for (const timer of timers) clearTimeout(timer);
        to.destroy();
      });
    }
  }).listen(0, "127.0.0.1");
}

async function timeResponse(route) {
  const start = performance.now();
  const response = await fetch(site + route, { signal: AbortSignal.timeout(8_000) });
  const headersMs = Math.round(performance.now() - start);
  let shellMs;
  let body = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    body += chunk;
    if (shellMs === undefined && body.includes('class="dictionary-pending')) {
      shellMs = Math.round(performance.now() - start);
    }
  }
  return { status: response.status, headersMs, shellMs, totalMs: Math.round(performance.now() - start), body };
}

async function explainDictionaryQueries(model, activeCategoryIds) {
  const collection = model.collection;
  const filter = { status: "PUBLISHED", categoryId: { $in: activeCategoryIds } };
  const search = { ...filter, $text: { $search: "sitemap" } };
  const matches = await model.find(search).select("_id").lean();
  for (const [label, cursor] of [
    ["list", collection.find(filter).sort({ publishedAt: -1, _id: -1 }).limit(20)],
    ["list count", collection.aggregate([{ $match: filter }, { $count: "total" }])],
    ["text count", collection.aggregate([{ $match: search }, { $count: "total" }])],
    ["text search", collection.find(search, { projection: { score: { $meta: "textScore" } } })
      .sort({ score: { $meta: "textScore" }, viewCount: -1, _id: 1 }).limit(20)],
    ["text IDs", collection.find(search, { projection: { _id: 1 } })],
    ["Vietnamese sort", collection.find({ ...filter, _id: { $in: matches.map(entry => entry._id) } }, {
      collation: { locale: "vi", strength: 3, numericOrdering: true },
    }).sort({ word: 1, _id: 1 }).limit(20)],
    ["popular", collection.find(filter).sort({ viewCount: -1, publishedAt: -1 }).limit(3)],
  ]) {
    const explain = await cursor.explain("executionStats");
    const { queryPlanner, executionStats } = explain.stages?.[0]?.$cursor ?? explain;
    const { executionTimeMillis, totalDocsExamined, totalKeysExamined } = executionStats;
    const stages = [...new Set(Array.from(JSON.stringify(queryPlanner.winningPlan)
      .matchAll(/"(?:stage|indexName)":"([^"]+)"/g), match => match[1]))];
    console.log("Mongo explain", JSON.stringify({ label, executionTimeMillis, totalDocsExamined, totalKeysExamined, stages }));
  }
}

// Reported after the remaining checks, so one slow page cannot hide them.
const deferred = [];

async function checkDictionaryLatency(mongoCommands, delayNextApi, drainDelayedApi) {
  for (const [label, path] of [
    ["list", "?limit=20"],
    ["search", "?search=sitemap&limit=20"],
    ["sorted search", "?search=sitemap&sort=word_asc&limit=20"],
    ["popular", "/popular?limit=3"],
    ["detail", "/" + greeting],
  ]) {
    mongoCommands.length = 0;
    const { status, headersMs, totalMs } = await timeResponse("/api/v1/dictionary" + path);
    assert.equal(status, 200, label);
    console.log("Mongo latency API", JSON.stringify({ label, status, headersMs, totalMs, commands: mongoCommands }));
    if (label === "sorted search") {
      assert.ok(!mongoCommands.some(([command]) => command === "getMore dictionary_entries"),
        "The projected ID pass should fit in one MongoDB batch for this fixture");
    }
  }

  const checks = [
    ["/tu-dien", /3\.501(?:<!-- -->)? mục từ/],
    ["/tu-dien?search=sitemap", /3\.475(?:<!-- -->)? mục từ/],
    ["/tu-dien?search=sitemap&categoryId=" + communication + "&sort=word_asc", /3\.475(?:<!-- -->)? mục từ/],
    [detail, /<h1\b[^>]*>Xin chào<\/h1>/],
  ];
  const failures = [];
  for (const [route, expected] of checks) {
    const result = await timeResponse(route);
    console.log("Mongo latency HTML", route, result.status, result.headersMs, result.totalMs);
    if (result.status !== 200 || !expected.test(result.body)) failures.push(route);
  }

  // Both pages have the regular ingress deadline: detail keeps its meta description inside the initial head.
  delayNextApi(2_150);
  try {
    const catalogResponse = await timeResponse(checks[1][0]);
    assert.equal(catalogResponse.status, 503);
    assert.match(catalogResponse.body, /Không tải được kết quả/);
    const detailResponse = await timeResponse(detail);
    assert.equal(detailResponse.status, 503);
    assert.match(detailResponse.body, /Không tải được ký hiệu/);
  } finally {
    delayNextApi(0);
    await drainDelayedApi();
  }
  if (failures.length) deferred.push("Slow dictionary data must render through Express: " + failures.join(", "));

  delayNextApi(2_150, true);
  try {
    const result = await timeResponse(detail);
    console.log("Optional dictionary data delayed", result.status, result.headersMs, result.totalMs);
    assert.equal(result.status, 200, "a slow related-signs request must not hold the detail document");
    assert.match(result.body, /<h1\b[^>]*>Xin chào<\/h1>/);
    assert.match(result.body, /Xem tất cả ký hiệu trong chủ đề/);
  } finally {
    delayNextApi(0);
    await drainDelayedApi();
  }

  const timings = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    const [route, expected] = checks[attempt % checks.length];
    const result = await timeResponse(route);
    if (result.status !== 200 || !expected.test(result.body) || result.headersMs >= 2_000) {
      deferred.push(`Slow dictionary request ${route}: ${result.status}, headers after ${result.headersMs} ms`);
    }
    timings.push([result.headersMs, result.totalMs]);
  }
  console.log("Mongo latency HTTP 20/20; max headers/body ms", Math.max(...timings.map(([headers]) => headers)),
    Math.max(...timings.map(([, body]) => body)));
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      await response.arrayBuffer();
      if (response.ok) return;
    } catch { /* listener is starting */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Listener did not become ready: " + url);
}

async function visit(page, route, status = 200) {
  const response = await page.goto(site + route);
  if (response.status() !== status) assert.fail(`${route}: ${response.status()} ${(await response.text()).slice(0, 200)}`);
  if (status === 200 && /^\/tu-dien(?:[/?]|$)/.test(route)) {
    await page.locator(".dictionary-loaded").waitFor();
  }
  return response;
}

async function checkPlayback(video) {
  assert.ok(await video.evaluate(async player => {
    player.muted = true;
    await player.play();
    player.pause();
    return player.videoWidth;
  }));
}

async function checkSite(browser) {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  assert.equal((await visit(page, "/")).headers()["permissions-policy"], "camera=(), microphone=()");
  assert.match(await page.locator("h1").innerText(), /Hiểu nhau hơn/);
  const heroActions = page.locator(".hero .actions");
  assert.equal(await heroActions.getByRole("link", { name: "Đăng ký tài khoản" }).count(), 0);
  assert.equal(await heroActions.getByRole("link", { name: "Tra từ điển", exact: true }).count(), 1);
  const apk = heroActions.getByRole("link", { name: "Tải ứng dụng Android (tệp APK)" });
  assert.equal(await apk.count(), 1);
  assert.equal(await apk.getAttribute("href"), "https://github.com/phuoctue/SignVoice/releases/download/android-test/signvoice-test.apk");
  assert.equal(await apk.getAttribute("rel"), "noopener noreferrer");
  assert.equal(await page.locator(".last-cta .actions").getByRole("link", { name: "Đăng ký tài khoản" }).count(), 1);
  assert.equal(await page.locator("main .actions").getByRole("link", { name: "Đăng ký tài khoản" }).count(), 1);
  for (const link of await page.getByRole("link", { name: "Đăng ký tài khoản" }).all()) {
    assert.equal(await link.getAttribute("href"), "/dang-ky");
  }
  for (const link of await page.getByRole("link", { name: "Tra từ điển", exact: true }).all()) {
    assert.equal(await link.getAttribute("href"), "/tu-dien");
  }
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").innerText(), "Đến nội dung chính");
  assert.equal(await page.locator(":focus").evaluate(node => getComputedStyle(node).outlineWidth), "3px");
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(":focus").getAttribute("id"), "noi-dung");
  const faq = page.locator("summary", { hasText: "Tra từ điển có cần đăng nhập không?" });
  await faq.focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("details[open]").count(), 1);

  await page.getByRole("link", { name: "Tra từ điển", exact: true }).first().click();
  assert.equal(new URL(page.url()).pathname, "/tu-dien");
  await page.getByLabel("Từ cần tra").fill("  xin chào ");
  await page.getByLabel("Chủ đề", { exact: true }).selectOption(communication);
  await page.getByLabel("Sắp xếp", { exact: true }).selectOption("word_desc");
  await page.getByRole("button", { name: "Tìm kiếm" }).click();
  const query = new URL(page.url()).searchParams;
  assert.equal(query.get("search"), "xin chào");
  assert.equal(query.get("categoryId"), communication);
  assert.equal(query.get("sort"), "word_desc");
  await page.locator(".entry").first().waitFor();
  assert.equal(await page.locator(".entry").count(), 2);
  assert.equal(await page.locator("meta[name=robots]").getAttribute("content"), "noindex, follow");
  assert.equal(await page.locator("link[rel=canonical]").count(), 0);
  await page.getByRole("link", { name: "Xin chào", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, detail);
  await page.getByRole("heading", { level: 1, name: "Xin chào" }).waitFor();
  assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), site + detail);
  assert.equal(await page.getByRole("heading", { name: "Hướng dẫn" }).count(), 1);
  assert.equal(await page.getByRole("heading", { name: "Ký hiệu cùng chủ đề" }).count(), 1);
  assert.equal(await page.getByText("Mục từ này chưa có video").count(), 1);
  await page.goBack();
  assert.equal(new URL(page.url()).searchParams.get("search"), "xin chào");

  await visit(page, "/tu-dien?categoryId=" + school + "&sort=word_asc");
  assert.equal(await page.locator(".entry").count(), 20);
  assert.match(await page.locator(".entry h3").first().innerText(), /^Bài học 01/);
  await page.getByRole("link", { name: "Trang sau" }).click();
  assert.equal(new URL(page.url()).searchParams.get("categoryId"), school);
  assert.equal(new URL(page.url()).searchParams.get("page"), "2");
  await page.locator(".entry").first().waitFor();
  assert.equal(await page.locator(".entry").count(), 3);
  assert.match(await page.locator(".entry h3").first().innerText(), /^Bài học 21/);
  await visit(page, "/tu-dien?categoryId=" + school + "&page=99");
  await page.getByRole("link", { name: "Về trang 1" }).click();
  assert.equal(new URL(page.url()).searchParams.get("categoryId"), school);
  await visit(page, "/tu-dien?search=abcdefxyz");
  await page.getByRole("link", { name: "Xóa bộ lọc", exact: true }).waitFor();
  await visit(page, "/tu-dien?search=&categoryId=&sort=&page=1");
  assert.equal(page.url(), site + "/tu-dien");

  for (const id of [hiddenSign, missingSign, hiddenCategorySign, "bad-id"]) {
    const response = await visit(page, "/tu-dien/" + id, id === "bad-id" ? 404 : 200);
    assert.equal(response.headers()["cache-control"], "no-store");
    await page.getByRole("heading", { level: 1, name: "Không tìm thấy ký hiệu" }).waitFor();
    assert.match(await page.locator("meta[name=robots]").first().getAttribute("content"), /noindex/);
  }
  await visit(page, "/tu-dien/unknown/path", 404);
  assert.equal(await page.locator("h1").innerText(), "Không tìm thấy trang");

  await visit(page, "/tu-dien/" + mediaSign);
  const video = page.locator("video");
  assert.equal(await video.getAttribute("src"), mediaPath);
  assert.equal(await video.getAttribute("poster"), "/sign-media/" + poster);
  assert.equal(await video.getAttribute("preload"), "none");
  await checkPlayback(video);
  await context.close();
  console.log("PASS SSR without JavaScript, CTA routes, keyboard, filters and paging, details and 404/SEO");
}

async function checkHandDemo(page) {
  const mediaRequests = [];
  const onRequest = request => {
    if (new URL(request.url()).pathname.startsWith("/sign-media/")) mediaRequests.push(request.url());
  };
  page.on("request", onRequest);
  const response = await visit(page, "/");
  assert.match(response.headers()["content-security-policy"], /script-src 'self' 'nonce-/);
  assert.equal(await page.locator(".hero video, .sample-band video").count(), 0);
  const reduced = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  // The hero shares its skeleton with the camera and quiz mockups.
  const hand = page.locator(".demo-frame .hand-landmarks");
  assert.equal(await page.locator(".demo-frame button, .demo-frame a").count(), 0);
  assert.equal(await page.locator("#demo-word").innerText(), "Xin chào");
  if (reduced) {
    assert.equal(await hand.getAttribute("data-animating"), "false");
  } else {
    await page.locator('.demo-frame .hand-landmarks[data-animating="true"]').waitFor();
    const before = await page.locator(".demo-frame .hand-bones").getAttribute("d");
    await page.waitForFunction(initial => document.querySelector(".demo-frame .hand-bones").getAttribute("d") !== initial, before);
  }
  assert.ok(mediaRequests.every(url => /\.(?:jpe?g|webp|png|avif)$/i.test(new URL(url).pathname)));
  page.off("request", onRequest);
}

async function checkIngress(browser) {
  const checks = [
    ["/dictionary/browse?search=xin", 308, "/tu-dien?search=xin"],
    ["/dictionary/" + greeting.toUpperCase(), 308, detail],
    ["/dictionary", 308, "/tu-dien"],
  ];
  for (const [route, status, location] of checks) {
    const response = await fetch(site + route, { redirect: "manual" });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("location"), location);
  }
  const range = await fetch(site + mediaPath, { headers: { Range: "bytes=0-15" } });
  assert.equal(range.status, 206);
  assert.match(range.headers.get("content-range"), /^bytes 0-15\//);
  assert.equal((await range.arrayBuffer()).byteLength, 16);
  assert.equal((await fetch(site + "/api/v1")).status, 404);
  const api = await fetch(site + "/api/v1/dictionary?limit=1");
  assert.equal(api.status, 200);
  assert.equal((await api.json()).pagination.total, 26);
  assert.equal((await fetch(site + "/.well-known/assetlinks.json")).status, 200);
  const robots = await (await fetch(site + "/robots.txt")).text();
  assert.ok(robots.includes(site + "/sitemap.xml"));
  assert.equal((await fetch(site + "/website-assets/share.png")).status, 200);
  const nextChunks = await Promise.all(Array.from({ length: 3 }, () => fetch(site + "/").then(r => r.text())));
  const assetUrls = [...new Set(nextChunks.flatMap(html => [...html.matchAll(/"(\/_next\/static\/[^"]+\.js)"/g)].map(m => m[1])))];
  assert.ok(assetUrls.length >= 1);
  const staticBatch = await Promise.all(Array.from({ length: 12 }, (_, i) => fetch(site + assetUrls[i % assetUrls.length])));
  assert.ok(staticBatch.every(response => response.ok));
  await Promise.all(staticBatch.map(response => response.arrayBuffer()));

  await checkLegacyLinks(browser);
  const reduced = await browser.newContext({ reducedMotion: "reduce" });
  await checkHandDemo(await reduced.newPage());
  await reduced.close();
  console.log("PASS looping hand playback, static reduced-motion hand, no landing video requests, Express redirects, Range 206, 12 concurrent assets and old Flutter links");
}

async function checkLegacyLinks(browser, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 844 } });
  await context.route("**/*", route => {
    const request = route.request();
    if (request.url().startsWith(site + "/") && ["GET", "HEAD"].includes(request.method())) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  if (localSite) await visit(page, "/");
  else await checkHandDemo(page);
  const widget = page.getByRole("link", { name: "Đăng ký tài khoản" }).first();
  assert.equal(await widget.getAttribute("href"), "/dang-ky");
  await widget.click();
  await page.waitForURL(site + "/dang-ky");
  await page.getByTestId("auth-form").waitFor();

  // Links shared by the Android app and old bookmarks open Next screens; unknown ones never leave the site.
  const code = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  for (const [fragment, path, returnTo] of [["#S05", "/dang-nhap"], ["#/register", "/dang-ky"], ["#/dictionary/browse", "/tu-dien"],
    ["#/dictionary/" + greeting, detail], ["#/profile", "/dang-nhap", "/profile"], ["#/collections/shared/" + code, "/bo-suu-tap/chia-se/" + code],
    ["#/oauth-complete?error=fixture", "/dang-nhap"], ["#/%3Cscript%3E", "/"]]) {
    await page.goto(site + "/" + fragment);
    await page.waitForURL(url => url.pathname === path && url.hash === "");
    assert.equal(new URL(page.url()).searchParams.get("returnTo"), returnTo ?? null);
    assert.equal(await page.locator('script[src="flutter_bootstrap.js"]').count(), 0);
  }
  // Both reset-link shapes end on the Next form, which then removes the token from the address bar.
  for (const link of ["/#/reset-password?token=" + "a".repeat(64), "/auth/reset-password#token=" + "b".repeat(64)]) {
    await page.goto(site + link);
    await page.waitForURL(site + "/dat-lai-mat-khau");
    await page.locator("#reset-password").waitFor();
  }
  await context.close();
}

async function checkThemes(browser) {
  const context = await browser.newContext({
    colorScheme: "light", javaScriptEnabled: false, viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await visit(page, "/");
    assert.equal(await page.getByRole("radiogroup", { name: "Giao diện màu" }).count(), 0);
    assert.equal(await page.locator(".story .step").count(), 3);
    assert.ok(await page.locator(".story .step, .feature, .faq-grid details").evaluateAll(items =>
      items.every(item => getComputedStyle(item).opacity === "1" && getComputedStyle(item).visibility === "visible")));
    for (const [colorScheme, background] of [["light", "rgb(248, 250, 252)"], ["dark", "rgb(5, 7, 26)"]]) {
      await page.emulateMedia({ colorScheme });
      await visit(page, "/tu-dien");
      assert.equal(await page.locator("body").evaluate(element => getComputedStyle(element).backgroundColor), background);
      assert.equal(await page.locator(".site-header").evaluate(element => getComputedStyle(element, "::before").backgroundColor), background);
      await page.keyboard.press("Tab");
      assert.equal(await page.locator(":focus-visible").innerText(), "Đến nội dung chính");
      assert.equal(await page.locator(":focus-visible").evaluate(element => getComputedStyle(element).outlineWidth), "3px");
      const contrast = await page.locator(".dictionary-loaded").evaluate(element => {
        const canvas = document.createElement("canvas").getContext("2d");
        function luminance(color) {
          canvas.clearRect(0, 0, 1, 1);
          canvas.fillStyle = color;
          canvas.fillRect(0, 0, 1, 1);
          const channels = Array.from(canvas.getImageData(0, 0, 1, 1).data).slice(0, 3);
          const linear = channels.map(channel => channel / 255)
            .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
          return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
        }

        return [".mast-login", ".subject-chip", ".button.primary", ".tag", ".search-box input"].map(selector => {
          let node = element.querySelector(selector);
          const { color } = getComputedStyle(node);
          let { backgroundColor } = getComputedStyle(node);
          while (backgroundColor === "rgba(0, 0, 0, 0)" && node.parentElement) {
            node = node.parentElement;
            ({ backgroundColor } = getComputedStyle(node));
          }
          const pair = [luminance(color), luminance(backgroundColor)].sort((first, second) => second - first);
          return (pair[0] + .05) / (pair[1] + .05);
        });
      });
      assert.ok(contrast.every(ratio => ratio >= 4.5), `${colorScheme} text contrast: ${contrast}`);
      console.log(`${colorScheme} text contrast ratios:`, contrast.map(ratio => ratio.toFixed(2)).join(", "));
    }
    await page.emulateMedia({ colorScheme: "light" });
    assert.equal(await page.locator("body").evaluate(element => getComputedStyle(element).backgroundColor), "rgb(248, 250, 252)");
  } finally {
    await context.close();
  }
  console.log("PASS CSS system theme before hydration, keyboard focus, both theme contrasts and live system changes");
}

async function checkLandingMotion(browser) {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion });
    try {
      await checkHandDemo(page);
      const capture = async name => {
        if (output) await page.screenshot({ path: path.join(output, `polish9-${reducedMotion}-${name}.png`) });
      };
      const strip = page.locator(".motion-strip-track");
      assert.equal(await strip.evaluate(node => getComputedStyle(node).animationName),
        reducedMotion === "reduce" ? "none" : "strip-cycle");
      const heroLines = page.locator(".hero-line > span");
      assert.deepEqual(await heroLines.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationName)),
        Array.from({ length: 2 }, () => reducedMotion === "reduce" ? "none" : "hero-line-rise"));
      assert.equal(await page.locator('.motion-strip-group[aria-hidden="true"]').count(), 1);
      await capture("hero-1");
      await page.waitForTimeout(240);
      await capture("hero-2");
      await page.waitForTimeout(240);
      await capture("hero-3");

      if (reducedMotion === "no-preference") {
        const pause = page.getByRole("checkbox", { name: "Tạm dừng chuyển động lặp" });
        await pause.focus();
        assert.equal(await strip.evaluate(node => getComputedStyle(node).animationPlayState), "paused");
        await pause.press("Space");
        await page.locator(".brand").first().focus();
        assert.equal(await strip.evaluate(node => getComputedStyle(node).animationPlayState), "paused");
        await pause.press("Space");
      }
      const steps = page.locator(".steps");
      await steps.evaluate(node => window.scrollTo({
        top: scrollY + node.getBoundingClientRect().top - innerHeight * .45, behavior: "instant",
      }));
      if (reducedMotion === "no-preference") await page.waitForFunction(() => document.querySelector(".steps article:nth-child(2)").classList.contains("reveal-enter"));
      const specifics = await steps.locator("article").evaluateAll(nodes => nodes.slice(0, 2).map(node => {
        const style = getComputedStyle(node);
        return [style.animationName, style.animationDelay];
      }));
      const name = reducedMotion === "reduce" ? "none" : "rise-in";
      assert.deepEqual(specifics, [[name, "0s"], [name, reducedMotion === "reduce" ? "0s" : "0.07s"]]);
      await capture("reveal-1");
      await page.waitForTimeout(95);
      await capture("reveal-2");
      await page.waitForTimeout(580);
      await capture("reveal-3");
      const quiz = page.locator(".feature-quiz");
      await quiz.evaluate(node => window.scrollTo({
        top: scrollY + node.getBoundingClientRect().top - innerHeight * .45, behavior: "instant",
      }));
      if (reducedMotion === "no-preference") await page.waitForFunction(() => document.querySelector(".feature-quiz").classList.contains("reveal-enter"));
      await quiz.evaluate(node => Promise.all(node.getAnimations().map(a => a.finished)));
      assert.equal(await quiz.evaluate(node => getComputedStyle(node).opacity), "1");
    } finally {
      await page.context().close();
    }
  }
  console.log("PASS static hero decoration, looping greeting and strip, staggered reveals in both motion modes");
}

async function checkHeader(browser) {
  for (const width of [320, 360, 390, 430]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: "light", reducedMotion: "reduce" });
    try {
      for (const route of ["/", "/tu-dien", detail]) {
        await visit(page, route);
        const headerIssues = await page.evaluate(() => {
          const nodes = [".brand", ".mobile-navigation summary", ".settings-toggle", ".mast-login"]
            .map(selector => [selector, document.querySelector(selector)?.getBoundingClientRect()]);
          const visible = nodes.filter(([, rect]) => rect && rect.width > 0 && rect.height > 0);
          const overlaps = [];
          for (let i = 0; i < visible.length; i++) {
            for (let j = i + 1; j < visible.length; j++) {
              const [aName, a] = visible[i];
              const [bName, b] = visible[j];
              if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
                overlaps.push(`${aName}<>${bName}`);
              }
            }
          }
          const loginRect = document.querySelector(".mast-login")?.getBoundingClientRect();
          return {
            allVisible: visible.length === 4,
            overlaps,
            loginClipped: !loginRect || loginRect.right > window.innerWidth + 0.5 || loginRect.left < 0,
            scrollWidth: document.documentElement.scrollWidth,
            desktopHidden: getComputedStyle(document.querySelector(".desktop-navigation")).display === "none",
          };
        });
        assert.equal(headerIssues.allVisible, true, `header controls missing on ${route} at ${width}`);
        assert.deepEqual(headerIssues.overlaps, [], `header overlap on ${route} at ${width}`);
        assert.equal(headerIssues.loginClipped, false, `Dang nhap clipped on ${route} at ${width}`);
        assert.equal(headerIssues.scrollWidth, width, `horizontal overflow on ${route} at ${width}`);
        assert.equal(headerIssues.desktopHidden, true, `desktop nav still visible on ${route} at ${width}`);
      }
    } finally {
      await page.context().close();
    }
  }
  for (const width of [390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: "light", reducedMotion: "reduce" });
    try {
      await visit(page, "/");
      const mobile = width < 1024;
      const menu = page.locator(".mobile-navigation summary");
      const focus = async () => page.locator(":focus").evaluate(node => node.getAttribute("aria-label") || node.textContent.trim());
      await page.keyboard.press("Tab");
      assert.equal(await focus(), "Đến nội dung chính");
      await page.keyboard.press("Tab");
      assert.equal(await focus(), "SignVoice");
      await page.keyboard.press("Tab");
      assert.equal(await focus(), mobile ? "Mở menu điều hướng" : "Giới thiệu");
      if (mobile) await page.keyboard.press("Enter");
      const navigation = page.locator(mobile ? ".mobile-navigation nav" : ".desktop-navigation");
      const targets = await navigation.locator("a").evaluateAll(links => links.filter(link => link.hash).map(link => link.hash));
      for (const hash of targets) {
        assert.equal(await page.locator(hash).count(), 1);
        if (mobile && !await navigation.isVisible()) await menu.click();
        await navigation.locator(`a[href="${hash}"]`).click();
        await page.waitForURL(url => url.hash === hash);
        await page.waitForFunction(hash => [...document.querySelectorAll(`.section-navigation a[href="${hash}"]`)].every(link =>
          link.getAttribute("aria-current") === "location"), hash);
        assert.ok((await page.locator(hash).boundingBox()).y >= 60);
      }
      if (mobile) {
        assert.equal(await navigation.isVisible(), false);
        await menu.focus();
        await page.keyboard.press("Enter");
        assert.equal(await navigation.locator(".mobile-dictionary").isVisible(), true);
        await page.keyboard.press("Escape");
        assert.equal(await navigation.isVisible(), false);
        assert.equal(await focus(), "Mở menu điều hướng");
      }
      const toggle = page.getByRole("button", { name: "Cài đặt", exact: true });
      if (mobile) await menu.focus();
      else await page.locator(".desktop-navigation .mast-dictionary").focus();
      await page.keyboard.press("Tab");
      assert.equal(await focus(), "Cài đặt");
      await page.keyboard.press("Space");
      await page.getByRole("radio", { name: "Tối", exact: true }).check();
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      assert.equal(await page.getByRole("radio", { name: "Tối", exact: true }).isChecked(), true);
      await page.keyboard.press("Escape");
      assert.equal(await page.locator("body").evaluate(b => getComputedStyle(b).backgroundColor), "rgb(5, 7, 26)");
      assert.equal(await page.locator(".site-header").evaluate(h => getComputedStyle(h, "::before").backgroundColor), "rgb(5, 7, 26)");
      await page.keyboard.press("Tab");
      assert.equal(await focus(), "Đăng nhập");
      if (mobile) {
        await menu.click();
        await navigation.locator(".mobile-dictionary").click();
      } else {
        await page.locator(".desktop-navigation .mast-dictionary").click();
      }
      assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
      await page.reload();
      assert.equal(await page.locator("body").evaluate(body => getComputedStyle(body).backgroundColor), "rgb(5, 7, 26)");
      assert.equal(await page.locator(".site-header").evaluate(h => getComputedStyle(h, "::before").backgroundColor), "rgb(5, 7, 26)");
      await toggle.click();
      await page.getByRole("radio", { name: "Sáng", exact: true }).check();
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
      assert.equal(await page.locator(".site-header").evaluate(h => getComputedStyle(h, "::before").backgroundColor), "rgb(248, 250, 252)");
      await page.locator(".mast .brand").click();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
    } finally {
      await page.context().close();
    }
  }
  console.log("PASS unified header, focus order, mobile disclosure, 320-430 no-overlap/no-clip and persisted theme at 390/768/1440");
}

async function checkRealDictionary(browser, total) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  try {
    await visit(page, "/");
    const samples = page.locator(".sample-band");
    await samples.scrollIntoViewIfNeeded();
    await samples.locator(".entry-preview").evaluateAll(images => Promise.all(images.map(image => image.decode())));
    assert.doesNotMatch(await samples.innerText(), /Mẫu ký hiệu tham khảo cho/);
    if (output) await samples.screenshot({ path: path.join(output, "polish9-samples.png"), style: sectionCaptureStyle });
    await page.locator(".step-example").click();
    await page.waitForURL("**/tu-dien/*");
    assert.doesNotMatch(await page.locator(".dictionary-loaded main").innerText(), /Mẫu ký hiệu tham khảo cho/);
    assert.doesNotMatch(await page.locator(".dictionary-loaded main").innerText(), /localhost|127\.0\.0\.1/);
    const sourceDetails = page.locator("details.source-details");
    assert.equal(await sourceDetails.count(), 1);
    assert.equal(await sourceDetails.getAttribute("open"), null);
    assert.doesNotMatch(await page.locator(".definition").innerText(), /SHA256 gốc/);
    const player = page.locator("video");
    const source = await player.getAttribute("src");
    assert.match(source, /^\/sign-media\/.+\.mp4$/);
    const range = await page.request.get(site + source, { headers: { Range: "bytes=0-99" } });
    assert.equal(range.status(), 206);
    assert.match(range.headers()["content-range"], /^bytes 0-99\//);
    await checkPlayback(player);
    await visit(page, "/tu-dien");
    assert.doesNotMatch(await page.locator(".results").innerText(), /Mẫu ký hiệu tham khảo cho/);
    const firstDefaultWord = (await page.locator(".entry h3 a").first().evaluate(link => link.firstChild.textContent.trim())).toLowerCase();
    assert.ok(!["ức chế", "ủy quyền"].includes(firstDefaultWord), `unexpected default first word: ${firstDefaultWord}`);
    assert.match(await page.locator(".catalog-feedback").innerText(), /\d\.\d{3} mục từ/);
    assert.ok(await page.locator(".select-wrap").evaluateAll(wraps => wraps.every(wrap => {
      const sel = wrap.querySelector("select")?.getBoundingClientRect();
      const chev = wrap.querySelector(".select-chevron")?.getBoundingClientRect();
      return sel && chev && chev.top >= sel.top && chev.bottom <= sel.bottom && chev.right <= sel.right;
    })), "select chevrons must stay inside select controls without wrapping");
    assert.match(await page.locator(".subject-list").evaluate(el => getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage), /linear-gradient/);
    assert.equal(await page.locator(".entry-preview").first().evaluate(img => getComputedStyle(img).objectPosition), "50% 10%");
    const searchToolbar = await page.locator(".find-form").elementHandle();
    const search = page.getByLabel("Từ cần tra");
    await search.fill("xin chào");
    await search.press("Enter");
    await page.waitForURL(url => url.searchParams.get("search") === "xin chào");
    await page.getByRole("link", { name: /^xin chào$/i }).waitFor();
    assert.equal(await searchToolbar.evaluate(node => node === document.querySelector(".find-form")), true);
    await visit(page, "/tu-dien");
    const toolbar = await page.locator(".find-form").elementHandle();
    const firstSubject = page.locator('.subject-chip[href*="categoryId="]').first();
    const subject = (await firstSubject.innerText()).trim();
    const category = page.getByLabel("Chủ đề", { exact: true });
    const sort = page.getByLabel("Sắp xếp", { exact: true });
    await category.press("ArrowDown");
    await sort.press("ArrowDown");
    const categoryId = await category.inputValue();
    assert.ok(categoryId);
    assert.equal(await sort.inputValue(), "word_asc");
    assert.equal(page.url(), site + "/tu-dien");
    assert.equal(await page.locator(".active-filters").count(), 0);
    await page.getByRole("button", { name: "Tìm kiếm" }).click();
    await page.waitForURL(url => url.searchParams.get("categoryId") === categoryId &&
      url.searchParams.get("sort") === "word_asc");
    assert.equal(await toolbar.evaluate(node => node === document.querySelector(".find-form")), true);
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector("#category").value && !document.querySelector("#sort").value);

    await firstSubject.click();
    await page.waitForURL(url => url.searchParams.has("categoryId"));
    assert.equal(await toolbar.evaluate(node => node === document.querySelector(".find-form")), true);
    await page.waitForFunction(subject => {
      const tags = document.querySelectorAll(".entry-tags .tag:not(.video-tag)");
      return tags.length && [...tags].every(tag => tag.textContent.trim() === subject);
    }, subject);
    const tags = await page.locator(".entry-tags .tag:not(.video-tag)").allTextContents();
    assert.ok(tags.length && tags.every(tag => tag.trim() === subject));
  } finally {
    await page.close();
  }
  console.log(`PASS public dictionary with ${total} entries, real learning-step/detail video HTTP 206 and playback, search and category filter`);
}

async function checkLocalLauncher() {
  assert.match(site, /^http:\/\/127\.0\.0\.1:\d+$/, "W3_LOCAL_ORIGIN must be a loopback HTTP origin");
  const ready = await fetch(site + "/health/ready");
  assert.equal(ready.status, 200);
  const loginPreflight = await fetch(site + "/api/v1/auth/login", { method: "OPTIONS", headers: {
    Origin: site, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type",
  } });
  assert.equal(loginPreflight.status, 204);
  assert.equal(loginPreflight.headers.get("access-control-allow-origin"), site);
  assert.equal(loginPreflight.headers.get("access-control-allow-credentials"), "true");
  assert.match(await (await fetch(site + "/app")).text(), /\/_next\/static\//, "/app is served by Next");
  assert.doesNotMatch(await (await fetch(site + "/app/future")).text(), /\/_next\/static\//, "unlisted app paths never reach Next");
  if (process.env.W3_LOCAL_SKIP_AI !== "1") {
    const ai = await fetch(site + "/sign-ai/health");
    assert.equal(ai.status, 200);
    assert.equal((await ai.json()).ready, true);
  }
  const media = await fetch(site + "/sign-media/" + "0".repeat(64) + ".mp4");
  assert.equal(media.status, 404);
  assert.equal(await media.text(), "Not Found");
  const api = await fetch(site + "/api/v1/dictionary?limit=1");
  assert.equal(api.status, 200);
  const total = (await api.json()).pagination.total;
  assert.ok(realDictionary ? total >= 3400 : total >= 30, "load the selected local dictionary first");
  const browser = await chromium.launch({ executablePath: chrome, ignoreDefaultArgs: ["--disable-back-forward-cache"] });
  try {
    if (output) fs.mkdirSync(output, { recursive: true });
    await checkThemes(browser);
    await checkLandingMotion(browser);
    await checkHeader(browser);
    const history = await browser.newPage();
    await checkBrowserHistory(history, site);
    await history.context().close();
    for (const [width, height] of [[1440, 960], [768, 1024], [390, 844]]) {
      for (const colorScheme of ["light", "dark"]) {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce", colorScheme });
        const errors = [];
        page.on("pageerror", () => errors.push("pageerror"));
        page.on("console", message => { if (message.type() === "error") errors.push("console.error"); });
        await page.addInitScript(() => {
          window.visualShift = 0;
          window.shiftSources = [];
          const rect = box => [box.x, box.y, box.width, box.height].map(Math.round).join(",");
          new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
              if (entry.hadRecentInput) continue;
              window.visualShift += entry.value;
              for (const { node, previousRect, currentRect } of entry.sources) {
                const element = node instanceof Element ? node : node?.parentElement;
                window.shiftSources.push(`${Math.round(entry.startTime)} ms scroll ${Math.round(scrollY)} ` +
                  `${element ? element.tagName.toLowerCase() + "." + element.className : "removed node"} ${rect(previousRect)} -> ${rect(currentRect)}`);
              }
            }
          }).observe({ type: "layout-shift", buffered: true });
        });
        const capture = async (name, locator = page, style) => {
          if (output) await locator.screenshot({
            path: path.join(output, `polish9-${name}-${colorScheme}-${width}.png`), style, animations: "disabled",
          });
        };
        await visit(page, "/");
        assert.match(await page.locator("h1").innerText(), /Hiểu nhau hơn/);
        assert.equal(await page.getByRole("link", { name: "Đăng nhập", exact: true }).isVisible(), true);
        const landingLinks = await page.locator('a[href^="/"]').evaluateAll(links => links.map(link => link.getAttribute("href")));
        if (width === 1440 && colorScheme === "light") {
          for (const href of new Set(landingLinks)) {
            if (href.startsWith("/#")) assert.equal(await page.locator(href.slice(1)).count(), 1);
            else {
              const response = await page.request.get(site + href, { timeout: 9000 });
              if (response.status() === 503 && ["/privacy", "/data-deletion"].includes(href)) {
                assert.match(await response.text(), /Chưa xác nhận tên người vận hành/);
              } else assert.equal(response.status(), 200, href);
            }
          }
        }
        if (realDictionary) {
          await page.locator(".step-example img").evaluate(image => image.decode());
          assert.ok(await page.locator(".sample-band .entry-preview").count() >= 3);
        }
        await capture("landing");
        await capture("cach-hoc", page.locator(".story"), sectionCaptureStyle);
        const feature = page.locator("#tinh-nang");
        await feature.scrollIntoViewIfNeeded();
        await feature.locator("img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
        assert.deepEqual(await feature.locator(".feature-art").evaluateAll(frames => frames.map(frame => {
          const card = frame.closest("article").getBoundingClientRect();
          const bounds = frame.getBoundingClientRect();
          const image = frame.querySelector("img");
          const caption = frame.querySelector("figcaption");
          const mockupOk = image
            ? getComputedStyle(image).objectFit === "contain"
            : frame.getAttribute("aria-hidden") === "true" && Boolean(frame.querySelector(".feature-mockup-inner"));
          return card.left < bounds.left && card.right > bounds.right && card.top < bounds.top &&
            card.bottom > bounds.bottom && mockupOk &&
            (!caption || caption.getBoundingClientRect().bottom <= bounds.bottom);
        })), [true, true, true]);
        const camera = await page.locator(".feature-camera").boundingBox();
        const quiz = await page.locator(".feature-quiz").boundingBox();
        assert.ok(camera && camera.height > 120 && quiz && quiz.height > 120, `missing feature cards at ${width}`);
        await capture("features", feature, sectionCaptureStyle);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        const { shift, sources } = await page.evaluate(() => ({ shift: window.visualShift, sources: window.shiftSources }));
        if (shift !== 0) deferred.push(`landing CLS ${shift.toFixed(4)} at ${width} ${colorScheme}: ${sources.join("; ")}`);

        await visit(page, "/tu-dien");
        const entry = page.locator(".entry h3 a").first();
        await entry.waitFor();
        const word = await entry.evaluate(link => link.firstChild.textContent.trim());
        assert.doesNotMatch(word, /Mẫu local/);
        await capture("dictionary");
        await entry.click();
        await page.waitForURL("**/tu-dien/*");
        await page.getByRole("heading", { name: word, exact: true }).waitFor();
        await page.getByRole("heading", { name: "Hướng dẫn", exact: true }).waitFor();
        await capture("detail");
        assert.deepEqual(errors, [], `browser console at ${width} ${colorScheme}`);
        await page.close();
      }
      await checkLegacyLinks(browser, width);
    }
    if (realDictionary) await checkRealDictionary(browser, total);
    assert.deepEqual(deferred, []);
    console.log("PASS local launcher, one Back, layout and console at 1440/768/390, registration CTA and old Flutter links");
  } finally {
    await browser.close();
  }
}

async function screenshots(browser) {
  for (const [width, height] of [[1440, 960], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: width === 390 ? "reduce" : "no-preference" });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", err => pageErrors.push(err.message));
    page.on("response", res => {
      if (res.url().startsWith(site) && res.status() >= 400) pageErrors.push(res.status() + " " + new URL(res.url()).pathname);
    });
    for (const [name, route] of [["landing", "/"], ["dictionary", "/tu-dien"], ["dictionary-filters", "/tu-dien?sort=word_asc"], ["detail", detail], ["detail-video", "/tu-dien/" + mediaSign]]) {
      await visit(page, route);
      if (name === "landing") await page.locator("#demo-word").waitFor();
      if (name === "dictionary-filters") {
        assert.equal(await page.getByLabel("Sắp xếp", { exact: true }).inputValue(), "word_asc");
        assert.equal(await page.getByLabel("Chủ đề", { exact: true }).isVisible(), true);
        assert.equal(await page.getByRole("link", { name: "Bỏ sắp xếp: A–Z" }).isVisible(), true);
      }
      if (name === "dictionary" && width === 390) {
        assert.equal(await page.getByLabel("Chủ đề", { exact: true }).isVisible(), true);
        const subjects = await page.getByRole("navigation", { name: "Chủ đề ký hiệu" }).boundingBox();
        const firstCard = await page.locator(".entry").first().boundingBox();
        assert.ok(firstCard.y - (subjects.y + subjects.height) < 135, "results start too far below the filters");
        assert.ok(firstCard.y < height, "first result starts below the mobile fold");
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(pageErrors, []);
      if (name === "landing") {
        const transition = await page.locator(".hero .button").first().evaluate(e => getComputedStyle(e).transitionProperty);
        assert.match(transition, /background-color/);
        if (width === 390) assert.doesNotMatch(transition, /transform/);
      }
      const resources = await page.evaluate(() => performance.getEntriesByType("resource")
        .filter(r => r.name.includes("/_next/static/") && r.name.endsWith(".js"))
        .map(r => [new URL(r.name).pathname, r.encodedBodySize, r.transferSize]));
      if (width === 1440 && ["landing", "dictionary", "detail", "detail-video"].includes(name)) browserAssets[name] = resources;
      if (output) {
        if (name === "detail-video") await checkPlayback(page.locator("video"));
        const file = `polish9-${name}-${width}.png`;
        await page.screenshot({ path: path.join(output, "screenshots", file), fullPage: !name.startsWith("dictionary") });
      }
    }
    await context.close();
  }
  console.log("First load browser JS " + JSON.stringify(browserAssets));
}

async function run() {
  const allow = /^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE)$/i;
  const safeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => allow.test(key)));
  process.env = { ...safeEnv, NODE_ENV: "test", ...(mongoBinary && { MONGOMS_SYSTEM_BINARY: mongoBinary }),
    MONGOMS_RUNTIME_DOWNLOAD: "false", PORT: String(apiPort),
    SIGNVOICE_ENV_FILE: path.join(scratch, "empty.env"), NEXT_PROXY_ENABLED: "true", NEXT_PROXY_ORIGIN: nextOrigin,
    PUBLIC_ORIGIN: site, PASSWORD_RESET_ORIGIN: site, AI_PUBLIC_PROXY: "false",
    ANDROID_APP_LINK_SHA256: Array(32).fill("AA").join(":"), SWAGGER_ENABLED: "false",
    JWT_ACCESS_SECRET: "w3-fixture-access-secret-32-characters", JWT_REFRESH_SECRET: "w3-fixture-refresh-secret-32-characters",
  };
  const { MongoMemoryServer } = backend("mongodb-memory-server-core");
  const mongoose = backend("mongoose");
  const mongo = new MongoMemoryServer({ instance: { ip: "127.0.0.1", dbPath: scratch },
    binary: { version: "7.0.24", systemBinary: mongoBinary } });
  let ingress, next, browser;
  let mongoProxy;
  let mongoDelay = 0;
  let apiDelay = 0;
  const delayedApi = new Set();
  let delayRelated = false;
  const mongoCommands = [];
  let simulateOutage = false;
  let delaySitemapPage = false;
  let delayedSitemapAnswer;
  let delayedPageStatus;
  let apiReads = 0;
  try {
    fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE, "");
    await mongo.start();
    console.log("Disposable Mongo:", mongo.instanceInfo.instance.mongodProcess.pid, scratch, mediaFile);
    mongoProxy = mongoLatencyProxy(mongo.instanceInfo.port, () => mongoDelay);
    await once(mongoProxy, "listening");
    await mongoose.connect(`mongodb://127.0.0.1:${mongoProxy.address().port}/signvoice_w3_synthetic`,
      { monitorCommands: true, maxPoolSize: 10 });
    const commands = new Map();
    mongoose.connection.getClient().on("commandStarted", ({ requestId, commandName, command }) => {
      if (mongoDelay && ["find", "aggregate", "distinct", "getMore"].includes(commandName)) {
        const collection = commandName === "getMore" ? command.collection : command[commandName];
        const kind = command.filter?.$text || command.pipeline?.[0]?.$match?.$text ? " text"
          : command.collation?.locale === "vi" ? " Vietnamese sort" : "";
        commands.set(requestId, commandName + " " + collection + kind);
      }
    });
    mongoose.connection.getClient().on("commandSucceeded", ({ requestId, duration }) => {
      if (commands.has(requestId)) mongoCommands.push([commands.get(requestId), Math.round(duration)]);
      commands.delete(requestId);
    });
    mongoose.connection.getClient().on("commandFailed", ({ requestId }) => commands.delete(requestId));
    const { DictionaryEntry } = backend("./dist/models/DictionaryEntry.model.js");
    const { Category } = backend("./dist/models/Category.model.js");
    await Category.insertMany([
      { _id: communication, name: "Giao tiếp", slug: "giao-tiep" },
      { _id: school, name: "Trường học", slug: "truong-hoc" },
      { _id: hiddenCategory, name: "Chưa công khai", slug: "chua-cong-khai", status: "ARCHIVED" },
    ]);
    const defaults = { createdBy: "2123456789abcdef01234567", difficulty: "BEGINNER",
      categoryId: communication, videoUrl: "https://fixture.invalid/no-video.mp4", status: "PUBLISHED", publishedAt: new Date(), viewCount: 0 };
    await DictionaryEntry.insertMany([
      { ...defaults, _id: greeting, word: "Xin chào", definition: "Lời chào khi gặp một người hoặc bắt đầu cuộc trò chuyện.",
        usageExample: "Xin chào, rất vui được gặp bạn!", notes: "Giữ lòng bàn tay hướng ra ngoài.", rejectionReason: "W3_PRIVATE_REJECTION", viewCount: 100 },
      { ...defaults, _id: mediaSign, word: "Cảm ơn", definition: "Lời bày tỏ sự biết ơn khi nhận được sự giúp đỡ.",
        videoUrl: "http://localhost:3002" + mediaPath, thumbnailUrl: "http://127.0.0.1:3002/sign-media/" + poster, viewCount: 50 },
      { ...defaults, word: "Tạm biệt", definition: "Lời chào khi kết thúc cuộc trò chuyện.", viewCount: 20 },
      { ...defaults, _id: hiddenSign, word: "Bản nháp ẩn", definition: "Dữ liệu kiểm thử riêng.", status: "DRAFT" },
      { ...defaults, _id: hiddenCategorySign, categoryId: hiddenCategory, word: "Mục từ ẩn", definition: "Dữ liệu kiểm thử riêng." },
      ...Array.from({ length: 23 }, (_, index) => ({ ...defaults, categoryId: school,
        word: "Bài học " + String(index + 1).padStart(2, "0"), definition: "Nội dung và ví dụ minh họa dùng trong một bài học.",
        publishedAt: new Date(2020, 0, 25 - index) })),
    ]);
    await DictionaryEntry.init();
    fs.mkdirSync(mediaRoot, { recursive: true });
    for (const [name, source] of [[hash + ".mp4", videoFixture], [poster, path.join(__dirname, "fixtures/sign.jpg")]]) {
      const file = path.join(mediaRoot, name);
      try {
        fs.copyFileSync(source, file, fs.constants.COPYFILE_EXCL);
        copied.push(file);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        // A previous interrupted suite may leave the identical content-addressed fixture behind.
        assert.deepEqual(fs.readFileSync(file), fs.readFileSync(source), 'Existing fixture media differs');
      }
    }

    const { createApp } = backend("./dist/app.js");
    let app = await createApp();
    ingress = createServer({ keepAliveTimeout: 30_000 }, (request, response) => {
      if (request.url.startsWith("/api/v1/dictionary")) {
        apiReads++;
        if (simulateOutage) { response.writeHead(503).end(); return; }
        if (delaySitemapPage && request.url === "/api/v1/dictionary?limit=100&skip=100") {
          const started = performance.now();
          response.once("close", () => {
            delayedPageStatus = response.writableFinished ? response.statusCode : "aborted";
            console.log("Delayed sitemap page", { status: delayedPageStatus, ms: Math.round(performance.now() - started) });
          });
          // Delay a real, pre-read answer so this deadline regression does not
          // also depend on Mongo scheduling during the four-page fan-out.
          setTimeout(() => {
            if (!response.destroyed) response.writeHead(200, { "Content-Type": "application/json" }).end(delayedSitemapAnswer);
          }, 1_150);
          return;
        }
        const delayTarget = delayRelated
          ? request.url === `/api/v1/dictionary?categoryId=${communication}&limit=4`
          : request.url.startsWith("/api/v1/dictionary/") || request.url.includes("search=sitemap&");
        if (apiDelay && delayTarget) {
          let finish;
          const done = new Promise(resolve => { finish = resolve; });
          delayedApi.add(done);
          const timer = setTimeout(() => { if (!response.destroyed) app(request, response); }, apiDelay);
          response.once("close", () => { clearTimeout(timer); delayedApi.delete(done); finish(); });
          return;
        }
      }
      app(request, response);
    }).listen(apiPort, "::1");
    await once(ingress, "listening");
    next = spawn(process.execPath, [require.resolve(path.join(root, "node_modules/next/dist/bin/next")), "start", "--hostname", "127.0.0.1", "--port", String(nextPort)], {
      cwd: path.join(root, "apps/website"), stdio: "inherit", windowsHide: true,
      env: { ...safeEnv, NODE_ENV: "production", API_INTERNAL_ORIGIN: site, WEBSITE_CANONICAL_ORIGIN: site, WEBSITE_INDEXABLE: "true" },
    });
    await waitFor(nextOrigin + "/health");
    // Warm cold documents directly before testing the real ingress's two-second deadline.
    for (const route of ["/", "/app", "/tu-dien", detail]) await waitFor(nextOrigin + route);
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    await checkSite(browser);
    await checkThemes(browser);
    assert.equal((await DictionaryEntry.findById(greeting).lean()).viewCount, 100);
    await checkIngress(browser);
    await screenshots(browser);
    if (lighthouse) {
      for (const [label, route] of [["landing", "/"], ["dictionary", "/tu-dien"]]) {
        try {
          const outfile = path.join(output || scratch, "lighthouse-" + label + ".json");
          const audit = spawn(process.execPath, [lighthouse, site + route, "--quiet", "--chrome-path=" + chrome,
            "--chrome-flags=--headless", "--only-categories=performance,accessibility,seo,best-practices", "--output=json", "--output-path=" + outfile],
          { env: { ...safeEnv, CHROME_PATH: chrome }, stdio: "inherit", windowsHide: true });
          const deadline = setTimeout(() => audit.kill(), 90000);
          try { assert.equal((await once(audit, "exit"))[0], 0, "Lighthouse exit code"); }
          finally { clearTimeout(deadline); }
          const { categories } = JSON.parse(fs.readFileSync(outfile, "utf8"));
          console.log("Lighthouse", label, Object.fromEntries(Object.entries(categories).map(([name, value]) => [name, value.score])));
        } catch (err) { console.error("Lighthouse unavailable:", err.message); }
      }
    }
    const anonymousDetail = await fetch(site + detail, { headers: { Cookie: "refreshToken=w3-fixture", Authorization: "Bearer fixture" } });
    const detailRsc = await fetch(site + detail + "?_rsc=fixture", { headers: { RSC: "1", Cookie: "refreshToken=w3-fixture", Authorization: "Bearer fixture" } });
    assert.equal(anonymousDetail.status, 200);
    assert.equal(detailRsc.status, 200);
    assert.match(detailRsc.headers.get("content-type"), /text\/x-component/);
    for (const response of [anonymousDetail, detailRsc]) {
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.doesNotMatch(await response.text(), /2123456789abcdef01234567|W3_PRIVATE_REJECTION|thumbnailDataUrl/);
    }
    const count = 3501;
    await DictionaryEntry.insertMany(Array.from({ length: count - 26 }, (_, index) => ({
      ...defaults, word: "Khảo sát sitemap " + index, definition: "Đây là dữ liệu giả để kiểm tra sitemap.",
      thumbnailUrl: site + "/sign-media/" + poster,
    })));
    await Promise.all([DictionaryEntry.init(), Category.init()]);
    await explainDictionaryQueries(DictionaryEntry, [communication, school].map(id => new mongoose.Types.ObjectId(id)));
    app = await createApp();
    // The earlier warm-up used 26 entries and no sorted search. Warm the final
    // fixture's query shapes before measuring steady-state Mongo latency.
    for (const route of ["/tu-dien", "/tu-dien?search=sitemap",
      "/tu-dien?search=sitemap&categoryId=" + communication + "&sort=word_asc", detail]) {
      const warm = await timeResponse(route);
      assert.equal(warm.status, 200, `warm final fixture ${route}`);
    }
    // Measure latency in a fresh ingress rate-limit window after the browser checks.
    app = await createApp();
    mongoDelay = 150;
    await checkDictionaryLatency(mongoCommands, (delay, related = false) => { apiDelay = delay; delayRelated = related; },
      () => Promise.all([...delayedApi]));
    const latencySitemap = await timeResponse("/sitemap.xml");
    assert.equal(latencySitemap.status, 200);
    assert.match(latencySitemap.body, /<\/urlset>/);
    assert.ok(latencySitemap.totalMs < 6_000, "sitemap exceeds the Express header budget");
    console.log("Mongo latency sitemap", latencySitemap.status, latencySitemap.headersMs, latencySitemap.totalMs,
      "locations", [...latencySitemap.body.matchAll(/<loc>/g)].length);
    mongoDelay = 0;
    simulateOutage = true;
    const cold = await fetch(site + "/sitemap.xml");
    assert.equal(cold.status, 200);
    assert.match(cold.headers.get("content-type"), /application\/xml/);
    const coldXml = await cold.text();
    assert.ok(coldXml.includes("<urlset") && coldXml.includes("</urlset>"));
    assert.deepEqual([...coldXml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]), [site + "/", site + "/tu-dien"]);
    simulateOutage = false;
    console.log("PASS cold sitemap serves minimal XML during API outage");

    const truth = await DictionaryEntry.find({ status: "PUBLISHED", categoryId: { $in: [communication, school] } }).distinct("_id");
    assert.equal(truth.length, count);
    const delayedPage = await fetch(site + "/api/v1/dictionary?limit=100&skip=100");
    assert.equal(delayedPage.status, 200);
    delayedSitemapAnswer = Buffer.from(await delayedPage.arrayBuffer());
    delaySitemapPage = true;
    const start = performance.now();
    const fullSitemap = await fetch(site + "/sitemap.xml");
    delaySitemapPage = false;
    assert.equal(fullSitemap.status, 200);
    assert.equal(delayedPageStatus, 200);
    const xml = await fullSitemap.text();
    const urls = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
    assert.deepEqual(urls.sort(), [site + "/", site + "/tu-dien", ...truth.map(id => site + "/tu-dien/" + id)].sort());
    assert.ok(performance.now() - start < 6_000, "sitemap exceeds the Express header budget");
    console.log("PASS public sitemap for " + count + " entries in " + Math.round(performance.now() - start) + " ms");
    simulateOutage = true;
    const beforeWarm = apiReads;
    const warm = await fetch(site + "/sitemap.xml");
    assert.equal(warm.status, 200);
    assert.equal(await warm.text(), xml);
    assert.equal(apiReads, beforeWarm);
    console.log("PASS cached sitemap serves identical XML without backend reads");
    const fallback = await fetch(site + "/");
    assert.equal(fallback.status, 200);
    assert.ok((await fallback.text()).includes("Chưa tải được mục từ. Bạn có thể mở từ điển để thử lại."),
      "landing renders the dictionary outage message");
    for (const [route, message] of [["/tu-dien?search=xin", "Không tải được kết quả"], [detail, "Không tải được ký hiệu"]]) {
      const response = await fetch(site + route);
      assert.equal(response.status, 200);
      assert.ok((await response.text()).includes(message));
    }
    const retryPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const retryRoute = "/tu-dien?search=xin";
    await visit(retryPage, retryRoute);
    const retry = retryPage.getByRole("link", { name: "Thử lại" });
    await retry.waitFor();
    assert.equal(await retry.getAttribute("href"), retryRoute);
    if (output) await retryPage.screenshot({ path: path.join(output, "screenshots", "w3fix2-retry-390.png") });
    simulateOutage = false;
    await retry.click();
    await retryPage.getByRole("link", { name: "Xin chào", exact: true }).waitFor();
    await retryPage.close();
    assert.equal((await fetch(site + "/health/live")).status, 200);
    console.log("PASS credentials stripped for HTML/RSC, SSR leaves viewCount unchanged, inline retry and landing fallback");
    assert.deepEqual(deferred, []);
  } finally {
    if (browser) await browser.close();
    if (next && next.exitCode === null) { const closed = once(next, "exit"); next.kill(); await closed; }
    if (ingress) { ingress.closeAllConnections(); await new Promise(resolve => ingress.close(resolve)); }
    await mongoose.disconnect();
    if (mongoProxy) await new Promise(resolve => mongoProxy.close(resolve));
    await mongo.stop();
    for (const file of copied) fs.rmSync(file, { force: true });
    fs.rmSync(scratch, { recursive: true, force: true });
    console.log("Cleaned", scratch, mediaFile);
  }
}

(localSite ? checkLocalLauncher() : run()).catch(error => { console.error(error); process.exitCode = 1; });
