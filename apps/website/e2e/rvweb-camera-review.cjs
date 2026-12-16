// Mocked camera + template E2E for RVWEB:
// 1) End-of-topic "Ôn theo câu" (ordered word chips: camera template match + self-check fallback) + no-sentences fallback
// 2) Review Hub + CAMERA Review Quiz (word prompt -> camera OFF -> Bật camera -> template match -> reveal video -> SRS submit)
// 3) Combined Today Review ("Ôn kết hợp" default, interleaving word camera recall + sentence items)
// Set RVWEB_AFTER_SCREENSHOTS=1 to save Image/RVWEB-after-*.png at 360px and 1440px.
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

const { chromium } = require(process.env.W3_PLAYWRIGHT || findNpxModule("playwright") || "playwright");
const chromePath =
  process.env.W3_CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3197";
const captureAfter = process.env.RVWEB_AFTER_SCREENSHOTS === "1";
const outDir = process.env.RVWEB_SCREENSHOT_DIR || "E:/WorkSpace/SignVoice/Image";

const topicId = "1123456789abcdef01234567";
const topicNoSentencesId = "1123456789abcdef01234569";
const userId = "2123456789abcdef01234567";
const cameraQuizId = "3123456789abcdef01234567";
const unitId1 = "5123456789abcdef01234567";
const exerciseId1 = "6123456789abcdef01234567";
const todayQuizId = "7123456789abcdef01234567";

const d1PackedFixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../lib/sign-practice/__fixtures__/d1-packed.json"), "utf8"),
);
const pythonGoldenFixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../lib/sign-practice/__fixtures__/python-golden.json"), "utf8"),
);
const jpgFixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));
const mp4Fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));

function buildGoldenFrameSeed() {
  const unpack = (b64) => {
    const bytes = Buffer.from(b64, "base64");
    const out = [];
    for (let i = 0; i < bytes.length; i += 8) out.push(bytes.readDoubleLE(i));
    return out;
  };
  const hands = unpack(pythonGoldenFixture.handsF64LE);
  const pose = unpack(pythonGoldenFixture.poseF64LE);
  return Array.from({ length: 8 }, (_, t) => ({
    hands: [0, 1].map((s) =>
      Array.from({ length: 21 }, (_, j) => hands.slice(t * 126 + s * 63 + j * 3, t * 126 + s * 63 + j * 3 + 3)),
    ),
    pose: Array.from({ length: 33 }, (_, j) => pose.slice(t * 132 + j * 4, t * 132 + j * 4 + 4)),
  }));
}

const goldenSeedFrames = buildGoldenFrameSeed();
const templateSha = crypto.createHash("sha256").update(JSON.stringify(d1PackedFixture)).digest("hex");

function makeWords() {
  const defs = [
    { id: "000000000000000000000001", word: "Xin chào", def: "Lời chào thân thiện khi gặp mặt.", stage: "REVIEW", hasTemplate: true },
    { id: "000000000000000000000002", word: "Cảm ơn", def: "Bày tỏ lòng biết ơn.", stage: "REVIEW", hasTemplate: false },
    { id: "000000000000000000000003", word: "Xin lỗi", def: "Bày tỏ sự áy náy.", stage: "REMEMBERED", hasTemplate: true },
    { id: "000000000000000000000004", word: "Tạm biệt", def: "Lời chào khi chia tay.", stage: "REMEMBERED", hasTemplate: true },
  ];
  return defs.map((item, idx) => {
    const hash = (idx + 1).toString(16).padStart(64, "0");
    return {
      _id: item.id,
      word: item.word,
      definition: item.def,
      usageExample: `${item.word}, rất vui được gặp bạn.`,
      notes: "Giơ tay phải ngang vai.",
      thumbnailUrl: `/sign-media/${hash}-3.jpg`,
      imageUrls: [`/sign-media/${hash}-1.jpg`, `/sign-media/${hash}-3.jpg`],
      videoUrl: `/sign-media/${hash}.mp4`,
      stage: item.stage,
      cameraStatus: "PASSED",
      bestScore: 0.9,
      signTemplate: item.hasTemplate
        ? { status: "READY", url: `/sign-media/tpl/${hash}.json`, version: "1", hash: templateSha }
        : null,
    };
  });
}

