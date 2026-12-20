// Playwright regression for Sign->Speech mobile layout (360x780 above 72px bottom nav + safe-area)
// with 1, 5, and 12 words, plus 200% zoom settings wrapping check.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function resolvePlaywright() {
  if (process.env.W3_PLAYWRIGHT && fs.existsSync(process.env.W3_PLAYWRIGHT)) {
    return require(process.env.W3_PLAYWRIGHT);
  }
  try {
    return require("playwright");
  } catch {
    const npx = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
    if (fs.existsSync(npx)) {
      for (const entry of fs.readdirSync(npx)) {
        const candidate = path.join(npx, entry, "node_modules/playwright");
        if (fs.existsSync(candidate)) return require(candidate);
      }
    }
    throw new Error("Playwright module not found; set W3_PLAYWRIGHT.");
  }
}

const { chromium } = resolvePlaywright();
const origin = (process.env.COMMUI_ORIGIN || "http://127.0.0.1:3099").replace(/\/$/, "");
const shotDir = process.env.COMMUI_IMAGE_DIR || "";
const routePath = "/app/giao-tiep/ky-hieu-thanh-giong-noi";
const user = {
  id: "a".repeat(24),
  email: "commui@example.invalid",
  displayName: "CommUI Tester",
  role: "USER",
  isGuest: false,
};

const sampleWords = [
  "cảm ơn",
  "bạn",
  "khỏe",
  "cảm ơn",
  "không",
  "tôi",
  "vui",
  "được",
  "gặp",
  "cảm ơn",
  "hôm nay",
  "người",
];

async function prepareContext(context, { dark = true } = {}) {
  await context.addInitScript(({ id, dark }) => {
    localStorage.setItem("flutter.user_id", JSON.stringify(id));
    localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
    if (dark) {
      localStorage.setItem("signvoice-theme", "dark");
      window.addEventListener("DOMContentLoaded", () => {
        document.documentElement.dataset.theme = "dark";
      });
    }
    navigator.mediaDevices.enumerateDevices = async () => [
      { kind: "videoinput", deviceId: "front-fixture" },
      { kind: "videoinput", deviceId: "back-fixture" },
    ];
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext("2d");
      const draw = () => {
        ctx.fillStyle = "#162d50";
        ctx.fillRect(0, 0, 640, 480);
        ctx.fillStyle = "#60a5fa";
        ctx.beginPath();
        ctx.arc(320, 170, 56, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "600 22px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("COMMUI live camera preview", 320, 290);
      };
      draw();
      const timer = setInterval(draw, 250);
      const stream = canvas.captureStream(5);
      const track = stream.getVideoTracks()[0];
      const stop = track.stop.bind(track);
      track.stop = () => {
        clearInterval(timer);
        stop();
      };
      return stream;
    };
  }, { id: user.id, dark });

  await context.route("**/api/v1/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (pathname.endsWith("/auth/refresh")) return ok({ accessToken: "fixture-access" });
    if (pathname.endsWith("/auth/me")) return ok(user);
    if (pathname.endsWith("/users/me/deletion-request")) return ok({ status: "NONE" });
    if (pathname.endsWith("/ai/stream-ticket")) return ok({ ticket: "fixture.ticket.sig" });
    return ok({ items: [], unread: 0 });
  });

  const state = {
    word: "xin chào",
    candidates: [
      { label: "xin chào", score: 0.86 },
      { label: "bạn", score: 0.09 },
      { label: "khỏe", score: 0.03 },
    ],
  };

  await context.routeWebSocket("**/sign-ai/v1/stream*", (socket) => {
    socket.onMessage((msg) => {
      if (typeof msg === "string") {
        socket.send(JSON.stringify({ type: "ready", stream_protocol: 2 }));
        return;
      }
      const bytes = Buffer.from(msg);
      const headerEnd = 4 + bytes.readUInt32BE(0);
      const header = JSON.parse(bytes.subarray(4, headerEnd).toString("utf8"));
      socket.send(JSON.stringify({ type: "frame_received", sequence: header.sequence }));
      const extras = ["xin chào", "bạn", "khỏe", "cảm ơn"].filter((w) => w !== state.word);
      const candidates = [
        { label: state.word, score: 0.86 },
        { label: extras[0], score: 0.09 },
        { label: extras[1], score: 0.03 },
      ];
      socket.send(
        JSON.stringify({
          type: "result",
          sequence: header.sequence,
          timestamp_ms: header.timestamp_ms,
          inference: { observation_timestamp_ms: header.timestamp_ms },
          hands: 2,
          confirmed: state.word,
          score: 0.86,
          candidates,
        }),
      );
    });
  });

  return state;
}

