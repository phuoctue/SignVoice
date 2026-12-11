// E2E verification for the redesigned topic word list page (/app/tu-dien/chu-de/[id]).
// Uses intercepted API fixtures only; never writes to any real database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const home = os.homedir();
const npxDir = path.join(home, "AppData/Local/npm-cache/_npx");
function findNpxModule(subpath) {
  if (!fs.existsSync(npxDir)) return undefined;
  for (const entry of fs.readdirSync(npxDir)) {
    const candidate = path.join(npxDir, entry, "node_modules", subpath);
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

const playwrightPath = process.env.W3_PLAYWRIGHT || findNpxModule("playwright") || "playwright";
const axePath = process.env.W3_AXE || findNpxModule("axe-core/axe.min.js");
const chromePath =
  process.env.W3_CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));
const { chromium } = require(playwrightPath);

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3199";
const screenshotDir = process.env.LEARN_M_SCREENSHOTS || process.env.LEARN_A_SCREENSHOTS || "";
const shotPrefix = process.env.LEARN_M_SCREENSHOTS ? "LEARN-M" : "LEARN-A";
const topicPageSize = 20;
const topicId = "1123456789abcdef01234567";
const userId = "2123456789abcdef01234567";
const sha = "a".repeat(64);

const fixtureWords = [
  {
    _id: "000000000000000000000001",
    word: "Xin chào",
    definition: "Lời chào thân thiện khi gặp mặt.",
    usageExample: "Xin chào, rất vui được gặp bạn.",
    notes:
      "Đưa bàn tay phải lên ngang mặt, vẫy nhẹ.\nNguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz). Archive không kèm văn bản giấy phép riêng. SHA256 gốc: " +
      sha +
      ".",
    stage: "REMEMBERED",
  },
  {
    _id: "000000000000000000000002",
    word: "Cảm ơn",
    definition: "Mẫu ký hiệu tham khảo cho “Cảm ơn”, theo nhãn trong dataset nguồn.",
    usageExample: "",
    notes:
      "Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0. Văn bản giấy phép: http://localhost:3000/sign-media/license/apache-2.0. SHA256 gốc: " +
      sha +
      ".",
    stage: "REMEMBERED",
  },
  {
    _id: "000000000000000000000003",
    word: "Xin lỗi",
    definition: "Biểu đạt sự áy náy hoặc mong được thông cảm.",
    usageExample: "",
    notes: "Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz).",
    stage: "REVIEW",
  },
  {
    _id: "000000000000000000000004",
    word: "Bạn tên gì?",
    definition: "Mẫu ký hiệu tham khảo cho “Bạn tên gì?”, theo nhãn trong dataset nguồn.",
    usageExample: "",
    notes: "Nguồn: KhangCN/Video_VSL (https://huggingface.co/datasets/KhangCN/Video_VSL); giấy phép apache-2.0.",
    stage: "LEARNING",
  },
  {
    _id: "000000000000000000000005",
    word: "Bạn khỏe không?",
    definition: "Câu hỏi thăm sức khỏe thường dùng khi bắt đầu trò chuyện.",
    usageExample: "",
    notes: "Nguồn: QIPEDC.",
    stage: "LEARNING",
  },
  {
    _id: "000000000000000000000006",
    word: "Hẹn gặp lại",
    definition: "Mẫu ký hiệu tham khảo cho “Hẹn gặp lại”, theo nhãn trong dataset nguồn.",
    usageExample: "",
    notes: "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video).",
    stage: "LEARNING",
  },
  {
    _id: "000000000000000000000007",
    word: "Tạm biệt",
    definition: "Lời chào khi kết thúc cuộc gặp gỡ.",
    usageExample: "",
    notes: "Nguồn: QIPEDC.",
    stage: "LEARNING",
  },
  {
    _id: "000000000000000000000008",
    word: "Chúc ngủ ngon",
    definition: "Mẫu ký hiệu tham khảo cho “Chúc ngủ ngon”, theo nhãn trong dataset nguồn.",
    usageExample: "",
    notes: "Nguồn: QIPEDC.",
    stage: "LEARNING",
  },
  {
    _id: "000000000000000000000009",
    word: "Rất vui được gặp bạn",
    definition: "Thể hiện niềm vui khi làm quen lần đầu.",
    usageExample: "",
    notes: "Nguồn: QIPEDC.",
    stage: "LEARNING",
  },
  {
    _id: "00000000000000000000000a",
    word: "Không có gì",
    definition: "Câu đáp lịch sự sau lời cảm ơn.",
    usageExample: "",
    notes: "Nguồn: QIPEDC.",
    stage: "LEARNING",
  },
].map((item, idx) => {
  const hash = (idx + 1).toString(16).padStart(64, "0");
  return {
    ...item,
    thumbnailUrl: `/sign-media/${hash}-3.jpg`,
    imageUrls: [`/sign-media/${hash}-1.jpg`, `/sign-media/${hash}-3.jpg`],
    videoUrl: `/sign-media/${hash}.mp4`,
  };
});