async function injectCameraAndWorkerMock(context) {
  await context.addInitScript(({ user, seedFrames }) => {
    localStorage.setItem("flutter.user_id", JSON.stringify(user));
    localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
    localStorage.setItem("signvoice.member", JSON.stringify(user));

    const fixture = (window.__rvwebFixture = { openCount: 0, tracksStopped: 0, generation: 0 });

    navigator.mediaDevices = navigator.mediaDevices || {};
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.audio) throw new Error("Audio must never be requested");
      fixture.openCount += 1;
      fixture.generation += 1;
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext("2d");
      let tick = 0;
      const draw = () => {
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(0, 0, 640, 480);
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect((tick * 10) % 580, 200, 50, 50);
        tick += 1;
      };
      draw();
      const timer = setInterval(draw, 50);
      const stream = canvas.captureStream(20);
      for (const track of stream.getTracks()) {
        const origStop = track.stop.bind(track);
        track.stop = () => {
          clearInterval(timer);
          fixture.tracksStopped += 1;
          return origStop();
        };
      }
      return stream;
    };

    class FixtureWorker {
      constructor() {
        this.terminated = false;
        this.frameIndex = 0;
        this.generation = 0;
        this.onmessage = null;
        this.onerror = null;
        this.onmessageerror = null;
      }
      postMessage(msg) {
        if (this.terminated) return;
        if (msg.type === "init") {
          setTimeout(() => {
            if (this.terminated) return;
            this.onmessage?.({
              data: { id: msg.id, type: "ready", ready: { delegate: "CPU" } },
            });
          }, 20);
          return;
        }
        if (msg.type === "frame") {
          try {
            msg.frame?.close?.();
          } catch {}
          if (this.generation !== fixture.generation) {
            this.generation = fixture.generation;
            this.frameIndex = 0;
          }
          const recording = Boolean(document.querySelector('[data-testid="camera-recall-recording-hud"]'));
          const idx = recording ? this.frameIndex++ : 0;
          const ts = 1000 + idx * 100;
          const clampedIdx = Math.min(idx, 15);
          const tNorm = clampedIdx / 15;
          const gPos = tNorm * (seedFrames.length - 1);
          const lo = Math.floor(gPos);
          const hi = Math.ceil(gPos);
          const frac = gPos - lo;
          const a = seedFrames[lo];
          const b = seedFrames[hi];
          const hands = [0, 1].map((s) =>
            a.hands[s].map((pt, pIdx) => [
              pt[0] + (b.hands[s][pIdx][0] - pt[0]) * frac,
              pt[1] + (b.hands[s][pIdx][1] - pt[1]) * frac,
              pt[2] + (b.hands[s][pIdx][2] - pt[2]) * frac,
            ]),
          );
          const pose = a.pose.map((pt, pIdx) => [
            pt[0] + (b.pose[pIdx][0] - pt[0]) * frac,
            pt[1] + (b.pose[pIdx][1] - pt[1]) * frac,
            pt[2] + (b.pose[pIdx][2] - pt[2]) * frac,
            pt[3],
          ]);
          setTimeout(() => {
            if (this.terminated) return;
            this.onmessage?.({
              data: { id: msg.id, type: "result", frame: { timestampMs: ts, hands, pose } },
            });
          }, 8);
        }
      }
      terminate() {
        this.terminated = true;
      }
    }
    window.Worker = FixtureWorker;
  }, { user: userId, seedFrames: goldenSeedFrames });
}

