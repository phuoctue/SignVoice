// Mocked camera + template E2E for RVWEB-FIX1 against RVBE contracts:
// 1) End-of-topic "Ôn theo câu" via GET /topics/:id/sentences/camera + POST /sentences/:id/camera-review (no ARRANGE_SIGNS, no PATCH promotion on self-check)
// 2) Review Hub + CAMERA Review Quiz via sequential POST /camera-attempts -> PATCH /quizzes/:id/captures (cameraAttemptId / selfCheck, empty recognizedLabel, page>=2 DTO template)
// 3) Combined Today Review via POST /review/start {format:"CAMERA", includeSentences:true} with mixed WORD + SENTENCE questions + full SRS submit
// 4) /app/tu-dien/on-tap/cau renders camera sentence review (zero multiple choice) + layout/shortcut assertions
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
const crossTopicId = "1123456789abcdef01234568";
const topicNoSentencesId = "1123456789abcdef01234569";
const userId = "2123456789abcdef01234567";
const cameraQuizId = "3123456789abcdef01234567";
const unitId1 = "5123456789abcdef01234567";
const unitIdHw = "5123456789abcdef01234568";
const todayQuizId = "7123456789abcdef01234567";
const assignmentId = "8123456789abcdef01234567";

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
    { id: "000000000000000000000001", word: "Xin chào", def: "Lời chào thân thiện khi gặp mặt.", stage: "LEARNING", hasTemplate: true },
    { id: "000000000000000000000002", word: "Cảm ơn", def: "Bày tỏ lòng biết ơn.", stage: "LEARNING", hasTemplate: false },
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

