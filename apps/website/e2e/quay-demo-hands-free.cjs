const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

// Isolated account/API and canvas camera: no physical device, Drive, or backend writes.
async function main() {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const sampleVideo = fs.readFileSync(path.resolve(__dirname, "../../../deploy/sign-library-media/002599b4bd0f607784fea052826cd804d0f0283959cf8708b93ebef6f4b5e785.mp4"));
    const errors = [], posts = [], sampleWords = [];
    page.on("pageerror", error => errors.push(error.message));
    const targets = ["ô tô", "xe đạp"], words = [...targets, ...require("../../../backend/src/config/demo-vocab.json").filter(word => !targets.includes(word))], rows = [];
    let deleted = 0, baseline = 0, delayedUpload = false;
    const counts = () => Object.fromEntries(words.map(word => [word, (targets.includes(word) ? baseline + rows.filter(row => row.word === word).length : 10)]));
    await page.route("**/api/v1/**", async route => {
      const request = route.request(), url = new URL(request.url());
      const reply = data => route.fulfill({ json: { success: true, data } });
      if (url.pathname.endsWith("/auth/refresh")) return reply({ accessToken: "fixture" });
      if (url.pathname.endsWith("/auth/me")) return reply({ id: "b".repeat(24), displayName: "Fixture", email: "fixture@example.com", isGuest: false, permissions: ["demo:record"] });
      if (url.pathname.endsWith("/takes")) return reply({ takes: rows.filter(row => row.word === url.searchParams.get("word")) });
      if (url.pathname.endsWith("/video")) return route.fulfill({ contentType: "video/mp4", body: sampleVideo });
      if (url.pathname.includes("/samples/")) {
        sampleWords.push(url.searchParams.get("word"));
        return route.fulfill({ contentType: "video/mp4", body: sampleVideo });
      }
      if (request.method() === "POST") {
        const body = request.postDataJSON(); posts.push(body);
        if (delayedUpload) { delayedUpload = false; await new Promise(resolve => setTimeout(resolve, 9000)); }
        const row = { id: String(posts.length).padStart(24, "0"), word: body.word, durationMs: body.durationMs, sizeBytes: 200, createdAt: new Date().toISOString() };
        rows.unshift(row); return reply({ id: row.id, counts: counts() });
      }
      if (request.method() === "DELETE") {
        const index = rows.findIndex(row => url.pathname.endsWith(row.id));
        if (index >= 0) rows.splice(index, 1);
        deleted++; return reply({ counts: counts() });
      }
      return reply({ words, person: "Fixture", configured: true, counts: counts(), recent: rows });
    });
    await page.addInitScript(() => {
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      localStorage.setItem("flutter.user_id", JSON.stringify("b".repeat(24)));
      window.fixtureConstraints = []; window.fixtureZoom = []; window.fixtureRecordings = [];
      window.Worker = class {
        postMessage(message) {
          message.frame?.close();
          setTimeout(() => this.onmessage?.({ data: message.type === "init" ? { id: message.id, type: "ready", ready: {} } : { id: message.id, type: "result", frame: { timestampMs: message.timestampMs, pose: [], hands: [] } } }), 0);
        }
        terminate() {}
      };
      navigator.mediaDevices.enumerateDevices = async () => [
        { kind: "videoinput", deviceId: "laptop", label: "Laptop 4:3" },
        { kind: "videoinput", deviceId: "usb", label: "USB 16:9" },
      ];
      navigator.mediaDevices.getUserMedia = async constraints => {
        window.fixtureConstraints.push(constraints);
        const usb = constraints.video.deviceId?.exact === "usb";
        const canvas = document.createElement("canvas"); canvas.width = 1280; canvas.height = usb ? 720 : 960;
        const draw = () => {
          const ctx = canvas.getContext("2d"); ctx.fillStyle = "#123"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.fillStyle = "white"; ctx.fillRect(0, 0, canvas.width, 24); ctx.fillRect(0, canvas.height - 24, canvas.width, 24);
          ctx.fillText(String(Date.now()), 100, 100);
        };
        draw(); const stream = canvas.captureStream(10), timer = setInterval(draw, 100), track = stream.getVideoTracks()[0];
        const stop = track.stop.bind(track); track.stop = () => { clearInterval(timer); stop(); };
        track.getCapabilities = () => ({ zoom: { min: 1, max: 4 } });
        track.applyConstraints = async value => { window.fixtureZoom.push(value); };
        window.fixtureTrack = track;
        return stream;
      };
      const NativeRecorder = window.MediaRecorder;
      window.MediaRecorder = class extends NativeRecorder {
        constructor(stream, options) {
          super(stream, options);
          window.fixtureRecordings.push(stream.getVideoTracks()[0].getSettings());
        }
      };
    });
    await page.goto(`${process.env.QUAY_DEMO_ORIGIN || "http://127.0.0.1:3002"}/app/quay-demo`);
    await page.getByRole("button", { name: "Mở camera", exact: true }).click();
    const ready = () => page.getByText("Camera sẵn sàng. Nhấn Space hoặc bấm Quay.", { exact: true }).waitFor();
    await ready();
    assert.deepEqual(await page.evaluate(() => window.fixtureConstraints[0].video), {
      width: { ideal: 1280 }, height: { ideal: 960 }, aspectRatio: { ideal: 4 / 3 }, facingMode: { ideal: "user" }, frameRate: { ideal: 30, max: 30 },
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    const framing = await page.evaluate(() => {
      const video = document.querySelector(".demo-camera video"), box = video.getBoundingClientRect(), sample = document.querySelector(".demo-sample-preview").getBoundingClientRect();
      return { width: video.videoWidth, height: video.videoHeight, fit: getComputedStyle(video).objectFit, box: { x: box.x, y: box.y, width: box.width, height: box.height }, sampleRatio: sample.width / sample.height };
    });
    assert.deepEqual([framing.width, framing.height, framing.fit], [1280, 960, "contain"]);
    assert.ok(Math.abs(framing.box.width / framing.box.height - 4 / 3) < 0.01);
    assert.ok(Math.abs(framing.sampleRatio - 4 / 3) < 0.01);
    assert.ok(framing.box.y + framing.box.height <= 1080, JSON.stringify(framing));
    assert.deepEqual(await page.evaluate(() => window.fixtureZoom[0]), { advanced: [{ zoom: 1 }] });
    const output = path.resolve(__dirname, "../../../output/playwright");
    fs.mkdirSync(output, { recursive: true });
    await page.screenshot({ path: path.join(output, "quay-demo-framing.png") });
    console.log("PASS 4:3 request, minimum zoom, full matching frame visible at 1080p", framing.box);
    await page.locator("#demo-device").selectOption("usb"); await ready();
    await page.waitForFunction(() => document.querySelector(".demo-camera video").videoHeight === 720);
    assert.equal(await page.evaluate(() => localStorage.getItem("signvoice:demo-camera")), "usb");
    assert.equal(await page.locator("#demo-device option:checked").textContent(), "USB 16:9");
    const ratio169 = await page.locator(".demo-camera .demo-preview").boundingBox();
    assert.ok(Math.abs(ratio169.width / ratio169.height - 16 / 9) < 0.01);
    await page.locator("#demo-device").selectOption("laptop"); await ready();
    await page.waitForFunction(() => document.querySelector(".demo-camera video").videoHeight === 960);
    console.log("PASS device selector reopens and follows actual 16:9/4:3 frames");
    assert.equal(await page.locator("#demo-countdown").inputValue(), "3");
    assert.equal(await page.locator("#demo-pause").inputValue(), "3");
    await page.locator("#demo-countdown").selectOption("5");
    assert.equal(await page.evaluate(() => localStorage.getItem("signvoice:demo-countdown")), "5");
    await page.locator("#demo-countdown").selectOption("3");
    await page.locator("#demo-seconds").selectOption("2");
    await page.locator("#demo-pause").selectOption("5");
    await page.getByRole("checkbox", { name: "Quay 1 lần rồi sang từ mới", exact: true }).check();
    await page.getByRole("checkbox", { name: "Tự quay liên tục", exact: true }).check();
    assert.equal(await page.evaluate(() => localStorage.getItem("signvoice:demo-continuous")), "true");
    assert.equal(await page.evaluate(() => localStorage.getItem("signvoice:demo-pause")), "5");
    assert.equal(await page.getByRole("checkbox", { name: "Tự lưu sau khi quay", exact: true }).isChecked(), true);
    const loopHeight = (await page.locator(".demo-camera .demo-preview:visible").boundingBox()).height;
    await page.getByRole("button", { name: "Bắt đầu quay rảnh tay", exact: true }).click();
    await page.locator(".demo-countdown").getByText("3", { exact: true }).waitFor();
    await page.locator(".demo-recording-indicator").waitFor();
    await page.locator(".demo-overlay-word").getByText("Tiếp: xe đạp", { exact: true }).waitFor();
    assert.ok(Math.abs((await page.locator(".demo-camera .demo-preview:visible").boundingBox()).height - loopHeight) <= 2, "hands-free queue/pause preserves frame height");
    await page.locator('.demo-samples video[aria-label="Video mẫu 1: xe đạp"]').waitFor();
    await page.waitForFunction(() => document.querySelector(".demo-samples video")?.readyState >= 2, null, { timeout: 4000 }).catch(async error => {
      console.error("sample diagnostics", sampleVideo.length, await page.locator(".demo-samples video").evaluate(video => ({ src: video.src, error: video.error?.message, state: video.readyState, network: video.networkState })));
      throw error;
    });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(output, "quay-demo-pause.png") });
    assert.equal(posts.length, 1); assert.equal(posts[0].word, "ô tô");
    await page.keyboard.press("Delete");
    await page.getByRole("button", { name: "Xóa thật?", exact: true }).waitFor();
    await page.keyboard.press("Delete");
    await page.waitForFunction(() => document.querySelector(".demo-status")?.textContent.includes("thùng rác"));
    assert.equal(deleted, 1); assert.equal(rows.length, 0);
    console.log("PASS Delete during pause with start button focused");
    await page.locator(".demo-overlay-word").getByText("Tiếp: ô tô", { exact: true }).waitFor({ timeout: 20000 });
    await page.getByText("Đã lưu hết", { exact: true }).waitFor();
    assert.deepEqual(posts.map(post => post.word), targets);
    assert.ok(sampleWords.includes("xe đạp"));
    assert.equal(await page.getByRole("button", { name: "Lưu lên Google Drive", exact: true }).count(), 0);
    await page.keyboard.press("Escape");
    await page.locator(".demo-stop-preview").waitFor({ state: "detached" });
    await page.waitForTimeout(8500);
    assert.equal(posts.length, 2, "Esc cancels subsequent countdown/recording");
    assert.deepEqual(await page.evaluate(() => window.fixtureRecordings.map(row => [row.width, row.height])), [[1280, 960], [1280, 960]]);
    const recordedSize = await page.evaluate(async base64 => {
      const video = document.createElement("video"), url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], { type: "video/webm" }));
      try {
        await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = reject; video.src = url; });
        return [video.videoWidth, video.videoHeight];
      } finally { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
    }, posts[0].video);
    assert.deepEqual(recordedSize, [1280, 960]);
    console.log("PASS two-word continuous loop, native resolution and Esc stop");
    const start = page.getByRole("button", { name: "Bắt đầu quay rảnh tay", exact: true });
    for (const stop of [
      () => page.locator(".demo-stop-preview").click(),
      () => page.keyboard.press("Space"),
      () => page.getByRole("button", { name: "Dừng (Esc)", exact: true }).click(),
      () => page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange")); delete document.hidden; }),
      () => page.evaluate(() => window.fixtureTrack.dispatchEvent(new Event("ended"))),
    ]) {
      await start.click(); await page.locator(".demo-countdown").waitFor(); await stop();
      await page.locator(".demo-stop-preview").waitFor({ state: "detached" });
      await page.waitForTimeout(1100);
      if (await page.getByRole("button", { name: "Mở camera", exact: true }).count()) {
        await page.getByRole("button", { name: "Mở camera", exact: true }).click(); await ready();
      }
      assert.equal(posts.length, 2);
    }
    console.log("PASS preview, Space, Stop, page hide and camera loss cancel the loop");
    rows.length = 0; baseline = 9; delayedUpload = true;
    await page.reload();
    await page.getByRole("button", { name: "Mở camera", exact: true }).click(); await ready();
    assert.equal(await page.locator("#demo-device").inputValue(), "laptop");
    assert.equal(await page.locator("#demo-pause").inputValue(), "5");
    assert.equal(await page.getByRole("checkbox", { name: "Tự quay liên tục", exact: true }).isChecked(), true);
    await page.locator("#demo-seconds").selectOption("2");
    await start.click();
    await page.getByText("Đã đủ tất cả các từ. Đã dừng tự quay.", { exact: true }).waitFor({ timeout: 30000 });
    await page.locator(".demo-stop-preview").waitFor({ state: "detached" });
    await page.waitForTimeout(6500);
    assert.deepEqual(posts.slice(2).map(post => post.word), targets);
    assert.deepEqual(targets.map(word => counts()[word]), [10, 10]);
    console.log("PASS persisted settings and all-full stop when previous upload completes during recording");
    await page.evaluate(() => window.scrollTo(0, 0));
    const finalBox = await page.locator(".demo-camera .demo-preview").boundingBox();
    assert.ok(finalBox.y + finalBox.height <= 1080, "full camera remains visible with saved takes");
    await page.screenshot({ path: path.join(output, "quay-demo-hands-free.png") });
    // Frame sizing must not depend on the takes list, replay, status, or page scroll.
    rows.length = 0; baseline = 0;
    await page.setViewportSize({ width: 1920, height: 950 });
    await page.reload();
    await page.getByRole("button", { name: "Mở camera", exact: true }).click(); await ready();
    await page.getByRole("checkbox", { name: "Tự quay liên tục", exact: true }).uncheck();
    await page.getByRole("checkbox", { name: "Quay 1 lần rồi sang từ mới", exact: true }).uncheck();
    await page.getByRole("checkbox", { name: "Tự lưu sau khi quay", exact: true }).check();
    await page.locator("#demo-seconds").selectOption("2");
    const panel = page.locator(".demo-takes");
    const preview = page.locator(".demo-camera .demo-preview:visible");
    await panel.getByText("Chưa có lần quay.", { exact: true }).waitFor();
    const liveHeight = (await preview.boundingBox()).height;
    const fixedFrame = async state => {
      await page.waitForTimeout(150); // Allow ResizeObserver/layout to settle before measuring.
      const camera = await preview.boundingBox(), sample = await page.locator(".demo-sample-preview").boundingBox();
      assert.ok(Math.abs(camera.height - liveHeight) <= 2, `${state}: camera ${camera.height} vs live ${liveHeight}`);
      assert.ok(Math.abs(sample.height - liveHeight) <= 2, `${state}: sample ${sample.height} vs live ${liveHeight}`);
      assert.ok(Math.abs(camera.width / camera.height - 4 / 3) < 0.01, state);
      assert.equal(await preview.locator("video").evaluate(video => getComputedStyle(video).objectFit), "contain");
      console.log(`PASS fixed frame ${state}: ${camera.height}px`);
    };
    await fixedFrame("live, no takes");
    for (let n = 1; n <= 3; n++) {
      await page.getByRole("button", { name: "Quay (Space)", exact: true }).click();
      await page.waitForFunction(n => document.querySelectorAll(".demo-takes li").length === n && [...document.querySelectorAll(".demo-takes li")].every(row => row.textContent.includes("đã lưu")), n);
      await fixedFrame(`${n} saved takes`);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    const recordButton = await page.getByRole("button", { name: "Quay (Space)", exact: true }).boundingBox();
    const fullFrame = await preview.boundingBox();
    assert.ok(fullFrame.y + fullFrame.height <= 950 && recordButton.y + recordButton.height <= 950, JSON.stringify({ fullFrame, recordButton }));
    await panel.getByRole("button", { name: "Xem", exact: true }).first().click();
    await page.getByRole("button", { name: "Đóng xem lại", exact: true }).waitFor();
    await fixedFrame("local replay");
    await page.getByRole("button", { name: "Đóng xem lại", exact: true }).click();
    await page.getByRole("button", { name: "Từ sau", exact: true }).click();
    await panel.getByText("Chưa có lần quay.", { exact: true }).waitFor();
    await fixedFrame("after Từ sau");
    for (let n = rows.length; n < 10; n++) rows.push({ id: `a${String(n).padStart(23, "0")}`, word: targets[0], durationMs: 2000, sizeBytes: 200, createdAt: new Date().toISOString() });
    await page.reload();
    await page.getByRole("button", { name: "Mở camera", exact: true }).click(); await ready();
    await page.getByRole("button", { name: `${targets[0]} 10/10`, exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll(".demo-takes li").length === 10);
    await fixedFrame("10 saved takes");
    assert.ok(await panel.locator("ul").evaluate(list => list.scrollHeight > list.clientHeight), "long takes list scrolls internally");
    await panel.getByRole("button", { name: "Xem", exact: true }).first().click();
    await page.getByRole("button", { name: "Đóng xem lại", exact: true }).waitFor();
    await fixedFrame("Drive replay");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
