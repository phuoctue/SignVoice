// E2E verification for Web Review Quiz (/app/tu-dien/on-tap and /app/tu-dien/on-tap/[id]).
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
const screenshotDir = process.env.LEARN_L_SCREENSHOTS || process.env.LEARN_F_SCREENSHOTS || "";
const topicId = "1123456789abcdef01234567";
const userId = "2123456789abcdef01234567";
const choiceQuizId = "3123456789abcdef01234567";
const recallQuizId = "4123456789abcdef01234567";
const nextBatchQuizId = "5123456789abcdef01234567";
const optionMaskQuizId = "6123456789abcdef01234567";

const VIESIGN_HASH = "1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab";
const mediaDir = process.env.LEARN_L_MEDIA_DIR;
const ANSWER_MASK = { x: 0.365, y: 0.055, w: 0.635, h: 0.082 };
const VIESIGN_MASKS = [
  { x: 0.48, y: 0.79, w: 0.12, h: 0.117 },
  { x: 0.60, y: 0.78, w: 0.38, h: 0.132 },
];
const MASK_BG = "rgb(31, 111, 139)";
const QIPEDC_LOWER = { x: 0.60, y: 0.137, w: 0.40, h: 0.05 };

const REVIEW_STEPS = [1, 3, 7, 14, 30];

function makeEntry(idx, word, definition, notes, stage = "REVIEW", reviewStep = 1) {
  const id = (idx + 1).toString(16).padStart(24, "0");
  const hash = (idx + 1).toString(16).padStart(64, "0");
  return {
    _id: id,
    word,
    definition,
    usageExample: idx === 0 ? "Xin chào, rất vui được gặp bạn." : "",
    notes,
    stage,
    reviewStep,
    nextReviewAt: null,
    thumbnailUrl: `/sign-media/${hash}-3.jpg`,
    imageUrls: [`/sign-media/${hash}-1.jpg`, `/sign-media/${hash}-3.jpg`],
    videoUrl: `/sign-media/${hash}.mp4`,
  };
}

async function runAxe(page, label) {
  if (!axePath || !fs.existsSync(axePath)) {
    throw new Error(`axe-core not found at ${axePath}`);
  }
  // Flush paints and await finite transitions without disabling motion or excluding axe rules.
  await page.evaluate(async () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    let timeout;
    try {
      await Promise.race([
        (async () => {
          while (true) {
            await frame();
            await frame();
            const animations = document.getAnimations().filter((animation) =>
              animation.playState !== "finished" && Number.isFinite(animation.effect.getComputedTiming().endTime));
            if (animations.length === 0) return;
            await Promise.all(animations.map((animation) => animation.finished.catch(() => {})));
          }
        })(),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error("Animations did not settle before axe")), 5000); }),
      ]);
    } finally { clearTimeout(timeout); }
  });
  await page.evaluate(fs.readFileSync(axePath, "utf8"));
  const results = await page.evaluate(async () => {
    return window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "best-practice"] },
    });
  });
  if (results.violations.length > 0) {
    console.error("Axe violation details:", JSON.stringify(results.violations));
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
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function shot(page, name, fullPage = false) {
  if (!screenshotDir) return;
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, `${name}.png`), fullPage });
}

/**
 * Verifies a SignVideo answer mask is a solid opaque rgb(31, 111, 139) overlay matching ANSWER_MASK
 * relative to the actual rendered video frame inside video.sign-video (accounting for object-fit: contain).
 */