async function measureAboveNav(page, wordCount) {
  const metrics = await page.evaluate(() => {
    window.scrollTo(0, 0);
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const controls = [
      ...document.querySelectorAll(
        ".camera-actions button, .camera-mode-trigger, .camera-result-actions button, .camera-candidate, .camera-suggestions button, .camera-chips button, .camera-sentence .comm-text-danger, .camera-result-footer button",
      ),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: el.textContent?.trim() || el.getAttribute("aria-label") || "",
        width: r.width,
        height: r.height,
        bottom: r.bottom,
      };
    });
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollY: window.scrollY,
      nav: rect('[data-testid="app-nav"]'),
      preview: rect('[data-testid="camera-preview"]'),
      result: rect(".camera-result"),
      candidates: rect(".camera-candidates"),
      suggestions: rect('[data-testid="camera-suggestions"]'),
      chips: rect(".camera-chips"),
      clearBtn: rect(".camera-sentence .comm-text-danger"),
      footer: rect(".camera-result-footer"),
      chipCount: document.querySelectorAll(".camera-chips button").length,
      statusPillCount: document.querySelectorAll('[data-testid="camera-status-pill"]').length,
      controls,
    };
  });

  assert.equal(metrics.chipCount, wordCount, `Expected ${wordCount} sentence chips`);
  assert.equal(metrics.statusPillCount, 1, "Status pill must not be duplicated");
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth,
    `Horizontal overflow: ${metrics.scrollWidth} > ${metrics.innerWidth} culprits=${JSON.stringify(
      await page.evaluate(() =>
        [...document.querySelectorAll("*")]
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
          .slice(0, 8)
          .map((el) => ({ tag: el.tagName, cls: el.className, right: Math.round(el.getBoundingClientRect().right) })),
      ),
    )}`,
  );
  assert.ok(metrics.nav, "Mobile bottom nav must be present");
  assert.ok(metrics.nav.height >= 70 && metrics.nav.height <= 80, `Unexpected nav height ${metrics.nav.height}`);
  const navTop = metrics.nav.top;
  assert.ok(navTop <= 709, `Expected bottom nav top <= 709, got ${navTop}`);

  for (const [name, box] of Object.entries({
    preview: metrics.preview,
    result: metrics.result,
    candidates: metrics.candidates,
    suggestions: metrics.suggestions,
    chips: metrics.chips,
    clearBtn: metrics.clearBtn,
    footer: metrics.footer,
  })) {
    assert.ok(box, `Missing ${name} at ${wordCount} words`);
    assert.ok(
      box.bottom <= navTop + 0.5,
      `[${wordCount} words] ${name}.bottom (${box.bottom.toFixed(1)}px) occluded by bottom nav (${navTop.toFixed(1)}px)`,
    );
  }

  for (const ctrl of metrics.controls) {
    assert.ok(ctrl.height >= 47.5, `[${wordCount} words] Control "${ctrl.text}" height ${ctrl.height.toFixed(1)} < 48px`);
    assert.ok(ctrl.width >= 47.5, `[${wordCount} words] Control "${ctrl.text}" width ${ctrl.width.toFixed(1)} < 48px`);
  }

  console.log(
    `PASS 360x780 (${wordCount} words): preview=${metrics.preview.height.toFixed(1)}px, chipsBottom=${metrics.chips.bottom.toFixed(1)}px, footerBottom=${metrics.footer.bottom.toFixed(1)}px <= navTop=${navTop.toFixed(1)}px`,
  );
  return metrics;
}

