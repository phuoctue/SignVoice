// E2E verification for the phase-2 Topic Study & Practice flow.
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

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3198";
const screenshotDir = process.env.LEARN_M_SCREENSHOTS || process.env.LEARN_L_SCREENSHOTS || "";
const screenshotPrefix = process.env.LEARN_M_SCREENSHOTS ? "LEARN-M" : "LEARN-L";
const topic = "1123456789abcdef01234567";
const user = "2123456789abcdef01234567";

const names = [
  "Xin chào",
  "Cảm ơn",
  "Xin lỗi",
  "Bạn tên gì?",
  "Bạn khỏe không?",
  "Bạn ở đâu?",
  "Bạn làm nghề gì?",
  "Bạn bao nhiêu tuổi?",
  "Bạn thích gì?",
  "Bạn đang làm gì?",
  "Hẹn gặp lại",
  "Tạm biệt",
];

const words = names.map((word, index) => {
  const hash = (index + 1).toString(16).padStart(64, "0");
  const isQipedc = index !== 1; // index 1 ("Cảm ơn") is non-QIPEDC to verify selective masking
  return {
    _id: (index + 1).toString(16).padStart(24, "0"),
    word,
    definition:
      index === 1
        ? `Mẫu ký hiệu tham khảo cho “${word}”, theo nhãn trong dataset nguồn.`
        : `Nghĩa thật của từ ${word}.`,
    usageExample: index === 0 ? "Xin chào, rất vui được gặp bạn!" : "",
    notes: isQipedc
      ? `Giơ tay phải ngang vai.\nNguồn: QIPEDC. SHA256 gốc: ${hash}.`
      : "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video).",
    thumbnailUrl: `/sign-media/${hash}-3.jpg`,
    imageUrls: [1, 2, 3, 4, 5].map((step) => `/sign-media/${hash}-${step}.jpg`),
    videoUrl: `/sign-media/${hash}.mp4`,
    stage: "LEARNING",
  };
});

