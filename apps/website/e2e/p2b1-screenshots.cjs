// Visual evidence only: all API/media responses are fixtures; no database writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
const cachedPlaywright = fs.existsSync(cache) && fs.readdirSync(cache)
  .map(entry => path.join(cache, entry, "node_modules/playwright"))
  .find(candidate => fs.existsSync(candidate));
const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3198";
const out = process.env.P2B1_OUT || path.resolve(__dirname, "../../../output/playwright/p2b1");
const oid = n => n.toString(16).padStart(24, "0");
const topic = "1123456789abcdef01234567";
const user = "2123456789abcdef01234567";
const names = ["Xin chào", "Cảm ơn", "Xin lỗi", "Bạn tên gì?", "Bạn khỏe không?", "Bạn ở đâu?", "Bạn làm nghề gì?", "Bạn bao nhiêu tuổi?", "Bạn thích gì?", "Bạn đang làm gì?", "Hẹn gặp lại", "Tạm biệt"];
const words = names.map((word, index) => {
  const hash = (index + 1).toString(16).padStart(64, "0");
  return {
    _id: oid(index + 1), word, meaningEn: index === 0 ? "Hello" : undefined,
    definition: `Nghĩa của từ ${word}.`, notes: "Giơ tay phải ngang vai.\nNguồn: QIPEDC.",
    usageExample: index === 0 ? "Xin chào, rất vui được gặp bạn!" : "",
    thumbnailUrl: `/sign-media/${hash}-3.jpg`,
    imageUrls: [1, 2, 3, 4, 5].map(step => `/sign-media/${hash}-${step}.jpg`),
    videoUrl: `/sign-media/${hash}.mp4`, stage: "LEARNING",
    answerMaskKind: "QIPEDC_TOP_RIGHT", answerMasked: true,
    signTemplate: { status: "READY", url: `/sign-media/tpl/${hash}.json`, version: "1" },
    cameraStatus: "PASSED", cameraExempt: false,
  };
});
const summary = { total: 12, learning: 12, remembered: 0, review: 0 };
const units = [1, 2, 3].map(n => ({
  id: oid(n), topicId: topic, order: n,
  title: ["Xin chào, bạn khỏe không?", "Tôi tên là Lan.", "Hẹn gặp lại ngày mai."][n - 1],
  type: "SENTENCE", contentVersion: 1, locked: n === 3,
  lockReason: n === 3 ? "WORDS_REQUIRED" : null,
  unlock: { required: 5, remembered: n === 3 ? 2 : 5, threshold: 4 },
  availableExerciseTypes: n === 3 ? [] : ["WATCH_AND_PICK_MEANING"], progress: null,
  videoUrl: words[0].videoUrl,
}));
function fixture(endpoint, method, scene) {
  if (endpoint.endsWith("/auth/refresh")) return { accessToken: "fixture-only" };
  if (endpoint.endsWith("/auth/me")) return { id: user, displayName: "Người học", isGuest: false, role: "USER" };
  if (endpoint.endsWith("/notifications")) return { items: [], unread: 0 };
  if (endpoint.endsWith("/users/me/deletion-request")) return { pending: false, status: "NONE" };
  if (endpoint.endsWith("/learning/progress")) return { items: [{ topic: { _id: topic, name: "Giao tiếp & Câu hỏi" }, summary }], summary, pagination: { page: 1, pageSize: 10, pages: 1, total: 1 } };
  if (endpoint.endsWith("/learning/assistant")) return { actions: [
    { kind: "review", label: "Ôn ngay", detail: "Có 3 từ đến hạn ôn tập.", topicId: topic, count: 3 },
    { kind: "lesson", label: "Học tiếp", detail: "Tiếp tục bài 4 của chủ đề.", topicId: topic, entryId: oid(4), page: 1, lesson: 4 },
  ], weekly: { source: "rules", text: "Tuần này bạn đã học 12 từ." }, generatedAt: new Date().toISOString() };
  if (endpoint.endsWith("/camera-policy")) return { enabled: true, requiredForProgress: true, thresholds: { score: 0.5, quality: 0.8 }, scorerVersion: "landmark-dtw-v1", bypassReasons: ["NO_TEMPLATE"], allowedTemplateStatuses: ["READY"] };
  if (endpoint.endsWith("/cursor")) return { entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20 };
  if (endpoint === `/api/v1/learning/topics/${topic}/sentences`) return { units, summary: { total: 3, unlocked: 2, seen: 0, meaningCorrect: 0 } };
  if (endpoint === `/api/v1/learning/sentences/${oid(1)}/exercises` && method === "POST") return {
    exerciseId: oid(100), unitId: oid(1), contentVersion: 1, type: "WATCH_AND_PICK_MEANING",
    videoUrl: words[0].videoUrl, expiresAt: "2030-01-01T00:00:00Z",
    options: ["Chào hỏi và hỏi thăm sức khỏe", "Hỏi đường đến trường", "Cảm ơn và tạm biệt", "Giới thiệu tên mình"].map((text, n) => ({ id: `00000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`, text })),
  };
  if (endpoint.endsWith(`/topics/${topic}/practice-sessions`) && method === "POST") return {
    sessionId: oid(1000), status: "OPEN", page: 1, remaining: 1,
    expiresAt: "2030-01-01T00:00:00Z", questions: [{
      questionId: "00000000-0000-4000-8000-000000000100", direction: "WORD_TO_VIDEO",
      prompt: { label: names[0] }, attempts: 0, lastCorrect: null, solved: false, exhausted: false,
      options: words.slice(0, 4).map((word, n) => ({
        optionId: `00000000-0000-4000-8000-${String(n + 1).padStart(12, "0")}`,
        videoUrl: word.videoUrl, posterUrl: word.thumbnailUrl,
        answerMaskKind: word.answerMaskKind, answerMasked: word.answerMasked,
      })),
    }],
  };
  if (endpoint.endsWith(`/topics/${topic}`)) return {
    topic: { _id: topic, name: "Giao tiếp & Câu hỏi", learnerCount: 4 }, enrolled: true,
    summary, items: scene === "camera-help" ? words.map(word => ({ ...word, cameraStatus: "NONE" })) : words,
    pagination: { page: 1, pageSize: 20, pages: 1, total: 12 }, resumePage: 1,
  };
  return {};
}