async function run() {
  const executablePath = [
    process.env.W3_CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find((p) => p && fs.existsSync(p));

  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    // 1. Mobile 360x780 active recording with 1, 5, and 12 words.
    const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 });
    const stream = await prepareContext(context, { dark: true });
    const page = await context.newPage();
    page.on("pageerror", (e) => console.error("PAGEERROR:", e));
    stream.word = sampleWords[0];
    await page.goto(origin + routePath, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Cho phép camera", exact: true }).click();
    await page.getByTestId("camera-result").filter({ hasText: sampleWords[0] }).waitFor({ timeout: 10000 });

    const addBtn = page.getByRole("button", { name: "Thêm vào câu", exact: true });
    let wordIdx = 0;
    let added = 0;
    for (const target of [1, 5, 12]) {
      while (added < target) {
        if (added > 0) {
          stream.word = sampleWords[wordIdx % sampleWords.length];
          await page.getByTestId("camera-result").filter({ hasText: stream.word }).waitFor({ timeout: 10000 });
        }
        await addBtn.click();
        added++;
        wordIdx++;
      }
      // Show active recognized sign with top-3 candidates while sentence has `target` words.
      stream.word = "xin chào";
      await page.getByTestId("camera-result").filter({ hasText: "xin chào" }).waitFor({ timeout: 10000 });
      await measureAboveNav(page, target);
      if (shotDir && target === 5) {
        await page.screenshot({ path: path.join(shotDir, "COMMUI-after-web-recording-360.png") });
      }
      // Clear current "xin chào" by adding or resetting only before next target loop:
      if (target < 12) {
        await addBtn.click();
        added++;
      }
    }

    // Settings popover at 360x780.
    await page.getByTestId("camera-mode-trigger").click();
    await page.getByTestId("camera-mode-panel").waitFor();
    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, "COMMUI-after-web-settings-360.png") });
    }
    await context.close();

    // 2. 200% zoom (180x390 CSS px @ 2x DPR) recording + settings NIT-2 check.
    const zoomCtx = await browser.newContext({ viewport: { width: 180, height: 390 }, deviceScaleFactor: 2 });
    await prepareContext(zoomCtx, { dark: true });
    const zoomPage = await zoomCtx.newPage();
    await zoomPage.goto(origin + routePath, { waitUntil: "networkidle" });
    await zoomPage.getByRole("button", { name: "Cho phép camera", exact: true }).click();
    await zoomPage.getByTestId("camera-result").filter({ hasText: "xin chào" }).waitFor({ timeout: 10000 });
    await zoomPage.getByRole("button", { name: "Thêm vào câu", exact: true }).click();
    const recOverflow = await zoomPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(recOverflow.scrollWidth <= recOverflow.innerWidth, `200% recording overflow: ${JSON.stringify(recOverflow)}`);
    if (shotDir) {
      await zoomPage.screenshot({ path: path.join(shotDir, "COMMUI-after-web-recording-200.png") });
    }

    await zoomPage.getByTestId("camera-mode-trigger").click();
    await zoomPage.getByTestId("camera-mode-panel").waitFor();
    const settingsCheck = await zoomPage.evaluate(() => {
      const btn = document.querySelector('[data-testid="camera-mode-option-words"] span');
      const range = document.createRange();
      let lines = 0;
      if (btn && btn.firstChild) {
        range.selectNodeContents(btn.firstChild);
        lines = range.getClientRects().length;
      }
      const btnRect = btn ? btn.getBoundingClientRect() : null;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        labelWidth: btnRect ? btnRect.width : 0,
        lines,
      };
    });
    assert.ok(settingsCheck.scrollWidth <= settingsCheck.innerWidth, `200% settings overflow: ${JSON.stringify(settingsCheck)}`);
    assert.ok(settingsCheck.labelWidth >= 60, `Expected wider label space at 200% zoom, got ${settingsCheck.labelWidth}`);
    console.log(`PASS 200% zoom (180x390): overflowX=false, labelWidth=${settingsCheck.labelWidth.toFixed(1)}px, lines=${settingsCheck.lines}`);
    if (shotDir) {
      await zoomPage.screenshot({ path: path.join(shotDir, "COMMUI-after-web-settings-200.png") });
    }
    await zoomCtx.close();
  } finally {
    await browser.close();
  }
}

module.exports = { prepareContext, resolvePlaywright };

if (require.main === module) run().catch((err) => {
  console.error(err);
  process.exit(1);
});
