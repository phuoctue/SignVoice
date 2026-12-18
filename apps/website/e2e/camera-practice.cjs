// E2E verification for V7-D6 Camera Practice UI inside Topic Study.
// Uses intercepted API/template fixtures + mocked getUserMedia & Worker; never writes to any real database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { adaptD1Template } = require("../lib/sign-practice/matcher.ts");
const { handsNeeded } = require("../app/(app)/app/tu-dien/camera-practice/guidance.ts");
const { CAMERA_SCORER_VERSION } = require("../lib/camera-practice-api.ts");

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
const screenshotDir = process.env.V7_CAM_SCREENSHOTS || "";
const lowFpsHarness = process.env.V104_LOW_FPS === "1";
const topicId = "1123456789abcdef01234567";
const userId = "2123456789abcdef01234567";

const d1PackedFixture = JSON.parse(
  fs.readFileSync(process.env.V49_TEMPLATE || path.join(__dirname, "../lib/sign-practice/__fixtures__/d1-packed.json"), "utf8"),
);
const pythonGoldenFixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../lib/sign-practice/__fixtures__/python-golden.json"), "utf8"),
);

function buildGoldenFrameSeed() {
  const unpack = (b64) => {
    const bytes = Buffer.from(b64, "base64");
    const out = [];
    for (let i = 0; i < bytes.length; i += 8) out.push(bytes.readDoubleLE(i));
    return out;
  };
  const hands = unpack(pythonGoldenFixture.handsF64LE);
  const pose = unpack(pythonGoldenFixture.poseF64LE);
  // Return 8 golden frames for exact template matching
  return Array.from({ length: 8 }, (_, t) => ({
    hands: [0, 1].map((s) =>
      Array.from({ length: 21 }, (_, j) => hands.slice(t * 126 + s * 63 + j * 3, t * 126 + s * 63 + j * 3 + 3)),
    ),
    pose: Array.from({ length: 33 }, (_, j) => pose.slice(t * 132 + j * 4, t * 132 + j * 4 + 4)),
  }));
}

const goldenSeedFrames = buildGoldenFrameSeed();
const layoutFailures = [];

function checkLayout(fits, message) {
  if (!fits) {
    layoutFailures.push(message);
    console.error(`LAYOUT FAILURE: ${message}`);
  }
}

function makeWords() {
  const defs = [
    { word: "Xin chào", stage: "LEARNING", hasTemplate: true },
    { word: "Cảm ơn", stage: "LEARNING", hasTemplate: false },
    { word: "Xin lỗi", stage: "REMEMBERED", hasTemplate: true },
    { word: "Tạm biệt", stage: "REVIEW", hasTemplate: true },
  ];
  return defs.map((item, idx) => {
    const hash = process.env.V49_TEMPLATE && idx === 0 ? d1PackedFixture.mediaId : (idx + 1).toString(16).padStart(64, "0");
    return {
      _id: (idx + 1).toString(16).padStart(24, "0"),
      word: item.word,
      definition: `Nghĩa của từ ${item.word}.`,
      usageExample: idx === 0 ? "Xin chào, rất vui được gặp bạn!" : "",
      notes: "Giơ tay phải ngang vai.\nNguồn: QIPEDC.",
      thumbnailUrl: `/sign-media/${hash}-3.jpg`,
      imageUrls: [1, 2, 3].map((step) => `/sign-media/${hash}-${step}.jpg`),
      videoUrl: `/sign-media/${hash}.mp4`,
      stage: item.stage,
      cameraStatus: "NONE",
      bestScore: null,
      signTemplate: item.hasTemplate
        ? { status: process.env.V49_TEMPLATE ? "NEEDS_REVIEW" : "READY", url: `/sign-media/tpl/${hash}.json`, version: "1", hash:require('node:crypto').createHash('sha256').update(JSON.stringify(d1PackedFixture)).digest('hex') }
        : null,
    };
  });
}

function isWordCleared(w) {
  return w.cameraStatus === "PASSED" || w.cameraStatus === "BYPASSED" || w.stage === "REMEMBERED" || w.stage === "REVIEW";
}