module.exports = { fixture, topic, oid };
if (require.main === module) (async () => {
  const { chromium } = require(process.env.W3_PLAYWRIGHT || cachedPlaywright || "playwright");
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const results = [];
  const only = (process.env.P2B1_ONLY || "").split(",").filter(Boolean);
  try {
    for (const locale of ["en", "vi"]) for (const width of [1440, 390]) for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, colorScheme: theme });
      await context.addInitScript(({ user, topic, ids, theme }) => {
        localStorage.setItem("flutter.user_id", JSON.stringify(user));
        localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
        localStorage.setItem("signvoice.member", JSON.stringify(user));
        localStorage.setItem(`signvoice.study.seen.v1:${user}:${topic}`, JSON.stringify(ids));
        localStorage.setItem("signvoice-theme", theme);
        // Force the capture failure itself, rather than merely showing an idle permission hint.
        navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Fixture: camera permission denied", "NotAllowedError"); };
        // Model readiness fixture used by V126-camera; permission/capture UI stays real.
        window.Worker = class {
          postMessage(message) {
            const reply = message.type === "init" ? { type: "ready", ready: { delegate: "CPU" } } :
              { type: "result", frame: { timestampMs: performance.now(), hands: [null, null], pose: [] } };
            setTimeout(() => this.onmessage?.({ data: { id: message.id, ...reply } }), 0);
          }
          terminate() {}
        };
      }, { user, topic, ids: words.map(word => word._id), theme });
      await context.route("**/sign-media/tpl/*.json", route => route.fulfill({ contentType: "application/json", body: fs.readFileSync(path.join(__dirname, "../lib/sign-practice/__fixtures__/d1-packed.json")) }));
      await context.route("**/sign-media/*.jpg", route => route.fulfill({ contentType: "image/jpeg", body: fs.readFileSync(path.join(__dirname, "fixtures/sign.jpg")) }));
      await context.route("**/sign-media/*.mp4", route => route.fulfill({ contentType: "video/mp4", body: fs.readFileSync(path.join(__dirname, "fixtures/sign.mp4")) }));
      const requests = [];
      let scene;
      await context.route("**/api/v1/**", route => {
        const endpoint = new URL(route.request().url()).pathname;
        requests.push(`${route.request().method()} ${endpoint}`);
        return route.fulfill({ json: { success: true, data: fixture(endpoint, route.request().method(), scene) } });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      const prefix = locale === "en" ? "/en" : "";
      const scenes = [
        ["studying", "/app/tu-dien/dang-hoc", '[data-testid="learn-studying-topics"]'],
        ["topic", `/app/tu-dien/chu-de/${topic}`, ".learn-topic"],
        ["lesson", `/app/tu-dien/dang-hoc?topic=${topic}`, '[data-testid="study-watch-step"]'],
        ["camera-help", `/app/tu-dien/dang-hoc?topic=${topic}&word=${words[0]._id}&page=1&step=camera`, '[data-testid="camera-practice-panel"]'],
        ["sentence", `/app/tu-dien/chu-de/${topic}/cau`, '[data-testid="sentence-watch-question"]'],
        ["quiz", `/app/tu-dien/dang-hoc?topic=${topic}`, '[data-testid="practice-question"]'],
        ["onboarding", "/app", 'dialog[open]'],
      ];
      for (const [name, url, selector] of scenes) {
        if (only.length && !only.includes(name)) continue;
        scene = name;
        await page.goto(site + prefix + url);
        if (name === "onboarding") {
          await page.evaluate(user => localStorage.setItem(`signvoice.first-run.v1:${user}`, "pending"), user);
          await page.reload();
        }
        if (name === "quiz") {
          if (width === 390) await page.locator('[data-testid="study-list-toggle"]').click();
          await page.locator(".study-practice-link").click();
        }
        if (name === "camera-help") {
          await page.locator('[data-testid="camera-open-btn"], [data-testid="camera-retry-open"]').first().click();
          await page.locator('[data-testid="camera-practice-panel"][data-phase="denied"]').waitFor().catch(async error => {
            console.log(await page.locator("body").innerText());
            await page.screenshot({ path: path.join(out, "P2B1-debug.png") });
            throw error;
          });
        }
        await page.locator(selector).first().waitFor().catch(async error => {
          console.log(name, await page.locator("body").innerText(), requests);
          throw error;
        });
        if (name === "sentence") assert(requests.includes(`POST /api/v1/learning/sentences/${oid(1)}/exercises`));
        await page.evaluate(theme => {
          document.documentElement.dataset.theme = theme;
          document.documentElement.style.colorScheme = theme;
        }, theme);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
        assert.equal(await page.locator("html").getAttribute("lang"), locale);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `${name}: horizontal overflow`);
        const file = `P2B1-${locale.toUpperCase()}-${width}-${theme}-${name}.png`;
        await page.screenshot({ path: path.join(out, file), animations: "disabled", timeout: 60000 });
        results.push({ file, scene: name, locale, width, theme, text: await page.locator("body").innerText() });
        console.log(file);
      }
      assert.deepEqual(errors, [], "browser errors");
      await context.close();
    }
    fs.writeFileSync(path.join(out, "P2B1-shots-report.json"), JSON.stringify({ capturedAt: new Date().toISOString(), site, results }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