async function runAxe(page, label) {
  if (!axePath || !fs.existsSync(axePath)) {
    throw new Error(`axe-core not found at ${axePath}`);
  }
  await page.evaluate(fs.readFileSync(axePath, "utf8"));
  const results = await page.evaluate(async () => {
    return window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
    });
  });
  if (results.violations.length > 0) {
    const summary = results.violations
      .map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`)
      .join("\n");
    throw new Error(`Axe violations on [${label}]:\n${summary}`);
  }
}

async function setTheme(page, theme) {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate((mode) => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
  }, theme);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

async function shot(page, name, fullPage = false) {
  if (!screenshotDir) return;
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, `${name}.png`), fullPage });
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(({ user }) => {
      localStorage.setItem("flutter.user_id", JSON.stringify(user));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      localStorage.setItem("signvoice.member", JSON.stringify(user));
    }, { user: userId });

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const pageErrors = [];
    const consoleErrors = [];
    let enrolled = false;
    let failTopic = false;
    let emptyStage = null;
    let progressPatches = 0;

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      if (failTopic && /503 \(Service Unavailable\)/.test(msg.text())) return;
      consoleErrors.push(msg.text());
    });

    const jpgFixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));
    const mp4Fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));
    await page.route("**/sign-media/*.jpg", (route) => route.fulfill({ contentType: "image/jpeg", body: jpgFixture }));
    await page.route("**/sign-media/*.mp4", (route) => route.fulfill({ contentType: "video/mp4", body: mp4Fixture }));

    await page.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname;
      if (endpoint.endsWith("/users/me/deletion-request")) return route.fulfill({ json: { success: true, data: { status: "NONE" } } });
      if (endpoint.endsWith("/auth/refresh")) {
        return route.fulfill({ json: { success: true, data: { accessToken: "fixture-only" } } });
      }
      if (endpoint.endsWith("/auth/me")) {
        return route.fulfill({
          json: { success: true, data: { id: userId, displayName: "Người học", isGuest: false, role: "USER" } },
        });
      }
      if (endpoint.endsWith("/notifications")) {
        return route.fulfill({ json: { success: true, data: { items: [], unread: 0 } } });
      }
      if (endpoint.endsWith("/user/settings")) {
        return route.fulfill({ json: { success: true, data: {} } });
      }
      if (endpoint.endsWith(`/topics/${topicId}/start`)) {
        enrolled = true;
        return route.fulfill({ json: { success: true, data: { enrolled: true } } });
      }
      if (/\/words\/\w+\/progress$/.test(endpoint)) {
        progressPatches++;
        return route.fulfill({ json: { success: true, data: {} } });
      }
      if (endpoint.endsWith(`/topics/${topicId}`)) {
        if (failTopic) return route.fulfill({ status: 503, json: { success: false } });
        const stage = url.searchParams.get("stage") || "ALL";
        const currentPage = Number(url.searchParams.get("page") || 1);
        const filtered =
          emptyStage && stage === emptyStage
            ? []
            : stage === "ALL"
              ? fixtureWords
              : fixtureWords.filter((w) => w.stage === stage);
        const summary = {
          total: fixtureWords.length,
          learning: fixtureWords.filter((w) => w.stage === "LEARNING").length,
          remembered: fixtureWords.filter((w) => w.stage === "REMEMBERED").length,
          review: fixtureWords.filter((w) => w.stage === "REVIEW").length,
        };
        return route.fulfill({
          json: {
            success: true,
            data: {
              topic: { _id: topicId, name: "Giao tiếp & Chào hỏi", learnerCount: 18 },
              enrolled,
              summary,
              items: filtered.slice((currentPage - 1) * topicPageSize, currentPage * topicPageSize).map((word) => ({
                ...word, studyPage: Math.floor(fixtureWords.indexOf(word) / topicPageSize) + 1,
              })),
              pagination: { page: currentPage, pages: Math.max(1, Math.ceil(filtered.length / topicPageSize)), pageSize: topicPageSize, total: filtered.length },
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: {} } });
    });

    // 1. Unenrolled state: compact intro + max 4 preview rows, no long grid / filters / AI footnote
    await page.goto(`${site}/app/tu-dien/chu-de/${topicId}`);
    await page.getByTestId("learn-topic-unenrolled").waitFor();
    assert.equal(await page.getByRole("button", { name: "Bắt đầu học", exact: true }).count(), 1);
    assert.equal(await page.getByTestId("learn-word-row").count(), 4, "unenrolled shows compact 4-word preview");
    assert.equal(await page.getByTestId("learn-segmented").count(), 0, "no filter bar before enrolling");
    assert.equal(await page.getByText(/Mẫu ký hiệu tham khảo cho/).count(), 0, "boilerplate definitions hidden");
    assert.equal(await page.getByText(/gợi ý ôn từ AI/i).count(), 0, "AI footnote removed");
    await runAxe(page, "unenrolled-1440-light");
    if (!process.env.LEARN_M_SCREENSHOTS) await shot(page, `${shotPrefix}-07-unenrolled-1440-light`);

    // Clicking a preview row opens quick-preview modal using splitSource (short source, no URL/SHA256)
    await page.getByRole("button", { name: /^(?!Tùy chọn cho ).*Cảm ơn/ }).click();
    const modal = page.getByRole("dialog", { name: "Cảm ơn" });
    await modal.waitFor();
    assert.equal(await modal.getByText("Nguồn: KhangCN/Video_VSL", { exact: true }).count(), 1);
    assert.equal(await modal.getByText(/huggingface|localhost|SHA256|giấy phép/i).count(), 0);
    assert.equal(await modal.getByText(/Mẫu ký hiệu tham khảo cho/).count(), 0, "modal hides boilerplate definition");
    await runAxe(page, "preview-modal-khang");
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });

    // Also inspect modal on entry with real definition + guidance + QIPEDC source
    await page.getByRole("button", { name: /^(?!Tùy chọn cho ).*Xin chào.*Lời chào thân thiện khi gặp mặt\./ }).click();
    const helloModal = page.getByRole("dialog", { name: "Xin chào" });
    await helloModal.waitFor();
    assert.equal(await helloModal.getByText("Lời chào thân thiện khi gặp mặt.").count(), 1);
    assert.equal(await helloModal.getByText("Đưa bàn tay phải lên ngang mặt, vẫy nhẹ.").count(), 1);
    assert.equal(await helloModal.getByText("Nguồn: QIPEDC", { exact: true }).count(), 1);
    assert.equal(await helloModal.getByText(/Dataset\.tgz|SHA256|Archive/i).count(), 0);
    if (!process.env.LEARN_M_SCREENSHOTS) await shot(page, `${shotPrefix}-06-preview-modal-1440-light`);
    await page.keyboard.press("Escape");
    await helloModal.waitFor({ state: "hidden" });

    // 2. Enrolled state: sticky header, 1 CTA, segmented filter with counts, compact rows, 2 cols at 1440
    enrolled = true;
    await page.reload();
    await page.getByTestId("learn-topic-sticky").waitFor();
    await page.getByTestId("learn-word-list").waitFor();
    assert.equal(await page.getByTestId("learn-word-row").count(), 10);

    // Sticky header content & single primary CTA ("Ôn 1 từ đến hạn" when due words exist and WEB_REVIEW_QUIZ_READY=true)
    const sticky = page.getByTestId("learn-topic-sticky");
    assert.equal(await sticky.getByText("2/10").count(), 1);
    assert.equal(await sticky.getByText(/đã nhớ/).count(), 1);
    const stickyQuizLink = sticky.getByRole("link", { name: "Ôn 1 từ đến hạn" });
    assert.equal(await stickyQuizLink.count(), 1, "single primary CTA links to web review quiz when review words are due");
    assert.equal(await stickyQuizLink.getAttribute("href"), `/app/tu-dien/on-tap?topic=${topicId}`);

    // Segmented filters with counts + REVIEW renamed to "Cần ôn"
    const segmented = page.getByTestId("learn-segmented");
    for (const expected of ["Tất cả 10", "Đang học 7", "Đã nhớ 2", "Cần ôn 1"]) {
      const [label, num] = [expected.slice(0, expected.lastIndexOf(" ")), expected.slice(expected.lastIndexOf(" ") + 1)];
      const btn = segmented.getByRole("button", { name: new RegExp(`^${label}\\s*${num}$`) });
      assert.equal(await btn.count(), 1, `segmented filter ${expected} present`);
    }
    assert.equal(await page.getByText("Ôn tập", { exact: true }).count(), 0, "no legacy 'Ôn tập' stage label");
    assert.equal(await page.getByText(/Bạn nhớ từ này đến đâu/i).count(), 0, "self-rating removed");
    assert.equal(await page.getByText(/gợi ý ôn từ AI/i).count(), 0, "AI footnote removed");
    assert.equal(await page.getByText(/nhắc ôn lại sau 3 ngày/i).count(), 0, "3-day reminder removed");

    // Layout geometry at 1440px: 2 columns, 16:9 112px thumbnail, compact row height
    const desktopMetrics = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="learn-word-list"]');
      const row = document.querySelector('[data-testid="learn-word-row"]');
      const thumb = document.querySelector(".learn-word-thumb");
      const cols = getComputedStyle(list).gridTemplateColumns.split(" ").filter(Boolean).length;
      const rowRect = row.getBoundingClientRect();
      const thumbRect = thumb.getBoundingClientRect();
      return { cols, rowHeight: Math.round(rowRect.height), thumbWidth: Math.round(thumbRect.width), thumbHeight: Math.round(thumbRect.height) };
    });
    assert.equal(desktopMetrics.cols, 2, "2 columns at 1440px (>= 1280px)");
    assert.ok(desktopMetrics.rowHeight >= 68 && desktopMetrics.rowHeight <= 105, `compact row height (~76px), got ${desktopMetrics.rowHeight}`);
    assert.equal(desktopMetrics.thumbWidth, 112, "thumbnail width is 112px");
    assert.ok(Math.abs(desktopMetrics.thumbWidth / desktopMetrics.thumbHeight - 16 / 9) < 0.1, "thumbnail is 16:9");

    // Status badges visible in ALL, including "Cần ôn"
    assert.equal(await page.locator('.learn-word-status[data-stage="REVIEW"]').textContent(), "Cần ôn");

    // N-6: Row buttons keep visible label inside accessible name (no overriding aria-label)
    const rowAriaLabels = await page
      .locator(".learn-word-row-main")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    assert.ok(rowAriaLabels.every((v) => v === null), "word row buttons do not override visible text with aria-label");

    await runAxe(page, "enrolled-1440-light");
    await shot(page, `${shotPrefix}-topic-list-1440-light`);

    // Verify sticky header stays pinned on scroll
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.evaluate(() => window.scrollTo(0, 320));
    await page.waitForTimeout(100);
    const stickyTop = await sticky.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    assert.ok(stickyTop >= 60 && stickyTop <= 72, `sticky header pinned below 64px app header, got ${stickyTop}`);
    if (!process.env.LEARN_M_SCREENSHOTS) await shot(page, `${shotPrefix}-08-sticky-scrolled-1440-light`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));

    // Dark mode 1440px + axe
    await setTheme(page, "dark");
    await runAxe(page, "enrolled-1440-dark");
    await shot(page, `${shotPrefix}-topic-list-1440-dark`);
    await setTheme(page, "light");

    // 1024px must be 1 column (< 1280px)
    await page.setViewportSize({ width: 1024, height: 900 });
    const cols1024 = await page.evaluate(() =>
      getComputedStyle(document.querySelector('[data-testid="learn-word-list"]')).gridTemplateColumns.split(" ").filter(Boolean).length,
    );
    assert.equal(cols1024, 1, "1 column below 1280px");
    await page.setViewportSize({ width: 1440, height: 900 });

    // 3. Filter "Đang học": status badge hidden, CTA still preserved
    await segmented.getByRole("button", { name: /^Đang học\s*7$/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="learn-word-row"]').length === 7);
    assert.equal(await page.locator(".learn-word-status").count(), 0, "status badge hidden when filtered by stage");
    assert.equal(await sticky.getByRole("link", { name: "Ôn 1 từ đến hạn" }).count(), 1);

    // 4. Filter "Cần ôn": shows real web quiz CTA linking to /app/tu-dien/on-tap?topic=..., no Android placeholder, status badge hidden
    await segmented.getByRole("button", { name: /^Cần ôn\s*1$/ }).click();
    await page.getByTestId("learn-review-notice").waitFor();
    const reviewQuizLink = page.getByTestId("learn-review-notice").getByRole("link", { name: "Bắt đầu quiz ôn tập" });
    assert.equal(await reviewQuizLink.count(), 1, "real web review quiz CTA visible");
    assert.equal(await reviewQuizLink.getAttribute("href"), `/app/tu-dien/on-tap?topic=${topicId}`);
    assert.equal(await page.getByTestId("learn-review-notice").getByText(/Android/).count(), 0, "legacy Android-only notice removed");
    assert.equal(await page.locator(".learn-word-status").count(), 0);
    await runAxe(page, "review-filter-1440-light");
    if (!process.env.LEARN_M_SCREENSHOTS) await shot(page, `${shotPrefix}-05-review-notice-1440-light`);

    // 5. Empty filter state + recovery
    emptyStage = "REMEMBERED";
    await segmented.getByRole("button", { name: /^Đã nhớ\s*2$/ }).click();
    await page.getByTestId("learn-topic-empty").waitFor();
    await page.getByRole("button", { name: "Xem tất cả từ", exact: true }).click();
    emptyStage = null;
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="learn-word-row"]').length === 10);

    // 6. Keyboard access on "⋯" menu -> "Lịch sử từ này" link
    const menuBtn = page.getByRole("button", { name: "Tùy chọn cho Xin chào" });
    await menuBtn.focus();
    await page.keyboard.press("Enter");
    const historyLink = page.getByRole("menuitem", { name: "Lịch sử từ này" });
    await historyLink.waitFor();
    assert.equal(await historyLink.getAttribute("href"), "/app/tu-dien/lich-su-hoc-tap?entryId=000000000000000000000001");
    await page.keyboard.press("Escape");
    await historyLink.waitFor({ state: "hidden" });

    // 7. Clicking locked word opens preview (does not navigate or mutate progress)
    await page.getByRole("button", { name: /^(?!Tùy chọn cho ).*Bạn khỏe không\?.*Mở sau bài trước/ }).click();
    const lockedModal = page.getByRole("dialog", { name: "Bạn khỏe không?" });
    await lockedModal.waitFor();
    await page.keyboard.press("Escape");
    await lockedModal.waitFor({ state: "hidden" });
    assert.equal(progressPatches, 0, "zero progress PATCH requests from word list");

    // 8. Mobile 390px Light & Dark + no overflow + axe 0 violations
    await page.setViewportSize({ width: 390, height: 844 });
    await setTheme(page, "light");
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow at 390px light");
    await runAxe(page, "enrolled-390-light");
    await shot(page, `${shotPrefix}-topic-list-390-light`);

    await setTheme(page, "dark");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow at 390px dark");
    await runAxe(page, "enrolled-390-dark");
    await shot(page, `${shotPrefix}-topic-list-390-dark`);
    await setTheme(page, "light");

    // 9. prefers-reduced-motion disables row transition
    await page.emulateMedia({ reducedMotion: "reduce" });
    const rowTransition = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="learn-word-row"]')).transitionDuration);
    assert.equal(rowTransition, "0s", "prefers-reduced-motion disables row transitions");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // 10. Error state + retry recovery
    await page.setViewportSize({ width: 1440, height: 900 });
    failTopic = true;
    await page.reload();
    await page.getByRole("alert").filter({ hasText: "Chưa tải được chủ đề" }).waitFor();
    failTopic = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByTestId("learn-word-list").waitFor();

    // 11. Clicking unlocked word navigates to study player with topic & word params
    await page.getByRole("button", { name: /^(?!Tùy chọn cho ).*Bạn tên gì\?/ }).click();
    await page.waitForURL((u) => u.pathname === "/app/tu-dien/dang-hoc" && u.searchParams.get("topic") === topicId && u.searchParams.get("word") === "000000000000000000000004");

    const lateWord = { ...fixtureWords[0], _id: "000000000000000000000011", word: "Từ cần ôn trang hai", stage: "REVIEW" };
    fixtureWords.push(...Array.from({ length: 10 }, (_, index) => ({
      ...fixtureWords[0], _id: (index + 32).toString(16).padStart(24, "0"),
      word: `Từ đã nhớ ${index + 1}`, stage: "REMEMBERED",
    })), lateWord);
    await page.goto(`${site}/app/tu-dien/chu-de/${topicId}`);
    await segmented.getByRole("button", { name: /^Cần ôn\s*2$/ }).click();
    await page.getByRole("button", { name: /^(?!Tùy chọn cho ).*Từ cần ôn trang hai/ }).click();
    await page.waitForURL((u) => u.searchParams.get("word") === lateWord._id && u.searchParams.get("page") === "2");
    await page.getByRole("heading", { name: "Bài 21 – Từ cần ôn trang hai", exact: true }).waitFor();

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `unexpected console errors: ${consoleErrors.join("; ")}`);
    console.log("PASS: topic-word-list redesign (unenrolled, sticky header, segmented filters, compact 1/2-col rows, splitSource modal, review notice, keyboard/a11y, axe 0 violations, light/dark 1440/390, reduced-motion, error recovery).");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
