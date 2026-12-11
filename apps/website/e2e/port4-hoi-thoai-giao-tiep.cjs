const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createHash, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer, request: httpRequest } = require("node:http");
const { createRequire } = require("node:module");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const defaultPlaywright = "C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright";
const playwrightPath = process.env.W3_PLAYWRIGHT || (fs.existsSync(defaultPlaywright) ? defaultPlaywright : "playwright");
const { chromium } = require(playwrightPath);
const backend = createRequire(path.join(root, "backend/package.json"));
const defaultChrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const chrome = process.env.W3_CHROME || (fs.existsSync(defaultChrome) ? defaultChrome : undefined);
const mongoBinCandidates = [
  process.env.MONGOMS_SYSTEM_BINARY,
  path.join(os.homedir(), ".cache/mongodb-binaries/mongod-x64-win32-7.0.24.exe"),
  path.join(os.homedir(), "SignVoice-ops/tools/mongodb-community-8.0.34/mongodb-win32-x86_64-windows-8.0.34/bin/mongod.exe"),
].filter((p) => p && fs.existsSync(p));
const mongoBinary = mongoBinCandidates[0];
const imageDir = process.env.PORT4_IMAGE_DIR || "E:/WorkSpace/SignVoice/Image";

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

async function checkContrast(page) {
  const failures = await page.evaluate(() => {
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
        out = [
          Math.round(r * a + out[0] * (1 - a)),
          Math.round(g * a + out[1] * (1 - a)),
          Math.round(b * a + out[2] * (1 - a)),
        ];
      }
      return out;
    }
    const bad = [];
    for (const root of document.querySelectorAll("main, [role=dialog]")) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const el = node.parentElement;
        const text = node.textContent.trim();
        if (!text || !el || el.closest("script, style, option, svg, [hidden], [aria-hidden=true], :disabled, [aria-disabled=true], [inert]")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (!range.getClientRects().length) continue;
        const style = getComputedStyle(el);
        if (style.visibility !== "visible" || Number(style.opacity) < 1) continue;
        const [fr, fg, fb] = rgba(style.color);
        const [br, bg, bb] = bgOf(el);
        const l1 = luminance(fr, fg, fb);
        const l2 = luminance(br, bg, bb);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        const size = parseFloat(style.fontSize);
        const min = size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
        if (ratio < min) {
          bad.push({ text: text.slice(0, 40), ratio: Number(ratio.toFixed(2)), min });
        }
      }
    }
    return bad;
  });
  assert.deepEqual(failures, [], `WCAG AA contrast failed: ${JSON.stringify(failures)}`);
}