async function assertMaskMatchesVideoFrame(container, label, expected = ANSWER_MASK, color = MASK_BG, index = 0) {
  const mask = container.getByTestId("sign-video-answer-mask").nth(index);
  await mask.waitFor();
  const video = container.locator("video.sign-video");
  // Ensure video metadata is loaded so SignVideo computes the mask against real video dimensions.
  await video.evaluate(
    (el) =>
      new Promise((resolve) => {
        if (el.readyState >= 1 && el.videoWidth > 0 && el.videoHeight > 0) return resolve();
        el.preload = "metadata";
        const done = () => resolve();
        el.addEventListener("loadedmetadata", done, { once: true });
        el.addEventListener("error", done, { once: true });
        el.load();
        setTimeout(done, 1500);
      }),
  );
  await mask.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  const metrics = await mask.evaluate((el) => {
    const style = getComputedStyle(el);
    const maskRect = el.getBoundingClientRect();
    const videoEl = el.parentElement.querySelector("video.sign-video");
    const boxRect = videoEl.getBoundingClientRect();
    const mediaW = videoEl.videoWidth > 0 ? videoEl.videoWidth : 16;
    const mediaH = videoEl.videoHeight > 0 ? videoEl.videoHeight : 9;
    const mediaRatio = mediaW / mediaH;
    const boxRatio = boxRect.width / boxRect.height;
    let renderW = boxRect.width;
    let renderH = boxRect.height;
    let offsetX = 0;
    let offsetY = 0;
    if (boxRatio > mediaRatio) {
      renderH = boxRect.height;
      renderW = boxRect.height * mediaRatio;
      offsetX = (boxRect.width - renderW) / 2;
    } else {
      renderW = boxRect.width;
      renderH = boxRect.width / mediaRatio;
      offsetY = (boxRect.height - renderH) / 2;
    }
    const frameLeft = boxRect.left + offsetX;
    const frameTop = boxRect.top + offsetY;
    return {
      bg: style.backgroundColor,
      opacity: style.opacity,
      videoWidth: videoEl.videoWidth,
      videoHeight: videoEl.videoHeight,
      renderW,
      renderH,
      x: (maskRect.left - frameLeft) / renderW,
      y: (maskRect.top - frameTop) / renderH,
      w: maskRect.width / renderW,
      h: maskRect.height / renderH,
    };
  });

  assert.equal(metrics.bg, color, `${label}: expected solid mask bg ${color}, got ${metrics.bg}`);
  assert.equal(metrics.opacity, "1", `${label}: mask must be fully opaque`);
  assert.ok(metrics.videoWidth > 0 && metrics.videoHeight > 0, `${label}: real video metadata must load`);
  const tolX = 2 / Math.max(1, metrics.renderW) + 0.015;
  const tolY = 2 / Math.max(1, metrics.renderH) + 0.015;
  assert.ok(
    Math.abs(metrics.x - expected.x) <= tolX &&
      Math.abs(metrics.y - expected.y) <= tolY &&
      Math.abs(metrics.w - expected.w) <= tolX &&
      Math.abs(metrics.h - expected.h) <= tolY,
    `${label}: mask geometry ${JSON.stringify(metrics)} did not match expected ${JSON.stringify(expected)}`,
  );
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(
      ({ user }) => {
        localStorage.setItem("flutter.user_id", JSON.stringify(user));
        localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
        localStorage.setItem("signvoice.member", JSON.stringify(user));
      },
      { user: userId },
    );

    const page = await context.newPage();
    page.setDefaultTimeout(15000);

    const pageErrors = [];
    const consoleErrors = [];
    let allowExpectedStatus = false;

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      if (allowExpectedStatus && /(401|409|503)/.test(msg.text())) return;
      consoleErrors.push(msg.text());
    });

    const words = [
      makeEntry(0, "Xin chào", "Lời chào thân thiện khi gặp mặt.", "Nguồn: QIPEDC.", "REVIEW", 1),
      makeEntry(1, "Cảm ơn", "Mẫu ký hiệu tham khảo cho “Cảm ơn”, theo nhãn trong dataset nguồn.", "Nguồn: KhangCN/Video_VSL.", "REVIEW", 2),
      makeEntry(2, "Xin lỗi", "Biểu đạt sự áy náy hoặc mong được thông cảm.", "Nguồn: Từ điển trong dataset do người vận hành cung cấp (Dataset.tgz).", "REVIEW", 1),
      makeEntry(3, "Tạm biệt", "Lời chào khi chia tay.", "Nguồn: QIPEDC.", "REMEMBERED", 2),
    ];

    const quizzes = new Map();
    let failProgress = false;
    let failAnswerSave = false;
    let forceEmptyDue = false;
    let expireSession = false;
    let reviewMetaLookupCalls = 0;

    const isMaskedSource = (notes) =>
      /qipedc|từ điển trong dataset do người vận hành cung cấp/i.test(String(notes || ""));

    const kindFor = (notes) => isMaskedSource(notes) ? "QIPEDC_TOP_RIGHT" : null;

    // Dedicated fixture verifying per-option VIDEO_CHOICE masking (true/false/omitted) + legacy fail-closed question.
    quizzes.set(optionMaskQuizId, {
      _id: optionMaskQuizId,
      topicId,
      status: "DRAFT",
      kind: "VIDEO_CHOICE",
      answers: ["", ""],
      questions: [
        {
          entryId: words[1]._id,
          prompt: "Ký hiệu trong video hoặc chuỗi ảnh có nghĩa là gì?",
          videoUrl: words[1].videoUrl,
          thumbnailUrl: words[1].thumbnailUrl,
          imageUrls: words[1].imageUrls,
          answerMasked: false, answerMaskKind: null,
          options: [
            {
              value: `${optionMaskQuizId}-opt-0`,
              label: "Xin chào",
              answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT",
              videoUrl: words[0].videoUrl,
              thumbnailUrl: words[0].thumbnailUrl,
            },
            {
              value: `${optionMaskQuizId}-opt-1`,
              label: "Cảm ơn",
              answerMasked: false, answerMaskKind: null,
              videoUrl: words[1].videoUrl,
              thumbnailUrl: words[1].thumbnailUrl,
            },
            {
              value: `${optionMaskQuizId}-opt-2`,
              label: "Đồng hồ treo tường",
              answerMasked: true, answerMaskKind: "VIESIGN_BOTTOM_RIGHT",
              videoUrl: mediaDir ? `/sign-media/${VIESIGN_HASH}.mp4` : words[2].videoUrl,
              thumbnailUrl: mediaDir ? `/sign-media/${VIESIGN_HASH}-3.jpg` : words[2].thumbnailUrl,
            },
            {
              value: `${optionMaskQuizId}-opt-3`,
              label: "Tạm biệt (backend cũ)",
              videoUrl: words[3].videoUrl,
              thumbnailUrl: words[3].thumbnailUrl,
            },
          ],
          _correctOptionId: `${optionMaskQuizId}-opt-1`,
          _word: words[1],
        },
        {
          entryId: words[0]._id,
          prompt: "Câu hỏi từ backend cũ (thiếu cờ answerMasked)",
          videoUrl: words[0].videoUrl,
          thumbnailUrl: words[0].thumbnailUrl,
          imageUrls: words[0].imageUrls,
          options: [
            { value: `${optionMaskQuizId}-q1-0`, label: "Xin chào" },
            { value: `${optionMaskQuizId}-q1-1`, label: "Cảm ơn" },
            { value: `${optionMaskQuizId}-q1-2`, label: "Xin lỗi" },
            { value: `${optionMaskQuizId}-q1-3`, label: "Tạm biệt" },
          ],
          _correctOptionId: `${optionMaskQuizId}-q1-0`,
          _word: words[0],
        },
      ],
      result: null,
      libraryChanged: false,
      grading: false,
      createdAt: new Date().toISOString(),
    });

    const buildChoiceQuiz = (id) => {
      const due = words.filter((w) => w.stage === "REVIEW").slice(0, 2);
      const questions = due.map((w, idx) => ({
        entryId: w._id,
        prompt: "Ký hiệu trong video hoặc chuỗi ảnh có nghĩa là gì?",
        videoUrl: w.videoUrl,
        thumbnailUrl: w.thumbnailUrl,
        imageUrls: w.imageUrls,
        answerMasked: isMaskedSource(w.notes), answerMaskKind: kindFor(w.notes),
        options:
          idx === 0
            ? [
                { value: `${id}-q0-correct`, label: w.word, answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT" },
                { value: `${id}-q0-d1`, label: "Cảm ơn", answerMasked: false, answerMaskKind: null },
                { value: `${id}-q0-d2`, label: "Xin lỗi", answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT" },
                { value: `${id}-q0-d3`, label: "Tạm biệt", answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT" },
              ]
            : [
                { value: `${id}-q1-d1`, label: "Xin chào", answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT" },
                { value: `${id}-q1-correct`, label: w.word, answerMasked: false, answerMaskKind: null },
                { value: `${id}-q1-d2`, label: "Xin lỗi", answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT" },
                { value: `${id}-q1-d3`, label: "Tạm biệt", answerMasked: true, answerMaskKind: "QIPEDC_TOP_RIGHT" },
              ],
        _correctOptionId: `${id}-q${idx}-correct`,
        _word: w,
      }));
      const quiz = {
        _id: id,
        topicId,
        status: "DRAFT",
        kind: "VIDEO_CHOICE",
        answers: questions.map(() => ""),
        questions,
        result: null,
        libraryChanged: false,
        grading: false,
        createdAt: new Date().toISOString(),
      };
      quizzes.set(id, quiz);
      return quiz;
    }

    const buildRecallQuiz = (id) => {
      const due = words.filter((w) => w.stage === "REVIEW").slice(0, 3);
      const questions = due.map((w) => ({
        entryId: w._id,
        prompt: "Ký hiệu này có nghĩa là gì?",
        videoUrl: w.videoUrl,
        thumbnailUrl: w.thumbnailUrl,
        imageUrls: w.imageUrls,
        answerMasked: isMaskedSource(w.notes), answerMaskKind: kindFor(w.notes),
        hint: null,
        response: null,
        _word: w,
      }));
      const quiz = {
        _id: id,
        topicId,
        status: "DRAFT",
        kind: "VIDEO_RECALL",
        answers: questions.map(() => ""),
        questions,
        result: null,
        libraryChanged: false,
        grading: false,
        createdAt: new Date().toISOString(),
      };
      quizzes.set(id, quiz);
      return quiz;
    }

    const quizDto = (quiz) => {
      return {
        _id: quiz._id,
        topicId: quiz.topicId,
        status: quiz.status,
        kind: quiz.kind,
        answers: quiz.answers,
        questions: quiz.questions.map(({ _correctOptionId, _word, ...pub }) => pub),
        result: quiz.result,
        libraryChanged: quiz.libraryChanged,
        grading: quiz.grading,
        createdAt: quiz.createdAt,
      };
    }

    const summaryCounts = () => {
      const review = forceEmptyDue ? 0 : words.filter((w) => w.stage === "REVIEW").length;
      const remembered = words.filter((w) => w.stage === "REMEMBERED").length;
      const learning = words.filter((w) => w.stage === "LEARNING").length;
      return { total: words.length, learning, remembered, review };
    }

    const jpgFixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));
    const mp4Fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));
    for (const [ext, contentType, body] of [["jpg", "image/jpeg", jpgFixture], ["mp4", "video/mp4", mp4Fixture]]) {
      await page.route(`**/sign-media/*.${ext}`, (route) => {
        const name = path.posix.basename(new URL(route.request().url()).pathname);
        if (mediaDir && name.startsWith(VIESIGN_HASH)) {
          const filename = path.join(mediaDir, name);
          const range = ext === "mp4" && /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? "");
          if (!range) return route.fulfill({ contentType, path: filename });
          const data = fs.readFileSync(filename);
          const start = Number(range[1]);
          const end = range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
          return route.fulfill({
            status: 206,
            contentType,
            headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${data.length}` },
            body: data.subarray(start, end + 1),
          });
        }
        return route.fulfill({ contentType, body });
      });
    }

    await page.route("**/api/v1/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const endpoint = url.pathname;
      if (endpoint.endsWith("/users/me/deletion-request")) return route.fulfill({ json: { success: true, data: { status: "NONE" } } });
      const method = req.method();

      if (endpoint.endsWith("/auth/refresh")) {
        if (expireSession) {
          return route.fulfill({ status: 401, json: { success: false, error: { code: "SESSION_REVOKED" } } });
        }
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
      if (endpoint.endsWith("/users/settings")) {
        return route.fulfill({ json: { success: true, data: {} } });
      }
      if (expireSession) {
        return route.fulfill({ status: 401, json: { success: false, error: { code: "AUTH_TOKEN_EXPIRED" } } });
      }

      if (endpoint.endsWith("/learning/progress")) {
        if (failProgress) {
          return route.fulfill({ status: 503, json: { success: false } });
        }
        const stage = url.searchParams.get("stage") || "ALL";
        const sum = summaryCounts();
        const items =
          stage === "REVIEW" && sum.review === 0
            ? []
            : [{ topic: { _id: topicId, name: "Giao tiếp & Chào hỏi" }, summary: sum }];
        return route.fulfill({
          json: {
            success: true,
            data: { items, summary: sum, pagination: { page: 1, pages: 1, total: items.length } },
          },
        });
      }

      if (endpoint.endsWith(`/learning/topics/${topicId}`) && method === "GET") {
        const stage = url.searchParams.get("stage") || "ALL";
        if (stage === "REVIEW") reviewMetaLookupCalls += 1;
        const sum = summaryCounts();
        // Let the initial result paint before the remaining-due response changes the action variant.
        if (quizzes.get(choiceQuizId)?.status === "COMPLETED") await new Promise((resolve) => setTimeout(resolve, 250));
        const filtered = stage === "ALL" ? words : words.filter((w) => w.stage === stage);
        return route.fulfill({
          json: {
            success: true,
            data: {
              topic: { _id: topicId, name: "Giao tiếp & Chào hỏi", learnerCount: 12 },
              enrolled: true,
              summary: sum,
              // Omit notes on stage=REVIEW to prove masking never depends on indirect stage=REVIEW notes lookup.
              items: stage === "REVIEW" ? filtered.map(({ notes: _omitted, ...rest }) => rest) : filtered,
              pagination: { page: 1, pages: 1, total: filtered.length },
            },
          },
        });
      }

      // Mock backend PATCH /learning/words/:id/progress to verify 409 QUIZ_REQUIRED disappears after quiz!
      if (/\/learning\/words\/[a-f0-9]{24}\/progress$/.test(endpoint) && method === "PATCH") {
        const entryId = endpoint.split("/").at(-2);
        const w = words.find((item) => item._id === entryId);
        const body = req.postDataJSON();
        if (w && w.stage === "REVIEW" && body.stage !== "REVIEW") {
          return route.fulfill({
            status: 409,
            json: {
              success: false,
              error: { code: "QUIZ_REQUIRED", message: "Hãy hoàn tất quiz để cập nhật từ ôn tập." },
            },
          });
        }
        if (w) w.stage = body.stage;
        return route.fulfill({ json: { success: true, data: { entryId, stage: w?.stage } } });
      }

      if (endpoint.endsWith(`/learning/topics/${topicId}/quiz`) && method === "POST") {
        const body = req.postDataJSON();
        if (body.format === "VIDEO_CHOICE") {
          const nextId = quizzes.has(choiceQuizId) ? nextBatchQuizId : choiceQuizId;
          const created = buildChoiceQuiz(nextId);
          return route.fulfill({ json: { success: true, data: quizDto(created) } });
        }
        if (body.format === "VIDEO_RECALL") {
          const created = buildRecallQuiz(recallQuizId);
          return route.fulfill({ json: { success: true, data: quizDto(created) } });
        }
      }

      const quizMatch = endpoint.match(/\/learning\/quizzes\/([a-f0-9]{24})(?:\/(answers|hint|check|assessment|submit))?$/);
      if (quizMatch) {
        const [, qId, action] = quizMatch;
        const quiz = quizzes.get(qId);
        if (!quiz) {
          return route.fulfill({ status: 404, json: { success: false, error: { code: "QUIZ_NOT_FOUND" } } });
        }
        if (!action && method === "GET") {
          return route.fulfill({ json: { success: true, data: quizDto(quiz) } });
        }
        if (action === "answers" && method === "PATCH") {
          if (failAnswerSave) {
            return route.fulfill({ status: 503, json: { success: false } });
          }
          quiz.answers = req.postDataJSON().answers;
          return route.fulfill({ json: { success: true, data: quizDto(quiz) } });
        }
        if (action === "hint" && method === "POST") {
          const { entryId } = req.postDataJSON();
          const q = quiz.questions.find((item) => item.entryId === entryId);
          if (q) {
            const parts = q._word.word.split(" ");
            q.hint = `Gồm ${parts.length} tiếng, bắt đầu bằng chữ “${parts[0][0].toLowerCase()}”.`;
          }
          return route.fulfill({ json: { success: true, data: quizDto(quiz) } });
        }
        if (action === "check" && method === "POST") {
          const { entryId, answer, skip } = req.postDataJSON();
          const q = quiz.questions.find((item) => item.entryId === entryId);
          const qIdx = quiz.questions.indexOf(q);
          const normalized = answer.trim().toLowerCase();
          const expected = q._word.word.trim().toLowerCase();
          const match = skip ? "SKIPPED" : normalized === expected ? "EXACT" : normalized.startsWith(expected.slice(0, 3)) ? "CLOSE" : "DIFFERENT";
          q.response = {
            entryId,
            answer: skip ? "" : answer,
            usedHint: Boolean(q.hint),
            match,
            assessment: skip ? "REVIEW" : null,
            correctAnswer: q._word.word,
            definition: q._word.definition,
            usageExample: q._word.usageExample,
          };
          quiz.answers[qIdx] = skip ? "" : answer;
          return route.fulfill({ json: { success: true, data: quizDto(quiz) } });
        }
        if (action === "assessment" && method === "POST") {
          const { entryId, assessment } = req.postDataJSON();
          const q = quiz.questions.find((item) => item.entryId === entryId);
          if (q?.response) q.response.assessment = assessment;
          return route.fulfill({ json: { success: true, data: quizDto(quiz) } });
        }
        if (action === "submit" && method === "POST") {
          const items = quiz.questions.map((q, idx) => {
            const w = q._word;
            let matched = false;
            let selectedAnswer = "";
            if (quiz.kind === "VIDEO_CHOICE") {
              const selected = q.options.find((o) => o.value === quiz.answers[idx]);
              selectedAnswer = selected ? selected.label : "";
              matched = quiz.answers[idx] === q._correctOptionId;
            } else {
              selectedAnswer = q.response.answer;
              matched = q.response.match === "EXACT" && !q.response.usedHint;
            }
            const nextStep = matched
              ? Math.min(REVIEW_STEPS.length - 1, Math.max(1, w.reviewStep + 1))
              : Math.max(0, w.reviewStep - 2);
            w.reviewStep = nextStep;
            w.stage = matched ? "REMEMBERED" : "REVIEW";
            w.nextReviewAt = matched
              ? new Date(Date.now() + REVIEW_STEPS[nextStep] * 86_400_000).toISOString()
              : null;
            return {
              entryId: q.entryId,
              word: w.word,
              selectedAnswer,
              correctAnswer: w.word,
              ...(quiz.kind === "VIDEO_RECALL"
                ? {
                    matchStatus: q.response.match,
                    usedHint: q.response.usedHint,
                    selfAssessment: q.response.assessment,
                  }
                : {}),
              definition: w.definition,
              usageExample: w.usageExample,
              score: matched ? 10 : 0,
              feedback: matched
                ? "Bạn đã nhớ đúng nghĩa ký hiệu."
                : "Chưa đúng hoặc có dùng hỗ trợ. Từ được giữ ở Cần ôn để củng cố.",
              stage: w.stage,
              applied: true,
              reviewStep: nextStep,
              nextReviewAt: w.nextReviewAt,
            };
          });
          const score = Math.round((items.reduce((s, r) => s + r.score, 0) / items.length) * 10) / 10;
          const independent = items.filter((r) => r.score === 10).length;
          const assisted =
            quiz.kind === "VIDEO_RECALL"
              ? items.filter((r) => r.score === 0 && (r.matchStatus === "EXACT" || r.selfAssessment === "SAME_MEANING")).length
              : 0;
          quiz.status = "COMPLETED";
          quiz.result = {
            source: quiz.kind === "VIDEO_RECALL" ? "video-recall" : "video-choice",
            score,
            total: items.length,
            ...(quiz.kind === "VIDEO_RECALL"
              ? { summary: { independent, assisted, review: items.length - independent - assisted } }
              : {}),
            feedback: "Điểm được chấm từ máy chủ.",
            items,
          };
          return route.fulfill({ json: { success: true, data: quizDto(quiz) } });
        }
      }

      return route.fulfill({ json: { success: true, data: {} } });
    });

    // 1. Verify Topic page links to real web review quiz (WEB_REVIEW_QUIZ_READY = true)
    await page.goto(`${site}/app/tu-dien/chu-de/${topicId}`);
    const topicQuizLink = page.getByRole("link", { name: "Ôn 3 từ đến hạn" });
    await topicQuizLink.waitFor();
    assert.equal(await topicQuizLink.getAttribute("href"), `/app/tu-dien/on-tap?topic=${topicId}`);

    // Verify Studying page also links to review quiz
    await page.goto(`${site}/app/tu-dien/dang-hoc`);
    const studyingCallout = page.getByTestId("studying-review-callout");
    await studyingCallout.waitFor();
    assert.equal(await studyingCallout.getByRole("link", { name: "Ôn 3 từ đến hạn" }).getAttribute("href"), "/app/tu-dien/on-tap");
    await runAxe(page, "studying-review-callout-1440-light");

    // 2. Verify 409 QUIZ_REQUIRED BEFORE quiz on word[0] ("Xin chào", stage = REVIEW)
    allowExpectedStatus = true;
    const preQuizPatch = await page.evaluate(async (entryId) => {
      const res = await fetch(`/api/v1/learning/words/${entryId}/progress`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "REMEMBERED" }),
      });
      return { status: res.status, body: await res.json() };
    }, words[0]._id);
    assert.equal(preQuizPatch.status, 409);
    assert.equal(preQuizPatch.body.error.code, "QUIZ_REQUIRED");
    allowExpectedStatus = false;

    // 3. Review Hub: error + retry recovery
    allowExpectedStatus = true;
    failProgress = true;
    await page.goto(`${site}/app/tu-dien/on-tap?topic=${topicId}`);
    await page.getByRole("alert").filter({ hasText: /Máy chủ|Chưa tải được/ }).waitFor();
    failProgress = false;
    allowExpectedStatus = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await page.getByTestId("review-due-summary").filter({ hasText: "3 từ đến hạn hôm nay" }).waitFor();
    await runAxe(page, "review-hub-1440-light");
    await shot(page, "LEARN-L-01-hub-1440-light");

    // Dark mode 1440px on Hub + axe
    await setTheme(page, "dark");
    await runAxe(page, "review-hub-1440-dark");
    await shot(page, "LEARN-L-02-hub-1440-dark");
    await setTheme(page, "light");

    // 4. Start VIDEO_CHOICE quiz: QIPEDC mask visible on Q1, non-QIPEDC unmasked on Q2, network save retry, submit
    reviewMetaLookupCalls = 0;
    await page.getByRole("button", { name: /Bắt đầu ôn \(3 từ\)/ }).click();
    await page.waitForURL(`${site}/app/tu-dien/on-tap/${choiceQuizId}`);
    await page.getByTestId("review-quiz-attempt").waitFor();

    // Q1 ("Xin chào") has answerMasked: true -> solid ANSWER_MASK block on real video frame, no stage=REVIEW lookup
    const questionCard = page.getByRole("region", { name: "Video ký hiệu câu hỏi" });
    await assertMaskMatchesVideoFrame(questionCard, "VIDEO_CHOICE Q1 (answerMasked=true)");
    assert.equal(reviewMetaLookupCalls, 0, "DRAFT quiz must not fetch stage=REVIEW topic notes for masking");

    // Verify per-option answerMasked attributes on VIDEO_CHOICE options
    const q1OptionMasks = await page.locator(".quiz-option-btn").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-answer-masked")),
    );
    assert.deepEqual(q1OptionMasks, ["true", "false", "true", "true"], "VIDEO_CHOICE options carry own answerMasked flags");

    // Check video has nofullscreen in masked quiz mode
    const controlsList = await questionCard.locator("video.sign-video").getAttribute("controlslist");
    assert.ok(controlsList?.includes("nofullscreen"), "masked quiz video disables fullscreen");

    await runAxe(page, "choice-q1-1440-light");
    await shot(page, "LEARN-L-03-choice-masked-1440-light");

    // Simulate network failure on PATCH /answers then retry via keyboard "1" (selects correct option "Xin chào")
    allowExpectedStatus = true;
    failAnswerSave = true;
    await page.keyboard.press("1");
    await page.getByTestId("review-action-error").waitFor();
    failAnswerSave = false;
    allowExpectedStatus = false;
    await page.getByRole("button", { name: "Thử lưu lại", exact: true }).click();
    await page.getByText("Đã lưu đáp án", { exact: true }).waitFor();

    // Move to Q2 ("Cảm ơn" - answerMasked: false -> NO mask and fullscreen allowed!)
    await page.getByRole("button", { name: "Câu tiếp theo" }).click();
    await page.getByRole("heading", { name: /Câu 2 \/ 2/ }).waitFor();
    assert.equal(await questionCard.getByTestId("sign-video-answer-mask").count(), 0, "answerMasked=false video should not be masked");
    const q2ControlsList = await questionCard.locator("video.sign-video").getAttribute("controlslist");
    assert.ok(!q2ControlsList?.includes("nofullscreen"), "unmasked quiz video does not block fullscreen");

    // Deliberately choose WRONG answer ("Xin chào" instead of "Cảm ơn") to verify stepped-down feedback
    await page.getByRole("button", { name: /Xin chào/ }).click();
    await page.getByText("Đã lưu đáp án", { exact: true }).waitFor();

    // Submit VIDEO_CHOICE quiz
    // Check actual rendered colours during the async primary-to-outline change, before axe waits for settling.
    await page.evaluate(() => {
      window.resultContrast = new Promise((resolve, reject) => {
        const samples = [];
        const deadline = setTimeout(() => reject(new Error("Result actions did not settle")), 5000);
        const luminance = (color) => {
          const rgb = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => {
            const c = v / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
        };
        let stableFrames = 0;
        const sample = () => {
          const links = [...document.querySelectorAll('.review-result-actions > a[data-slot="button"]')];
          for (const el of links) {
            const style = getComputedStyle(el);
            const fg = luminance(style.color);
            const bg = luminance(style.backgroundColor);
            samples.push({ text: el.textContent, variant: el.dataset.variant, color: style.color, background: style.backgroundColor,
              ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) });
          }
          const settled = document.querySelector('[data-testid="review-continue-btn"]') && links.length &&
            links.every((el) => el.getAnimations().length === 0);
          stableFrames = settled ? stableFrames + 1 : 0;
          if (stableFrames === 2) { clearTimeout(deadline); resolve(samples); }
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
    });
    await page.getByTestId("review-submit-btn").click();
    await page.getByTestId("review-quiz-result").waitFor();
    await page.getByText("5 / 10").waitFor();
    await page.getByText(/Vững · Ôn lại sau 7 ngày/).waitFor();
    await page.getByText(/Lùi bậc ôn · Giữ ở Cần ôn/).waitFor();

    // "Ôn tiếp" button must appear because 2 due words still remain ("Cảm ơn" wrong + "Xin lỗi" untouched)
    await page.getByTestId("review-continue-btn").filter({ hasText: /Ôn tiếp \(2 từ đến hạn\)/ }).waitFor();

    const resultContrast = await page.evaluate(() => window.resultContrast);
    assert.ok(resultContrast.some((sample) => sample.variant === "default"), "initial primary result action was sampled");
    assert.ok(resultContrast.some((sample) => sample.variant === "outline"), "outline result actions were sampled");
    assert.deepEqual(resultContrast.filter((sample) => sample.ratio < 4.5), [], "result actions retain AA contrast throughout the variant change");
    console.log("Result action minimum contrast:", Math.min(...resultContrast.map((sample) => sample.ratio)));
    await runAxe(page, "choice-result-1440-light");
    await shot(page, "LEARN-L-04-result-1440-light");

    // 5. Verify 409 QUIZ_REQUIRED is GONE for word[0] ("Xin chào", now REMEMBERED after quiz!)
    const postQuizPatch = await page.evaluate(async (entryId) => {
      const res = await fetch(`/api/v1/learning/words/${entryId}/progress`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "REMEMBERED" }),
      });
      return { status: res.status, body: await res.json() };
    }, words[0]._id);
    assert.equal(postQuizPatch.status, 200, "QUIZ_REQUIRED must no longer occur after completing review quiz");

    // 6. Test VIDEO_RECALL flow (hint + type + check + close self-assessment + submit)
    await page.goto(`${site}/app/tu-dien/on-tap`);
    await page.getByRole("button", { name: /Gõ lại nghĩa/ }).click();
    await page.getByRole("button", { name: /Bắt đầu ôn \(2 từ\)/ }).click();
    await page.waitForURL(`${site}/app/tu-dien/on-tap/${recallQuizId}`);

    // Q1 ("Cảm ơn" - answerMasked: false): NOT masked!
    assert.equal(await page.getByTestId("sign-video-answer-mask").count(), 0, "recall Q1 with answerMasked=false should not be masked");
    // Q1 ("Cảm ơn"): request hint + type exact answer -> marked "Có hỗ trợ"
    await page.getByRole("button", { name: "Xem gợi ý" }).click();
    await page.getByTestId("review-recall-hint").filter({ hasText: /Gồm 2 tiếng/ }).waitFor();
    await page.getByLabel("Nghĩa của ký hiệu").fill("Cảm ơn");
    await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
    await page.getByTestId("review-recall-feedback").filter({ hasText: /đã dùng gợi ý/ }).waitFor();

    await shot(page, "LEARN-L-05-recall-hint-1440-light");

    // Q2 ("Xin lỗi" - answerMasked: true before check): type close answer -> self-assess SAME_MEANING
    await page.getByRole("button", { name: "Câu tiếp theo" }).click();
    await assertMaskMatchesVideoFrame(page.getByRole("region", { name: "Video ký hiệu câu hỏi" }), "VIDEO_RECALL Q2 (answerMasked=true)");
    const recallAttempt = page.getByTestId("review-quiz-attempt");
    const recallInput = page.getByLabel("Nghĩa của ký hiệu");
    const assertRecallAnswerHidden = async (label) => {
      assert.equal(await page.getByTestId("review-recall-feedback").count(), 0, `${label}: no feedback before successful check`);
      assert.ok(!(await recallAttempt.innerText()).includes("Xin lỗi"), `${label}: answer absent from visible text`);
      assert.ok(!(await recallAttempt.ariaSnapshot()).includes("Xin lỗi"), `${label}: answer absent from accessible names and text`);
      await assertMaskMatchesVideoFrame(page.getByRole("region", { name: "Video ký hiệu câu hỏi" }), label);
    };
    await assertRecallAnswerHidden("recall before typing");
    await page.getByLabel("Nghĩa của ký hiệu").fill("Xin lo");

    // A failed check must retain the learner's input without revealing the answer.
    await page.route(`**/learning/quizzes/${recallQuizId}/check`, (route) =>
      route.fulfill({ status: 503, json: { success: false, error: { code: "SERVICE_UNAVAILABLE" } } }),
      { times: 1 });
    allowExpectedStatus = true;
    await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
    await page.getByTestId("review-action-error").waitFor();
    allowExpectedStatus = false;
    assert.equal(await recallInput.inputValue(), "Xin lo", "failed check retains typed answer");
    await assertRecallAnswerHidden("recall after failed check");

    // Navigation saves the draft; reopening it must restore the input and keep the mask.
    await page.getByRole("button", { name: "Câu trước" }).click();
    await page.getByRole("heading", { name: /Câu 1 \/ 2/ }).waitFor();
    await page.reload();
    await page.getByRole("heading", { name: /Câu 2 \/ 2/ }).waitFor();
    assert.equal(await recallInput.inputValue(), "Xin lo", "reopened draft restores typed answer");
    await assertRecallAnswerHidden("reopened unchecked recall draft");
    await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
    await page.getByTestId("review-recall-feedback").filter({ hasText: /Khá gần đáp án/ }).waitFor();
    const recallFeedback = page.getByTestId("review-recall-feedback");
    assert.ok((await recallFeedback.innerText()).includes("Xin lỗi"), "successful check reveals correct answer");
    assert.ok((await recallFeedback.innerText()).includes("Xin lo"), "successful check retains learner's response");
    assert.ok((await recallFeedback.ariaSnapshot()).includes("Xin lỗi"), "revealed answer is accessible after successful check");
    await page.reload();
    await page.getByRole("heading", { name: /Câu 2 \/ 2/ }).waitFor();
    await recallFeedback.filter({ hasText: /Khá gần đáp án/ }).waitFor();
    assert.ok((await recallFeedback.innerText()).includes("Xin lo"), "checked draft restores learner's response");
    assert.equal(await page.getByTestId("sign-video-answer-mask").count(), 0, "recall Q2 unmasks once answer is revealed");
    await page.getByRole("button", { name: "Tôi diễn đạt cùng nghĩa" }).click();

    // Mobile 390px Light & Dark + no horizontal overflow + axe
    await page.setViewportSize({ width: 390, height: 844 });
    await setTheme(page, "light");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow 390 light");
    await runAxe(page, "recall-q2-390-light");
    await shot(page, "LEARN-L-06-recall-390-light");

    await setTheme(page, "dark");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal overflow 390 dark");
    await runAxe(page, "recall-q2-390-dark");
    await shot(page, "LEARN-L-07-recall-390-dark");
    await setTheme(page, "light");

    // Submit VIDEO_RECALL quiz (AppShell may reset viewport route state to Q1 on 1440->390 switch, showing "Hoàn tất & nộp bài ngay")
    await page.getByRole("button", { name: /Hoàn tất/ }).click();
    await page.getByTestId("review-quiz-result").waitFor();
    await page.getByText("Có hỗ trợ", { exact: true }).waitFor();

    // 6b. Verify VIDEO_CHOICE per-option masking (true/false/omitted) + legacy fail-closed question
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${site}/app/tu-dien/on-tap/${optionMaskQuizId}`);
    await page.getByTestId("review-quiz-attempt").waitFor();
    const optQuestionCard = page.getByRole("region", { name: "Video ký hiệu câu hỏi" });
    assert.equal(await optQuestionCard.getByTestId("sign-video-answer-mask").count(), 0, "optionMask Q1 question video (answerMasked=false) must not be masked");
    const choiceOptions = page.getByTestId("quiz-choice-option");
    assert.equal(await choiceOptions.count(), 4);
    await assertMaskMatchesVideoFrame(choiceOptions.nth(0), "VIDEO_CHOICE option 0 (first QIPEDC line)");
    await assertMaskMatchesVideoFrame(choiceOptions.nth(0), "VIDEO_CHOICE option 0 (second QIPEDC line)", QIPEDC_LOWER, MASK_BG, 1);
    assert.equal(await choiceOptions.nth(1).getByTestId("sign-video-answer-mask").count(), 0, "VIDEO_CHOICE option 1 (answerMasked=false) must not be masked");
    const vieSignOption = choiceOptions.nth(2);
    assert.equal(await vieSignOption.getByTestId("sign-video-answer-mask").count(), 2);
    for (const [i, box] of VIESIGN_MASKS.entries()) {
      await assertMaskMatchesVideoFrame(vieSignOption, "VIDEO_CHOICE VieSign mask", box, "rgb(25, 73, 157)", i);
    }
    if (mediaDir) {
      const vieVideo = vieSignOption.locator("video");
      assert.equal(await vieVideo.evaluate((video) => video.videoWidth), 640, "actual VieSign media loaded");
      assert.equal(await vieVideo.evaluate((video) => video.controls), false, "playback controls are kept outside the mask");
      await vieSignOption.getByRole("button", { name: "Phát video" }).click();
      const vieHandle = await vieVideo.elementHandle();
      await page.waitForFunction((video) => video.currentTime > 0.1, vieHandle);
      await vieSignOption.getByRole("button", { name: "Tạm dừng" }).click();
      const seek = vieSignOption.getByRole("slider", { name: "Vị trí phát video" });
      await seek.press("Home");
      for (let step = 0; step < 8; step += 1) await seek.press("ArrowRight");
      await page.waitForFunction((video) => !video.seeking && Math.abs(video.currentTime - 0.8) < 0.15, vieHandle);
      await vieHandle.dispose();
      if (screenshotDir) await vieSignOption.screenshot({ path: path.join(screenshotDir, "LEARN-L-VieSign-video-masked.png") });
    }
    assert.equal(await choiceOptions.nth(3).getByTestId("sign-video-answer-mask").count(), 4);
    await assertMaskMatchesVideoFrame(choiceOptions.nth(3), "VIDEO_CHOICE option 3 (legacy top mask)");
    await assertMaskMatchesVideoFrame(choiceOptions.nth(3), "VIDEO_CHOICE option 3 (legacy bottom mask)", VIESIGN_MASKS[1], "rgb(25, 73, 157)", 3);
    await runAxe(page, "choice-per-option-mask-1440-light");

    // Q2 omits question.answerMasked (old backend) -> must fail closed and mask both question video and options
    await page.getByRole("button", { name: "Câu tiếp theo" }).click();
    await page.getByRole("heading", { name: /Câu 2 \/ 2/ }).waitFor();
    assert.equal(await optQuestionCard.getByTestId("sign-video-answer-mask").count(), 4);
    await assertMaskMatchesVideoFrame(optQuestionCard, "VIDEO_CHOICE Q2 (legacy top mask)");
    const legacyOptionMasks = await page.locator(".quiz-option-btn").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-answer-masked")),
    );
    assert.deepEqual(legacyOptionMasks, ["true", "true", "true", "true"], "legacy options without answerMasked fail closed");

    // 7. Empty state on Hub ("Hôm nay không có từ cần ôn") + reduced-motion check
    await page.setViewportSize({ width: 1440, height: 900 });
    forceEmptyDue = true;
    await page.goto(`${site}/app/tu-dien/on-tap`);
    await page.getByTestId("review-hub-empty").filter({ hasText: "Hôm nay không có từ cần ôn" }).waitFor();
    await runAxe(page, "review-hub-empty-1440-light");
    await shot(page, "LEARN-L-08-hub-empty-1440-light");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const backTransition = await page.evaluate(() =>
      getComputedStyle(document.querySelector(".review-back-link")).transitionDuration,
    );
    assert.equal(backTransition, "0s", "prefers-reduced-motion disables transitions");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // 8. Session expiry redirects cleanly to /dang-nhap
    allowExpectedStatus = true;
    expireSession = true;
    await page.reload();
    await page.waitForURL((u) => u.pathname === "/dang-nhap");
    allowExpectedStatus = false;

    assert.deepEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join("; ")}`);
    assert.deepEqual(consoleErrors, [], `unexpected console errors: ${consoleErrors.join("; ")}`);
    console.log(
      "PASS: review-quiz E2E (hub due/empty/error, VIDEO_CHOICE & VIDEO_RECALL, QIPEDC and VieSign answer masks, legacy fallback, hint/check/assess, backend grading, 1/3/7/14/30 ladder, 409 QUIZ_REQUIRED cleared, Continue next batch, session expiry, light/dark 1440/390, axe 0 violations, reduced-motion).",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
