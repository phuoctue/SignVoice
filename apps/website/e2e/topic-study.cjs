// E2E verification for Topic Study & Server-Graded Practice Session flow (V5).
// Uses intercepted API fixtures only; never writes to any real database.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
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
const screenshotDir = process.env.V102_SCREENSHOTS || process.env.V5_WEB_SCREENSHOTS || process.env.LEARN_M_SCREENSHOTS || process.env.LEARN_L_SCREENSHOTS || "";
const screenshotPrefix = process.env.V102_SCREENSHOTS ? "V102" : process.env.V5_WEB_SCREENSHOTS
  ? "V5-WEB"
  : process.env.LEARN_M_SCREENSHOTS
    ? "LEARN-M"
    : "LEARN-L";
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

names.push("V102 extra word");

const words = names.map((word, index) => {
  const hash = (index + 1).toString(16).padStart(64, "0");
  const isUnmasked = index === 1; // index 1 ("Cảm ơn") is non-QIPEDC to verify selective masking
  const isVieSign = index === 2; // index 2 ("Xin lỗi") is VieSign to verify bottom-right mask
  return {
    _id: (index + 1).toString(16).padStart(24, "0"),
    word,
    definition:
      index === 1
        ? `Mẫu ký hiệu tham khảo cho “${word}”, theo nhãn trong dataset nguồn.`
        : `Nghĩa thật của từ ${word}.`,
    usageExample: index === 0 ? "Xin chào, rất vui được gặp bạn!" : "",
    notes: isUnmasked
      ? "Nguồn: namwu/ViSignLanguage-Video (https://huggingface.co/datasets/namwu/ViSignLanguage-Video)."
      : isVieSign
        ? "Nguồn: VieSign-10K."
        : `Giơ tay phải ngang vai.\nNguồn: QIPEDC. SHA256 gốc: ${hash}.`,
    thumbnailUrl: `/sign-media/${hash}-3.jpg`,
    imageUrls: [1, 2, 3, 4, 5].map((step) => `/sign-media/${hash}-${step}.jpg`),
    videoUrl: `/sign-media/${hash}.mp4`,
    answerMaskKind: isUnmasked ? null : isVieSign ? "VIESIGN_BOTTOM_RIGHT" : "QIPEDC_TOP_RIGHT",
    answerMasked: !isUnmasked,
    stage: "LEARNING",
  };
});

function createServerSession(sessionNumber, pageNum) {
  const sessionId = (0x507f1f7700000000n + BigInt(sessionNumber)).toString(16).padStart(24, "0");
  const pageWords = words.slice(0, pageNum * 20);
  const pool = words;
  const questions = pageWords.map((target, idx) => {
    const direction = idx % 2 === 0 ? "WORD_TO_VIDEO" : "VIDEO_TO_MEANING";
    const distractors = [];
    for (let offset = 1; distractors.length < 3; offset += 1) {
      const cand = pool[(idx + offset) % pool.length];
      if (cand._id !== target._id && !distractors.some((d) => d._id === cand._id)) {
        distractors.push(cand);
      }
    }
    const rawChoices = [target, ...distractors];
    // Rotate correct slot deterministically per question index
    const shift = idx % 4;
    const ordered = rawChoices.map((_, pos) => rawChoices[(pos + 4 - shift) % 4]);
    const options = ordered.map((choice) => ({
      optionId: crypto.randomUUID(),
      entryId: choice._id,
      label: choice.word,
      videoUrl: choice.videoUrl,
      posterUrl: choice.thumbnailUrl,
      answerMaskKind: choice.answerMaskKind,
      answerMasked: choice.answerMasked,
    }));
    return {
      questionId: crypto.randomUUID(),
      direction,
      targetEntryId: target._id,
      word: target.word,
      videoUrl: target.videoUrl,
      posterUrl: target.thumbnailUrl,
      answerMaskKind: target.answerMaskKind,
      answerMasked: target.answerMasked,
      options,
      attempts: [],
    };
  });
  return {
    sessionId,
    status: "OPEN",
    page: pageNum,
    expiresAt: new Date(Date.now() + 2 * 3600_000).toISOString(),
    questions,
    completion: null,
  };
}

function isQuestionSolved(q) {
  return q.attempts.some((a) => a.correct);
}

function sessionRemaining(s) {
  return s.questions.filter((q) => !isQuestionSolved(q)).length;
}

function correctOptionIdOf(q) {
  return q.options.find((o) => o.entryId === q.targetEntryId).optionId;
}