async function run() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "signvoice-port4-e2e-"));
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
    JWT_ACCESS_SECRET: "port4-e2e-fixture-access-secret-32-chars",
    JWT_REFRESH_SECRET: "port4-e2e-fixture-refresh-secret-32-chars",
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
  let browser;
  const createdMedia = [];
  try {
    fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE, "");
    await mongoose.connect(mongo.getUri("signvoice_port4_e2e"));

    const { Category } = backend("./dist/models/Category.model.js");
    const { DictionaryEntry } = backend("./dist/models/DictionaryEntry.model.js");
    const { Conversation } = backend("./dist/models/Conversation.model.js");
    const { User } = backend("./dist/models/User.model.js");

    const mediaDir = path.join(root, ".runtime/sign-library-media");
    fs.mkdirSync(mediaDir, { recursive: true });
    const videoFixture = path.join(__dirname, "fixtures/sign.mp4");
    const imgFixture = path.join(__dirname, "fixtures/sign.jpg");
    const sha = createHash("sha256").update(fs.readFileSync(videoFixture)).digest("hex");
    for (const file of [`${sha}.mp4`, `${sha}-1.jpg`, `${sha}-2.jpg`]) {
      const target = path.join(mediaDir, file);
      if (!fs.existsSync(target)) {
        fs.copyFileSync(file.endsWith(".mp4") ? videoFixture : imgFixture, target);
        createdMedia.push(target);
      }
    }

    const cat = await Category.create({
      name: "Giao tiếp",
      slug: "giao-tiep",
      description: "Chào hỏi",
      sortOrder: 1,
      wordCount: 5,
      status: "ACTIVE",
    });
    const createdBy = new mongoose.Types.ObjectId();
    await DictionaryEntry.insertMany([
      {
        word: "Xin chào",
        categoryId: cat._id,
        createdBy,
        definition: "Lời chào khi gặp mặt.",
        usageExample: "Xin chào bạn.",
        notes: "Nguồn: KhangCN/Video_VSL; giấy phép apache-2.0.",
        difficulty: "BEGINNER",
        videoUrl: `${site}/sign-media/${sha}.mp4`,
        thumbnailUrl: `${site}/sign-media/${sha}-1.jpg`,
        imageUrls: [`${site}/sign-media/${sha}-1.jpg`, `${site}/sign-media/${sha}-2.jpg`],
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
      {
        word: "Cảm ơn",
        categoryId: cat._id,
        createdBy,
        definition: "Bày tỏ sự biết ơn.",
        usageExample: "Cảm ơn bạn nhiều.",
        notes: "Nguồn: QIPEDC.",
        difficulty: "BEGINNER",
        videoUrl: `${site}/sign-media/${sha}.mp4`,
        thumbnailUrl: `${site}/sign-media/${sha}-2.jpg`,
        imageUrls: [`${site}/sign-media/${sha}-2.jpg`],
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
      {
        word: "n",
        categoryId: cat._id,
        createdBy,
        definition: "Chữ N",
        difficulty: "BEGINNER",
        videoUrl: `${site}/sign-media/${sha}.mp4`,
        thumbnailUrl: `${site}/sign-media/${sha}-1.jpg`,
        imageUrls: [`${site}/sign-media/${sha}-1.jpg`],
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
      {
        word: "a",
        categoryId: cat._id,
        createdBy,
        definition: "Chữ A",
        difficulty: "BEGINNER",
        videoUrl: `${site}/sign-media/${sha}.mp4`,
        thumbnailUrl: `${site}/sign-media/${sha}-2.jpg`,
        imageUrls: [`${site}/sign-media/${sha}-2.jpg`],
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
      {
        word: "m",
        categoryId: cat._id,
        createdBy,
        definition: "Chữ M",
        difficulty: "BEGINNER",
        videoUrl: `${site}/sign-media/${sha}.mp4`,
        thumbnailUrl: `${site}/sign-media/${sha}-1.jpg`,
        imageUrls: [`${site}/sign-media/${sha}-1.jpg`],
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    ]);

    const { createApp } = backend("./dist/app.js");
    const app = await createApp();
    const port4RoutePattern = /^\/app\/(?:hoi-thoai(?:\/[a-fA-F\d]{24})?|giao-tiep(?:\/(?:ky-hieu-thanh-giong-noi|giong-noi-thanh-ky-hieu))?)$/;
    ingress = createServer({ keepAliveTimeout: 30_000 }, (req, res) => {
      const reqPath = (req.url || "").split("?")[0];
      if ((req.method === "GET" || req.method === "HEAD") && port4RoutePattern.test(reqPath)) {
        const upstream = httpRequest(
          {
            hostname: "127.0.0.1",
            port: nextPort,
            method: req.method,
            path: req.url,
            headers: req.headers,
          },
          (incoming) => {
            res.writeHead(incoming.statusCode ?? 503, incoming.headers);
            incoming.pipe(res);
          },
        );
        upstream.on("error", () => res.writeHead(503).end());
        upstream.end();
        return;
      }
      app(req, res);
    }).listen(apiPort, "127.0.0.1");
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

    const email = `port4.e2e+${randomUUID().slice(0, 8)}@example.invalid`;
    const password = `A1${randomUUID()}`;
    const reg = await fetch(`${site}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, displayName: "Minh Anh", requireLogin: true }),
    });
    assert.equal(reg.status, 201);
    const user = await User.findOne({ email }).orFail();

    const seededConvs = await Conversation.insertMany([
      {
        userId: user._id,
        content: "Xin chào, rất vui được gặp bạn hôm nay.",
        direction: "SIGN_TO_SPEECH",
        favorite: true,
        createdAt: new Date("2026-11-23T08:30:00Z"),
      },
      {
        userId: user._id,
        content: "Cảm ơn bạn đã hướng dẫn ký hiệu.",
        direction: "SPEECH_TO_TEXT",
        favorite: false,
        createdAt: new Date("2026-11-23T09:15:00Z"),
      },
      {
        userId: user._id,
        content: "Xin chào cảm ơn",
        direction: "TEXT",
        favorite: false,
        createdAt: new Date("2026-11-23T10:00:00Z"),
      },
    ]);
    const detailConvId = String(seededConvs[0]._id);

    fs.mkdirSync(imageDir, { recursive: true });
    browser = await chromium.launch({ headless: true, executablePath: chrome });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    const favicon = await context.request.get(`${site}/favicon.ico`);
    assert.equal(favicon.status(), 200, "The default browser favicon is served through ingress");
    assert.deepEqual([...(await favicon.body()).subarray(0, 4)], [0, 0, 1, 0], "The favicon is an ICO image");
    const page = await context.newPage();
    const errors = [];
    let allow503 = false;
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      if (allow503 && /503/.test(msg.text())) return;
      errors.push(`console.error: ${msg.text()}`);
    });

    // Spy on camera/microphone APIs to guarantee zero permission prompts
    await page.addInitScript(() => {
      window.__mediaPermissionCalls = 0;
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = async () => {
          window.__mediaPermissionCalls++;
          throw new Error("getUserMedia must not be called");
        };
      }
    });

    // 1. Login and navigate to /app/hoi-thoai via sidebar link
    await page.goto(`${site}/dang-nhap`);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/auth/login"),
      page.getByTestId("auth-submit").click(),
    ]);
    await page.waitForURL(`${site}/app`);
    await page.getByTestId("app-nav").getByRole("link", { name: "Hội thoại" }).click();
    await page.waitForURL(`${site}/app/hoi-thoai`);
    await page.getByTestId("conversations-table").waitFor();
    await page.getByText("3 hội thoại").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-list-next-desktop-light.png") });

    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-list-next-desktop-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Mobile list screenshots & checks
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("conversations-cards").waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-list-next-mobile-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-list-next-mobile-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Back to desktop for filter, search, favorite toggle, error & retry
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByTestId("conversations-table").waitFor();

    // Filter by Yêu thích
    await page.getByTestId("conversations-filter-FAVORITE").click();
    await page.getByText("1 hội thoại").waitFor();
    assert.equal(await page.getByTestId("conversations-clear-all").isDisabled(), true);
    assert.match(await page.getByTestId("conversations-clear-all").textContent(), /Bỏ bộ lọc để xóa tất cả/);

    // Reset filter to ALL
    await page.getByTestId("conversations-filter-ALL").click();
    await page.getByText("3 hội thoại").waitFor();

    // Error state & retry without toast
    allow503 = true;
    await page.route("**/api/v1/conversations?*", (route) => route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
    await page.getByTestId("conversations-refresh").click();
    await page.getByTestId("conversations-error").waitFor();
    assert.equal(await page.locator("[data-sonner-toast]").count(), 0);
    allow503 = false;
    await page.getByTestId("conversations-error").getByRole("button", { name: "Thử lại" }).click();
    await page.getByTestId("conversations-table").waitFor();

    // 2. Detail screen /app/hoi-thoai/[id]
    await page.goto(`${site}/app/hoi-thoai/${detailConvId}`);
    await page.getByTestId("conversation-detail-content").waitFor();
    assert.equal(await page.getByTestId("conversation-detail-content").textContent(), "Xin chào, rất vui được gặp bạn hôm nay.");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1440);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-detail-next-desktop-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-detail-next-desktop-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Mobile detail screenshots & checks (bottom nav hidden on detail)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("conversation-detail-content").waitFor();
    assert.equal(await page.getByTestId("app-nav").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-detail-next-mobile-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4-hoi-thoai-detail-next-mobile-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Toggle favorite on detail
    await page.setViewportSize({ width: 1440, height: 900 });
    const favToggle = page.getByRole("button", { name: "Bỏ yêu thích" });
    await favToggle.click();
    await page.getByRole("button", { name: "Thêm yêu thích" }).waitFor();

    // 3. Giao tiếp hub screen /app/giao-tiep
    await page.getByTestId("app-nav").getByRole("link", { name: "Giao tiếp" }).click();
    await page.waitForURL(`${site}/app/giao-tiep`);
    await page.getByTestId("communicate-page").waitFor();
    await page.getByRole("heading", { name: "Giao tiếp hai chiều" }).waitFor();
    await page.getByText("Chuyển đổi linh hoạt giữa nhận diện ký hiệu qua camera và giọng nói / văn bản.").waitFor();
    const cardSign = page.getByTestId("communicate-card-sign-to-speech");
    const cardSpeech = page.getByTestId("communicate-card-speech-to-sign");
    await cardSign.waitFor();
    await cardSpeech.waitFor();
    assert.equal(await page.getByTestId("communicate-textarea").count(), 0);
    assert.equal(await page.evaluate(() => window.__mediaPermissionCalls), 0);

    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-hub-next-desktop-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-hub-next-desktop-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-hub-next-mobile-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-hub-next-mobile-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 4. Sub-route Ký hiệu thành giọng nói (/app/giao-tiep/ky-hieu-thanh-giong-noi)
    assert.equal(await cardSign.getAttribute("aria-current"), "true");
    await page.goto(`${site}/app/giao-tiep/ky-hieu-thanh-giong-noi`);
    await page.getByTestId("sign-to-speech-page").waitFor();
    await page.getByText("Cho phép sử dụng camera", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Cho phép camera", exact: true }).waitFor();
    await page.getByText(/dịch vụ AI của SignVoice/).waitFor();
    assert.equal(await page.evaluate(() => window.__mediaPermissionCalls), 0);

    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-camera-next-desktop-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-camera-next-desktop-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.getByTestId("app-nav").count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-camera-next-mobile-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-camera-next-mobile-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 5. Sub-route Giọng nói thành ký hiệu (/app/giao-tiep/giong-noi-thanh-ky-hieu)
    await page.getByTestId("communicate-card-speech-to-sign").click();
    await page.waitForURL(`${site}/app/giao-tiep/giong-noi-thanh-ky-hieu`);
    await page.getByTestId("speech-to-sign-page").waitFor();
    await page.getByRole("heading", { name: "Micro chưa bật" }).waitFor();
    // NEXT-PORT-8 replaced the "coming soon" block with the live microphone button; nothing asks for permission on load.
    await page.getByTestId("speech-mic-panel").waitFor();
    assert.equal(await page.evaluate(() => window.__mediaPermissionCalls), 0);
    const micPanelBox = await page.getByTestId("speech-mic-panel").boundingBox();
    const translateInputBox = await page.getByTestId("communicate-input").boundingBox();
    assert.ok(micPanelBox && translateInputBox && micPanelBox.y < translateInputBox.y, "Mic bar must sit above the text input");

    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-permission-next-desktop-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-permission-next-desktop-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.getByTestId("app-nav").count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-permission-next-mobile-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-permission-next-mobile-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1440, height: 900 });

    const textarea = page.getByTestId("communicate-textarea");
    await textarea.fill("   ");
    await page.getByTestId("communicate-submit").click();
    await page.getByTestId("communicate-field-error").waitFor();
    assert.match(await page.getByTestId("communicate-field-error").textContent(), /Vui lòng nhập văn bản/);

    await textarea.fill("a".repeat(2001));
    await page.getByTestId("communicate-submit").click();
    assert.match(await page.getByTestId("communicate-field-error").textContent(), /1 đến 2\.000 ký tự/);

    // Submit valid text -> sign sequence lookup + fingerspelling. The input replaces the transcript.
    await page.getByTestId("communicate-input").fill("Xin chào cảm ơn Nam");
    const [seqRes] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/sign-sequence" && r.request().method() === "POST"),
      page.getByTestId("communicate-submit").click(),
    ]);
    assert.equal(seqRes.status(), 200);
    await page.getByTestId("communicate-sequence-results").waitFor();
    assert.equal(await page.getByTestId("communicate-segment-card").count(), 3);
    assert.equal(await textarea.inputValue(), "Xin chào cảm ơn Nam");
    assert.equal(await page.getByTestId("communicate-input").inputValue(), "");
    assert.deepEqual(await page.getByTestId("communicate-segment-card").getByRole("heading").allTextContents(), ["Xin chào", "cảm ơn", "Nam"]);
    await page.getByText("3 ký hiệu", { exact: true }).waitFor();
    const results = page.getByTestId("communicate-sequence-results");
    const cards = page.getByTestId("communicate-segment-card");
    assert.equal(await results.locator("button, a").first().getAttribute("data-testid"), "communicate-play-all");
    const heights = () => cards.evaluateAll((all) => [...new Set(all.map((card) => Math.round(card.getBoundingClientRect().height)))]);
    assert.equal((await heights()).length, 1, "Cards share one height");
    const toggle = cards.filter({ hasText: "Nam" }).getByRole("button", { name: "Chi tiết Nam" });
    const closed = await heights();
    await toggle.press("Enter");
    await page.getByText("Đánh vần thay thế").waitFor();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.deepEqual(await heights(), closed, "Opening the details does not resize cards");
    assert.equal(await results.locator('a[href^="/app/tu-dien/"]').count(), 0, "Giao tiếp must not link out to /app/tu-dien/[id]");

    // Inline details for Xin chào: short source label + image lightbox
    const greetToggle = cards.first().getByRole("button", { name: "Chi tiết Xin chào" });
    await greetToggle.click();
    assert.equal(await greetToggle.getAttribute("aria-expanded"), "true");
    const segSource = (await results.getByTestId("segment-source").textContent()).trim();
    assert.equal(segSource, "Nguồn: KhangCN/Video_VSL");
    assert.doesNotMatch(segSource, /giấy phép|https?:\/\/|SHA256|H\.264|Nhãn theo nguồn/i);
    await results.getByTestId("segment-figure-zoom").first().click();
    const lightbox = page.getByTestId("image-lightbox");
    await lightbox.waitFor();
    assert.equal(await lightbox.getByTestId("lightbox-counter").textContent(), "1/2");
    await page.keyboard.press("ArrowRight");
    assert.equal(await lightbox.getByTestId("lightbox-counter").textContent(), "2/2");
    await page.keyboard.press("ArrowLeft");
    assert.equal(await lightbox.getByTestId("lightbox-counter").textContent(), "1/2");
    await page.keyboard.press("Escape");
    await lightbox.waitFor({ state: "hidden" });

    // Preserve text, transcript, results, open card and scroll across route navigation & Back
    await page.getByTestId("communicate-input").fill("Bản nháp giữ nguyên");
    await page.getByTestId("app-nav").getByRole("link", { name: "Hội thoại" }).click();
    await page.waitForURL(`${site}/app/hoi-thoai`);
    await page.goBack();
    await page.waitForURL(`${site}/app/giao-tiep/giong-noi-thanh-ky-hieu`);
    await page.getByTestId("communicate-sequence-results").waitFor();
    assert.equal(await page.getByTestId("communicate-textarea").inputValue(), "Xin chào cảm ơn Nam");
    assert.equal(await page.getByTestId("communicate-input").inputValue(), "Bản nháp giữ nguyên");
    assert.equal(await page.getByTestId("communicate-segment-card").count(), 3);
    assert.equal(await page.getByTestId("communicate-segment-card").first().getByRole("button", { name: "Chi tiết Xin chào" }).getAttribute("aria-expanded"), "true");
    await page.getByTestId("communicate-input").fill("");

    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-transcript-next-desktop-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-transcript-next-desktop-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Play sequence dialog ("Xem lần lượt")
    await page.getByTestId("communicate-play-all").click();
    const dialog = page.getByTestId("sign-sequence-dialog");
    await dialog.waitFor();
    await dialog.getByRole("heading", { name: "1/5: Xin chào" }).waitFor();
    await checkContrast(page);
    await dialog.getByRole("button", { name: "Tiếp", exact: true }).click();
    await dialog.getByRole("heading", { name: "2/5: cảm ơn" }).waitFor();
    await dialog.getByRole("button", { name: "Tiếp", exact: true }).click();
    await dialog.getByRole("heading", { name: "3/5: N · đánh vần “Nam”" }).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });

    // Mobile transcript & sequence screenshots
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-transcript-next-mobile-light.png") });
    await page.emulateMedia({ colorScheme: "dark" });
    await checkContrast(page);
    await page.screenshot({ path: path.join(imageDir, "NEXT-PORT-4B-speech-transcript-next-mobile-dark.png") });
    await page.emulateMedia({ colorScheme: "light" });

    // Save conversation history from /app/giao-tiep/giong-noi-thanh-ky-hieu and open detail
    await page.setViewportSize({ width: 1440, height: 900 });
    const [saveRes] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/api/v1/conversations" && r.request().method() === "POST"),
      page.getByTestId("communicate-save-history").click(),
    ]);
    assert.equal(saveRes.status(), 201);
    const banner = page.getByTestId("communicate-saved-banner");
    await banner.waitFor();
    await banner.getByRole("link", { name: /Xem chi tiết hội thoại/ }).click();
    await page.waitForURL(/\/app\/hoi-thoai\/[a-f0-9]{24}$/);
    await page.getByTestId("conversation-detail-content").waitFor();
    assert.equal(await page.getByTestId("conversation-detail-content").textContent(), "Xin chào cảm ơn Nam");

    // Delete from detail -> returns to /app/hoi-thoai
    await page.getByTestId("conversation-detail-delete").click();
    const delDialog = page.getByTestId("conversation-detail-delete-dialog");
    await delDialog.waitFor();
    await delDialog.getByRole("button", { name: "Xóa hội thoại" }).click();
    await page.waitForURL(`${site}/app/hoi-thoai`);
    await page.getByTestId("conversations-table").waitFor();

    // Clear all conversations
    await page.getByTestId("conversations-clear-all").click();
    const clearDialog = page.getByTestId("conversations-clear-dialog");
    await clearDialog.waitFor();
    await clearDialog.getByRole("button", { name: /Xóa 3 hội thoại/ }).click();
    await page.getByTestId("conversations-empty").waitFor();

    assert.equal(await page.evaluate(() => window.__mediaPermissionCalls), 0);
    assert.deepEqual(errors, []);
    console.log("PASS NEXT-PORT-4 E2E (Hội thoại list/filter/sort/favorite/detail/delete/clear, Giao tiếp validation/sign-sequence/fingerspelling/video-player/upcoming-blocks/no-permissions, WCAG AA contrast, 0 console errors)");
  } finally {
    for (const file of createdMedia) fs.rmSync(file, { force: true });
    if (browser) await browser.close();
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