function makeCameraSentenceUnit(words, progressAttempts = 0, overrides = {}) {
  return {
    id: overrides.id || unitId1,
    topicId,
    order: 1,
    title: "Bài học câu 1",
    type: "SENTENCE",
    contentVersion: 3,
    locked: false,
    lockReason: null,
    unlock: { required: 2, remembered: 2, threshold: 2 },
    availableExerciseTypes: ["ARRANGE_SIGNS", "WATCH_AND_PICK_MEANING"],
    progress: overrides.progress === undefined ? {
      seen: true,
      meaningCorrect: true,
      orderCorrect: false,
      attempts: progressAttempts,
      firstTryCorrect: progressAttempts > 0 ? 1 : 0,
      nextReviewAt: new Date(Date.now() - 3600_000).toISOString(),
    } : overrides.progress,
    videoUrl: words[0].videoUrl,
    reviewStatus: "OWNER_APPROVED",
    orderReviewStatus: "OWNER_APPROVED",
    orderApproved: true,
    vietnameseMeaning: overrides.vietnameseMeaning || "Xin chào, cảm ơn bạn.",
    progressAttempts,
    words: [
      {
        entryId: words[0]._id,
        topicId: crossTopicId,
        word: words[0].word,
        cameraExempt: false,
        videoUrl: words[0].videoUrl,
        thumbnailUrl: words[0].thumbnailUrl,
        signTemplate: words[0].signTemplate,
      },
      {
        entryId: words[1]._id,
        topicId,
        word: words[1].word,
        cameraExempt: false,
        videoUrl: words[1].videoUrl,
        thumbnailUrl: words[1].thumbnailUrl,
        signTemplate: null,
      },
    ],
  };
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
            requiredForProgress: true,
            bypassReasons: ["NO_CAMERA", "PERMISSION_DENIED", "ACCESSIBILITY", "NO_TEMPLATE", "DEVICE_UNSUPPORTED"],
            allowedTemplateStatuses: ["READY"],
          },
        },
      });
    }

    if (ep.includes("/camera-attempts") && method === "POST") {
      const topicMatch = ep.match(/\/topics\/([a-f0-9]{24})\/camera-attempts$/i);
      const postedTopicId = topicMatch ? topicMatch[1].toLowerCase() : "";
      const body = JSON.parse(req.postData() || "{}");
      state.cameraAttempts.push({ ...body, topicId: postedTopicId });
      return route.fulfill({ json: { success: true, data: { passed: body.outcome === "PASS", bypass: false, bestScore: body.score, unlocked: true } } });
    }

    if (ep.includes("/words/") && ep.endsWith("/progress") && method === "PATCH") {
      const match = ep.match(/\/words\/([a-f0-9]{24})\/progress$/i);
      const entryId = match ? match[1].toLowerCase() : "";
      state.wordPromotions.push({ entryId, body: JSON.parse(req.postData() || "{}") });
      // B3 anti-cheat: must only promote AFTER a persisted camera PASS attempt for this entryId.
      assert.ok(
        state.cameraAttempts.some((a) => a.entryId === entryId && a.outcome === "PASS"),
        `PATCH /words/${entryId}/progress must never be called without a persisted camera PASS receipt`,
      );
      return route.fulfill({ json: { success: true, data: { stage: "REMEMBERED" } } });
    }

    if (ep.endsWith(`/learning/topics/${topicId}/cursor`) || ep.endsWith(`/learning/topics/${topicNoSentencesId}/cursor`)) {
      return route.fulfill({ json: { success: true, data: { entryId: words[3]._id, page: 1, ordinal: 3, pageSize: 20, version: 1 } } });
    }

    if (ep.endsWith(`/learning/topics/${topicId}`) || ep.endsWith(`/learning/topics/${topicNoSentencesId}`)) {
      const tid = ep.endsWith(topicNoSentencesId) ? topicNoSentencesId : topicId;
      const hwItems = url.searchParams.get("assignmentId") === assignmentId
        ? words.slice(0, 2).map((w) => ({ ...w, stage: "REMEMBERED" }))
        : words;
      return route.fulfill({
        json: {
          success: true,
          data: {
            topic: { _id: tid, name: tid === topicNoSentencesId ? "Chủ đề chưa có câu" : "Giao tiếp và câu hỏi" },
            enrolled: true,
            items: hwItems,
            summary: { total: hwItems.length, learning: 0, remembered: hwItems.length, review: 2 },
            pagination: { page: 1, pages: 1, total: hwItems.length, limit: 20 },
          },
        },
      });
    }

    // B1 + RVBE-FIX1: Dedicated camera-sentence endpoint (supports optional ?assignmentId= for partial-topic homework).
    if (ep.endsWith(`/learning/topics/${topicId}/sentences/camera`)) {
      const aid = url.searchParams.get("assignmentId");
      state.cameraSentenceListQueries.push(url.search);
      if (aid) {
        assert.equal(aid, assignmentId, "Unexpected assignmentId on /sentences/camera");
        return route.fulfill({
          json: {
            success: true,
            data: {
              units: [
                makeCameraSentenceUnit(words, 0, {
                  id: unitIdHw,
                  progress: null,
                  vietnameseMeaning: "Bài giao: Xin chào, cảm ơn bạn.",
                }),
              ],
              summary: { total: 1, unlocked: 1, seen: 0, meaningCorrect: 0, due: 0 },
            },
          },
        });
      }
      assert.equal(url.search, "", "/topics/:id/sentences/camera must not pass unexpected query params");
      return route.fulfill({
        json: {
          success: true,
          data: {
            units: [makeCameraSentenceUnit(words, 0)],
            summary: { total: 1, unlocked: 1, seen: 1, meaningCorrect: 1, due: 1 },
          },
        },
      });
    }

    if (ep.endsWith(`/learning/topics/${topicNoSentencesId}/sentences/camera`)) {
      return route.fulfill({
        json: { success: true, data: { units: [], summary: { total: 0, unlocked: 0, seen: 0, meaningCorrect: 0, due: 0 } } },
      });
    }

    if (ep.endsWith("/learning/sentences/camera-review-due")) {
      return route.fulfill({
        json: {
          success: true,
          data: {
            units: [makeCameraSentenceUnit(words, 1)],
            summary: { due: 1 },
            limit: 30,
          },
        },
      });
    }

    if (ep.includes("/learning/sentences/") && ep.endsWith("/exercises") && method === "POST") {
      state.forbiddenCalls.push(`${method} ${ep}`);
      return route.fulfill({ status: 400, json: { success: false, message: "ARRANGE_SIGNS must not be called in camera review" } });
    }

    if ((ep.endsWith(`/learning/sentences/${unitId1}/camera-review`) || ep.endsWith(`/learning/sentences/${unitIdHw}/camera-review`)) && method === "POST") {
      const targetUnitId = ep.endsWith(`/learning/sentences/${unitIdHw}/camera-review`) ? unitIdHw : unitId1;
      const body = JSON.parse(req.postData() || "{}");
      state.sentenceReviews.push({ unitId: targetUnitId, ...body });
      assert.equal(body.contentVersion, 3, "sentence camera-review must send contentVersion");
      assert.deepEqual(
        body.words.map((w) => w.entryId),
        [words[0]._id, words[1]._id],
        "sentence camera-review must preserve true word order",
      );
      for (const w of body.words) {
        if (w.source === "CAMERA") {
          const expectedWordTopic = w.entryId === words[0]._id ? crossTopicId : topicId;
          const matchedAttempt = state.cameraAttempts.find(
            (a) =>
              a.attemptId === w.cameraAttemptId &&
              a.entryId === w.entryId &&
              a.topicId === expectedWordTopic &&
              (a.assignmentId || null) === (body.assignmentId || null),
          );
          assert.ok(
            matchedAttempt,
            `CAMERA sentence word ${w.entryId} must reference a persisted cameraAttemptId on word topic ${expectedWordTopic} with matching assignmentId`,
          );
          assert.equal(
            state.consumedReceipts.has(w.cameraAttemptId),
            false,
            `Single-use camera receipt ${w.cameraAttemptId} must never be reused`,
          );
          state.consumedReceipts.add(w.cameraAttemptId);
        } else {
          assert.equal(w.source, "SELF_CHECK");
          assert.ok(["NO_CAMERA", "PERMISSION_DENIED", "NO_TEMPLATE", "CAMERA_DISABLED"].includes(w.bypassReason));
        }
      }
      const cameraPass = body.words.every((w) => w.source === "CAMERA" && w.outcome === "PASS");
      const result = {
        unitId: targetUnitId,
        contentVersion: 3,
        correct: body.words.every((w) => w.outcome === "PASS"),
        cameraPass,
        score: cameraPass ? 10 : 0,
        selfCheck: body.words.some((w) => w.source === "SELF_CHECK"),
        stage: "REMEMBERED",
        reviewStep: 2,
        nextReviewAt: new Date(Date.now() + 86400_000).toISOString(),
        progressAttempts: body.progressAttempts + 1,
        replayed: false,
        applied: true,
      };
      if (body.quizId === todayQuizId) {
        const sq = state.todayQuiz.questions.find((q) => q.type === "SENTENCE" && q.unitId === unitId1);
        if (sq) {
          sq.captured = true;
          sq.capturedAt = new Date().toISOString();
          sq.result = result;
        }
      }
      return route.fulfill({ json: { success: true, data: result } });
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

    if (ep.endsWith(`/learning/quizzes/${todayQuizId}`) && method === "GET") {
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    if ((ep.endsWith(`/learning/quizzes/${cameraQuizId}/captures`) || ep.endsWith(`/learning/quizzes/${todayQuizId}/captures`)) && method === "PATCH") {
      const body = JSON.parse(req.postData() || "{}");
      const targetQuiz = ep.includes(todayQuizId) ? state.todayQuiz : state.cameraQuiz;
      state.captures.push({ quizId: targetQuiz._id, body });
      // B2 & B3 anti-cheat assertions on PATCH /captures:
      assert.equal(body.recognizedLabel, "", "PATCH /captures must never spoof recognizedLabel");
      if (body.cameraAttemptId) {
        assert.equal(body.selfCheck, undefined, "cameraAttemptId must not mix with selfCheck");
        assert.ok(
          state.cameraAttempts.some((a) => a.attemptId === body.cameraAttemptId && a.entryId === body.entryId),
          "cameraAttemptId must already be persisted before PATCH /captures (no concurrent 429)",
        );
        assert.equal(
          state.consumedReceipts.has(body.cameraAttemptId),
          false,
          `Single-use camera receipt ${body.cameraAttemptId} must never be reused on PATCH /captures`,
        );
        state.consumedReceipts.add(body.cameraAttemptId);
      } else {
        assert.equal(body.selfCheck, true, "Non-receipt capture must explicitly set selfCheck: true");
        assert.equal(typeof body.correct, "boolean");
        assert.ok(["NO_CAMERA", "PERMISSION_DENIED", "NO_TEMPLATE", "CAMERA_DISABLED"].includes(body.bypassReason));
      }
      const q = targetQuiz.questions.find((item) => item.entryId === body.entryId);
      if (q) {
        q.captured = true;
        q.capturedAt = new Date().toISOString();
        q.selfCheck = Boolean(body.selfCheck);
        q.correct = body.cameraAttemptId ? true : Boolean(body.correct);
        q.bypassReason = body.bypassReason ?? null;
      }
      return route.fulfill({ json: { success: true, data: targetQuiz } });
    }

    if (ep.endsWith(`/learning/quizzes/${cameraQuizId}/submit`) && method === "POST") {
      state.cameraQuiz.status = "COMPLETED";
      state.cameraQuiz.result = {
        source: "sign-ai-camera",
        score: 5,
        total: 2,
        feedback: "Kết quả được đối chiếu với ký hiệu camera nhận diện cho từng từ.",
        items: [
          { entryId: words[0]._id, topicId, word: words[0].word, recognizedLabel: "", score: 10, feedback: "Camera nhận diện đúng ký hiệu.", stage: "REMEMBERED", applied: true, cameraPass: true, selfCheck: false, correct: true, reviewStep: 2 },
          { entryId: words[1]._id, topicId, word: words[1].word, recognizedLabel: "", score: 0, feedback: "Đã lưu tự đối chiếu; đây không phải kết quả camera đạt.", stage: "REMEMBERED", applied: true, cameraPass: false, selfCheck: true, correct: true, reviewStep: 1 },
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
      const body = JSON.parse(req.postData() || "{}");
      assert.equal(body.format, "CAMERA", "Today review must start in CAMERA format");
      assert.equal(body.includeSentences, true, "Combined review must set includeSentences: true");
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    if ((ep.endsWith(`/learning/quizzes/${todayQuizId}/check`) || ep.endsWith(`/learning/quizzes/${todayQuizId}/assessment`)) && method === "POST") {
      state.forbiddenCalls.push(`${method} ${ep}`);
      return route.fulfill({ status: 400, json: { success: false, message: "Must not spoof VIDEO_RECALL" } });
    }

    if (ep.endsWith(`/learning/quizzes/${todayQuizId}/submit`) && method === "POST") {
      state.todaySubmitted = true;
      state.todayQuiz.status = "COMPLETED";
      state.todayQuiz.result = {
        source: "sign-ai-camera",
        score: 5,
        total: 3,
        feedback: "",
        items: [
          { entryId: words[0]._id, topicId, word: words[0].word, recognizedLabel: "", score: 10, feedback: "Camera nhận diện đúng ký hiệu.", stage: "REMEMBERED", applied: true, cameraPass: true, selfCheck: false, correct: true },
          { entryId: null, unitId: unitId1, type: "SENTENCE", topicId, word: "", score: 0, feedback: "", stage: "REMEMBERED", applied: true, cameraPass: false, selfCheck: true, correct: true },
          { entryId: words[1]._id, topicId, word: words[1].word, recognizedLabel: "", score: 0, feedback: "Đã lưu tự đối chiếu; đây không phải kết quả camera đạt.", stage: "REMEMBERED", applied: true, cameraPass: false, selfCheck: true, correct: true },
        ],
      };
      return route.fulfill({ json: { success: true, data: state.todayQuiz } });
    }

    return route.fulfill({ json: { success: true, data: {} } });
  });
}

function createInitialState() {
  const words = makeWords();
  const sentenceDto = makeCameraSentenceUnit(words, 2);
  return {
    words,
    cameraAttempts: [],
    consumedReceipts: new Set(),
    cameraSentenceListQueries: [],
    wordPromotions: [],
    sentenceReviews: [],
    captures: [],
    forbiddenCalls: [],
    todaySubmitted: false,
    cameraQuiz: {
      _id: cameraQuizId,
      topicId,
      status: "DRAFT",
      kind: "CAMERA",
      questions: [
        {
          type: "WORD",
          entryId: words[0]._id,
          topicId,
          word: words[0].word,
          definition: words[0].definition,
          signTemplate: words[0].signTemplate,
          cameraExempt: false,
          captured: false,
          capturedAt: null,
          selfCheck: false,
          correct: null,
          bypassReason: null,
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
          type: "WORD",
          entryId: words[1]._id,
          topicId,
          word: words[1].word,
          definition: words[1].definition,
          signTemplate: null,
          cameraExempt: false,
          captured: false,
          capturedAt: null,
          selfCheck: false,
          correct: null,
          bypassReason: null,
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
      kind: "CAMERA",
      questions: [
        {
          type: "WORD",
          entryId: words[0]._id,
          topicId,
          word: words[0].word,
          definition: words[0].definition,
          signTemplate: words[0].signTemplate,
          cameraExempt: false,
          captured: false,
          capturedAt: null,
          selfCheck: false,
          correct: null,
          bypassReason: null,
          prompt: `Hãy thực hiện ký hiệu “${words[0].word}” trước camera.`,
          videoUrl: words[0].videoUrl,
          thumbnailUrl: words[0].thumbnailUrl,
          imageUrls: [],
          answerMasked: false,
          answerMaskKind: null,
          recognizedLabel: "",
        },
        {
          type: "SENTENCE",
          unitId: unitId1,
          topicId,
          sentence: sentenceDto,
          captured: false,
          capturedAt: null,
          result: null,
        },
        {
          type: "WORD",
          entryId: words[1]._id,
          topicId,
          word: words[1].word,
          definition: words[1].definition,
          signTemplate: null,
          cameraExempt: false,
          captured: false,
          capturedAt: null,
          selfCheck: false,
          correct: null,
          bypassReason: null,
          prompt: `Hãy thực hiện ký hiệu “${words[1].word}” trước camera.`,
          videoUrl: words[1].videoUrl,
          thumbnailUrl: words[1].thumbnailUrl,
          imageUrls: [],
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
  };
}

async function runCameraWord(page) {
  await page.getByTestId("camera-recall-card").getByTestId("camera-recall-open-btn").waitFor();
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

      // 1. End-of-topic "Ôn theo câu" (dedicated RVBE camera-sentence DTO)
      await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicId}&word=${state.words[3]._id}`, { waitUntil: "networkidle" });
      await page.getByTestId("study-next-lesson-btn").click();
      await page.getByTestId("topic-sentence-practice").waitFor();
      await page.getByTestId("sentence-word-chips").waitFor();
      assert.equal(await page.getByTestId("sentence-camera-text").innerText(), "Xin chào, cảm ơn bạn.");
      assert.equal(await page.locator('input[type="text"]').count(), 0, "End-of-topic practice must have no text input");
      assert.equal(await page.getByTestId("study-text-choices").count(), 0, "End-of-topic practice must have no multiple choice");

      // SF3: empty cursor bar collapsed at 1440px & meaning centered inside prompt card
      const layout1440 = await page.evaluate(() => {
        const bar = document.querySelector('.study-cursor-bar[data-empty="true"]');
        const card = document.querySelector('.cr-camera-card');
        const meaning = document.querySelector('.cr-prompt-meaning');
        return {
          hasPrompt: !!card && !!meaning,
          barHeight: bar ? bar.getBoundingClientRect().height : 0,
          cardCenter: card ? card.getBoundingClientRect().left + card.getBoundingClientRect().width / 2 : 0,
          meaningCenter: meaning ? meaning.getBoundingClientRect().left + meaning.getBoundingClientRect().width / 2 : 0,
        };
      });
      assert.ok(layout1440.hasPrompt, "Camera card and meaning must be present");
      assert.ok(layout1440.barHeight <= 2, `Empty cursor bar should collapse at 1440px, got ${layout1440.barHeight}px`);
      assert.ok(
        Math.abs(layout1440.cardCenter - layout1440.meaningCenter) <= 4,
        `Meaning should be centered at 1440px (delta=${Math.abs(layout1440.cardCenter - layout1440.meaningCenter)})`,
      );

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

      // Sentence completes -> saves via POST /sentences/:id/camera-review -> chip retry disabled after submit (single-use receipt guard) -> advance to summary
      await page.getByTestId("sentence-camera-result").waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-testid="sentence-camera-saving"]'));
      assert.equal(
        await page.getByTestId("sentence-chip-0").isDisabled(),
        true,
        "Submitted sentence chips must be disabled so single-use receipts cannot be partially retried",
      );
      await page.getByTestId("sentence-camera-next-btn").click();
      await page.getByTestId("topic-sentence-summary").waitFor();
      assert.equal(state.sentenceReviews.length, 1, "Topic sentence practice must save via POST /sentences/:id/camera-review");
      assert.equal(state.sentenceReviews[0].mode, "LEARN");
      assert.equal(state.sentenceReviews[0].words[0].source, "CAMERA");
      assert.equal(state.sentenceReviews[0].words[1].source, "SELF_CHECK");
      // B3: self-check word must NEVER trigger PATCH /words/:id/progress promotion
      assert.equal(
        state.wordPromotions.some((p) => p.entryId === state.words[1]._id),
        false,
        "Self-check word must never be promoted via PATCH /words/:id/progress",
      );

      // 1b. Partial-topic homework forwards ?assignmentId=... to GET /topics/:id/sentences/camera, POST /camera-attempts (on cross-topic word topic), and POST /camera-review
      await page.goto(
        `${site}/app/tu-dien/dang-hoc?topic=${topicId}&word=${state.words[1]._id}&assignmentId=${assignmentId}`,
        { waitUntil: "networkidle" },
      );
      await page.getByTestId("study-next-lesson-btn").click();
      await page.getByTestId("topic-sentence-practice").waitFor();
      await page.getByTestId("sentence-word-chips").waitFor();
      assert.equal(await page.getByTestId("sentence-camera-text").innerText(), "Bài giao: Xin chào, cảm ơn bạn.");
      assert.ok(
        state.cameraSentenceListQueries.includes(`?assignmentId=${assignmentId}`),
        "Homework TopicSentencePractice must send assignmentId on GET /topics/:id/sentences/camera",
      );
      await runCameraWord(page);
      await page.getByTestId("camera-recall-continue-btn").click();
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("sentence-camera-result").waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-testid="sentence-camera-saving"]'));
      const hwReview = state.sentenceReviews.find((r) => r.unitId === unitIdHw);
      assert.ok(hwReview, "Homework sentence must submit to POST /sentences/:id/camera-review");
      assert.equal(hwReview.assignmentId, assignmentId);
      assert.equal(hwReview.words[0].source, "CAMERA");

      // 1c. Topic with NO sentences -> falls back to camera recall of topic words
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

      // Sign question 1 with camera -> reveals reference video -> test R shortcut resets -> sign again -> continue
      await runCameraWord(page);
      await page.getByTestId("camera-recall-reference-video").waitFor();
      // SF2: verify 'R' shortcut works from result state
      await page.keyboard.press("r");
      await page.getByTestId("camera-recall-card").getByTestId("camera-recall-open-btn").waitFor();
      await runCameraWord(page);
      await page.getByTestId("camera-recall-continue-btn").click();

      // Question 2 has no template -> self-check fallback -> Đúng -> submit SRS
      await page.getByTestId("camera-recall-fallback-banner").waitFor();
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("camera-recall-continue-btn").click();
      await page.getByTestId("review-quiz-result").waitFor();
      const topicCaptures = state.captures.filter((c) => c.quizId === cameraQuizId);
      assert.ok(topicCaptures.length >= 2, "Both CAMERA review questions must persist captures");
      assert.equal(topicCaptures[topicCaptures.length - 1].body.selfCheck, true);
      assert.equal(topicCaptures[topicCaptures.length - 1].body.recognizedLabel, "");

      // 3. Today Review ("Ôn kết hợp" default -> mixed CAMERA quiz from POST /review/start)
      await page.goto(`${site}/app/tu-dien/on-tap/hom-nay`, { waitUntil: "networkidle" });
      await page.getByTestId("today-review-page").waitFor();
      assert.equal(await page.getByTestId("today-mode-combined").getAttribute("aria-pressed"), "true", "Ôn kết hợp must be the default");
      assert.equal(await page.getByTestId("today-format-choice").count(), 0, "Choice format must be removed from Ôn hôm nay");
      assert.equal(await page.getByTestId("today-format-recall").count(), 0, "Typing format must be removed from Ôn hôm nay");
      // SF3: heading must NOT auto-focus on initial page load
      const activeTag = await page.evaluate(() => document.activeElement?.tagName || "");
      assert.notEqual(activeTag, "H1", "TodayReview heading should not steal focus on initial mount");
      if (captureAfter) {
        await page.screenshot({ path: path.join(outDir, "RVWEB-after-today-review-1440.png"), fullPage: true });
      }

      await page.getByTestId("today-review-start-btn").click();
      await page.getByTestId("combined-review-session").waitFor();
      assert.equal(await page.getByTestId("combined-review-session").getAttribute("data-item-kind"), "word");
      // Item 1: word 1 via camera
      await runCameraWord(page);
      await page.getByTestId("camera-recall-continue-btn").click();
      // Item 2: interleaved SENTENCE directly from server mixed CAMERA quiz!
      // Sign cross-topic Word 1 via camera to prove fresh single-use receipt (different from Item 1 WORD) on crossTopicId!
      assert.equal(await page.getByTestId("combined-review-session").getAttribute("data-item-kind"), "sentence");
      await page.getByTestId("sentence-word-chips").waitFor();
      assert.equal(await page.getByTestId("sentence-camera-text").innerText(), "Xin chào, cảm ơn bạn.");
      await runCameraWord(page);
      await page.getByTestId("camera-recall-continue-btn").click();
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("sentence-camera-result").waitFor();
      await page.waitForFunction(() => !document.querySelector('[data-testid="sentence-camera-saving"]'));
      await page.getByTestId("sentence-camera-next-btn").click();
      // Item 3: word 2 via self-check -> finishes & submits mixed CAMERA quiz
      assert.equal(await page.getByTestId("combined-review-session").getAttribute("data-item-kind"), "word");
      await page.getByTestId("self-check-reveal-btn").click();
      await page.getByTestId("self-check-pass-btn").click();
      await page.getByTestId("camera-recall-continue-btn").click();
      await page.getByTestId("combined-review-summary").waitFor();
      assert.equal(state.todaySubmitted, true, "Combined session must submit mixed CAMERA quiz SRS");
      assert.equal(state.forbiddenCalls.length, 0, `Forbidden legacy/spoofed calls detected: ${state.forbiddenCalls.join(", ")}`);

      // 4. B5: /app/tu-dien/on-tap/cau without assignmentId renders camera sentence review (zero multiple choice)
      await page.goto(`${site}/app/tu-dien/on-tap/cau`, { waitUntil: "networkidle" });
      await page.getByTestId("camera-sentence-review-page").waitFor();
      await page.getByTestId("sentence-word-chips").waitFor();
      assert.equal(await page.getByTestId("sentence-camera-text").innerText(), "Xin chào, cảm ơn bạn.");

      await context.close();
    }

    // Mobile 360px AFTER screenshots + SF3 layout check (no wrapped "Chuẩn bị" step chip)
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
      const stepHeights360 = await page.evaluate(() =>
        [...document.querySelectorAll(".cr-step")].map((el) => el.getBoundingClientRect().height),
      );
      assert.ok(
        stepHeights360.length === 3 && stepHeights360.every((h) => h <= 42),
        `360px step chips must stay single-line, got heights: ${JSON.stringify(stepHeights360)}`,
      );
      await page.screenshot({ path: path.join(outDir, "RVWEB-after-review-quiz-360.png"), fullPage: true });

      await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicId}&word=${state.words[3]._id}`, { waitUntil: "networkidle" });
      await page.getByTestId("study-next-lesson-btn").click();
      await page.getByTestId("topic-sentence-practice").waitFor();
      const chipSizes = await page.locator(".sr-word-chip").evaluateAll((chips) =>
        chips.map((chip) => ({ width: chip.getBoundingClientRect().width, height: chip.getBoundingClientRect().height })),
      );
      assert.ok(chipSizes.length > 0 && chipSizes.every(({ width, height }) => width >= 48 && height >= 48),
        `Sentence retry targets must be at least 48px: ${JSON.stringify(chipSizes)}`);
      await page.screenshot({ path: path.join(outDir, "RVWEB-after-topic-practice-360.png"), fullPage: true });

      await context.close();
    }

    console.log("RVWEB mocked camera/template E2E PASSED.");
  } finally {
    await browser.close();
  }
})();
