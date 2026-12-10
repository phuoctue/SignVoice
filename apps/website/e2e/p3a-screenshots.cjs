// Visual evidence only: all API/media responses are fixtures; no database writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
const cachedPlaywright = fs.existsSync(cache) && fs.readdirSync(cache)
  .map((entry) => path.join(cache, entry, "node_modules/playwright"))
  .find((candidate) => fs.existsSync(candidate));

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3199";
const out = process.env.P3A_OUT || "E:/WorkSpace/SignVoice/Image";

const oid = (n) => n.toString(16).padStart(24, "0");
const user = "2123456789abcdef01234567";
const catGreeting = oid(10);
const catFamily = oid(11);
const catEmotion = oid(12);
const collectionId = oid(50);
const personalWordId = oid(60);
const shareCode = "a1b2c3d4e5f60718293a4b5c6d7e8f90";

const categories = [
  { _id: catGreeting, name: "Giao tiếp", slug: "giao-tiep", wordCount: 12 },
  { _id: catFamily, name: "Gia đình", slug: "gia-dinh", wordCount: 8 },
  { _id: catEmotion, name: "Cảm xúc", slug: "cam-xuc", wordCount: 6 },
];

const entries = [
  {
    _id: oid(1),
    word: "Xin chào",
    categoryId: { _id: catGreeting, name: "Giao tiếp" },
    definition: "Lời chào thân thiện khi gặp nhau.",
    meaningEn: { text: "Hello", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00.000Z" },
    usageExample: "Xin chào, rất vui được gặp bạn!",
    notes: "Đưa bàn tay phải lên ngang vai và vẫy nhẹ.\nNguồn: QIPEDC.",
    thumbnailUrl: `/sign-media/${"1".padStart(64, "0")}-1.jpg`,
    imageUrls: [1, 2, 3].map((step) => `/sign-media/${"1".padStart(64, "0")}-${step}.jpg`),
    videoUrl: `/sign-media/${"1".padStart(64, "0")}.mp4`,
  },
  {
    _id: oid(2),
    word: "Cảm ơn",
    categoryId: { _id: catGreeting, name: "Giao tiếp" },
    definition: "Lời bày tỏ lòng biết ơn khi được giúp đỡ.",
    meaningEn: { text: "Thank you", source: "AI_DRAFT", status: "DRAFT", updatedAt: "2026-12-10T00:00:00.000Z" },
    usageExample: "Cảm ơn bạn đã hướng dẫn tôi.",
    notes: "Đặt đầu ngón tay chạm cằm rồi đưa ra trước.\nNguồn: KhangCN/Video_VSL.",
    thumbnailUrl: `/sign-media/${"2".padStart(64, "0")}-1.jpg`,
    imageUrls: [1, 2].map((step) => `/sign-media/${"2".padStart(64, "0")}-${step}.jpg`),
    videoUrl: `/sign-media/${"2".padStart(64, "0")}.mp4`,
  },
  {
    _id: oid(3),
    word: "Gia đình",
    categoryId: { _id: catFamily, name: "Gia đình" },
    definition: "Những người thân sống chung một mái nhà.",
    meaningEn: { text: "Family", source: "EDITOR", status: "APPROVED", updatedAt: "2026-12-10T00:00:00.000Z" },
    usageExample: "Gia đình tôi có bốn người.",
    notes: "Hai tay tạo vòng tròn trước ngực.\nNguồn: QIPEDC.",
    thumbnailUrl: `/sign-media/${"3".padStart(64, "0")}-1.jpg`,
    imageUrls: [`/sign-media/${"3".padStart(64, "0")}-1.jpg`],
    videoUrl: `/sign-media/${"3".padStart(64, "0")}.mp4`,
  },
  {
    _id: oid(4),
    word: "Vui vẻ",
    categoryId: { _id: catEmotion, name: "Cảm xúc" },
    definition: "Cảm giác hạnh phúc, phấn khởi.",
    usageExample: "Hôm nay mọi người đều rất vui vẻ.",
    notes: "Nguồn: QIPEDC.",
    thumbnailUrl: `/sign-media/${"4".padStart(64, "0")}-1.jpg`,
    imageUrls: [`/sign-media/${"4".padStart(64, "0")}-1.jpg`],
  },
];

function fixture(endpoint, url) {
  if (endpoint.endsWith("/auth/refresh")) return { success: true, data: { accessToken: "fixture-only" } };
  if (endpoint.endsWith("/auth/me")) return { success: true, data: { id: user, displayName: "Minh Anh", isGuest: false, role: "USER" } };
  if (endpoint.endsWith("/notifications")) return { success: true, data: { items: [], unread: 0 } };
  if (endpoint.endsWith("/users/me/deletion-request")) return { success: true, data: { pending: false, status: "NONE" } };
  if (endpoint.endsWith("/users/settings")) return { success: true, data: { language: "en" } };
  if (endpoint.endsWith("/categories")) return { success: true, data: categories };
  if (endpoint === "/api/v1/dictionary") {
    return { success: true, data: entries, pagination: { total: 42, limit: 20, skip: 0 } };
  }
  if (endpoint.startsWith("/api/v1/dictionary/")) {
    const id = endpoint.split("/").pop();
    const match = entries.find((item) => item._id === id) || entries[0];
    return { success: true, data: match };
  }
  if (endpoint === "/api/v1/favorites") {
    const skip = Number(url.searchParams.get("skip") || "0");
    if (skip > 0) return { success: true, data: [] };
    return {
      success: true,
      data: entries.slice(0, 3).map((entry) => ({ entryId: entry._id, entry })),
    };
  }
  if (endpoint === "/api/v1/sign-collections") {
    return {
      success: true,
      data: {
        items: [
          {
            _id: collectionId,
            name: "Everyday greetings",
            wordCount: 3,
            reviewCount: 1,
            personalWordCount: 1,
            shared: true,
            discoverable: true,
            thumbnailUrl: entries[0].thumbnailUrl,
          },
          {
            _id: oid(51),
            name: "Clinic visit phrases",
            wordCount: 2,
            reviewCount: 0,
            personalWordCount: 0,
            shared: true,
            discoverable: false,
            thumbnailUrl: entries[1].thumbnailUrl,
          },
        ],
        pagination: { page: 1, pageSize: 20, pages: 1, total: 2 },
      },
    };
  }
  if (endpoint === `/api/v1/sign-collections/${collectionId}`) {
    return {
      success: true,
      data: {
        collection: {
          _id: collectionId,
          name: "Everyday greetings",
          description: "Key polite signs for daily conversations.",
          wordCount: 3,
          personalWordCount: 1,
          libraryWordCount: 2,
          reviewCount: 1,
          shareCode,
          discoverable: true,
          discoveryRequested: true,
          thumbnailUrl: entries[0].thumbnailUrl,
        },
        summary: { review: 1 },
        items: [
          { ...entries[0], inCollection: true, isPersonal: false, stage: "REMEMBERED", personalNote: "Use with a smile." },
          { ...entries[1], inCollection: true, isPersonal: false, stage: "REVIEW", personalNote: "" },
          {
            _id: personalWordId,
            word: "Sổ khám bệnh",
            definition: "Medical appointment booklet.",
            usageExample: "Bring this booklet to reception.",
            isPersonal: true,
            inCollection: true,
            stage: "LEARNING",
            personalNote: "",
          },
        ],
        pagination: { page: 1, pageSize: 20, pages: 1, total: 3 },
      },
    };
  }
  if (endpoint === "/api/v1/shared-collections") {
    return {
      success: true,
      data: {
        items: [
          {
            _id: collectionId,
            name: "Everyday greetings",
            description: "Key polite signs for daily conversations.",
            shareCode,
            wordCount: 3,
            saveCount: 18,
            importCount: 18,
            thumbnailUrl: entries[0].thumbnailUrl,
          },
          {
            _id: oid(52),
            name: "Family basics",
            description: "Common family member signs.",
            shareCode: "b1b2c3d4e5f60718293a4b5c6d7e8f90",
            wordCount: 8,
            saveCount: 9,
            importCount: 9,
            thumbnailUrl: entries[2].thumbnailUrl,
          },
        ],
        topics: categories.map(({ _id, name }) => ({ _id, name })),
        pagination: { page: 1, pageSize: 10, pages: 1, total: 2 },
      },
    };
  }
  if (endpoint === `/api/v1/shared-collections/${shareCode}`) {
    return {
      success: true,
      data: {
        collection: {
          _id: collectionId,
          name: "Everyday greetings",
          description: "Key polite signs for daily conversations.",
          wordCount: 2,
          personalWordCount: 0,
          libraryWordCount: 2,
          thumbnailUrl: entries[0].thumbnailUrl,
        },
        items: [entries[0], entries[1]],
        pagination: { page: 1, pageSize: 20, pages: 1, total: 2 },
      },
    };
  }
  return { success: true, data: {} };
}

if (require.main === module) {
  (async () => {
    const { chromium } = require(process.env.W3_PLAYWRIGHT || cachedPlaywright || "playwright");
    fs.mkdirSync(out, { recursive: true });
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe",
    });
    const only = (process.env.P3A_ONLY || "").split(",").filter(Boolean);
    const results = [];
    try {
      for (const locale of ["en", "vi"]) {
        for (const width of [1440, 390]) {
          for (const theme of ["light", "dark"]) {
            const context = await browser.newContext({
              viewport: { width, height: width === 390 ? 844 : 1000 },
              colorScheme: theme,
            });
            await context.addInitScript(({ user, theme, locale }) => {
              localStorage.setItem("flutter.user_id", JSON.stringify(user));
              localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
              localStorage.setItem("signvoice.member", JSON.stringify(user));
              localStorage.setItem(`signvoice.first-run.v1:${user}`, "completed");
              localStorage.setItem("signvoice-theme", theme);
              localStorage.setItem("signvoice-locale", locale);
              document.cookie = `signvoice-locale=${locale}; Path=/; SameSite=Lax`;
            }, { user, theme, locale });

            await context.route("**/sign-media/*.jpg", (route) =>
              route.fulfill({ contentType: "image/jpeg", body: fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg")) }),
            );
            await context.route("**/sign-media/*.mp4", (route) =>
              route.fulfill({ contentType: "video/mp4", body: fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4")) }),
            );
            await context.route("**/api/v1/**", (route) => {
              const url = new URL(route.request().url());
              const payload = fixture(url.pathname, url);
              if (url.pathname.endsWith("/users/settings")) {
                return route.fulfill({ json: { success: true, data: { language: locale } } });
              }
              return route.fulfill({ json: payload });
            });

            const page = await context.newPage();
            page.setDefaultTimeout(15000);
            const errors = [];
            page.on("pageerror", (error) => errors.push(error.message));
            const prefix = locale === "en" ? "/en" : "";

            const scenes = [
              ["browse", "/app/tu-dien/kham-pha", '[data-testid="library-grid"]'],
              ["detail", `/app/tu-dien/${entries[0]._id}`, '[data-testid="library-detail"]'],
              ["favorites", "/app/tu-dien/yeu-thich", '[data-testid="favorite-library"] .lib-card'],
              ["collections", "/app/tu-dien/bo-suu-tap", '[data-testid="collection-list"] .collection-card'],
              ["collection-detail", `/app/tu-dien/bo-suu-tap/${collectionId}`, ".collection-detail .collection-entry"],
              ["collection-share", `/app/tu-dien/bo-suu-tap/${collectionId}`, ".collection-share"],
              ["public-discover", "/app/tu-dien/bo-suu-tap/kham-pha", '[data-testid="collection-discover-grid"]'],
              ["public-shared", `/bo-suu-tap/chia-se/${shareCode}`, '[data-testid="shared-public-words"]'],
            ];

            for (const [name, urlPath, selector] of scenes) {
              if (only.length && !only.includes(name)) continue;
              await page.goto(site + prefix + urlPath, { waitUntil: "domcontentloaded" });
              if (name === "collection-share") {
                await page.locator(".collection-detail .collection-entry").first().waitFor();
                await page.locator(".collection-menu").first().click();
                const shareItem = locale === "en" ? "Share collection" : "Chia sẻ bộ";
                await page.getByRole("menuitem", { name: shareItem }).click();
              }
              await page.locator(selector).first().waitFor();
              if (name === "public-shared") {
                await page.locator(".shared-word > summary").first().click();
                await page.locator(".shared-word[open]").first().waitFor();
              }
              await page.evaluate((nextTheme) => {
                document.documentElement.dataset.theme = nextTheme;
                document.documentElement.style.colorScheme = nextTheme;
              }, theme);
              await page.evaluate(() => document.fonts.ready);
              assert.equal(await page.locator("html").getAttribute("lang"), locale, `${name}: html lang`);
              const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
              assert.equal(overflow, false, `${name} (${locale}, ${width}, ${theme}): horizontal overflow`);

              if (locale === "en" && ["browse", "detail", "favorites", "collection-detail", "public-shared"].includes(name)) {
                assert.ok(await page.locator('[data-testid="vsl-disclaimer"]').first().isVisible(), `${name}: VslDisclaimer visible in EN`);
              }

              const file = `P3A-${locale.toUpperCase()}-${width}-${theme}-${name}.png`;
              await page.screenshot({ path: path.join(out, file), animations: "disabled", timeout: 60000 });
              results.push({ file, scene: name, locale, width, theme });
              console.log(file);
            }
            assert.deepEqual(errors, [], `browser errors (${locale}, ${width}, ${theme})`);
            await context.close();
          }
        }
      }
      console.log(`Captured ${results.length} screenshots into ${out}`);
    } finally {
      await browser.close();
    }
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