function serializeSession(s) {
  return {
    sessionId: s.sessionId,
    status: s.status,
    page: s.page,
    expiresAt: s.expiresAt,
    remaining: sessionRemaining(s),
    questions: s.questions.map((q) => {
      const solved = isQuestionSolved(q);
      const exhausted = !solved && q.attempts.length >= 5;
      const canReveal = solved || exhausted;
      return {
        questionId: q.questionId,
        direction: q.direction,
        prompt:
          q.direction === "WORD_TO_VIDEO"
            ? { label: q.word }
            : {
                videoUrl: q.videoUrl,
                posterUrl: q.posterUrl,
                answerMaskKind: q.answerMaskKind,
                answerMasked: q.answerMasked,
              },
        options: q.options.map((o) =>
          q.direction === "WORD_TO_VIDEO"
            ? {
                optionId: o.optionId,
                videoUrl: o.videoUrl,
                posterUrl: o.posterUrl,
                answerMaskKind: o.answerMaskKind,
                answerMasked: o.answerMasked,
              }
            : { optionId: o.optionId, label: o.label },
        ),
        attempts: q.attempts.length,
        lastCorrect: q.attempts.length > 0 ? q.attempts[q.attempts.length - 1].correct : null,
        solved,
        exhausted,
        ...(canReveal ? { correctOptionId: correctOptionIdOf(q) } : {}),
      };
    }),
  };
}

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
      .map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => `${n.target.join(" ")}: ${n.failureSummary}`).join("; ")}`)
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
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => {}))));
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(
      ({ user }) => {
        if (location.origin === "null") return;
        localStorage.setItem("flutter.user_id", JSON.stringify(user));
        localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
        localStorage.setItem("signvoice.member", JSON.stringify(user));
      },
      { user },
    );

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    let enrolled = false;
    let cursor = { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };
    let starts = 0;
    let progressPatches = 0;
    let legacyPracticeResultsPosts = 0;
    let simulateThreePages = false;
    let sessionSeq = 0;

    // Failure injection toggles for server-graded practice routes
    let dropAnswerAfterCommit = false;
    let rateLimitNextAnswer = false;
    let failNextComplete = false;
    let dropCompleteAfterCommit = false;
    let expireNextSessionGet = false;

    const sessions = new Map();
    const topicRequests = [];
    const startCalls = [];
    const getCalls = [];
    const answerCalls = [];
    const completeCalls = [];

    page.on("pageerror", (error) => errors.push(error.message));

    const jpgFixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));
    const mp4Fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));
    await context.route("**/sign-media/*.jpg", (route) => route.fulfill({ contentType: "image/jpeg", body: jpgFixture }));
    await context.route("**/sign-media/*.mp4", (route) => route.fulfill({ contentType: "video/mp4", body: mp4Fixture }));

    await context.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname;
      if (endpoint.endsWith("/users/me/deletion-request")) return route.fulfill({ json: { success: true, data: { status: "NONE" } } });
      const method = route.request().method();
      if (endpoint.endsWith(`/topics/${topic}/cursor`)) {
        if (method === "PATCH") {
          const body = route.request().postDataJSON();
          const ordinal = words.findIndex(word => word._id === body.entryId) + 1;
          cursor = { entryId: body.entryId, version: cursor.version + 1, page: Math.max(1, Math.ceil(ordinal / 20)), ordinal, pageSize: 20 };
        }
        return route.fulfill({ json: { success: true, data: cursor } });
      }
      let data = {};

      if (endpoint.endsWith("/auth/refresh")) {
        data = { accessToken: "fixture-only" };
      } else if (endpoint.endsWith("/auth/me")) {
        data = { id: user, displayName: "Người học", isGuest: false, role: "USER" };
      } else if (endpoint.endsWith("/notifications")) {
        data = { items: [], unread: 0 };
      } else if (endpoint.endsWith("/user/settings") || endpoint.endsWith("/users/settings")) {
        data = {};
      } else if (endpoint.endsWith(`/topics/${topic}/start`) && method === "POST") {
        enrolled = true;
        starts += 1;
        data = { enrolled };
      } else if (endpoint.endsWith(`/topics/${topic}/practice-results`) && method === "POST") {
        legacyPracticeResultsPosts += 1;
        return route.fulfill({ status: 410, json: { success: false, error: { code: "DEPRECATED", message: "Legacy route forbidden" } } });
      } else if (endpoint.endsWith(`/topics/${topic}/practice-sessions`) && method === "POST") {
        const body = route.request().postDataJSON();
        startCalls.push(body);
        assert.equal(typeof body.page, "number");
        let existingOpen;
        for (const s of sessions.values()) {
          if (s.status === "OPEN" && s.page === body.page) {
            existingOpen = s;
            break;
          }
        }
        if (existingOpen) {
          data = serializeSession(existingOpen);
        } else {
          sessionSeq += 1;
          const created = createServerSession(sessionSeq, body.page);
          sessions.set(created.sessionId, created);
          data = serializeSession(created);
        }
      } else if (/\/practice-sessions\/([a-f0-9]{24})$/i.test(endpoint) && method === "GET") {
        const sessionId = endpoint.match(/\/practice-sessions\/([a-f0-9]{24})$/i)[1].toLowerCase();
        getCalls.push(sessionId);
        const s = sessions.get(sessionId);
        if (!s) {
          return route.fulfill({ status: 404, json: { success: false, error: { code: "PRACTICE_SESSION_NOT_FOUND", message: "Not found" } } });
        }
        if (expireNextSessionGet) {
          expireNextSessionGet = false;
          s.status = "EXPIRED";
          return route.fulfill({ status: 410, json: { success: false, error: { code: "PRACTICE_SESSION_EXPIRED", message: "Phiên luyện tập đã hết hạn." } } });
        }
        if (s.status === "EXPIRED") {
          return route.fulfill({ status: 410, json: { success: false, error: { code: "PRACTICE_SESSION_EXPIRED", message: "Phiên luyện tập đã hết hạn." } } });
        }
        data = serializeSession(s);
      } else if (/\/practice-sessions\/([a-f0-9]{24})\/answers$/i.test(endpoint) && method === "POST") {
        const sessionId = endpoint.match(/\/practice-sessions\/([a-f0-9]{24})\/answers$/i)[1].toLowerCase();
        const body = route.request().postDataJSON();
        answerCalls.push({ sessionId, ...body });
        assert.deepEqual(Object.keys(body).sort(), ["attempt", "optionId", "questionId"], "strict answer payload");
        const s = sessions.get(sessionId);
        if (!s) {
          return route.fulfill({ status: 404, json: { success: false, error: { code: "PRACTICE_SESSION_NOT_FOUND", message: "Not found" } } });
        }
        if (s.status === "COMPLETED") {
          return route.fulfill({ status: 409, json: { success: false, error: { code: "PRACTICE_SESSION_COMPLETED", message: "Đã hoàn tất." } } });
        }
        if (s.status === "EXPIRED") {
          return route.fulfill({ status: 410, json: { success: false, error: { code: "PRACTICE_SESSION_EXPIRED", message: "Hết hạn." } } });
        }
        if (rateLimitNextAnswer) {
          rateLimitNextAnswer = false;
          return route.fulfill({ status: 429, json: { success: false, error: { code: "TOO_MANY_REQUESTS", message: "Quá nhanh." } } });
        }
        const q = s.questions.find((item) => item.questionId === body.questionId);
        assert.ok(q, "known questionId");
        assert.ok(q.options.some((o) => o.optionId === body.optionId), "known optionId");
        const prior = q.attempts[body.attempt - 1];
        if (prior) {
          if (prior.optionId !== body.optionId) {
            return route.fulfill({ status: 409, json: { success: false, error: { code: "PRACTICE_ATTEMPT_CONFLICT", message: "Conflict" } } });
          }
          data = {
            correct: prior.correct,
            attempts: body.attempt,
            requeue: !prior.correct && body.attempt < 5,
            remaining: prior.remaining,
            ...(prior.correct || body.attempt === 5 ? { correctOptionId: correctOptionIdOf(q) } : {}),
          };
        } else {
          if (isQuestionSolved(q) || q.attempts.length >= 5 || body.attempt !== q.attempts.length + 1) {
            return route.fulfill({ status: 409, json: { success: false, error: { code: "PRACTICE_ATTEMPT_CONFLICT", message: "Conflict" } } });
          }
          const correct = body.optionId === correctOptionIdOf(q);
          const remainingAfter = sessionRemaining(s) - Number(correct);
          q.attempts.push({ optionId: body.optionId, correct, remaining: remainingAfter });
          if (dropAnswerAfterCommit) {
            dropAnswerAfterCommit = false;
            return route.fulfill({ status: 503, json: { success: false, error: { code: "UNAVAILABLE", message: "Dropped after commit" } } });
          }
          data = {
            correct,
            attempts: body.attempt,
            requeue: !correct && body.attempt < 5,
            remaining: remainingAfter,
            ...(correct || body.attempt === 5 ? { correctOptionId: correctOptionIdOf(q) } : {}),
          };
        }
      } else if (/\/practice-sessions\/([a-f0-9]{24})\/complete$/i.test(endpoint) && method === "POST") {
        const sessionId = endpoint.match(/\/practice-sessions\/([a-f0-9]{24})\/complete$/i)[1].toLowerCase();
        const body = route.request().postDataJSON();
        completeCalls.push({ sessionId, body });
        const s = sessions.get(sessionId);
        if (!s) {
          return route.fulfill({ status: 404, json: { success: false, error: { code: "PRACTICE_SESSION_NOT_FOUND", message: "Not found" } } });
        }
        if (failNextComplete) {
          failNextComplete = false;
          return route.fulfill({ status: 503, json: { success: false, error: { code: "UNAVAILABLE", message: "Network error" } } });
        }
        if (s.status === "COMPLETED" && s.completion) {
          data = s.completion;
        } else {
          if (sessionRemaining(s) > 0 && !body.skipRemaining) {
            return route.fulfill({ status: 409, json: { success: false, error: { code: "PRACTICE_INCOMPLETE", message: "Incomplete" } } });
          }
          const passedByEntry = new Map();
          for (const q of s.questions) {
            const passed = q.attempts.length >= 1 && q.attempts[0].correct === true;
            passedByEntry.set(q.targetEntryId, (passedByEntry.get(q.targetEntryId) ?? true) && passed);
          }
          const updated = [];
          for (const [entryId, passed] of passedByEntry) {
            const item = words.find((w) => w._id === entryId);
            if (!item) continue;
            let promoted = false;
            if (item.stage === "LEARNING" && passed) {
              item.stage = "REMEMBERED";
              promoted = true;
            }
            updated.push({
              entryId,
              stage: item.stage,
              nextReviewAt: item.stage === "REMEMBERED" ? "2026-12-03T00:00:00.000Z" : null,
              promoted,
            });
          }
          s.completion = {
            summary: { score: [...passedByEntry.values()].filter(Boolean).length, total: passedByEntry.size },
            updated,
          };
          s.status = "COMPLETED";
          if (dropCompleteAfterCommit) {
            dropCompleteAfterCommit = false;
            return route.fulfill({ status: 503, json: { success: false, error: { code: "UNAVAILABLE", message: "Dropped after commit" } } });
          }
          data = s.completion;
        }
      } else if (endpoint.endsWith(`/topics/${topic}`)) {
        topicRequests.push({
          page: Number(url.searchParams.get("page") || 1),
          inlineThumbs: url.searchParams.get("inlineThumbs"),
        });
        const current = Number(url.searchParams.get("page") || 1);
        const learningIndex = words.findIndex((w) => w.stage === "LEARNING");
        const resumePage = simulateThreePages ? 3 : learningIndex >= 0 ? Math.floor(learningIndex / 20) + 1 : null;
        const remembered = words.filter((w) => w.stage === "REMEMBERED").length;
        const review = words.filter((w) => w.stage === "REVIEW").length;
        const items = simulateThreePages && current === 3 ? words.slice(10, 12) : words.slice((current - 1) * 20, current * 20);
        data = {
          topic: { _id: topic, name: "Giao tiếp & Câu hỏi", learnerCount: 4 },
          enrolled,
          summary: { total: words.length, learning: words.length - remembered - review, remembered, review },
          items,
          pagination: { page: current, pageSize: simulateThreePages ? 10 : 20, pages: simulateThreePages ? 3 : Math.ceil(words.length / 20), total: words.length },
          resumePage,
        };
      } else if (/\/words\/\w+\/progress$/.test(endpoint)) {
        progressPatches += 1;
        return route.fulfill({ status: 400, json: { success: false } });
      }

      await route.fulfill({ json: { success: true, data } });
    });

    // 1. Enter from topic page -> enrolls and opens lesson 01 with inlineThumbs=0
    await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topic}`, { timeout: 45000 });
    await page.getByRole("heading", { name: "Bài 01 – Xin chào", exact: true }).waitFor();
    assert.equal(await page.locator(".study-sidebar .study-lesson-word").count(), 13);
    assert.equal(await page.locator(".study-sidebar .hub-pagination").count(), 0);
    assert.equal(starts, 1, "auto-enrolls unenrolled topic once");
    assert.ok(topicRequests.every((req) => req.inlineThumbs === "0"), "requests inlineThumbs=0");

    // 2. Verify real lesson content & 5 frames + lightbox, NO mask in lesson view
    assert.equal(await page.getByText("Nghĩa thật của từ Xin chào.").count(), 1);
    assert.equal(await page.getByText("Xin chào, rất vui được gặp bạn!").count(), 1);
    assert.equal(await page.getByText("Nguồn: QIPEDC", { exact: true }).count(), 1);
    assert.equal(await page.getByTestId("sign-video-answer-mask").count(), 0, "lesson view never masks answer");

    const frameStrip = page.locator(".study-images");
    const stepsToggle = page.getByTestId("study-steps-toggle");
    assert.equal(await stepsToggle.getAttribute("aria-expanded"), "false");
    assert.equal(await frameStrip.count(), 0, "steps start collapsed");
    await stepsToggle.click();
    assert.equal(await stepsToggle.getAttribute("aria-expanded"), "true");
    await stepsToggle.click();
    assert.equal(await stepsToggle.getAttribute("aria-expanded"), "false");
    assert.equal(await frameStrip.count(), 0, "closing unmounts the strip");
    await stepsToggle.click();
    await frameStrip.getByRole("button", { name: /Bước 3\/5/ }).click();
    await page.getByRole("button", { name: /Phóng to \(Bước 3\/5\)/ }).click();
    await page.getByTestId("image-lightbox").waitFor();
    await page.getByTestId("lightbox-counter").filter({ hasText: /^3\/5$/ }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByTestId("image-lightbox").waitFor({ state: "hidden" });
    assert.equal(
      await page.getByRole("button", { name: /Phóng to \(Bước 3\/5\)/ }).evaluate((el) => el === document.activeElement),
      true,
      "closing lightbox restores focus to its trigger",
    );

    await runAxe(page, "lesson-1440-light");
    await shot(page, `${screenshotPrefix}-lesson-1440-light`);
    const lightPanelBg = await page.locator(".study-panel").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(lightPanelBg, "rgb(255, 255, 255)", "light mode study panel uses light surface");

    // Verify OS dark mode (prefers-color-scheme: dark with no data-theme attribute) turns panels dark too!
    await page.emulateMedia({ colorScheme: "dark" });
    await page.evaluate(() => {
      delete document.documentElement.dataset.theme;
      document.documentElement.style.colorScheme = "";
    });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity).map((animation) => animation.finished.catch(() => {}))));
    const systemDarkBg = await page.locator(".study-panel").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(systemDarkBg, "rgb(10, 14, 40)", "system dark mode study panel matches dark shell surface");

    await setTheme(page, "dark");
    const explicitDarkBg = await page.locator(".study-panel").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(explicitDarkBg, "rgb(10, 14, 40)", "explicit dark mode study panel matches dark shell surface");
    await runAxe(page, "lesson-1440-dark");
    await shot(page, `${screenshotPrefix}-lesson-1440-dark`);
    await setTheme(page, "light");

    // 3. Step through page 1 lessons -> local seen tracking -> "Sang luyện tập"
    await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    assert.equal(progressPatches, 0);
    await page.reload();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();

    for (let idx = 1; idx < 12; idx++) {
      await page.getByRole("button", { name: "Bài tiếp theo", exact: true }).click();
      await page.getByRole("heading", { name: `Bài ${String(idx + 2).padStart(2, "0")} – ${names[idx + 1]}`, exact: true }).waitFor();
    }
    const toPracticeBtn = page.getByRole("button", { name: "Sang luyện tập", exact: true });
    assert.equal(await toPracticeBtn.count(), 1);
    await toPracticeBtn.click();

    // 4. Server-graded practice mode: POST start, sequential answers, idempotent retry, 429 cooldown, resize + GET reload resume
    await page.getByTestId("practice-question").waitFor();
    assert.equal(sessions.size, 1, "one OPEN practice session created on server");
    assert.ok(startCalls.length >= 1, "POST practice-sessions called");
    assert.deepEqual(startCalls[0], { page: 1, review: true });

    const seenDirections = new Set();
    let testedDrag = false;
    let testedRetry = false;
    let testedRequeue = false;
    let testedAnswerDropReplay = false;
    let testedRateLimit = false;
    let testedResizeAndReload = false;
    let answeredCount = 0;
    let checkedAxeWordToVideo = false;
    let checkedAxeVideoToMeaning = false;
    let sawMaskOnQipedc = false;

    const byWord = new Map(words.map((w) => [w.word, w]));
    const byVideo = new Map(words.map((w) => [w.videoUrl, w]));

    failNextComplete = true;

    for (let guard = 0; guard < 30; guard++) {
      if (await page.getByTestId("practice-results").isVisible()) break;
      const qPanel = page.getByTestId("practice-question");
      const direction = await qPanel.getAttribute("data-direction");
      seenDirections.add(direction);

      // Resize 1366 -> 800 -> 1366 AND reload mid-practice -> resumes via GET /practice-sessions/:id
      if (!testedResizeAndReload && answeredCount >= 2) {
        const counterBefore = await qPanel.locator(".study-practice-heading > span").textContent();
        const headingBefore = await qPanel.locator("h1").textContent();
        const reqsBefore = topicRequests.length;
        const storedSession = await page.evaluate(
          ({ u, t }) => sessionStorage.getItem(`signvoice.study.practice.session.v1:${u}:${t}:1`),
          { u: user, t: topic },
        );
        assert.ok(storedSession, "only minimal sessionId persisted in sessionStorage");

        await page.setViewportSize({ width: 1366, height: 900 });
        await page.waitForTimeout(60);
        await page.setViewportSize({ width: 800, height: 900 });
        await page.waitForTimeout(80);
        await page.setViewportSize({ width: 1366, height: 900 });
        await page.waitForTimeout(80);
        await page.setViewportSize({ width: 1440, height: 1000 });

        assert.equal(await qPanel.isVisible(), true, "resize keeps practice open");
        assert.equal(await qPanel.locator(".study-practice-heading > span").textContent(), counterBefore);
        assert.equal(await qPanel.locator("h1").textContent(), headingBefore);
        assert.equal(topicRequests.length, reqsBefore, "resize does not remount or refetch");

        const getsBefore = getCalls.length;
        await page.reload();
        await page.getByTestId("practice-question").waitFor();
        assert.ok(getCalls.length > getsBefore, "reload resumes active session via GET /practice-sessions/:id");
        assert.equal(
          await page.getByTestId("practice-question").locator(".study-practice-heading > span").textContent(),
          counterBefore,
          "GET resume restores exact question counter",
        );
        assert.equal(
          await page.getByTestId("practice-question").locator("h1").textContent(),
          headingBefore,
          "GET resume restores exact active question",
        );

        await runAxe(page, "practice-1440-light");
        await shot(page, `${screenshotPrefix}-practice-1440-light`);
        await setTheme(page, "dark");
        await runAxe(page, "practice-1440-dark");
        await shot(page, `${screenshotPrefix}-practice-1440-dark`);
        await setTheme(page, "light");
        testedResizeAndReload = true;
      }

      const maskCount = await page.getByTestId("sign-video-answer-mask").count();
      if (maskCount > 0) {
        sawMaskOnQipedc = true;
        const maskInfo = await page.getByTestId("sign-video-answer-mask").first().evaluate((el) => {
          const style = getComputedStyle(el);
          return {
            pointerEvents: style.pointerEvents,
            ariaHidden: el.getAttribute("aria-hidden"),
            w: el.getBoundingClientRect().width,
            h: el.getBoundingClientRect().height,
          };
        });
        assert.equal(maskInfo.pointerEvents, "none");
        assert.equal(maskInfo.ariaHidden, "true");
        assert.ok(maskInfo.w > 10 && maskInfo.h > 8, "mask has non-zero geometry");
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
          await page.getByRole("button", { name: `Chọn Video ${String.fromCharCode(65 + wrongIdx)}`, exact: true }).click();
          await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
          await page.getByTestId("practice-feedback").filter({ hasText: "Chưa đúng (lần thử 1/5)" }).waitFor();
          await page.getByRole("button", { name: "Thử lại", exact: true }).click();
          assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1");
          testedRetry = true;
        }

        if (!testedDrag) {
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
          const wrongBtn = textBtns.filter({ hasNotText: targetWord.word }).first();
          await wrongBtn.click();
          await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
          await page.getByTestId("practice-feedback").filter({ hasText: "Chưa đúng" }).waitFor();
          await page.getByRole("button", { name: "Xếp cuối lượt", exact: true }).click();
          assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1");
          testedRequeue = true;
          continue;
        }

        await textBtns.filter({ hasText: targetWord.word }).first().click();
      }

      // Exercise idempotent network drop replay on /answers
      if (!testedAnswerDropReplay && answeredCount === 1) {
        dropAnswerAfterCommit = true;
        const callsBefore = answerCalls.length;
        await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
        await page.getByTestId("practice-answer-error").waitFor();
        await page.getByTestId("practice-answer-error").getByRole("button", { name: "Thử lại", exact: true }).click();
        await page.getByTestId("practice-feedback").filter({ hasText: "Chính xác" }).waitFor();
        assert.equal(answerCalls.length, callsBefore + 2, "retried dropped answer once");
        assert.deepEqual(
          answerCalls[callsBefore],
          answerCalls[callsBefore + 1],
          "idempotent answer retry sends identical (questionId, optionId, attempt)",
        );
        testedAnswerDropReplay = true;
      } else if (!testedRateLimit && answeredCount === 3) {
        // Exercise 429 gentle wait cooldown + retry
        rateLimitNextAnswer = true;
        await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
        const alertBox = page.getByTestId("practice-answer-error");
        await alertBox.filter({ hasText: "hơi nhanh" }).waitFor();
        const retryBtn = alertBox.getByRole("button", { name: /Thử lại/ });
        await retryBtn.waitFor();
        // Wait for brief 2s cooldown to finish, then retry
        await page.waitForFunction(() => {
          const btn = document.querySelector('[data-testid="practice-answer-error"] button');
          return Boolean(btn && !btn.disabled);
        });
        await retryBtn.click();
        await page.getByTestId("practice-feedback").filter({ hasText: "Chính xác" }).waitFor();
        testedRateLimit = true;
      } else {
        await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
        await page.getByTestId("practice-feedback").filter({ hasText: "Chính xác" }).waitFor();
      }

      const finishBtn = page.getByRole("button", { name: "Xem kết quả", exact: true });
      if (await finishBtn.isVisible()) {
        await finishBtn.click();
        break;
      }
      await page.getByRole("button", { name: "Câu tiếp theo", exact: true }).click();
      answeredCount += 1;
      assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1");
    }

    assert.deepEqual(seenDirections, new Set(["WORD_TO_VIDEO", "VIDEO_TO_MEANING"]));
    assert.equal(sawMaskOnQipedc, true);
    assert.equal(testedDrag, true);
    assert.equal(testedRetry, true);
    assert.equal(testedRequeue, true);
    assert.equal(testedAnswerDropReplay, true);
    assert.equal(testedRateLimit, true);
    assert.equal(testedResizeAndReload, true);

    // 5. Results screen: complete failure -> idempotent replay (including drop after commit) -> server score & promotion
    const resultsPanel = page.getByTestId("practice-results");
    await resultsPanel.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H1", "results heading focused");
    await resultsPanel.getByRole("alert").waitFor();
    assert.equal(completeCalls.length, 1);
    assert.deepEqual(completeCalls[0].body, {}, "normal finish sends strict {}");
    assert.equal(await page.locator(".study-sidebar").getByText("0 / 13 ký hiệu đã nhớ").count(), 1);

    // Simulate response drop after server commit, then idempotent retry
    dropCompleteAfterCommit = true;
    await resultsPanel.getByRole("button", { name: "Thử lưu lại", exact: true }).click();
    await resultsPanel.getByRole("alert").waitFor();
    assert.equal(completeCalls.length, 2);

    await resultsPanel.getByRole("button", { name: "Thử lưu lại", exact: true }).click();
    await resultsPanel.getByText(/11\/13/).waitFor();
    assert.equal(completeCalls.length, 3);
    assert.equal(completeCalls[2].sessionId, completeCalls[0].sessionId, "idempotent complete reuses same sessionId");
    assert.equal(await resultsPanel.getByTestId("practice-promoted").count(), 1);
    assert.equal(await resultsPanel.getByTestId("practice-needs-review").count(), 1);
    assert.equal(await page.locator(".study-sidebar").getByText("11 / 13 ký hiệu đã nhớ").count(), 1);

    const storedAfterComplete = await page.evaluate(
      ({ u, t }) => sessionStorage.getItem(`signvoice.study.practice.session.v1:${u}:${t}:1`),
      { u: user, t: topic },
    );
    assert.equal(storedAfterComplete, null, "sessionId cleared after completion");

    await runAxe(page, "practice-results-1440-light");
    await shot(page, `${screenshotPrefix}-results-1440-light`);
    await setTheme(page, "dark");
    await runAxe(page, "practice-results-1440-dark");
    await shot(page, `${screenshotPrefix}-results-1440-dark`);
    await setTheme(page, "light");

    // 6. "Làm lại" creates new session -> test 410 EXPIRED recovery + attempt-5 exhausted reveal -> mobile 390 practice screenshots -> "Để sau"
    await resultsPanel.getByRole("button", { name: "Làm lại", exact: true }).click();
    await page.getByTestId("practice-question").waitFor();
    assert.equal(sessions.size, 2, "Làm lại starts a new server session");
    assert.ok(startCalls.some((c) => Boolean(c.seedSalt)), "Làm lại passes seedSalt");

    // Simulate 410 EXPIRED on reload GET -> clear alert + "Tạo phiên mới"
    expireNextSessionGet = true;
    await page.reload();
    const expiredBox = page.getByTestId("practice-session-error");
    await expiredBox.waitFor();
    await expiredBox.getByRole("heading", { name: "Phiên luyện tập đã hết hạn", exact: true }).waitFor();
    await runAxe(page, "practice-expired-1440-light");
    await expiredBox.getByRole("button", { name: "Tạo phiên mới", exact: true }).click();
    await page.getByTestId("practice-question").waitFor();
    assert.equal(sessions.size, 3, "Tạo phiên mới creates fresh session after 410");

    // Test attempt-5 exhausted on first question (WORD_TO_VIDEO) -> reveals correctOptionId & "Bỏ qua câu này"
    const qPanel2 = page.getByTestId("practice-question");
    const targetName2 = ((await qPanel2.locator("h1").textContent()) || "").trim();
    const targetWord2 = byWord.get(targetName2);
    const choiceSrcs2 = await page.locator(".study-choice video").evaluateAll((els) => els.map((el) => el.getAttribute("src")));
    const correctIdx2 = choiceSrcs2.indexOf(targetWord2.videoUrl);
    const wrongLetter2 = String.fromCharCode(65 + ((correctIdx2 + 1) % 4));
    for (let attempt = 1; attempt <= 5; attempt++) {
      await page.getByRole("button", { name: `Chọn Video ${wrongLetter2}`, exact: true }).click();
      await page.getByRole("button", { name: "Kiểm tra đáp án", exact: true }).click();
      if (attempt < 5) {
        await page.getByTestId("practice-feedback").filter({ hasText: `lần thử ${attempt}/5` }).waitFor();
        await page.getByRole("button", { name: "Thử lại", exact: true }).click();
      } else {
        await page.getByTestId("practice-feedback").filter({ hasText: "hết 5 lượt thử" }).waitFor();
      }
    }
    assert.equal(await page.locator('.study-choice[data-correct="true"]').count(), 1, "correctOptionId revealed at attempt 5");
    assert.equal(await page.getByRole("button", { name: "Bỏ qua câu này", exact: true }).count(), 1);
    await page.getByRole("button", { name: "Bỏ qua câu này", exact: true }).click();
    await page.getByTestId("practice-question").waitFor();

    // Mobile 390 practice screenshots + axe 0 violations + no overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await setTheme(page, "light");
    const practiceMobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(practiceMobileOverflow, false, "no horizontal overflow in practice at 390px");
    await runAxe(page, "practice-390-light");
    await shot(page, `${screenshotPrefix}-practice-390-light`);
    await setTheme(page, "dark");
    await runAxe(page, "practice-390-dark");
    await shot(page, `${screenshotPrefix}-practice-390-dark`);
    await setTheme(page, "light");

    // V102 all thirteen lessons were studied before the first practice set.
    assert.equal(sessions.values().next().value.questions.length, 13);
    assert.equal(new Set(sessions.values().next().value.questions.map(q => q.targetEntryId)).size, 13);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: "\u0110\u1ec3 sau", exact: true }).click();
    await page.getByRole("heading", { name: /B\u1ea1n \u0111\u00e3 xem h\u1ebft ch\u1ee7 \u0111\u1ec1/ }).waitFor();

    // With no server cursor, corrupted local storage falls back to the first lesson.
    const studyUrl = page.url();
    await page.evaluate(
      ({ u, t }) => localStorage.setItem(`signvoice.study.position.v1:${u}:${t}`, "{corrupted-json"),
      { u: user, t: topic },
    );
    topicRequests.length = 0;
    // Unmount before resetting the server fixture so a pending autosave cannot
    // replace the intended no-cursor state during viewport/theme changes.
    await page.goto("about:blank");
    cursor = { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };
    await page.goto(studyUrl);
    await page.getByRole("heading", { name: /B\u00e0i 01/ }).waitFor();
    assert.deepEqual([...new Set(topicRequests.map((r) => r.page))], [1]);

    // 8. Mobile 390 lesson view + REVIEW label "Cần ôn" + zero legacy requests
    for (const word of words.slice(0, 12)) word.stage = "REMEMBERED";
    words[10].stage = "REVIEW";
    words[12].stage = "LEARNING";
    await page.evaluate(
      ({ u, t }) => { localStorage.removeItem(`signvoice.study.position.v1:${u}:${t}`); localStorage.removeItem(`signvoice.study.seen.v1:${u}:${t}`); },
      { u: user, t: topic },
    );
    await page.goto("about:blank");
    cursor = { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(studyUrl);
    await page.getByRole("heading", { name: "Bài 13 – V102 extra word", exact: true }).waitFor();
    const mobileMetrics = await page.evaluate(() => {
      const content = document.querySelector(".study-content")?.getBoundingClientRect();
      const sidebarBody = document.getElementById("study-sidebar-body");
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth,
        contentTop: content ? Math.round(content.top) : 999,
        sidebarVisible: Boolean(sidebarBody?.checkVisibility()),
      };
    });
    assert.equal(mobileMetrics.overflow, false, "no horizontal overflow at 390px");
    assert.equal(mobileMetrics.sidebarVisible, false, "mobile lesson-list dialog starts closed");
    await shot(page, `${screenshotPrefix}-lesson-390-layout`);
    assert.ok(mobileMetrics.contentTop < 260, JSON.stringify(mobileMetrics));
    await runAxe(page, "mobile-390-light");
    await shot(page, `${screenshotPrefix}-lesson-390-light`);
    await setTheme(page, "dark");
    await runAxe(page, "mobile-390-dark");
    await shot(page, `${screenshotPrefix}-lesson-390-dark`);
    await setTheme(page, "light");

    await page.getByRole("button", { name: /Danh sách bài/ }).click();
    await page.getByRole("button", { name: /11 Hẹn gặp lại/ }).click();
    await page.getByRole("heading", { name: "Bài 11 – Hẹn gặp lại", exact: true }).waitFor();
    assert.equal((await page.getByText("Cần ôn", { exact: true }).count()) >= 1, true);

    // V102 complete both study pages before practicing all 23 targets.
    while (words.length < 23) {
      const index = words.length;
      words.push({...words[0], _id: (index + 1).toString(16).padStart(24, "0"), word: `V102 word ${index + 1}`,
        videoUrl: `/sign-media/${(index + 1).toString(16).padStart(64, "0")}.mp4`, stage: "LEARNING"});
    }
    for (const word of words) word.stage = "LEARNING";
    sessions.clear();
    cursor = { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.setViewportSize({width: 1440, height: 1000});
    await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topic}`);
    await page.getByRole("heading", {name: /B\u00e0i 01/}).waitFor();
    const startsBeforeLargeTopic = startCalls.length;
    for (let index = 0; index < 23; index++) {
      assert.equal(startCalls.length, startsBeforeLargeTopic, "practice waits for the whole topic");
      const label = index === 22 ? "Sang luy\u1ec7n t\u1eadp" : index === 19 ? "Sang trang k\u1ebf" : "B\u00e0i ti\u1ebfp theo";
      await page.getByRole("button", {name: label, exact: true}).click();
      if (index < 22) await page.getByRole("heading", {name: new RegExp(`B\u00e0i ${String(index + 2).padStart(2, "0")}`)}).waitFor();
    }
    await page.getByTestId("practice-question").waitFor();
    assert.equal(startCalls.at(-1).page, 2);
    assert.equal(new Set([...sessions.values()].at(-1).questions.map(q => q.targetEntryId)).size, 23);
    await shot(page, `${screenshotPrefix}-23-word-practice`);

    assert.equal(legacyPracticeResultsPosts, 0, "never calls legacy POST /practice-results");
    assert.equal(progressPatches, 0, "zero PATCH /progress calls across entire session");
    assert.deepEqual(errors, [], `unexpected page errors: ${errors.join("; ")}`);
    console.log(
      "PASS: topic-study V5 server-graded practice (4 routes mocked, idempotent answer/complete replay, 429 cooldown, 410 expired recovery, attempt-5 exhausted reveal, GET reload resume, resize, mobile 390, axe 0 violations, 0 legacy practice-results).",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