function isUnlocked(list, idx, required) {
  if (!required) return true;
  return list.slice(0, idx).every(isWordCleared);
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
      .map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join("; ")}`)
      .join("\n");
    throw new Error(`Axe violations on [${label}]:\n${summary}`);
  }
}

async function shot(page, name) {
  if (!screenshotDir) return;
  fs.mkdirSync(screenshotDir, { recursive: true });
  await page.screenshot({ path: path.join(screenshotDir, `${name.replace("V7-CAM-", process.env.V139_CHECK ? "V139-" : process.env.V135_CHECK ? "V135-" : "V104-")}.png`), fullPage: true });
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

async function runAttemptAndWait(page, targetLocator) {
  const tracksBefore = await page.evaluate(() => window.__camFixture.tracks.length);
  const before = await page.getByTestId("camera-practice-viewport").boundingBox();
  await page.getByTestId("camera-start-record").click();
  await page.getByTestId("camera-countdown").waitFor();
  const during = await page.getByTestId("camera-practice-viewport").boundingBox();
  assert.ok(Math.abs(before.height-during.height)<1, "countdown does not resize the preview");
  await page.getByTestId("camera-recording-hud").waitFor();
  if (process.env.V135_CHECK) {
    const text = await page.getByTestId("camera-recording-hud").innerText();
    const seconds = Number(text.match(/([\d.]+)s/)?.[1]);
    const cap = Number(await page.evaluate(() => localStorage.getItem("signvoice.recording-custom-ms"))) / 1000;
    assert.ok(seconds > cap - 0.6 && seconds <= cap, `HUD starts from chosen ${cap}s: ${text}`);
    console.log(JSON.stringify({chosenSeconds: cap, hud: text}));
  }
  assert.equal(await page.getByTestId("camera-score-meter").count(), 0, "recording shows time progress, not a similarity score");
  const progress = page.getByRole("progressbar", { name: "Tiến độ ghi hình", exact: true });
  assert.equal(await progress.count(), 1, "recording has one labelled time progress bar");
  const recording = await page.getByTestId("camera-practice-viewport").boundingBox();
  assert.ok(Math.abs(before.height - recording.height) < 1, "recording progress does not resize preview");
  await targetLocator.waitFor({ timeout: 25000 }).catch(async error => { throw new Error(`${error.message}\n${await page.getByTestId("camera-practice-panel").innerText()}`); });
  assert.equal(await page.evaluate(() => window.__camFixture.tracks.length), tracksBefore, "recording reuses preview permission/stream");
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: chromePath,
    args: process.env.V49_TEMPLATE ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : [],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: process.env.V139_CHECK ? 900 : 1000 }, reducedMotion: "reduce" });

    await context.addInitScript(
      ({ userId, goldenSeedFrames, realCamera, lowFpsHarness, v135Check }) => {
        localStorage.setItem("flutter.user_id", JSON.stringify(userId));
        localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
        localStorage.setItem("signvoice.member", JSON.stringify(userId));
        if (realCamera) return;

        const fixture = (window.__camFixture = {
          mediaFailure: null,
          workerMode: "match",
          tracks: [],
          stopCount: 0,
          workerTerminated: 0,
        });

        // Mock getUserMedia with a live 4:3 canvas captureStream (zero external hardware needed)
        navigator.mediaDevices = navigator.mediaDevices || {};
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          if (constraints?.audio) throw new Error("Audio must never be requested");
          if (fixture.mediaFailure) {
            throw new DOMException("Fixture failure", fixture.mediaFailure);
          }
          fixture.generation = (fixture.generation || 0) + 1;
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 480;
          const ctx = canvas.getContext("2d");
          let tick = 0;
          const draw = () => {
            ctx.fillStyle = "#1e293b";
            ctx.fillRect(0, 0, 640, 480);
            ctx.fillStyle = "#38bdf8";
            ctx.fillRect((tick * 12) % 600, 210, 40, 40);
            tick += 1;
          };
          draw();
          const timer = setInterval(draw, 80);
          const stream = canvas.captureStream(15);
          for (const track of stream.getTracks()) {
            fixture.tracks.push(track);
            const origStop = track.stop.bind(track);
            track.stop = () => {
              clearInterval(timer);
              fixture.stopCount += 1;
              origStop();
            };
          }
          return stream;
        };

        // Mock LandmarkWorker so createPracticeCapture executes real ActiveSpan + extractClip + matchSign
        class FixtureWorker {
          constructor() {
            this.terminated = false;
            this.frameIndex = 0;
            this.onmessage = null;
            this.onerror = null;
            this.onmessageerror = null;
          }
          postMessage(msg) {
            if (this.terminated) return;
            if (msg.type === "init") {
              fixture.initializations = (fixture.initializations || 0) + 1;
              setTimeout(() => {
                if (this.terminated) return;
                this.onmessage?.({
                  data: {
                    id: msg.id,
                    type: "progress",
                    progress: { asset: "hand_landmarker.task", loaded: 3500000, total: 7800000 },
                  },
                });
              }, 40);
              if (fixture.workerMode === "hang_loading") return;
              setTimeout(() => {
                if (this.terminated) return;
                this.onmessage?.({
                  data: {
                    id: msg.id,
                    type: "progress",
                    progress: { asset: "pose_landmarker_lite.task", loaded: 5777746, total: 5777746 },
                  },
                });
                this.onmessage?.({
                  data: {
                    id: msg.id,
                    type: "ready",
                    ready: v135Check ? { delegate: "GPU" } : { delegate: "CPU", warning: "GPU_UNAVAILABLE_CPU_FALLBACK" },
                  },
                });
              }, 110);
              return;
            }
            if (msg.type === "frame") {
              try {
                msg.frame?.close?.();
              } catch {}
              if (this.generation !== fixture.generation) { this.generation = fixture.generation; this.frameIndex = 0; }
              const recording = document.querySelector('[data-testid="camera-practice-panel"]')?.dataset.phase === "recording";
              const idx = recording ? this.frameIndex++ : 0;
              // Synthesize monotonic timestamps spaced 100ms apart so 16 frames > 1000ms active + 7 quiet frames trigger ActiveSpan auto-cut!
              // 7.99 rounds to the owner's "8.0" display and must not hide the hand gate.
              // Keep the guidance-only sequence below ActiveSpan's quiet cutoff until cancellation.
              const ts = 1000 + idx * (fixture.liveHintMode ? 20 : fixture.workerMode === "coverage" ? 1000 / 7.99 : lowFpsHarness && fixture.workerMode === "unscorable" ? 500 : 100);
              const emit = (frame) => {
                if (fixture.liveHintMode) {
                  fixture.liveHintFrames = (fixture.liveHintFrames || 0) + 1;
                  const x = fixture.liveHintMode === "edge" ? 0.01 : 0.4 + (idx % 2) * 0.1;
                  const hand = Array.from({ length: 21 }, () => [x, 0.5, 0]);
                  frame.hands = fixture.liveHintMode === "none" ? [null, null]
                    : fixture.liveHintMode === "one" ? [hand, null] : [hand, hand];
                  frame.pose = Array.from({ length: 33 }, () => [0.5, 0.5, 0, fixture.liveHintMode === "shoulders" ? 0.1 : 1]);
                }
                setTimeout(() => {
                  if (this.terminated) return;
                  this.onmessage?.({ data: { id: msg.id, type: "result", frame } });
                }, 8);
              };

              if (fixture.workerMode === "unscorable" && !lowFpsHarness) {
                const emptyPose = Array.from({ length: 33 }, () => [0.5, 0.5, 0, 1]);
                if (idx >= 12) {
                  // No hands at all -> ActiveSpan finishes with NO_HANDS + TOO_SHORT after timeout/stop, wait: force quick auto-cut via 1 moving hand frame then 7 empty frames -> TOO_SHORT
                  emit({ timestampMs: ts, hands: [null, null], pose: emptyPose });
                  return;
                }
                if (idx === 1) {
                  const seed = structuredClone(goldenSeedFrames[0]);
                  emit({ timestampMs: ts, hands: seed.hands, pose: seed.pose });
                  return;
                }
                emit({ timestampMs: ts, hands: [null, null], pose: emptyPose });
                return;
              }

              // Produce 16 active frames interpolating across goldenSeedFrames[0..7], then 8 stationary frames to trigger ActiveSpan 600ms stillness cut!
              const clampedIdx = fixture.workerMode === "continuous" ? idx % 16 : Math.min(idx, 15);
              const tNorm = clampedIdx / 15;
              const gPos = tNorm * (goldenSeedFrames.length - 1);
              const lo = Math.floor(gPos);
              const hi = Math.ceil(gPos);
              const frac = gPos - lo;
              const a = goldenSeedFrames[lo];
              const b = goldenSeedFrames[hi];

              const hands = [0, 1].map((s) =>
                a.hands[s].map((pt, pIdx) => {
                  const x = pt[0] + (b.hands[s][pIdx][0] - pt[0]) * frac;
                  const y = pt[1] + (b.hands[s][pIdx][1] - pt[1]) * frac;
                  const z = pt[2] + (b.hands[s][pIdx][2] - pt[2]) * frac;
                  if (fixture.workerMode === "mismatch") {
                    // v2 normalizes translation: change finger geometry, retaining the moving wrist and visible joints.
                    return [x + (pIdx === 0 || pIdx % 4 === 1 ? 0 : pIdx % 2 ? -0.3 : 0.3), y, z];
                  }
                  if (fixture.workerMode === "continuous") {
                    return [x + 0.75, y - 0.75, z];
                  }
                  return [x, y, z];
                }),
              );
              const pose = a.pose.map((pt, pIdx) => [
                pt[0] + (b.pose[pIdx][0] - pt[0]) * frac,
                pt[1] + (b.pose[pIdx][1] - pt[1]) * frac,
                pt[2] + (b.pose[pIdx][2] - pt[2]) * frac,
                pt[3],
              ]);
              if (fixture.workerMode === "coverage") hands[1] = null;
              emit({ timestampMs: ts, hands, pose });
            }
          }
          terminate() {
            this.terminated = true;
            fixture.workerTerminated += 1;
          }
        }
        window.Worker = FixtureWorker;
      },
      { userId, goldenSeedFrames, realCamera: Boolean(process.env.V49_TEMPLATE), lowFpsHarness, v135Check: Boolean(process.env.V135_CHECK) },
    );

    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    let policy = {
      enabled: true,
      thresholds: { score: 0.5, quality: 0.8 },
      scorerVersion: CAMERA_SCORER_VERSION,
      requiredForProgress: true,
      bypassReasons: ["NO_CAMERA", "PERMISSION_DENIED", "ACCESSIBILITY", "NO_TEMPLATE", "DEVICE_UNSUPPORTED"],
      allowedTemplateStatuses: process.env.V49_TEMPLATE ? ["READY", "NEEDS_REVIEW"] : ["READY"],
    };
    let cursor = { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };

    let words = makeWords();
    const receipts = new Map();
    const attemptPosts = [];
    const reportPosts = [];
    let failReport = false, adminView = false, reportResolved = false;
    let failNextAttemptStatus = null;

    const jpgFixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg"));
    const mp4Fixture = fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4"));
    await context.route("**/sign-media/*.jpg", (route) => route.fulfill({ contentType: "image/jpeg", body: jpgFixture }));
    await context.route("**/sign-media/*.mp4", (route) => route.fulfill({ contentType: "video/mp4", body: mp4Fixture }));
    await context.route("**/sign-media/tpl/*.json", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(d1PackedFixture) }),
    );

    await context.route("**/api/v1/**", async (route) => {
      const url = new URL(route.request().url());
      const endpoint = url.pathname;
      const method = route.request().method();

      if (endpoint.endsWith("/users/me/deletion-request")) {
        return route.fulfill({ json: { success: true, data: { status: "NONE" } } });
      }
      if (endpoint.endsWith(`/topics/${topicId}/cursor`)) {
        if (method === "PATCH") {
          const body = route.request().postDataJSON();
          cursor = { ...cursor, entryId: body.entryId, version: cursor.version + 1 };
        }
        return route.fulfill({ json: { success: true, data: cursor } });
      }

      if (endpoint.endsWith('/scoring-reports') && method === 'POST') {
        const body = route.request().postDataJSON();
        reportPosts.push(body);
        assert.deepEqual(Object.keys(body).sort(), ['entryId','templateId','templateHash','templateVersion','verdict','score','quality','reasons','client','appVersion'].sort());
        assert.equal(body.client, 'web');
        assert.match(body.templateHash, /^[a-f0-9]{64}$/);
        assert.equal(body.templateHash, require('node:crypto').createHash('sha256').update(JSON.stringify(d1PackedFixture)).digest('hex'));
        if (failReport) { failReport = false; return route.fulfill({status:503,json:{success:false,error:{code:'UNAVAILABLE',message:'Retry'}}}); }
        return route.fulfill({status:201,json:{success:true,data:{received:true,duplicate:false}}});
      }
      if (endpoint.endsWith('/scoring-reports/admin')) return route.fulfill({json:{success:true,data:{
        items:reportResolved?[]:[{entryId:words[0]._id,word:words[0].word,count:12,avgScore:.42,lastSeen:'2026-12-01T10:00:00.000Z',priority:'NEEDS_RE_RECORD'}], total:reportResolved?0:1}}});
      if (endpoint.endsWith('/resolve') && endpoint.includes('/scoring-reports/admin/')) {
        assert.deepEqual(route.request().postDataJSON(), {through:'2026-12-01T10:00:00.000Z'});
        reportResolved = true;
        return route.fulfill({json:{success:true,data:{resolved:12}}});
      }
      if (endpoint.endsWith('/admin/stats')) return route.fulfill({json:{success:true,data:{totalUsers:15,totalSigns:100}}});
      if (endpoint.endsWith('/admin/collections')) return route.fulfill({json:{success:true,data:{items:[],pagination:{total:0,page:1,pages:1}}}});

      if (endpoint.endsWith("/auth/refresh")) {
        return route.fulfill({ json: { success: true, data: { accessToken: "fixture-only" } } });
      }
      if (endpoint.endsWith("/auth/me")) {
        return route.fulfill({
          json: { success: true, data: { id: userId, displayName: "Người học", isGuest: false, role: adminView ? 'ADMIN' : 'USER' } },
        });
      }
      if (endpoint.endsWith("/notifications")) {
        return route.fulfill({ json: { success: true, data: { items: [], unread: 0 } } });
      }
      if (endpoint.endsWith("/user/settings") || endpoint.endsWith("/users/settings")) {
        return route.fulfill({ json: { success: true, data: {} } });
      }
      if (endpoint.endsWith("/learning/camera-policy") && method === "GET") {
        return route.fulfill({ json: { success: true, data: policy } });
      }
      if (endpoint.endsWith(`/topics/${topicId}/start`) && method === "POST") {
        return route.fulfill({ json: { success: true, data: { enrolled: true } } });
      }
      if (endpoint.endsWith(`/topics/${topicId}/camera-attempts`) && method === "POST") {
        const body = route.request().postDataJSON();
        attemptPosts.push(body);
        // Strict contract check: never allow passed/image/video/landmark
        assert.equal("passed" in body, false, "client must never send passed boolean");
        assert.equal("video" in body || "image" in body || "landmarks" in body, false, "no media/landmarks sent");
        assert.match(body.attemptId, /^[A-Za-z0-9_-]{8,64}$/);
        assert.equal(body.scorerVersion, policy.scorerVersion);

        if (failNextAttemptStatus === 503) {
          failNextAttemptStatus = null;
          return route.fulfill({
            status: 503,
            json: { success: false, error: { code: "UNAVAILABLE", message: "Mạng tạm gián đoạn" } },
          });
        }
        if (failNextAttemptStatus === 429) {
          failNextAttemptStatus = null;
          return route.fulfill({
            status: 429,
            json: { success: false, error: { code: "TOO_MANY_REQUESTS", message: "Quá nhanh" } },
          });
        }
        if (failNextAttemptStatus === 409) {
          failNextAttemptStatus = null;
          return route.fulfill({
            status: 409,
            json: { success: false, error: { code: "CAMERA_ATTEMPT_CONFLICT", message: "Xung đột mã thử" } },
          });
        }

        const existing = receipts.get(body.attemptId);
        if (existing) {
          assert.deepEqual(existing.body, body, "idempotent retry sends identical payload");
          return route.fulfill({ json: { success: true, data: existing.verdict } });
        }

        const itemIdx = words.findIndex((w) => w._id === body.entryId);
        assert.ok(itemIdx >= 0, "valid entryId");
        if (policy.requiredForProgress && !isUnlocked(words, itemIdx, true)) {
          return route.fulfill({
            status: 409,
            json: { success: false, error: { code: "CAMERA_LESSON_LOCKED", message: "Chưa mở bài này" } },
          });
        }

        const item = words[itemIdx];
        const bypass = body.outcome === "BYPASS";
        const passed = !bypass && body.score >= policy.thresholds.score && body.quality >= policy.thresholds.quality;
        if (!bypass) {
          item.bestScore = item.bestScore === null ? body.score : Math.max(item.bestScore, body.score);
        }
        if (passed) item.cameraStatus = "PASSED";
        else if (bypass && item.cameraStatus !== "PASSED") item.cameraStatus = "BYPASSED";

        const verdict = {
          passed,
          bypass,
          bestScore: item.bestScore,
          unlocked: !policy.requiredForProgress || isWordCleared(item),
        };
        receipts.set(body.attemptId, { body, verdict });
        return route.fulfill({ json: { success: true, data: verdict } });
      }
      if (endpoint.endsWith(`/topics/${topicId}`)) {
        const remembered = words.filter((w) => w.stage === "REMEMBERED").length;
        const review = words.filter((w) => w.stage === "REVIEW").length;
        const serialized = words.map((w, idx) => ({
          ...w,
          unlocked: isUnlocked(words, idx, policy.requiredForProgress),
        }));
        return route.fulfill({
          json: {
            success: true,
            data: {
              topic: { _id: topicId, name: "Giao tiếp cơ bản", learnerCount: 5 },
              enrolled: true,
              summary: { total: words.length, learning: words.length - remembered - review, remembered, review },
              items: serialized,
              pagination: { page: 1, pages: 1, total: words.length },
              resumePage: 1,
            },
          },
        });
      }
      return route.fulfill({ json: { success: true, data: {} } });
    });

    // =========================================================================
    // MODE A: requiredForProgress = true (Sequential camera gate ENABLED)
    // =========================================================================
    await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicId}`, { timeout: 45000 });
    await page.getByRole("heading", { name: "Bài 01 – Xin chào", exact: true }).waitFor();
    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByTestId("camera-practice-panel").waitFor();

    if (process.env.V49_TEMPLATE) {
      const requests = [], failures = [], consoleErrors = [];
      page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
      page.on('response', response => {
        if (/sign-media\/tpl|sign-practice|worker/.test(response.url())) requests.push({ url: response.url(), status: response.status() });
      });
      page.on('requestfailed', request => failures.push({ url: request.url(), error: request.failure()?.errorText }));
      await page.getByTestId('camera-open-btn').click();
      await page.getByTestId('camera-preview-controls').waitFor();
      await page.getByTestId('camera-start-record').click();
      if (process.env.V49_EXPECT_FAILURE) {
        await page.getByTestId('camera-capture-error').waitFor({ timeout: 60000 });
        console.log(JSON.stringify({ error: await page.getByTestId('camera-capture-error').innerText(), requests, failures }));
        assert.ok(requests.some(r => r.url.includes('/sign-media/tpl/') && r.status === 200));
      } else {
        // Native fake-device inference is timing-sensitive; verify startup separately from scoring.
        if (!process.env.V49_COMPLETE_ATTEMPT) {
          await page.getByTestId('camera-recording-controls').waitFor({ timeout: 60000 });
          assert.ok(requests.some(r => r.url.includes('hand_landmarker') && r.status === 200));
          assert.ok(requests.some(r => r.url.endsWith('.wasm') && r.status === 200));
          assert.equal(await page.getByTestId('camera-capture-error').count(), 0);
          await page.getByTestId('camera-stop-recording').click();
          await page.getByTestId('camera-idle-controls').waitFor();
          assert.equal(attemptPosts.length, 0, 'cancel never submits or fabricates a score');
          assert.deepEqual(failures, []);
          assert.deepEqual(pageErrors, []);
          console.log(JSON.stringify({ reachedRecording: true, cancelled: true, requests, failures, consoleErrors }));
          return;
        }
        await Promise.race([
          page.getByTestId('camera-result-card').waitFor({ timeout: 120000 }),
          page.getByTestId('camera-capture-error').waitFor({ timeout: 120000 }).then(async () => {
            throw new Error(JSON.stringify({ error: await page.getByTestId('camera-capture-error').innerText(), requests, failures, pageErrors }));
          }),
        ]).catch(async error => {
          throw new Error(JSON.stringify({ error: error.message, ui: await page.getByTestId('camera-practice-panel').innerText(), requests, failures, consoleErrors, pageErrors }));
        });
        assert.equal(attemptPosts.length, 1);
        assert.equal(attemptPosts[0].score, 0, 'fake camera pattern must not earn a score');
        assert.ok(requests.some(r => r.url.includes('hand_landmarker') && r.status === 200), 'real model assets load');
        assert.deepEqual(pageErrors, []);
        console.log(JSON.stringify({ result: await page.getByTestId('camera-result-card').innerText(), requests, failures, payload: attemptPosts[0] }));
      }
      return;
    }

    if (process.env.V135_CHECK) {
      await page.evaluate(() => window.__camFixture.workerMode = "coverage");
    }

    // Verify privacy text and the locked next button/sidebar lesson 02
    await page.getByTestId("camera-privacy-banner").filter({ hasText: "Video chỉ xử lý trên máy bạn" }).waitFor();
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true, "Next button locked until camera pass");
    const lesson2Btn = page.locator(".study-sidebar nav button").nth(1);
    assert.equal(await lesson2Btn.isDisabled(), true, "Lesson 02 locked in sidebar");

    await runAxe(page, "cam-idle-1440-light");
    await shot(page, "V7-CAM-idle-1440-light");
    await setTheme(page, "dark");
    await runAxe(page, "cam-idle-1440-dark");
    await shot(page, "V7-CAM-idle-1440-dark");
    await setTheme(page, "light");

    // Derive framing expectations from the same template fixture used by capture.
    const need = handsNeeded(await adaptD1Template(d1PackedFixture, {
      dominantHand: "right", motion: "dynamic", reviewed: false, policyAllowed: true,
    }));
    assert.ok(need, "fixture must have a known hand requirement");
    await page.evaluate(() => {
      window.__camFixture.mediaFailure = "NotAllowedError";
    });
    await page.getByTestId("camera-open-btn").click();
    await page.getByTestId("camera-capture-error").filter({ hasText: "Chưa được cấp quyền camera" }).waitFor();
    assert.equal(await page.getByTestId("camera-continue-without").isVisible(), policy.bypassReasons.includes("PERMISSION_DENIED"));
    await runAxe(page, "cam-denied-1440-light");
    await shot(page, "V7-CAM-denied-1440-light");

    // X9: recovery stays actionable and never unlocks a required lesson.
    await page.getByTestId("camera-capture-error").getByRole("list").first().waitFor();
    for (const [failure, title, canContinue] of [
      ["NotFoundError", "Không tìm thấy camera", policy.bypassReasons.includes("NO_CAMERA")],
      ["NotReadableError", "Camera đang bận", false],
    ]) {
      await page.evaluate((value) => { window.__camFixture.mediaFailure = value; }, failure);
      await page.getByTestId("camera-retry-open").click();
      await page.getByTestId("camera-capture-error").filter({ hasText: title }).waitFor();
      await page.getByTestId("camera-capture-error").getByTestId("camera-retry-open").waitFor();
      assert.equal(await page.getByTestId("camera-continue-without").count(), canContinue ? 1 : 0);
      assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true);
      assert.equal(attemptPosts.length, 0, "camera failures never submit an attempt");
      await page.getByTestId("camera-capture-error").getByRole("button", { name: "Xem lại video mẫu", exact: true }).waitFor();
      await runAxe(page, `cam-recovery-${failure}`);
    }

    // 2. Preview mirrored + side-by-side sample video + slow mode (0.5x) + tab-hide cleanup
    await page.evaluate(() => {
      window.__camFixture.mediaFailure = null;
    });
    await page.getByTestId("camera-retry-open").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    // X9: exercise real recording feedback, including warnings changing in-place.
    await page.evaluate(() => {
      window.__camFixture.workerMode = "continuous";
      window.__camFixture.liveHintMode = "both";
    });
    await page.getByTestId("camera-start-record").click();
    const hint = page.getByTestId("camera-live-hint");
    await page.getByTestId("camera-recording-hud").waitFor();
    for (const [mode, text] of [
      ["both", null],
      ["one", need === "two" ? "Chưa thấy tay thứ hai" : null],
      ["edge", "Tay sát mép khung"],
      ["shoulders", "Chưa thấy hai vai"],
      ["none", "Chưa thấy tay"],
      ["both", null],
    ]) {
      const framesBefore = await page.evaluate(() => window.__camFixture.liveHintFrames || 0);
      await page.evaluate((value) => { window.__camFixture.liveHintMode = value; }, mode);
      await page.waitForFunction((before) => window.__camFixture.liveHintFrames >= before + 3, framesBefore);
      if (text) await hint.filter({ hasText: text }).waitFor();
      else await hint.waitFor({ state: "detached" });
    }
    await page.getByTestId("camera-stop-recording").click();
    await page.getByTestId("camera-idle-controls").waitFor();
    assert.equal(await hint.count(), 0, "live hint disappears after cancelling");
    assert.equal(attemptPosts.length, 0, "live guidance never submits a cancelled recording");
    console.log("X9 recovery and live hint passed (hands, edge, shoulders, cancel cleanup)");
    await page.evaluate(() => {
      window.__camFixture.workerMode = "match";
      window.__camFixture.liveHintMode = null;
    });
    await page.getByTestId("camera-open-btn").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    // V100: capture the same camera state before/after and guard the visible start action.
    for (const [width, height] of [[1366, 768], [1920, 1080], [390, 844]]) {
      await page.setViewportSize({ width, height });
      for (const theme of ["light", "dark"]) {
        await setTheme(page, theme);
        await page.evaluate(() => window.scrollTo(0, 0));
        if (process.env.V100_SCREENSHOTS) {
          fs.mkdirSync(process.env.V100_SCREENSHOTS, { recursive: true });
          await page.screenshot({ path: path.join(process.env.V100_SCREENSHOTS,
            `V104-after-preview-${width}-${theme}.png`), fullPage: true });
        }
          assert.equal(await page.getByTestId("camera-score-meter").count(), 0, "no similarity score before recording");
          assert.equal(await page.getByTestId("camera-practice-panel").getByRole("progressbar").count(), 0, "no recording progress before recording");
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
          if (width >= 1000) {
            const preview = await page.getByTestId("camera-practice-viewport").boundingBox();
            const start = await page.getByTestId("camera-start-record").boundingBox();
            checkLayout(preview.y >= 0 && preview.y + preview.height <= height, `preview fits ${width}x${height} ${theme}: ${JSON.stringify(preview)}`);
            checkLayout(start.y >= 0 && start.y + start.height <= height, `start fits ${width}x${height} ${theme}: ${JSON.stringify(start)}`);
            await page.getByTestId("camera-toggle-sample").click();
            await page.evaluate(() => window.scrollTo(0, 0));
            const splitPreview = await page.getByTestId("camera-practice-viewport").boundingBox();
            const sample = await page.getByTestId("camera-sample-side").boundingBox();
            const splitStart = await page.getByTestId("camera-start-record").boundingBox();
            assert.ok(Math.abs(splitPreview.height - sample.height) < 3, "split preview and sample align");
            checkLayout(splitPreview.y >= 0 && splitPreview.y + splitPreview.height <= height, `split preview fits ${width}x${height} ${theme}: ${JSON.stringify(splitPreview)}`);
            checkLayout(splitStart.y >= 0 && splitStart.y + splitStart.height <= height, `split start fits ${width}x${height} ${theme}: ${JSON.stringify(splitStart)}`);
            await page.getByTestId("camera-toggle-sample").click();
          }
          await runAxe(page, `V100-preview-${width}-${theme}`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await setTheme(page, "light");
    const mirroredTransform = await page
      .locator("[data-testid='camera-practice-viewport'] video")
      .evaluate((el) => getComputedStyle(el).transform);
    assert.notEqual(mirroredTransform, "none", "camera preview is CSS-mirrored");

    await page.getByTestId("camera-toggle-sample").click();
    await page.getByTestId("camera-sample-side").waitFor();
    await page.getByTestId("camera-slow-toggle").click();
    const slowRate = await page.locator(".cam-sample-video").evaluate((el) => el.playbackRate);
    assert.equal(slowRate, 0.5, "slow mode sets playbackRate to 0.5");

    await runAxe(page, "cam-preview-1440-light");
    await shot(page, "V7-CAM-preview-1440-light");
    const cameraBox = await page.getByTestId("camera-practice-viewport").boundingBox();
    const sampleBox = await page.getByTestId("camera-sample-side").boundingBox();
    assert.ok(Math.abs(cameraBox.height - sampleBox.height) < 3, "camera and reference cards align");
    await page.setViewportSize({ width: 390, height: 844 });
    await runAxe(page, "cam-preview-390-light");
    await shot(page, "V7-CAM-preview-390-light");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await setTheme(page, "dark");
    await runAxe(page, "cam-preview-1440-dark");
    await shot(page, "V7-CAM-preview-1440-dark");
    await setTheme(page, "light");

    // Simulate tab hidden -> stops tracks immediately
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Reflect.deleteProperty(document, "hidden");
    });
    await page.getByTestId("camera-privacy-notice").waitFor();
    const allStoppedOnHide = await page.evaluate(() =>
      window.__camFixture.tracks.every((t) => t.readyState === "ended"),
    );
    assert.equal(allStoppedOnHide, true, "hiding tab stops all camera tracks");

    // 3. Warm model survives words/retries; recording does not reopen permission or block preview.
    await page.getByTestId("camera-open-btn").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-testid="camera-start-record"]').disabled);
    assert.equal(await page.getByTestId("camera-model-loading").count(), 0);
    await page.getByTestId("camera-custom-duration").fill("8");
    assert.equal(await page.evaluate(() => localStorage.getItem("signvoice.recording-custom-ms")), "8000");
    if (process.env.V135_CHECK) {
      await page.getByTestId("camera-custom-duration").fill("2");
      assert.match(await page.locator(".cam-duration-setting").first().innerText(), /2.0/);
      await page.evaluate(() => window.__camFixture.workerMode = "continuous");
      await page.getByTestId("camera-start-record").click();
      await page.getByTestId("camera-recording-hud").waitFor();
      const began = Date.now();
      assert.match(await page.getByTestId("camera-recording-hud").innerText(), /[12][.,][0-9]s/);
      await page.getByTestId("camera-result-card").waitFor();
      const elapsed = Date.now() - began;
      assert.ok(elapsed >= 1700 && elapsed < 4000, `chosen 2s deadline: ${elapsed}ms`);
      console.log(JSON.stringify({deadlineMs:elapsed, chosenMs:2000}));
      await page.evaluate(() => window.__camFixture.workerMode = "coverage");
      await page.getByTestId("camera-retry-btn").click();
      await page.getByTestId("camera-preview-controls").waitFor();
      await page.getByTestId("camera-custom-duration").fill("7.5");
      assert.equal(await page.evaluate(() => localStorage.getItem("signvoice.recording-custom-ms")), "7500");
      await setTheme(page,"dark");
      for (const [width,height] of [[1440,900],[390,844]]) {
        await page.setViewportSize({width,height});
        await shot(page, `V7-CAM-custom-${width}-dark`);
      }
      await runAttemptAndWait(page,page.getByTestId("camera-result-card"));
      const feedback = await page.getByTestId("camera-result-card").locator(".cam-result-tip").innerText().catch(async (error) => {
        throw new Error(`${error.message}\n${await page.getByTestId("camera-result-card").innerText()}`);
      });
      assert.match(feedback, /Tay phải chưa vào đủ khung camera: đưa cả hai tay vào khung camera/);
      assert.doesNotMatch(feedback, /Máy xử lý chậm/);
      assert.equal(await page.getByTestId("camera-result-card").locator(".cam-result-tip").count(), 1);
      assert.equal(await page.getByTestId("camera-result-card").getAttribute("data-verdict"), "failed");
      assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true, "missing hand keeps progression locked");
      console.log(JSON.stringify({fake8fpsGPUFeedback: feedback}));
      for (const [width,height] of [[1440,900],[390,844]]) {
        await page.setViewportSize({width,height});
        await shot(page, `V7-CAM-gates-${width}-dark`);
      }
      await page.getByTestId("camera-retry-btn").click();
      await page.getByTestId("camera-preview-controls").waitFor();
    }
    await page.getByTestId("camera-stop-preview").click();

    // 4. Unscorable attempt (missing hands) -> Vietnamese tips, stays locked
    await page.evaluate(() => {
      window.__camFixture.workerMode = "unscorable";
    });
    await page.getByTestId("camera-open-btn").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    await runAttemptAndWait(page, page.getByTestId("camera-result-card"));
    await page.getByTestId("camera-result-card").filter({ hasText: "Chưa chấm được lượt này" }).waitFor();
    await shot(page, "V7-CAM-unscorable-feedback");
    const resultTip = page.getByTestId("camera-result-card").locator(".cam-result-tip");
    if (lowFpsHarness) await resultTip.waitFor();
    else await resultTip.filter({ hasText: /Chưa thấy chuyển động rõ|quá ngắn|tay.*trong khung/ }).waitFor();
    assert.equal(await resultTip.count(), 1, "unscorable result shows one primary tip");
    assert.equal(await page.getByRole('button', {name:'Báo chấm sai',exact:true}).count(), 0, 'unscored attempts cannot be reported');
    assert.equal(await page.getByTestId('camera-performance-guide').count(), 0, 'result has only one guidance card');
    await page.getByTestId("camera-retry-btn").waitFor();
    await page.getByTestId("camera-review-sample-btn").waitFor();
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true, "unscorable attempt keeps next locked");
    assert.equal(await page.getByTestId('camera-score-value').count(), 0);
    if (lowFpsHarness) {
      assert.match(await resultTip.innerText(), /Máy xử lý .*khung\/giây/);
      assert.equal(await resultTip.getAttribute("role"), "status");
      assert.equal(await page.getByTestId("camera-result-card").getAttribute("data-verdict"), "failed");
      assert.equal(await page.getByTestId('camera-result-card').locator('details').count(), 0);
    }
    await runAxe(page, "cam-unscorable-1440-light");
    await shot(page, "V7-CAM-unscorable-1440-light");
    await page.setViewportSize({width:390,height:844});
    await runAxe(page, "cam-unscorable-390-light");
    await shot(page, "V7-CAM-unscorable-390-light");
    await page.setViewportSize({width:1440,height:1000});

    if (process.env.V139_CHECK) {
      await page.getByTestId("camera-retry-btn").click();
      await page.getByTestId("camera-preview-controls").waitFor();
      await runAttemptAndWait(page, page.getByTestId("camera-result-card"));
      await resultTip.filter({ hasText: /Chưa thấy chuyển động rõ|quá ngắn|tay.*trong khung/ }).waitFor();
      await page.getByTestId("camera-review-sample-btn").waitFor();
      await page.getByTestId("camera-retry-btn").waitFor();
      assert.equal(await resultTip.count(), 1);
      assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true);
      await setTheme(page,"dark");
      for (const [width,height] of [[1440,900],[390,844]]) {
        await page.setViewportSize({width,height});
        await shot(page,`V7-CAM-retry-${width}-dark`);
      }
      assert.deepEqual(pageErrors, []);
      console.log("V139 camera retry UX passed");
      return;
    }

    // 5. Low-score mismatch attempt -> "Chưa đạt — Hãy thử lại", unlimited retry, stays locked
    await page.evaluate(() => {
      window.__camFixture.workerMode = "mismatch";
    });
    await page.getByTestId("camera-retry-btn").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    await runAttemptAndWait(page, page.getByTestId("camera-result-card"));
    await page.getByTestId("camera-result-card").filter({ hasText: "Chưa đạt — Hãy thử lại" }).waitFor().catch(async e => { throw new Error(`${e.message}\n${await page.getByTestId("camera-result-card").innerText()}`); });
    assert.equal(await page.getByTestId("camera-score-value").isVisible(), true);
    assert.ok(await page.getByTestId("camera-result-card").locator(".cam-result-tip").count() <= 1);
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true, "failed score keeps next locked");
    await runAxe(page, "cam-fail-1440-light");
    await shot(page, "V7-CAM-fail-1440-light");
    failReport = true;
    await page.getByRole('button', {name:'Báo chấm sai',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Chưa gửi được báo cáo'}).waitFor();
    await page.getByRole('button', {name:'Báo chấm sai',exact:true}).click();
    await page.getByRole('button', {name:'Đã báo chấm sai',exact:true}).waitFor();

    // 6. Matching attempt + network 503 + 429 rate-limit + idempotent retry -> PASS & UNLOCK
    await page.evaluate(() => {
      window.__camFixture.workerMode = "match";
    });
    failNextAttemptStatus = 503;
    const postsBeforePass = attemptPosts.length;
    await page.getByTestId("camera-retry-btn").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    await runAttemptAndWait(page, page.getByTestId("camera-submit-error"));
    await page.getByTestId("camera-submit-error").filter({ hasText: /giữ nguyên/i }).waitFor();
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true, "network error must not unlock lesson");

    // Retry -> trigger 429 cooldown
    failNextAttemptStatus = 429;
    await page.getByTestId("camera-retry-submit").click();
    await page.getByTestId("camera-submit-error").filter({ hasText: "hơi nhanh" }).waitFor();
    await page.waitForFunction(() => {
      const btn = document.querySelector('[data-testid="camera-retry-submit"]');
      return Boolean(btn && !btn.disabled);
    });

    // Final retry -> server confirms PASS
    await page.getByTestId("camera-retry-submit").click();
    await page.getByTestId("camera-result-card").filter({ hasText: "Đạt thực hành camera" }).waitFor();
    assert.ok(await page.getByTestId("camera-result-card").locator(".cam-result-tip").count() <= 1);

    const replaySlice = attemptPosts.slice(postsBeforePass);
    assert.equal(replaySlice.length, 3, "three attempts posted across 503 -> 429 -> 200");
    assert.equal(replaySlice[0].attemptId, replaySlice[1].attemptId, "idempotent attemptId preserved on 429");
    assert.equal(replaySlice[1].attemptId, replaySlice[2].attemptId, "idempotent attemptId preserved on final retry");

    assert.equal(await page.getByTestId("camera-passed-badge").textContent(), "Đã đạt");
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), false, "Next button unlocked after server PASS");
    assert.equal(await lesson2Btn.isDisabled(), false, "Lesson 02 unlocked in sidebar after Lesson 01 PASS");
    assert.equal(await page.locator(".study-sidebar nav button").nth(2).isDisabled(), true, "Lesson 03 still locked until Lesson 02 cleared");

    await runAxe(page, "cam-pass-1440-light");
    await shot(page, "V7-CAM-pass-1440-light");
    await page.getByRole('button', {name:'Báo chấm sai',exact:true}).click();
    await page.getByRole('button', {name:'Đã báo chấm sai',exact:true}).waitFor();
    assert.equal(reportPosts.at(-1).verdict, 'PASS');
    await setTheme(page, "dark");
    await runAxe(page, "cam-pass-1440-dark");
    await shot(page, "V7-CAM-pass-1440-dark");
    await setTheme(page, "light");

    // Missing-template words advance from the watch step and record only NO_TEMPLATE.
    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    assert.equal(await page.getByTestId("camera-practice-panel").count(), 0);
    await runAxe(page, "cam-notemplate-1440-light");
    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByRole("heading", { name: "Bài 03 – Xin lỗi", exact: true }).waitFor();
    const bypassPost = attemptPosts.at(-1);
    assert.equal(bypassPost.outcome, "BYPASS");
    assert.equal(bypassPost.bypassReason, "NO_TEMPLATE");
    assert.equal(words[1].stage, "LEARNING", "bypass never marks a word remembered");
    // Remembered vocabulary with a template still has a camera step.
    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByTestId("camera-practice-panel").waitFor();
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), true);

    // 9. Mobile 390px + large text scale (1.25x) light & dark + zero overflow + axe 0 violations
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--app-font-scale", "1.25");
    });
    await setTheme(page, "light");
    const overflowLight = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflowLight, false, "no horizontal overflow at 390px with large text (light)");
    await runAxe(page, "cam-mobile-390-light");
    await shot(page, "V7-CAM-mobile-390-light");

    await setTheme(page, "dark");
    const overflowDark = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflowDark, false, "no horizontal overflow at 390px with large text (dark)");
    await runAxe(page, "cam-mobile-390-dark");
    await shot(page, "V7-CAM-mobile-390-dark");

    // Reset viewport & font scale
    await page.evaluate(() => {
      document.documentElement.style.removeProperty("--app-font-scale");
    });
    await setTheme(page, "light");
    await page.setViewportSize({ width: 1440, height: 1000 });

    // =========================================================================
    // MODE B: requiredForProgress = false (Optional camera mode, legacy seen flow)
    // =========================================================================
    assert.equal(await page.evaluate(() => window.__camFixture.initializations), 1, "models stay initialized across attempts and words");
    policy = { ...policy, enabled: false, requiredForProgress: false };
    words = makeWords();
    cursor = { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };
    receipts.clear();
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("signvoice.study.")) localStorage.removeItem(key);
      }
      window.__camFixture.workerMode = "match";
    });
    await page.goto(`${site}/app/tu-dien/dang-hoc?topic=${topicId}`, { timeout: 45000 });
    await page.getByRole("heading", { name: "Bài 01 – Xin chào", exact: true }).waitFor().catch(async error => { throw new Error(`${error.message}\n${await page.locator("main").innerText()}`); });
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), false, "Next button enabled immediately when optional");

    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByTestId("camera-practice-panel").waitFor();

    // Optional camera practice still submits and displays the confirmed pass badge
    await page.getByTestId("camera-open-btn").click();
    await page.getByTestId("camera-preview-controls").waitFor();
    await runAttemptAndWait(page, page.getByTestId("camera-result-card"));
    await page.getByTestId("camera-result-card").filter({ hasText: "Đạt thực hành camera" }).waitFor();
    assert.equal(await page.getByTestId("camera-passed-badge").textContent(), "Đã đạt");

    // Clicking "Bài tiếp theo" still follows legacy local seen flow into Lesson 02 and Lesson 03
    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByRole("heading", { name: "Bài 02 – Cảm ơn", exact: true }).waitFor();
    assert.equal(await page.getByTestId("study-next-lesson-btn").isDisabled(), false, "Optional mode allows advancing past NO_TEMPLATE without bypass");
    await page.getByTestId("study-next-lesson-btn").click();
    await page.getByRole("heading", { name: "Bài 03 – Xin lỗi", exact: true }).waitFor();

    adminView = true;
    await page.goto(`${site}/app/quan-tri`);
    const reports = page.getByRole('region', {name:'Báo chấm sai', exact:true});
    await reports.getByRole('table', {name:'Các từ được báo chấm sai'}).getByRole('cell', {name:'12', exact:true}).waitFor();
    await runAxe(page, 'V68A-admin-1440-light');
    await shot(page, 'V7-CAM-admin-1440-light');
    await page.setViewportSize({width:375,height:812});
    await setTheme(page, 'dark');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await runAxe(page, 'V68A-admin-375-dark');
    await shot(page, 'V7-CAM-admin-375-dark');
    await reports.getByRole('button', {name:/Đánh dấu đã thu lại mẫu cho/}).click();
    await reports.getByText('Chưa có báo cáo.', {exact:true}).waitFor();
    assert.deepEqual(pageErrors, [], "zero uncaught page errors");
    assert.deepEqual(layoutFailures, [], "V100 layout regressions (UI owner; other camera scenarios completed)");
    console.log("camera-practice E2E passed (gate ON/OFF, privacy, denied, preview+slow, warm model reuse, duration preference, unscorable, fail, 503+429 idempotent retry, pass+unlock, NO_TEMPLATE bypass, remembered-word camera step, 1440/390 light/dark, axe 0 violations).");
  } catch (error) {
    console.error(error?.stack || error);
    throw error;
  } finally {
    await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
  }
})().catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