async function setupApiRoutes(page, state) {
  const words = state.words;
  await page.route("**/sign-media/*.jpg", (route) => route.fulfill({ contentType: "image/jpeg", body: jpgFixture }));
  await page.route("**/sign-media/*.mp4", (route) => route.fulfill({ contentType: "video/mp4", body: mp4Fixture }));
  await page.route("**/sign-media/tpl/*.json", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(d1PackedFixture) }),
  );

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const ep = url.pathname;
    const method = req.method();

    if (ep.endsWith("/auth/refresh")) return route.fulfill({ json: { success: true, data: { accessToken: "fixture-token" } } });
    if (ep.endsWith("/auth/me")) return route.fulfill({ json: { success: true, data: { id: userId, displayName: "Người học", isGuest: false, role: "USER" } } });
    if (ep.endsWith("/notifications")) return route.fulfill({ json: { success: true, data: { items: [], unread: 0 } } });
    if (ep.endsWith("/users/settings")) return route.fulfill({ json: { success: true, data: {} } });
    if (ep.endsWith("/users/me/deletion-request")) return route.fulfill({ json: { success: true, data: { status: "NONE" } } });
    if (ep.endsWith("/navigation/counts")) return route.fulfill({ json: { success: true, data: { review: 2, sentences: 1, mistakes: 0 } } });

    if (ep.endsWith("/learning/camera-policy")) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            enabled: true,
            thresholds: { score: 0.5, quality: 0.5 },
            scorerVersion: "landmark-dtw-v2",
            requiredForProgress: false,
            bypassReasons: ["NO_CAMERA", "PERMISSION_DENIED", "ACCESSIBILITY", "NO_TEMPLATE", "DEVICE_UNSUPPORTED"],
            allowedTemplateStatuses: ["READY"],
          },
        },
      });
    }

    if (ep.includes("/camera-attempts") && method === "POST") {
      state.cameraAttempts.push(JSON.parse(req.postData() || "{}"));
      return route.fulfill({ json: { success: true, data: { passed: true, bypass: false, bestScore: 0.95, unlocked: true } } });
    }

    if (ep.includes("/words/") && ep.endsWith("/progress") && method === "PATCH") {
      return route.fulfill({ json: { success: true, data: { stage: "REMEMBERED" } } });
    }

    if (ep.endsWith(`/learning/topics/${topicId}/cursor`) || ep.endsWith(`/learning/topics/${topicNoSentencesId}/cursor`)) {
      return route.fulfill({ json: { success: true, data: { entryId: words[3]._id, page: 1, ordinal: 3, pageSize: 20, version: 1 } } });
    }

    if (ep.endsWith(`/learning/topics/${topicId}`) || ep.endsWith(`/learning/topics/${topicNoSentencesId}`)) {
      const tid = ep.endsWith(topicNoSentencesId) ? topicNoSentencesId : topicId;
      return route.fulfill({
        json: {
          success: true,
          data: {
            topic: { _id: tid, name: tid === topicNoSentencesId ? "Chủ đề chưa có câu" : "Giao tiếp và câu hỏi" },
            enrolled: true,
            items: words,
            summary: { total: 4, learning: 0, remembered: 2, review: 2 },
            pagination: { page: 1, pages: 1, total: 4, limit: 20 },
          },
        },
      });
    }

    if (ep.endsWith(`/learning/topics/${topicId}/sentences`)) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            units: [
              {
                id: unitId1,
                topicId,
                order: 1,
                title: "Bài học câu 1",
                type: "SENTENCE",
                contentVersion: 1,
                locked: false,
                lockReason: null,
                unlock: { required: 2, remembered: 2, threshold: 2 },
                availableExerciseTypes: ["ARRANGE_SIGNS", "WATCH_AND_PICK_MEANING"],
                progress: { seen: true, meaningCorrect: false, orderCorrect: false, attempts: 0, firstTryCorrect: 0, nextReviewAt: null },
                videoUrl: words[0].videoUrl,
              },
            ],
            summary: { total: 1, unlocked: 1, seen: 1, meaningCorrect: 0, due: 1 },
          },
        },
      });
    }

    if (ep.endsWith(`/learning/topics/${topicNoSentencesId}/sentences`)) {
      return route.fulfill({
        json: { success: true, data: { units: [], summary: { total: 0, unlocked: 0, seen: 0, meaningCorrect: 0, due: 0 } } },
      });
    }

    if (ep.endsWith("/learning/sentences/review-due")) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            units: [
              {
                id: unitId1,
                topicId,
                order: 1,
                title: "Bài học câu 1",
                type: "SENTENCE",
                contentVersion: 1,
                locked: false,
                lockReason: null,
                unlock: { required: 2, remembered: 2, threshold: 2 },
                availableExerciseTypes: ["ARRANGE_SIGNS"],
                progress: { seen: true, meaningCorrect: true, orderCorrect: false, attempts: 1, firstTryCorrect: 1, nextReviewAt: new Date(Date.now() - 3600_000).toISOString() },
                videoUrl: words[0].videoUrl,
              },
            ],
            summary: { due: 1 },
            limit: 30,
          },
        },
      });
    }

    if (ep.endsWith(`/learning/sentences/${unitId1}/exercises`) && method === "POST") {
      return route.fulfill({
        status: 201,
        json: {
          success: true,
          data: {
            exerciseId: exerciseId1,
            unitId: unitId1,
            contentVersion: 1,
            type: "ARRANGE_SIGNS",
            videoUrl: words[0].videoUrl,
            options: [
              { id: words[0]._id, text: words[0].word },
              { id: words[1]._id, text: words[1].word },
            ],
            expiresAt: new Date(Date.now() + 1800_000).toISOString(),
          },
        },
      });
    }

    if (ep.endsWith("/learning/progress")) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            items: [{ topic: { _id: topicId, name: "Giao tiếp và câu hỏi" }, summary: { total: 20, learning: 4, remembered: 12, review: 2 } }],
            summary: { total: 20, learning: 4, remembered: 12, review: 2 },
            pagination: { page: 1, pages: 1, total: 1 },
          },
        },
      });
    }

    if (ep.endsWith(`/learning/topics/${topicId}/quiz`) && method === "POST") {
      const body = JSON.parse(req.postData() || "{}");
      assert.equal(body.format, "CAMERA", "Topic review must start in CAMERA format");
      return route.fulfill({ json: { success: true, data: state.cameraQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${cameraQuizId}`) && method === "GET") {
      return route.fulfill({ json: { success: true, data: state.cameraQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${cameraQuizId}/captures`) && method === "PATCH") {
      const body = JSON.parse(req.postData() || "{}");
      state.captures.push(body);
      const q = state.cameraQuiz.questions.find((item) => item.entryId === body.entryId);
      if (q) q.recognizedLabel = body.recognizedLabel;
      return route.fulfill({ json: { success: true, data: state.cameraQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${cameraQuizId}/submit`) && method === "POST") {
      state.cameraQuiz.status = "COMPLETED";
      state.cameraQuiz.result = {
        source: "sign-ai-camera",
        score: 10,
        total: 2,
        feedback: "Kết quả được đối chiếu với ký hiệu camera nhận diện cho từng từ.",
        items: [
          { entryId: words[0]._id, topicId, word: words[0].word, recognizedLabel: words[0].word, score: 10, feedback: "Camera nhận diện đúng ký hiệu.", stage: "REMEMBERED", applied: true, reviewStep: 2 },
          { entryId: words[1]._id, topicId, word: words[1].word, recognizedLabel: words[1].word, score: 10, feedback: "Camera nhận diện đúng ký hiệu.", stage: "REMEMBERED", applied: true, reviewStep: 2 },
        ],
      };
      return route.fulfill({ json: { success: true, data: state.cameraQuiz } });
    }

    if (ep.endsWith("/learning/review/queue")) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            items: [
              { type: "WORD", entryId: words[0]._id, topicId, topicTitle: "Giao tiếp và câu hỏi", word: words[0].word, stage: "REVIEW", dueAt: new Date(Date.now() - 3600_000).toISOString(), stubborn: true },
              { type: "WORD", entryId: words[1]._id, topicId, topicTitle: "Giao tiếp và câu hỏi", word: words[1].word, stage: "REVIEW", dueAt: new Date(Date.now() - 1800_000).toISOString(), stubborn: false },
              { type: "SENTENCE", entryId: null, unitId: unitId1, topicId, topicTitle: "Giao tiếp và câu hỏi", word: "Bài học câu 1", stage: "REVIEW", dueAt: new Date(Date.now() - 1200_000).toISOString(), stubborn: false },
            ],
            counts: { words: 2, sentences: 1, total: 3, reviewedToday: 2, remaining: 8 },
            dailyLimit: 10,
            timeZone: "Asia/Ho_Chi_Minh",
            date: "2026-12-16",
            estimatedMinutes: 2,
            degraded: false,
            message: "Chọn thời lượng để ôn các từ và câu đến hạn.",
          },
        },
      });
    }

    if (ep.endsWith("/learning/review/start") && method === "POST") {
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${todayQuizId}/check`) && method === "POST") {
      const body = JSON.parse(req.postData() || "{}");
      state.todayChecks.push(body);
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${todayQuizId}/assessment`) && method === "POST") {
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${todayQuizId}/submit`) && method === "POST") {
      state.todaySubmitted = true;
      state.todayQuiz.status = "COMPLETED";
      state.todayQuiz.result = { source: "video-recall", score: 10, total: 2, feedback: "", items: [] };
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    return route.fulfill({ json: { success: true, data: {} } });
  });
}

function createInitialState() {
  const words = makeWords();
  return {
    words,
    cameraAttempts: [],
    captures: [],
    todayChecks: [],
    todaySubmitted: false,
    cameraQuiz: {
      _id: cameraQuizId,
      topicId,
      status: "DRAFT",
      kind: "CAMERA",
      questions: [
        {
          entryId: words[0]._id,
          topicId,
          word: words[0].word,
          aliases: [],
          prompt: `Hãy thực hiện ký hiệu “${words[0].word}” trước camera.`,
          videoUrl: words[0].videoUrl,
          thumbnailUrl: words[0].thumbnailUrl,
          imageUrls: words[0].imageUrls,
          answerMasked: false,
          answerMaskKind: null,
          recognizedLabel: "",
        },
        {
          entryId: words[1]._id,
          topicId,
          word: words[1].word,
          aliases: [],
          prompt: `Hãy thực hiện ký hiệu “${words[1].word}” trước camera.`,
          videoUrl: words[1].videoUrl,
          thumbnailUrl: words[1].thumbnailUrl,
          imageUrls: words[1].imageUrls,
          answerMasked: false,
          answerMaskKind: null,
          recognizedLabel: "",
        },
      ],
      result: null,
      libraryChanged: false,
      grading: false,
      createdAt: new Date().toISOString(),
    },
    todayQuiz: {
      _id: todayQuizId,
      status: "DRAFT",
      kind: "VIDEO_RECALL",
      answers: ["", ""],
      questions: [
        { entryId: words[0]._id, topicId, prompt: "Ký hiệu này có nghĩa là gì?", videoUrl: words[0].videoUrl, thumbnailUrl: words[0].thumbnailUrl, imageUrls: [], answerMasked: true, answerMaskKind: null, hint: null, response: null },
        { entryId: words[1]._id, topicId, prompt: "Ký hiệu này có nghĩa là gì?", videoUrl: words[1].videoUrl, thumbnailUrl: words[1].thumbnailUrl, imageUrls: [], answerMasked: true, answerMaskKind: null, hint: null, response: null },
      ],
      result: null,
      libraryChanged: false,
      grading: false,
      createdAt: new Date().toISOString(),
    },
  };
}

async function runCameraWord(page) {
  // Camera MUST stay OFF until user clicks "Bật camera"
  await page.getByTestId("camera-recall-launchpad").waitFor();
  await page.getByTestId("camera-recall-privacy").waitFor();
  const opensBefore = await page.evaluate(() => window.__rvwebFixture.openCount);
  await page.getByTestId("camera-recall-open-btn").click();
  await page.getByTestId("camera-recall-record-btn").waitFor();
  const opensAfter = await page.evaluate(() => window.__rvwebFixture.openCount);
  assert.ok(opensAfter > opensBefore, "getUserMedia must only open after tapping Bật camera");
  await page.waitForFunction(() => {
    const btn = document.querySelector('[data-testid="camera-recall-record-btn"]');
    return btn && !btn.disabled;
  }, { timeout: 15000 });
  await page.getByTestId("camera-recall-record-btn").click();
  await page.getByTestId("camera-recall-countdown").waitFor();
  await page.getByTestId("camera-recall-recording-hud").waitFor({ timeout: 10000 });
  await page.getByTestId("camera-recall-result").waitFor({ timeout: 25000 });
}

(async () => {
  if (captureAfter) fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });
  try {
    // Core functional E2E at 1440px
    {
      const state = createInitialState();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
      await injectCameraAndWorkerMock(context);
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      await setupApiRoutes(page, state);

      // 1. End-of-topic "Ôn theo câu"
      await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicId}&word=${state.words[3]._id}`, { waitUntil: "networkidle" });
      await page.getByTestId("study-next-lesson-btn").click();
      await page.getByTestId("topic-sentence-practice").waitFor();
      await page.getByTestId("sentence-word-chips").waitFor();
      assert.equal(await page.locator('input[type="text"]').count(), 0, "End-of-topic practice must have no text input");
      assert.equal(await page.getByTestId("study-text-choices").count(), 0, "End-of-topic practice must have no multiple choice");

      if (captureAfter) {
        await page.screenshot({ path: path.join(outDir, "RVWEB-after-topic-practice-1440.png"), fullPage: true });
      }

      // Sign Word 1 ("Xin chào", has template) via mocked camera + template matcher
      await runCameraWord(page);
      await page.getByTestId("camera-recall-reference-video").waitFor();
      assert.equal(await page.getByTestId("sentence-chip-0").getAttribute("data-status"), "passed");
      await page.getByTestId("camera-recall-continue-btn").click();
      // Advances in order to Word 2 ("Cảm ơn", NO template -> self-check fallback)
      await page.getByTestId("camera-recall-fallback-banner").waitFor();
      assert.equal(await page.getByTestId("sentence-chip-0").getAttribute("data-status"), "passed");
      assert.equal(await page.getByTestId("sentence-chip-1").getAttribute("data-status"), "active");
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();

      // Sentence completes -> advance to summary
      await page.getByTestId("sentence-camera-result").waitFor();
      await page.getByTestId("sentence-camera-next-btn").click();
      await page.getByTestId("topic-sentence-summary").waitFor();
      assert.ok(state.cameraAttempts.length >= 1, "Camera attempt should be sent for template-matched word");

      // 1b. Topic with NO sentences -> falls back to camera recall of topic words
      await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicNoSentencesId}&word=${state.words[3]._id}`, { waitUntil: "networkidle" });
      await page.getByTestId("study-next-lesson-btn").click();
      await page.getByTestId("topic-word-camera-practice").waitFor();
      await page.getByTestId("topic-no-sentences-fallback").waitFor();
      assert.equal(await page.getByTestId("study-text-choices").count(), 0, "No-sentence fallback must not show multiple choice");

      // 2. Review Hub + CAMERA Review Quiz
      await page.goto(`${site}/app/tu-dien/on-tap`, { waitUntil: "networkidle" });
      await page.getByTestId("review-hub").waitFor();
      await page.getByTestId("review-hub-combined-cta").waitFor();
      assert.equal(await page.locator('[aria-pressed]').count(), 0, "Review Hub must not show choose-answer/typing mode picker");
      if (captureAfter) {
        await page.screenshot({ path: path.join(outDir, "RVWEB-after-review-hub-1440.png"), fullPage: true });
      }

      await page.getByTestId("review-topic-start-btn").first().click();
      await page.getByTestId("review-quiz-attempt").waitFor();
      assert.equal(await page.getByTestId("review-quiz-attempt").getAttribute("data-kind"), "CAMERA");
      assert.equal(await page.getByTestId("camera-recall-reference-video").count(), 0, "Reference video must be hidden before signing");
      if (captureAfter) {
        await page.screenshot({ path: path.join(outDir, "RVWEB-after-review-quiz-1440.png"), fullPage: true });
      }

      // Sign question 1 with camera -> reveals reference video -> continue
      await runCameraWord(page);
      await page.getByTestId("camera-recall-reference-video").waitFor();
      await page.getByTestId("camera-recall-continue-btn").click();

      // Question 2 has no template -> self-check fallback -> Đúng -> submit SRS
      await page.getByTestId("camera-recall-fallback-banner").waitFor();
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("camera-recall-continue-btn").click();
      await page.getByTestId("review-quiz-result").waitFor();
      assert.equal(state.captures.length, 2, "Both CAMERA review questions must persist captures");

      // 3. Today Review ("Ôn kết hợp" default)
      await page.goto(`${site}/app/tu-dien/on-tap/hom-nay`, { waitUntil: "networkidle" });
      await page.getByTestId("today-review-page").waitFor();
      assert.equal(await page.getByTestId("today-mode-combined").getAttribute("aria-pressed"), "true", "Ôn kết hợp must be the default");
      assert.equal(await page.getByTestId("today-format-choice").count(), 0, "Choice format must be removed from Ôn hôm nay");
      assert.equal(await page.getByTestId("today-format-recall").count(), 0, "Typing format must be removed from Ôn hôm nay");
      if (captureAfter) {
        await page.screenshot({ path: path.join(outDir, "RVWEB-after-today-review-1440.png"), fullPage: true });
      }

      await page.getByTestId("today-review-start-btn").click();
      await page.getByTestId("combined-review-session").waitFor();
      assert.equal(await page.getByTestId("combined-review-session").getAttribute("data-item-kind"), "word");
      // Complete item 1 (word 1 via camera)
      await runCameraWord(page);
      await page.getByTestId("camera-recall-continue-btn").click();
      // Complete item 2 (word 2 via self-check)
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("camera-recall-continue-btn").click();
      // Item 3 is interleaved SENTENCE!
      assert.equal(await page.getByTestId("combined-review-session").getAttribute("data-item-kind"), "sentence");
      await page.getByTestId("sentence-word-chips").waitFor();
      // Self-check word 1 in sentence (manual switch) and word 2 (no template)
      await page.getByTestId("camera-recall-selfcheck-btn").click();
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("sentence-camera-next-btn").click();
      await page.getByTestId("combined-review-summary").waitFor();
      assert.equal(state.todaySubmitted, true, "Combined session must submit backing SRS word quiz");

      await context.close();
    }

    // Mobile 360px AFTER screenshots + layout check
    if (captureAfter) {
      const state = createInitialState();
      const context = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce" });
      await injectCameraAndWorkerMock(context);
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      await setupApiRoutes(page, state);

      await page.goto(`${site}/app/tu-dien/on-tap`, { waitUntil: "networkidle" });
      await page.getByTestId("review-hub").waitFor();
      await page.screenshot({ path: path.join(outDir, "RVWEB-after-review-hub-360.png"), fullPage: true });

      await page.goto(`${site}/app/tu-dien/on-tap/hom-nay`, { waitUntil: "networkidle" });
      await page.getByTestId("today-review-page").waitFor();
      await page.screenshot({ path: path.join(outDir, "RVWEB-after-today-review-360.png"), fullPage: true });

      await page.goto(`${site}/app/tu-dien/on-tap/${cameraQuizId}`, { waitUntil: "networkidle" });
      await page.getByTestId("review-quiz-attempt").waitFor();
      await page.screenshot({ path: path.join(outDir, "RVWEB-after-review-quiz-360.png"), fullPage: true });

      await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicId}&word=${state.words[3]._id}`, { waitUntil: "networkidle" });
      await page.getByTestId("study-next-lesson-btn").click();
      await page.getByTestId("topic-sentence-practice").waitFor();
      await page.screenshot({ path: path.join(outDir, "RVWEB-after-topic-practice-360.png"), fullPage: true });

      await context.close();
    }

    console.log("RVWEB mocked camera/template E2E PASSED.");
  } finally {
    await browser.close();
  }
})();