async function runAxe(page, label) {
  if (!axePath || !fs.existsSync(axePath)) return;
  await page.evaluate(fs.readFileSync(axePath, "utf8"));
  const results = await page.evaluate(async () =>
    window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
    }),
  );
  if (results.violations.length > 0) {
    const summary = results.violations
      .map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`)
      .join("\n");
    throw new Error(`Axe violations on [${label}]:\n${summary}`);
  }
}

async function shot(page, name) {
  if (!screenshotDir) return;
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, `${name}.png`) });
}

async function setTheme(page, theme) {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate((mode) => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.style.colorScheme = mode;
  }, theme);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(({ user }) => {
      localStorage.setItem("flutter.user_id", JSON.stringify(user));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      localStorage.setItem("signvoice.member", JSON.stringify(user));
    }, { user });

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    let enrolled = false;
    let starts = 0;
    let progressPatches = 0;
    let failPracticeSave = false;
    let dropAfterSave = false;
    let simulateThreePages = false;
    const topicRequests = [];
    const practicePosts = [];
    const savedPracticeIds = new Set();

    page.on("pageerror", (error) => errors.push(error.message));

    const jpgFixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));
    const mp4Fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));
    await context.route("**/sign-media/*.jpg", (route) => route.fulfill({ contentType: "image/jpeg", body: jpgFixture }));
    await context.route("**/sign-media/*.mp4", (route) => route.fulfill({ contentType: "video/mp4", body: mp4Fixture }));

    await context.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname;
      const method = route.request().method();
      let data = {};

      if (endpoint.endsWith("/auth/refresh")) {
        data = { accessToken: "fixture-only" };
      } else if (endpoint.endsWith("/auth/me")) {
        data = { id: user, displayName: "Người học", isGuest: false, role: "USER" };
      } else if (endpoint.endsWith("/notifications")) {
        data = { items: [], unread: 0 };
      } else if (endpoint.endsWith("/user/settings")) {
        data = {};
      } else if (endpoint.endsWith(`/topics/${topic}/start`) && method === "POST") {
        enrolled = true;
        starts += 1;
        data = { enrolled };
      } else if (endpoint.endsWith(`/topics/${topic}/practice-results`) && method === "POST") {
        const body = route.request().postDataJSON();
        practicePosts.push(body);
        if (failPracticeSave) {
          return route.fulfill({ status: 503, json: { success: false, message: "Network unavailable" } });
        }
        const replayed = Boolean(body.practiceId && savedPracticeIds.has(body.practiceId));
        if (body.practiceId) savedPracticeIds.add(body.practiceId);
        const byEntry = new Map();
        for (const row of body.results) {
          const prev = byEntry.get(row.entryId) ?? { passed: true };
          prev.passed = prev.passed && Boolean(row.correct) && row.attempts === 1;
          byEntry.set(row.entryId, prev);
        }
        const updated = [];
        for (const [entryId, outcome] of byEntry) {
          const item = words.find((w) => w._id === entryId);
          if (!item) continue;
          let promoted = false;
          if (!replayed && item.stage === "LEARNING" && outcome.passed) {
            item.stage = "REMEMBERED";
            promoted = true;
          }
          updated.push({
            entryId,
            stage: item.stage,
            nextReviewAt: item.stage === "REMEMBERED" ? "2026-12-01T00:00:00.000Z" : null,
            promoted,
          });
        }
        if (dropAfterSave) {
          dropAfterSave = false;
          return route.fulfill({ status: 503, json: { success: false, message: "Response dropped after commit" } });
        }
        data = { replayed, updated };
      } else if (endpoint.endsWith(`/topics/${topic}`)) {
        topicRequests.push({
          page: Number(url.searchParams.get("page") || 1),
          inlineThumbs: url.searchParams.get("inlineThumbs"),
        });
        const current = Number(url.searchParams.get("page") || 1);
        const learningIndex = words.findIndex((w) => w.stage === "LEARNING");
        const resumePage = simulateThreePages ? 3 : learningIndex >= 0 ? Math.floor(learningIndex / 10) + 1 : null;
        const remembered = words.filter((w) => w.stage === "REMEMBERED").length;
        const review = words.filter((w) => w.stage === "REVIEW").length;
        const items = simulateThreePages && current === 3 ? words.slice(10, 12) : words.slice((current - 1) * 10, current * 10);
        data = {
          topic: { _id: topic, name: "Giao tiếp & Câu hỏi", learnerCount: 4 },
          enrolled,
          summary: { total: words.length, learning: words.length - remembered - review, remembered, review },
          items,
          pagination: { page: current, pages: simulateThreePages ? 3 : 2, total: words.length },
          resumePage,
        };
      } else if (/\/words\/\w+\/progress$/.test(endpoint)) {
        progressPatches += 1;
        return route.fulfill({ status: 400, json: { success: false } });
      }

      await route.fulfill({ json: { success: true, data } });
    });

    // 1. Enter from topic page -> enrolls and opens lesson 01 with inlineThumbs=0
    await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topic}`);
    await page.getByRole("heading", { name: "Bài 01 – Xin chào", exact: true }).waitFor();
    assert.equal(starts, 1, "auto-enrolls unenrolled topic once");
    assert.ok(topicRequests.every((req) => req.inlineThumbs === "0"), "requests inlineThumbs=0");

    // 2. Verify real lesson content: NO boilerplate template, real meaning/example/source/5 frames + lightbox, NO mask in lesson view
    assert.equal(await page.getByRole("heading", { name: "Mục tiêu", exact: true }).count(), 0);
    assert.equal(await page.getByRole("heading", { name: "Ứng dụng trong xã hội", exact: true }).count(), 0);
    assert.equal(await page.getByRole("heading", { name: "Các bước thực hiện", exact: true }).count(), 0);
    assert.equal(await page.getByText("Nghĩa thật của từ Xin chào.").count(), 1);
    assert.equal(await page.getByText("Xin chào, rất vui được gặp bạn!").count(), 1);
    assert.equal(await page.getByText("Giơ tay phải ngang vai.").count(), 1);
    assert.equal(await page.getByText("Nguồn: QIPEDC", { exact: true }).count(), 1);
    assert.equal(await page.getByText(/SHA256/).count(), 0);
    assert.equal(await page.getByTestId("sign-video-answer-mask").count(), 0, "lesson view never masks answer");

    // 5 frames labeled Bước 1/5..5/5, selectable + ImageLightbox opens
    const frameStrip = page.locator(".study-images");
    for (let step = 1; step <= 5; step++) {
      assert.equal(await frameStrip.getByRole("button", { name: new RegExp(`Bước ${step}/5`) }).count(), 1);
    }
    await frameStrip.getByRole("button", { name: /Bước 3\/5/ }).click();
    await page.getByRole("button", { name: /Phóng to \(Bước 3\/5\)/ }).click();
    await page.getByTestId("image-lightbox").waitFor();
    assert.equal(await page.getByTestId("lightbox-counter").textContent(), "3/5");
    await page.keyboard.press("Escape");
    await page.getByTestId("image-lightbox").waitFor({ state: "hidden" });

    // Axe check on lesson view (light + dark)
    await runAxe(page, "lesson-1440-light");
    if (process.env.LEARN_M_SCREENSHOTS) await shot(page, `${screenshotPrefix}-study-1440-light`);
    await setTheme(page, "dark");
    await runAxe(page, "lesson-1440-dark");
    if (process.env.LEARN_M_SCREENSHOTS) await shot(page, `${screenshotPrefix}-study-1440-dark`);
    await setTheme(page, "light");

    // 3. "Bài tiếp theo" ONLY marks locally seen, ZERO PATCH requests, hides boilerplate definition on word 2
    assert.equal(await page.getByRole("button", { name: /02 Cảm ơn/ }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Luyện tập", exact: true }).isDisabled(), true);
    const secondTab = await context.newPage();
    await secondTab.goto(`${site}/app/tu-dien/dang-hoc?topic=${topic}`);
    const unlockedInOtherTab = secondTab.getByRole("button", { name: /02 Cảm ơn/ });
    await unlockedInOtherTab.waitFor();
    assert.equal(await unlockedInOtherTab.isDisabled(), true);
    await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
    await secondTab.waitForFunction(() => Array.from(document.querySelectorAll(".study-lesson")).some((button) => button.textContent.includes("Cảm ơn") && !button.disabled));
    await secondTab.close();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    assert.equal(progressPatches, 0, "Bài tiếp theo never sends PATCH REMEMBERED");
    assert.equal(await page.getByRole("heading", { name: "Nghĩa", exact: true }).count(), 0, "boilerplate definition section hidden");
    assert.equal(await page.getByText(/Mẫu ký hiệu tham khảo/).count(), 0);

    // Reload preserves seen progress via localStorage and focuses first unseen word (Bài 02)
    await page.reload();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: /01 Xin chào/ }).isDisabled(), false);
    assert.equal(await page.getByRole("button", { name: /03 Xin lỗi/ }).isDisabled(), true);

    // Step through remaining lessons on page 1; verify last lesson button says "Sang luyện tập"
    for (let idx = 1; idx < 9; idx++) {
      await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
      await page.getByRole("heading", { name: `Bài ${String(idx + 2).padStart(2, "0")} – ${names[idx + 1]}`, exact: true }).waitFor();
    }
    assert.equal(progressPatches, 0, "still zero PATCH requests across full page");
    const toPracticeBtn = page.getByRole("button", { name: "Sang luyện tập", exact: true });
    assert.equal(await toPracticeBtn.count(), 1, "last lesson button says Sang luyện tập");
    await toPracticeBtn.click();

    // 4. Practice mode: 10 questions covering page 1, both directions, QIPEDC answer mask present, drag & keyboard work
    await page.getByTestId("practice-question").waitFor();
    const seenDirections = new Set();
    let testedDrag = false;
    let testedRetry = false;
    let testedRequeue = false;
    let testedResizeAndReload = false;
    let answeredCount = 0;
    let checkedAxeWordToVideo = false;
    let checkedAxeVideoToMeaning = false;
    let sawMaskOnQipedc = false;

    const byWord = new Map(words.map((w) => [w.word, w]));
    const byVideo = new Map(words.map((w) => [w.videoUrl, w]));

    failPracticeSave = true;

    for (let guard = 0; guard < 25; guard++) {
      if (await page.getByTestId("practice-results").isVisible()) break;
      const qPanel = page.getByTestId("practice-question");
      const direction = await qPanel.getAttribute("data-direction");
      seenDirections.add(direction);

      // N-4: After answering >= 2 questions, resize 1366 -> 800 -> 1366 AND reload mid-practice
      if (!testedResizeAndReload && answeredCount >= 2) {
        const counterBefore = await qPanel.locator(".study-practice-heading > span").textContent();
        const headingBefore = await qPanel.locator("h1").textContent();
        const reqsBefore = topicRequests.length;
        const draftBefore = await page.evaluate(
          ({ u, t }) => sessionStorage.getItem(`signvoice.study.practice.draft.v1:${u}:${t}:1`),
          { u: user, t: topic },
        );
        assert.ok(draftBefore, "practice draft persisted in sessionStorage");

        await page.setViewportSize({ width: 1366, height: 900 });
        await page.waitForTimeout(80);
        await page.setViewportSize({ width: 800, height: 900 });
        await page.waitForTimeout(120);
        await page.setViewportSize({ width: 1366, height: 900 });
        await page.waitForTimeout(120);
        await page.setViewportSize({ width: 1440, height: 1000 });

        assert.equal(await qPanel.isVisible(), true, "resize 1366->800->1366 keeps practice open");
        assert.equal(await qPanel.locator(".study-practice-heading > span").textContent(), counterBefore, "resize preserves question counter");
        assert.equal(await qPanel.locator("h1").textContent(), headingBefore, "resize preserves active question");
        assert.equal(topicRequests.length, reqsBefore, "resize across 900px does not remount TopicStudy or refetch");

        // Also reload mid-practice to verify sessionStorage recovery on true remount
        await page.reload();
        await page.getByTestId("practice-question").waitFor();
        assert.equal(
          await page.getByTestId("practice-question").locator(".study-practice-heading > span").textContent(),
          counterBefore,
          "reload mid-practice restores exact question counter from sessionStorage",
        );
        assert.equal(
          await page.getByTestId("practice-question").locator("h1").textContent(),
          headingBefore,
          "reload mid-practice restores exact active question from sessionStorage",
        );
        if (process.env.LEARN_M_SCREENSHOTS) {
          await shot(page, `${screenshotPrefix}-practice-1440-light`);
          await setTheme(page, "dark");
          await shot(page, `${screenshotPrefix}-practice-1440-dark`);
          await setTheme(page, "light");
        }
        testedResizeAndReload = true;
      }

      // Verify QIPEDC mask attributes whenever present
      const maskCount = await page.getByTestId("sign-video-answer-mask").count();
      if (maskCount > 0) {
        sawMaskOnQipedc = true;
        const maskInfo = await page.getByTestId("sign-video-answer-mask").first().evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            bg: style.backgroundColor,
            pointerEvents: style.pointerEvents,
            ariaHidden: el.getAttribute("aria-hidden"),
            w: el.getBoundingClientRect().width,
            h: el.getBoundingClientRect().height,
          };
        });
        assert.equal(maskInfo.bg, "rgb(31, 111, 139)");
        assert.equal(maskInfo.pointerEvents, "none");
        assert.equal(maskInfo.ariaHidden, "true");
        assert.ok(maskInfo.w > 20 && maskInfo.h > 8, "mask has non-zero geometry");
      }

      if (direction === "WORD_TO_VIDEO") {
        if (!checkedAxeWordToVideo) {
          await runAxe(page, "practice-word-to-video-1440-light");
          checkedAxeWordToVideo = true;
        }
        const targetWordName = ((await qPanel.locator("h1").textContent()) || "").trim();
        const targetWord = byWord.get(targetWordName);
        assert.ok(targetWord, `known target word ${targetWordName}`);
        const choiceSrcs = await page.locator(".study-choice video").evaluateAll((els) => els.map((el) => el.getAttribute("src")));
        assert.equal(choiceSrcs.length, 4);
        const correctIdx = choiceSrcs.indexOf(targetWord.videoUrl);
        assert.ok(correctIdx >= 0, "correct video present among 4 choices");
        const wrongIdx = (correctIdx + 1) % 4;

        if (!testedRetry) {
          // Test wrong answer -> Thử lại -> focus returns to heading
          await page.getByRole("button", { name: `Chọn Video ${String.fromCharCode(65 + wrongIdx)}`, exact: true }).click();
          await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "Chưa đúng" }).waitFor();
          await page.getByRole("button", { name: "Thử lại", exact: true }).click();
          const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
          assert.equal(focusedTag, "H1", "focus returns to heading after Thử lại");
          testedRetry = true;
        }

        if (!testedDrag) {
          // Test drag & drop from handle to drop zone
          const letter = String.fromCharCode(65 + correctIdx);
          const handle = page.getByTestId(`drag-choice-${letter}`);
          const transfer = await page.evaluateHandle(() => new DataTransfer());
          await handle.dispatchEvent("dragstart", { dataTransfer: transfer });
          await page.locator(".study-drop").dispatchEvent("dragover", { dataTransfer: transfer });
          await page.locator(".study-drop").dispatchEvent("drop", { dataTransfer: transfer });
          assert.equal(await page.locator(".study-drop video").getAttribute("src"), targetWord.videoUrl);
          testedDrag = true;
        } else {
          await page.getByRole("button", { name: `Chọn Video ${String.fromCharCode(65 + correctIdx)}`, exact: true }).click();
        }
      } else {
        assert.equal(direction, "VIDEO_TO_MEANING");
        if (!checkedAxeVideoToMeaning) {
          await runAxe(page, "practice-video-to-meaning-1440-light");
          checkedAxeVideoToMeaning = true;
        }
        const promptSrc = await qPanel.locator("video").getAttribute("src");
        const targetWord = byVideo.get(promptSrc);
        assert.ok(targetWord, `known video ${promptSrc}`);
        const textBtns = page.locator(".study-text-choice");
        assert.equal(await textBtns.count(), 4);

        if (!testedRequeue) {
          // Pick wrong choice -> Xếp cuối lượt -> re-queues question to end of pass
          const wrongBtn = textBtns.filter({ hasNotText: targetWord.word }).first();
          await wrongBtn.click();
          await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
          await page.getByRole("status").filter({ hasText: "Chưa đúng" }).waitFor();
          await page.getByRole("button", { name: "Xếp cuối lượt", exact: true }).click();
          const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
          assert.equal(focusedTag, "H1", "focus returns to heading after Xếp cuối lượt");
          testedRequeue = true;
          continue;
        }

        await textBtns.filter({ hasText: targetWord.word }).first().click();
      }

      await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Chính xác" }).waitFor();
      const finishBtn = page.getByRole("button", { name: "Xem kết quả", exact: true });
      if (await finishBtn.isVisible()) {
        await finishBtn.click();
        break;
      }
      await page.getByRole("button", { name: "Câu tiếp theo", exact: true }).click();
      answeredCount += 1;
      const focusedTag = await page.evaluate(() => document.activeElement?.tagName);
      assert.equal(focusedTag, "H1", "focus returns to heading after Câu tiếp theo");
    }

    assert.deepEqual(seenDirections, new Set(["WORD_TO_VIDEO", "VIDEO_TO_MEANING"]), "both directions exercised");
    assert.equal(sawMaskOnQipedc, true, "QIPEDC mask applied in practice");
    assert.equal(testedDrag, true, "drag-and-drop tested");
    assert.equal(testedRetry, true, "retry tested");
    assert.equal(testedRequeue, true, "retryIncorrectQuestions requeue tested");
    assert.equal(testedResizeAndReload, true, "N-4 resize 1366->800->1366 and mid-practice reload tested");

    const draftAfterFinish = await page.evaluate(
      ({ u, t }) => sessionStorage.getItem(`signvoice.study.practice.draft.v1:${u}:${t}:1`),
      { u: user, t: topic },
    );
    assert.equal(draftAfterFinish, null, "practice draft cleared from sessionStorage on finish");

    // 5. Results screen: focus on H1, network failure preserves results, "Thử lưu lại" sends same practiceId (including idempotent replay)
    const resultsPanel = page.getByTestId("practice-results");
    await resultsPanel.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1", "results heading focused");
    await page.getByRole("alert").filter({ hasText: "Chưa lưu được kết quả luyện tập" }).waitFor();
    assert.equal(await resultsPanel.getByText(/8\/10/).count(), 1, "local score preserved during network failure");
    assert.equal(await resultsPanel.getByText(/Đạt ngưỡng ghi nhớ \(8 từ\)/).count(), 1, "local passed list preserved during network failure");
    assert.equal(await page.locator(".study-sidebar").getByText("0 / 12 ký hiệu đã nhớ").count(), 1, "progress unchanged before save succeeds");
    assert.equal(await resultsPanel.getByRole("heading", { name: "Chưa đạt – luyện thêm (2 từ)" }).count(), 1);
    assert.equal(practicePosts.length, 1);
    assert.equal(practicePosts[0].results.filter((row) => row.correct && row.attempts > 1).length, 2);
    const firstPracticeId = practicePosts[0].practiceId;
    assert.match(firstPracticeId, /^[A-Za-z0-9_-]{8,64}$/);

    await page.reload();
    await page.locator(".study-sidebar").getByRole("button", { name: "Luyện tập", exact: true }).click();
    await resultsPanel.getByText(/8\/10/).waitFor();
    assert.equal(practicePosts.length, 1, "reload recovers the pending pass without silently resubmitting");

    // Simulate response drop after server commit, then idempotent replay on second retry
    failPracticeSave = false;
    dropAfterSave = true;
    await page.getByRole("button", { name: "Thử lưu lại", exact: true }).click();
    await page.getByRole("alert").filter({ hasText: "Chưa lưu được kết quả luyện tập" }).waitFor();
    assert.equal(await resultsPanel.getByText(/8\/10/).count(), 1, "score still preserved after dropped response");
    assert.equal(practicePosts.length, 2);
    assert.equal(practicePosts[1].practiceId, firstPracticeId, "first retry reuses exact same practiceId");

    await page.getByRole("button", { name: "Thử lưu lại", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "đã được ghi nhận trước đó" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Thử lưu lại", exact: true }).count(), 0, "retry button clears after idempotent save succeeds");
    assert.equal(await page.locator(".study-sidebar").getByText("8 / 12 ký hiệu đã nhớ").count(), 1, "local progress updated accurately without double-counting on idempotent replay");
    assert.equal(practicePosts.length, 3);
    assert.equal(practicePosts[2].practiceId, firstPracticeId, "idempotent replay reuses exact same practiceId");
    await runAxe(page, "practice-results-1440-light");
    if (process.env.LEARN_L_SCREENSHOTS) {
      await resultsPanel.screenshot({ path: path.join(process.env.LEARN_L_SCREENSHOTS, "LEARN-L-practice-first-attempt.png") });
    }

    // 6. "Làm lại" generates a new seed & allows "Để sau" to skip to page 2 (and clears practice draft)
    await page.getByRole("button", { name: "Làm lại", exact: true }).click();
    await page.getByTestId("practice-question").waitFor();
    await page.getByRole("button", { name: "Để sau", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();
    const draftAfterSkip = await page.evaluate(
      ({ u, t }) => sessionStorage.getItem(`signvoice.study.practice.draft.v1:${u}:${t}:1`),
      { u: user, t: topic },
    );
    assert.equal(draftAfterSkip, null, "practice draft cleared when skipping practice");

    // N-3: Move to Bài 12 on page 2 while page 1 still has LEARNING words (backend resumePage=1), reload -> stays on page 2 Bài 12
    assert.ok(words.slice(0, 10).some((word) => word.stage === "LEARNING"), "correct on retry is still learning");
    await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 12 – Tạm biệt", exact: true }).waitFor();
    topicRequests.length = 0;
    await page.reload();
    await page.getByRole("heading", { name: "Bài 12 – Tạm biệt", exact: true }).waitFor();
    assert.ok(topicRequests.some((r) => r.page === 2), "reloaded directly onto saved page 2");

    // N-3: Corrupted saved position falls back to backend resumePage=3 without scanning page 2
    await page.evaluate(
      ({ u, t }) => {
        localStorage.setItem(`signvoice.study.position.v1:${u}:${t}`, "{corrupted-json");
      },
      { u: user, t: topic },
    );
    simulateThreePages = true;
    topicRequests.length = 0;
    await page.reload();
    await page.getByRole("heading", { name: "Bài 22 – Tạm biệt", exact: true }).waitFor();
    const requestedPages = [...new Set(topicRequests.map((r) => r.page))];
    assert.deepEqual(requestedPages, [1, 3], "corrupted position falls back to resumePage=3, skipping page 2");

    // N-3: Wrong-account position also falls back to backend resumePage=1
    await page.evaluate(
      ({ u, t }) => {
        localStorage.setItem(
          `signvoice.study.position.v1:${u}:${t}`,
          JSON.stringify({ accountId: "different-user", page: 2, wordId: "00000000000000000000000b" }),
        );
      },
      { u: user, t: topic },
    );
    simulateThreePages = false;
    topicRequests.length = 0;
    await page.reload();
    await page.getByRole("heading", { name: /^Bài (10|0[1-9]) – / }).waitFor();
    assert.deepEqual([...new Set(topicRequests.map((r) => r.page))], [1], "wrong-account position falls back to backend resumePage=1");

    // N-3: Locked saved position (word on page 2 whose prerequisite is not seen) falls back to backend resumePage=1
    await page.evaluate(
      ({ u, t, word11Id, word12Id }) => {
        const seenKey = `signvoice.study.seen.v1:${u}:${t}`;
        const seen = JSON.parse(localStorage.getItem(seenKey) || "[]").filter((id) => id !== word11Id && id !== word12Id);
        localStorage.setItem(seenKey, JSON.stringify(seen));
        localStorage.setItem(
          `signvoice.study.position.v1:${u}:${t}`,
          JSON.stringify({ accountId: u, page: 2, wordId: word12Id }),
        );
      },
      { u: user, t: topic, word11Id: words[10]._id, word12Id: words[11]._id },
    );
    topicRequests.length = 0;
    await page.reload();
    await page.getByRole("heading", { name: /^Bài (10|0[1-9]) – / }).waitFor();
    assert.deepEqual([...new Set(topicRequests.map((r) => r.page))], [2, 1], "locked saved position falls back to backend resumePage=1");

    // For the subsequent mobile replay checks, simulate finishing the first page in a later attempt and clear saved position.
    for (const word of words.slice(0, 10)) word.stage = "REMEMBERED";
    await page.evaluate(
      ({ u, t }) => localStorage.removeItem(`signvoice.study.position.v1:${u}:${t}`),
      { u: user, t: topic },
    );
    await page.reload();
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();

    // 8. Mobile 390: sidebar collapsed by default so content/video is at top, no overflow, axe 0 violations
    await page.setViewportSize({ width: 390, height: 844 });
    await setTheme(page, "light");
    const mobileMetrics = await page.evaluate(() => {
      const content = document.querySelector(".study-content")?.getBoundingClientRect();
      const sidebarBody = document.getElementById("study-sidebar-body");
      const sidebarDisplay = sidebarBody ? getComputedStyle(sidebarBody).display : "";
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        contentTop: content ? Math.round(content.top) : 999,
        sidebarDisplay,
      };
    });
    assert.equal(mobileMetrics.overflow, false, "no horizontal overflow at 390px");
    assert.equal(mobileMetrics.sidebarDisplay, "none", "mobile sidebar collapsed by default");
    assert.ok(mobileMetrics.contentTop < 260, `lesson content near top on mobile (top=${mobileMetrics.contentTop})`);
    await runAxe(page, "mobile-390-light");
    if (process.env.LEARN_M_SCREENSHOTS) await shot(page, `${screenshotPrefix}-study-390-light`);
    await setTheme(page, "dark");
    await runAxe(page, "mobile-390-dark");
    if (process.env.LEARN_M_SCREENSHOTS) await shot(page, `${screenshotPrefix}-study-390-dark`);
    await setTheme(page, "light");

    // Expanding mobile drawer reveals lesson list
    await page.getByRole("button", { name: /Danh sách bài/ }).click();
    assert.equal(await page.getByRole("button", { name: /11 Hẹn gặp lại/ }).isVisible(), true);

    // 9. REVIEW word shows "Cần ôn" label (never "Ôn tập") and replay writes nothing
    words[10].stage = "REVIEW";
    await page.evaluate(
      ({ u, t }) => localStorage.removeItem(`signvoice.study.position.v1:${u}:${t}`),
      { u: user, t: topic },
    );
    await page.reload();
    await page.getByRole("heading", { name: "Bài 12 – Tạm biệt", exact: true }).waitFor();
    await page.getByRole("button", { name: /Danh sách bài/ }).click();
    await page.getByRole("button", { name: /11 Hẹn gặp lại/ }).click();
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();
    assert.equal((await page.getByText("Cần ôn", { exact: true }).count()) >= 1, true);
    assert.equal(await page.getByText("Ôn tập", { exact: true }).count(), 0);
    assert.equal(progressPatches, 0, "zero PATCH calls across entire session");

    assert.deepEqual(errors, [], `unexpected page errors: ${errors.join("; ")}`);
    console.log(
      "PASS: topic-study phase 2 (inlineThumbs=0, resumePage, real content + 5 frames/lightbox, local seen tracking, 2-way practice + QIPEDC mask, drag/keyboard, retry + requeue, idempotent practice-results + error retry, Để sau, mobile collapsible drawer, axe 0 violations).",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
