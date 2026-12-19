const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

process.env.NODE_ENV = "test";
process.env.SIGNVOICE_LOCAL_ATLAS = "false";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/signvoice_camera_fixture";
const backend = createRequire(path.resolve(__dirname, "../../../backend/package.json"));
backend("tsx/cjs");
const express = backend("express");
const { createNextPublicProxy } = backend("./src/next-public-proxy.ts");
const next = new URL(process.env.CAM_WEB_NEXT_ORIGIN || "http://127.0.0.1:3002");
assert.equal(next.hostname, "127.0.0.1", "Use an isolated loopback Next server");
const hub = "/app/giao-tiep";
const camera = hub + "/ky-hieu-thanh-giong-noi";
const speech = hub + "/giong-noi-thanh-ky-hieu";
const shotDir = process.env.CAM_WEB_IMAGE_DIR;
const ticket = "fixture.fake.signature";
const user = { id: "a".repeat(24), email: "camera@example.invalid", displayName: "Học viên", role: "USER", isGuest: false };

async function setUp(context, { switchSources = false } = {}) {
  const fixture = { signedIn: true, transport: "ready", result: null, candidates: null, tickets: 0, connected: 0, closed: 0, frames: 0, modes: [], saved: [], translations: [], translationStatus: 200, heldTranslation: null };
  await context.route("**/*", (route) => {
    assert.equal(new URL(route.request().url()).hostname, "127.0.0.1", "Fixtures must never contact external services, including Google/Gemini");
    return route.continue();
  });
  await context.addInitScript(({ id, switchSources }) => {
    if (!sessionStorage.getItem("camera-fixture")) {
      localStorage.setItem("flutter.user_id", JSON.stringify(id));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      sessionStorage.setItem("camera-fixture", "1");
    }
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) sessionStorage.setItem("camera-persisted", "1");
    });
    const nativeMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const violations = window.cspViolations = [];
    document.addEventListener("securitypolicyviolation", ({ violatedDirective, blockedURI }) => violations.push(violatedDirective + " " + blockedURI));
    const checks = window.cameraChecks = { calls: [], tracks: [], stopCount: 0, speech: [] };
    if (switchSources) navigator.mediaDevices.enumerateDevices = async () => [
      { kind: "videoinput", deviceId: "front-fixture" },
      { kind: "videoinput", deviceId: "second-fixture" },
    ];
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      checks.calls.push(constraints);
      if (checks.failure) throw new DOMException("Fixture", checks.failure);
      if (checks.delay) await new Promise((resolve) => { checks.resolve = resolve; });
      const alternate = constraints.video?.deviceId?.exact === "second-fixture";
      if (alternate && checks.missingCamera) throw new DOMException("Camera disconnected", checks.missingCamera);
      if (checks.frontUnavailable && constraints.video?.facingMode) throw new DOMException("Front unavailable", "OverconstrainedError");
      let stream;
      let paintTimer;
      if (switchSources) {
        // Chromium's native fake camera is one device. Use distinct sources for the switch assertions.
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 480;
        const pixels = canvas.getContext("2d");
        stream = canvas.captureStream(10);
        const track = stream.getVideoTracks()[0];
        const settings = track.getSettings.bind(track);
        track.getSettings = () => ({ ...settings(), deviceId: alternate ? "second-fixture" : "front-fixture",
          ...(checks.omitFacingMode ? {} : {facingMode: alternate ? "environment" : "user"}) });
        let frame = 0;
        function paint() {
          pixels.fillStyle = alternate ? "#164e63" : "#14532d";
          pixels.fillRect(0, 0, 640, 480);
          pixels.fillStyle = "#ffffff";
          pixels.fillRect(frame++ % 620, 200, 20, 20);
        }
        paint();
        paintTimer = setInterval(paint, 100);
      } else stream = await nativeMedia(constraints);
      for (const track of stream.getTracks()) {
        checks.tracks.push(track);
        const stop = track.stop.bind(track);
        track.stop = () => {
          clearInterval(paintTimer);
          checks.stopCount++;
          sessionStorage.setItem("camera-stops", String(Number(sessionStorage.getItem("camera-stops") || 0) + 1));
          stop();
        };
      }
      return stream;
    };
    // Use the requested locale regardless of which voices are installed on the host.
    window.speechSynthesis.getVoices = () => [];
    window.speechSynthesis.speak = ({ lang, text }) => { checks.speech.push({ lang, text }); };
  }, { id: user.id, switchSources });

  await context.route("**/api/v1/**", async (route) => {
    const api = new URL(route.request().url()).pathname;
    const reply = (data) => route.fulfill({ json: { success: true, data } });
    if (api.endsWith("/auth/logout")) { fixture.signedIn = false; return reply(null); }
    if (!fixture.signedIn) {
      return route.fulfill({ status: 401, json: { success: false, error: { code: "AUTH_SESSION_INVALID" } } });
    }
    if (api.endsWith("/users/me/deletion-request")) return reply({ status: "NONE" });
    if (api.endsWith("/auth/refresh")) {
      const payload = Buffer.from(JSON.stringify({ userId: user.id, exp: Math.floor(Date.now() / 1000) + 900 })).toString("base64url");
      return reply({ accessToken: `fixture.${payload}.signature` });
    }
    if (api.endsWith("/auth/me")) return reply(user);
    if (api.endsWith("/sign-translate")) {
      assert.equal(route.request().method(), "POST");
      fixture.translations.push(route.request().postDataJSON());
      const status = fixture.translationStatus;
      const held = fixture.heldTranslation;
      if (held) {
        held.received.resolve(route.request());
        await held.release.promise;
        // Exercise responses later than the old 250 ms assertion window.
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      const fulfillment = route.fulfill({ status, json: status === 503
        ? { success: false, error: { code: "TRANSLATION_UNAVAILABLE", message: "Fixture unavailable" } }
        : { success: true, data: { text: "Xin chào, cảm ơn bạn." } } });
      if (held) held.fulfilled.resolve(fulfillment);
      return fulfillment;
    }
    if (api.endsWith("/ai/stream-ticket")) { fixture.tickets++; return reply({ ticket }); }
    if (api.endsWith("/conversations") && route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      fixture.saved.push(body);
      return route.fulfill({ status: 201, json: { success: true, data: { _id: "b".repeat(24), favorite: false, createdAt: "2026-11-24T00:00:00.000Z", ...body } } });
    }
    return reply({ items: [], unread: 0 });
  });
  await context.routeWebSocket("**/sign-ai/v1/stream*", (socket) => {
    assert.equal(new URL(socket.url()).search, "");
    fixture.connected++;
    const session = { closed: false, frames: 0 };
    fixture.latest = session;
    let segmentId;
    socket.onClose(() => { fixture.closed++; session.closed = true; });
    socket.onMessage((message) => {
      if (typeof message === "string") {
        const command = JSON.parse(message);
        if (command.type === "segment_start") {
          assert.ok(fixture.segments && Number.isSafeInteger(command.segment_id) && !segmentId);
          segmentId = command.segment_id;
          return;
        }
        if (command.type === "segment_end") {
          assert.equal(command.segment_id, segmentId);
          assert.ok(session.frames > 0);
          socket.send(JSON.stringify({ type: "segment_result", segment_id: segmentId, confirmed: fixture.result, candidates: fixture.candidates }));
          return;
        }
        fixture.modes.push(command.mode);
        if (fixture.transport === "offline") socket.close({ code: 1011 });
        else if (fixture.transport === "busy") socket.close({ code: 1013 });
        else if (fixture.transport === "ready") socket.send(JSON.stringify({ type: "ready", stream_protocol: 2, segment_control: fixture.segments }));
        return;
      }
      const bytes = Buffer.from(message);
      const headerEnd = 4 + bytes.readUInt32BE(0);
      const header = JSON.parse(bytes.subarray(4, headerEnd));
      // Playwright decodes Blobs asynchronously, so a final JPEG can arrive after the end command.
      if (header.segment_id || !session.frames) assert.equal(header.segment_id, segmentId);
      assert.deepEqual([header.format, header.width, header.height, header.rotation, header.mirrored], ["jpeg", 640, 480, 0, false]);
      assert.equal(bytes.readUInt16BE(headerEnd), 0xffd8);
      fixture.frames++;
      session.frames++;
      socket.send(JSON.stringify({ type: "frame_received", sequence: header.sequence }));
      socket.send(JSON.stringify({ type: "result", sequence: header.sequence, timestamp_ms: header.timestamp_ms,
        inference: { observation_timestamp_ms: Math.round(header.timestamp_ms) },
        hands: fixture.result ? 2 : 0, confirmed: segmentId ? "interim" : fixture.result,
        score: fixture.result ? .82 : null, candidates: segmentId ? [] : fixture.candidates }));
    });
  });
  return fixture;
}

const grant = (page) => page.getByRole("button", { name: "Cho phép camera", exact: true });

async function withMockTimeout(promise, label) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timed out after 10000 ms waiting for ${label}`)), 10000);
    })]);
  } finally {clearTimeout(timer);}
}

async function translationCoverage(browser, origin) {
  const context = await browser.newContext();
  const fixture = await setUp(context, { switchSources: true });
  const page = await context.newPage();
  await page.goto(origin + camera);
  await grant(page).waitFor();
  const translate = page.getByRole("button", { name: "Dịch câu", exact: true });
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.calls), []);
  assert.equal(fixture.tickets, 0);
  assert.equal(fixture.frames, 0);
  assert.deepEqual(fixture.translations, []);
  assert.equal(await translate.isDisabled(), true);

  await grant(page).click();
  for (const word of ["xin chào", "cảm ơn"]) {
    fixture.result = word;
    await page.getByTestId("camera-result").filter({ hasText: word }).waitFor();
    await page.getByRole("button", { name: "Thêm vào câu", exact: true }).click();
  }
  await page.getByRole("button", { name: "Dừng camera" }).click();
  const chips = page.locator(".camera-chips button");
  const words = ["xin chào", "cảm ơn"];
  const assertWords = async (expected) => assert.deepEqual(
    await chips.evaluateAll((items) => items.map((item) => item.firstChild.textContent.trim())), expected);
  await assertWords(words);
  assert.deepEqual(fixture.translations, [], "Recognizing/adding signs never translates automatically");

  page.once("dialog", async dialog => {
    assert.equal(dialog.type(), "confirm");
    assert.match(dialog.message(), /Gemini/);
    await dialog.accept();
  });
  await translate.click();
  await page.locator(".camera-translation").filter({ hasText: "Xin chào, cảm ơn bạn." }).waitFor();
  // Exact body equality excludes camera frames, images and any other private fields.
  assert.deepEqual(fixture.translations, [{ words, from: "vi", to: "vi" }]);
  await assertWords(words);
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.speech), [{ lang: "vi-VN", text: "Xin chào, cảm ơn bạn." }]);

  fixture.translationStatus = 503;
  await translate.click();
  await page.getByRole("status").filter({ hasText: "Dịch câu chưa khả dụng. Đang dùng từ điển." }).waitFor();
  await assertWords(words);
  await page.waitForFunction(() => window.cameraChecks.speech.length === 2);
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.speech.at(-1)), { lang: "vi-VN", text: words.join(" ") });
  assert.equal(await page.locator(".camera-translation").innerText(), words.join(" "));

  for (const status of [200, 503]) {
    fixture.translationStatus = status;
    const held = fixture.heldTranslation = {
      received: Promise.withResolvers(), release: Promise.withResolvers(), fulfilled: Promise.withResolvers(),
    };
    const count = fixture.translations.length;
    const beforeSpeech = await page.evaluate(() => window.cameraChecks.speech.length);
    await translate.click();
    await page.getByRole("button", { name: "Đang dịch…", exact: true }).waitFor();
    const request = await withMockTimeout(held.received.promise, `translation ${status} mock POST request`);
    // Subscribe before editing: abort can fail this exact request during the click.
    const settled = Promise.race([
      page.waitForEvent("requestfinished", { predicate: (finished) => finished === request }),
      page.waitForEvent("requestfailed", { predicate: (failed) => failed === request }),
    ]);
    assert.deepEqual(fixture.translations[count], { words: words.slice(), from: "vi", to: "vi" });
    await chips.first().click();
    words.shift();
    await assertWords(words);
    assert.equal(await translate.isEnabled(), words.length > 0);
    held.release.resolve();
    await withMockTimeout(held.fulfilled.promise, `translation ${status} mock fulfillment`);
    await settled;
    await page.waitForFunction(() => !Array.from(document.querySelectorAll("button"))
      .some((button) => button.textContent.trim() === "Đang dịch…"));
    // Flush browser continuations and React's next paint after network settlement.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await assertWords(words);
    assert.equal(await page.locator(".camera-translation").count(), 0);
    assert.equal(await page.getByText("Dịch câu chưa khả dụng. Đang dùng từ điển.", { exact: true }).count(), 0);
    assert.equal(await page.evaluate(() => window.cameraChecks.speech.length), beforeSpeech, "A stale success/error must never speak");
    console.log(`Stale translation ${status} settled after the mock's 600 ms delay; no stale UI or TTS.`);
    if (words.length) {
      await page.getByRole("button", { name: "Phát giọng nói" }).click();
      assert.deepEqual(await page.evaluate(() => window.cameraChecks.speech.at(-1)), { lang: "vi-VN", text: words.join(" ") });
    }
  }
  assert.equal(fixture.translations.length, 4);
  await context.close();
  console.log("Optional translation E2E passed (opt-in, gloss-only payload, 503 fallback, stale success/error and TTS).");
}

async function appClick(page, nextURL, click) {
  const before = await page.evaluate(() => performance.timeOrigin);
  await click();
  await page.waitForURL(nextURL);
  assert.equal(await page.evaluate(() => performance.timeOrigin), before, "Mode changes preserve the app document");
}

async function documentClick(page, nextURL, click) {
  const navigated = page.waitForResponse((response) =>
    response.url() === nextURL && response.request().isNavigationRequest());
  await click();
  const response = await navigated;
  assert.equal(response.headers()["permissions-policy"],
    "camera=(self), microphone=(self)");
}

async function browserCoverage(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const fixture = await setUp(context, { switchSources: true });
  const head = await context.request.head(origin + camera);
  assert.equal(head.status(), 200);
  assert.equal(head.headers()["permissions-policy"], "camera=(self), microphone=(self)");
  const page = await context.newPage();
  const detectorAssets = [];
  page.on("response", (response) => {
    if (/\.(?:wasm|task)$|turbopack-worker/.test(new URL(response.url()).pathname)) detectorAssets.push(response);
  });
  // Camera access is scoped to app documents, including the speech mode.
  await page.goto(origin + speech);
  const cameraLink = page.getByTestId("communicate-card-sign-to-speech");
  await cameraLink.waitFor();
  for (const options of [{ modifiers: ["ControlOrMeta"] }, { button: "middle" }]) {
    const opened = context.waitForEvent("page");
    await cameraLink.click(options);
    const tab = await opened;
    // Modified clicks open background tabs; Chrome can defer their subresource load.
    await tab.bringToFront();
    await tab.waitForURL(origin + camera);
    await grant(tab).waitFor();
    assert.equal(page.url(), origin + speech);
    await tab.close();
    await page.bringToFront();
  }
  await appClick(page, origin + camera, () => cameraLink.press("Enter"));
  await grant(page).waitFor();
  assert.equal(await cameraLink.getAttribute("aria-current"), "true");
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.calls), []);
  assert.equal(fixture.tickets, 0);
  const speechLink = page.getByTestId("communicate-card-speech-to-sign");
  await appClick(page, origin + speech, () => speechLink.click());
  await page.goBack();
  await grant(page).waitFor();
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.calls), []);
  const bfcacheObserved = await page.evaluate(() => sessionStorage.getItem("camera-persisted") === "1");
  const reload = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await reload;
  await grant(page).waitFor();
  // The plain route shows the same screen without camera access; one press there opens the camera document and starts it once.
  await appClick(page, origin + hub,
    () => page.getByTestId("app-nav").getByRole("link", { name: "Giao tiếp", exact: true }).click());
  await grant(page).waitFor();
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.calls), []);
  await page.evaluate(() => sessionStorage.setItem("signvoice-camera-start", String(Date.now() - 60_000)));
  await appClick(page, origin + camera, () => speechLink.click().then(() => page.waitForURL(origin + speech)).then(() => cameraLink.click()));
  await grant(page).waitFor();
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.calls), [], "An old press never starts the camera");
  await appClick(page, origin + hub,
    () => page.getByTestId("app-nav").getByRole("link", { name: "Giao tiếp", exact: true }).click());
  assert.equal(detectorAssets.length, 0, "The hand detector loads only after the camera opens");
  fixture.transport = "pending";
  await documentClick(page, origin + camera, () => grant(page).click());
  await page.getByRole("button", { name: "Dừng camera" }).click();
  assert.equal(await page.evaluate(() => window.cameraChecks.calls.length), 1);
  fixture.tickets = 0;
  await page.reload();
  await grant(page).waitFor();
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.calls), [], "A reload never starts the camera");
  for (const [error, message] of [
    ["NotAllowedError", /cài đặt trang của trình duyệt/],
    ["NotFoundError", /kết nối hoặc bật camera/],
    ["NotReadableError", /ứng dụng\/tab khác/],
  ]) {
    await page.evaluate((error) => { window.cameraChecks.failure = error; }, error);
    await grant(page).click();
    await page.getByRole("alert").filter({ hasText: message }).waitFor();
  }
  assert.equal(fixture.tickets, 0);
  await page.evaluate(() => { window.cameraChecks.failure = undefined; window.cameraChecks.delay = true; });
  await grant(page).click();
  await page.getByTestId("camera-preview").getByText("Đang chờ quyền camera…").waitFor();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "hidden");
    window.cameraChecks.resolve();
  });
  await grant(page).waitFor();
  await page.waitForFunction(() => window.cameraChecks.tracks.at(-1)?.readyState === "ended");
  assert.equal(fixture.tickets, 0);
  detectorAssets.length = 0;

  await page.evaluate(() => { window.cameraChecks.delay = false; });
  fixture.transport = "busy";
  await grant(page).press("Enter");
  await page.getByRole("alert").filter({ hasText: /đang bận/ }).waitFor();
  await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
  assert.deepEqual(await page.evaluate(() => window.cspViolations), []);
  assert.equal(await page.locator("[data-testid=camera-preview] canvas").count(), 1);
  assert.equal(await page.getByRole("button", { name: "Hiện khung xương" }).count(), 0);
  fixture.transport = "offline";
  await page.getByRole("button", { name: "Thử lại" }).click();
  await page.getByRole("alert").filter({ hasText: /kiểm tra mạng/ }).waitFor();
  fixture.transport = "ready";
  await page.getByRole("button", { name: "Thử lại" }).click();
  await page.getByText("Đưa một hoặc hai tay vào khung hình", { exact: true }).last().waitFor();
  const beforeModeChange = fixture.connected;
  await page.getByTestId("camera-mode-trigger").click();
  await page.getByRole("option", { name: "Chữ số" }).click();
  assert.equal(await page.getByTestId("camera-mode-panel").count(), 0, "Selecting a mode closes the popover");
  await page.getByText("Đưa một hoặc hai tay vào khung hình", { exact: true }).last().waitFor();
  assert.equal(fixture.connected, beforeModeChange + 1);
  assert.equal(fixture.modes.at(-1), "digits");
  fixture.result = "xin chào";
  await page.getByTestId("camera-result").waitFor();
  await page.getByRole("button", { name: "Đọc tiếng Việt" }).press("Enter");
  assert.deepEqual(await page.evaluate(() => window.cameraChecks.speech), [{ lang: "vi-VN", text: "xin chào" }]);
  const add = page.getByRole("button", { name: "Thêm vào câu", exact: true });
  const connections = fixture.connected;
  await add.press("Enter");
  // Each capture opens a new stream. No previous result is available during countdown.
  await page.waitForTimeout(1_500);
  assert.equal(await page.getByTestId("camera-result").count(), 0);
  assert.ok(await add.evaluate((button) => document.activeElement === button));
  await add.press("Enter");
  await page.getByRole("heading", { name: "Câu đang ghép (1 cụm)" }).waitFor();
  fixture.result = null;
  await page.getByText("Đưa một hoặc hai tay vào khung hình", { exact: true }).last().waitFor();
  fixture.result = "xin chào";
  await page.getByTestId("camera-result").waitFor();
  assert.equal(fixture.connected, connections + 1);
  await add.press("Enter");
  fixture.result = "cảm ơn";
  await page.getByTestId("camera-result").filter({ hasText: "cảm ơn" }).waitFor();
  fixture.result = "xin chào";
  await page.getByRole("heading", { name: "Câu đang ghép (2 cụm)" }).waitFor();
  await page.getByRole("button", { name: "Phát giọng nói" }).press("Enter");
  assert.equal(await page.evaluate(() => window.cameraChecks.speech.at(-1).text), "xin chào xin chào");
  await page.getByRole("button", { name: /^xin chào ?, xóa khỏi câu$/ }).first().click();
  await page.getByRole("heading", { name: "Câu đang ghép (1 cụm)" }).waitFor();
  await page.getByRole("button", { name: "Lưu hội thoại" }).click();
  await page.getByTestId("communicate-saved-banner").getByRole("link").waitFor();
  assert.deepEqual(fixture.saved, [{ content: "xin chào", direction: "SIGN_TO_SPEECH", signLanguage: "vsl", voiceLanguage: "vi" }]);
  await page.getByRole("button", { name: "Xóa câu" }).click();
  await page.getByRole("heading", { name: "Câu đang ghép (0 cụm)" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Lưu hội thoại" }).isDisabled(), true);
  const captures = await page.evaluate(() => window.cameraChecks.calls.length);
  await page.getByRole("button", { name: "Đổi camera" }).click();
  await grant(page).waitFor();
  assert.equal(await page.evaluate(() => window.cameraChecks.calls.length), captures);
  await grant(page).click();
  await page.getByTestId("camera-result").waitFor();
  const constraints = await page.evaluate(() => window.cameraChecks.calls.at(-1));
  assert.equal(constraints.audio, false);
  assert.equal(constraints.video.deviceId.exact, "second-fixture");

  await page.getByRole("button", { name: "Đổi camera" }).click();
  await grant(page).click();
  await page.getByTestId("camera-result").waitFor();
  assert.equal(await page.evaluate(() => window.cameraChecks.calls.at(-1).video.deviceId.exact), "front-fixture");

  for (const failure of ["OverconstrainedError", "NotFoundError"]) {
    await page.getByRole("button", { name: "Đổi camera" }).click();
    await grant(page).waitFor();
    const beforeFallback = await page.evaluate((failure) => {
      window.cameraChecks.missingCamera = failure;
      window.cameraChecks.omitFacingMode = true;
      return window.cameraChecks.calls.length;
    }, failure);
    await grant(page).click();
    await page.getByTestId("camera-result").waitFor();
    const attempts = await page.evaluate((before) => window.cameraChecks.calls.slice(before), beforeFallback);
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0].video.deviceId.exact, "second-fixture");
    assert.equal(attempts[1].audio, false);
    assert.deepEqual(attempts[1].video.facingMode, { ideal: "user" });
    assert.equal(attempts[1].video.deviceId, undefined);
    assert.equal(await page.locator('video').evaluate(video => video.classList.contains('camera-mirrored')), true,
      "Front recovery remains mirrored when track settings omit facingMode");
  }

  await page.getByRole("button", { name: "Đổi camera" }).click();
  const beforeAny = await page.evaluate(() => {
    window.cameraChecks.frontUnavailable = true;
    return window.cameraChecks.calls.length;
  });
  await grant(page).click();
  await page.getByTestId("camera-result").waitFor();
  const anyAttempts = await page.evaluate(before => window.cameraChecks.calls.slice(before), beforeAny);
  assert.equal(anyAttempts.length, 4, "Selected device, front, relaxed front, then any camera");
  assert.deepEqual(anyAttempts[2].video, {facingMode:{ideal:"user"}});
  assert.equal(anyAttempts[3].video, true);
  await page.evaluate(() => { window.cameraChecks.frontUnavailable = false; });

  await page.getByRole("button", { name: "Thêm vào câu", exact: true }).click();
  await page.getByRole("button", { name: "Dừng camera" }).click();
  await grant(page).waitFor();
  const sent = fixture.frames;
  await page.waitForTimeout(500);
  assert.equal(fixture.frames, sent, "A stopped camera sends nothing, also right after a sign was added");
  assert.ok(await page.evaluate(() => window.cameraChecks.tracks.every((track) => track.readyState === "ended")));
  await page.evaluate(() => {
    const { workers, callbacks } = Object.assign(window.cameraChecks, { workers: new Set(), callbacks: new Set() });
    window.Worker = class extends Worker {
      constructor(...args) { super(...args); workers.add(this); }
      terminate() { workers.delete(this); super.terminate(); }
    };
    const video = HTMLVideoElement.prototype;
    const request = video.requestVideoFrameCallback;
    const cancel = video.cancelVideoFrameCallback;
    video.requestVideoFrameCallback = function (fn) {
      const id = request.call(this, (...args) => { callbacks.delete(id); fn(...args); });
      callbacks.add(id);
      return id;
    };
    video.cancelVideoFrameCallback = function (id) { callbacks.delete(id); cancel.call(this, id); };
  });
  await grant(page).click();
  await page.waitForFunction(() => window.cameraChecks.workers.size && window.cameraChecks.callbacks.size);
  // Loading the local detector can take longer than a capture. Start a fresh one once it is ready.
  fixture.result = null;
  await page.getByTestId("camera-mode-trigger").click();
  await page.getByTestId("camera-mode-option-words").click();
  await page.getByText("Đưa một hoặc hai tay vào khung hình", { exact: true }).last().waitFor();
  fixture.result = "xin chào";
  assert.equal(await page.evaluate(() => window.cameraChecks.calls.at(-1).video.deviceId), undefined);
  const live = fixture.latest;
  assert.ok(live.frames > 0);
  assert.equal(live.closed, false);
  await appClick(page, origin + speech, () => speechLink.click());
  await page.waitForFunction(() => {
    const { tracks, workers, callbacks } = window.cameraChecks;
    return tracks.every(track => track.readyState === "ended") && !workers.size && !callbacks.size;
  });
  const afterLeave = live.frames;
  await page.waitForTimeout(350);
  assert.equal(live.closed, true);
  assert.equal(live.frames, afterLeave);
  await page.goBack();
  await grant(page).click();
  assert.equal(await page.locator("[data-testid=camera-preview] canvas").count(), 1);
  await page.getByRole("button", { name: "Dừng camera" }).click();
  await grant(page).waitFor();
  assert.ok(Number(await page.evaluate(() => sessionStorage.getItem("camera-stops"))) >= 4);
  assert.ok(fixture.closed >= 4);

  await grant(page).click();
  await page.getByTestId("camera-result").waitFor();
  await page.getByTestId("app-account-menu").click();
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/logout"),
    page.getByTestId("app-logout").click(),
  ]);
  await page.waitForURL(`${origin}/`, { waitUntil: "commit" });
  await page.locator(".hero h1").waitFor();
  await page.goBack({ waitUntil: "commit" });
  await page.waitForURL((url) => !url.pathname.startsWith("/app"));
  assert.equal(await page.getByTestId("sign-to-speech-page").count(), 0);
  await context.close();

  const expiryContext = await browser.newContext();
  // Drive frames with the same page clock as expiry instead of Chromium's wall-clock fake device.
  const expiringFixture = await setUp(expiryContext, { switchSources: true });
  const expiringPage = await expiryContext.newPage();
  await expiringPage.clock.install();
  await expiringPage.goto(origin + camera);
  await grant(expiringPage).click();
  // Settle video decoding and the asynchronous hand worker before advancing page timers.
  await expiringPage.waitForFunction(() => {
    const video = document.querySelector("video");
    return video?.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
  });
  await expiringPage.locator(".camera-preparing").waitFor({ state: "hidden" });
  await expiringPage.getByText("Đưa một hoặc hai tay vào khung hình", { exact: true }).last().waitFor();
  expiringFixture.signedIn = false;
  await expiringPage.clock.fastForward(30_050);
  await expiringPage.waitForURL((url) => url.pathname === "/dang-nhap");
  assert.ok(Number(await expiringPage.evaluate(() => sessionStorage.getItem("camera-stops"))) >= 1);
  assert.equal(await expiringPage.getByTestId("sign-to-speech-page").count(), 0);
  await expiryContext.close();
  console.log(`Camera E2E passed (document entry/exit, Back, bfcache handler, logout, expiry, permissions, JPEG, stop, switch and TTS). Native bfcache observed: ${bfcacheObserved}.`);
}

async function assertSettingsMenu(page) {
  const panel = await page.getByTestId("camera-mode-panel").boundingBox();
  assert.ok(panel.x >= 0 && panel.x + panel.width <= page.viewportSize().width, "Settings fit the viewport");
  assert.equal(await page.getByText("Hiện phân tích OpenCV", { exact: true }).count(), 0);
}

async function candidateCoverage(browser, origin) {
  for (const width of [1280, 360]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const fixture = await setUp(context, { switchSources: true });
    const page = await context.newPage();
    await page.goto(origin + camera);
    await grant(page).waitFor();
    const suggestions = page.getByTestId("camera-suggestions");
    assert.equal(await suggestions.count(), 0);
    const settings = page.getByTestId("camera-mode-trigger");
    const duration = page.getByRole("combobox", { name: "Thời gian ghi ký hiệu" });
    await settings.click();
    await page.getByRole("button", { name: "ASL", exact: true }).click();
    await page.getByRole("button", { name: "VSL", exact: true }).click();
    await duration.selectOption("2");
    await page.keyboard.press("Escape");
    assert.equal(fixture.tickets, 0);
    fixture.segments = width === 1280;
    await grant(page).click();
    const words = ["xin chào", "cảm ơn", "tôi"];
    fixture.candidates = [...words, "khỏe"].map((label, index) => ({ label, score: [.32, .52, .14, .02][index] }));
    for (const key of [1, 2, 3]) {
      await page.getByTestId("camera-candidate-3").waitFor();
      assert.equal(fixture.connected, key);
      assert.deepEqual(await page.locator(".camera-candidate-word").allTextContents(), words);
      assert.deepEqual(await page.locator(".camera-candidate-score").allTextContents(), ["32%", "52%", "14%"]);
      await page.getByText("Chọn kết quả nhận diện: xin chào, cảm ơn, tôi.", { exact: true }).waitFor();
      await settings.click();
      assert.equal(await duration.inputValue(), "2");
      await duration.press(String(key));
      await duration.selectOption("2");
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".camera-chips button").count(), key - 1, "Typing in a selector never adds a candidate");
      await page.getByRole("button", { name: "Dừng camera" }).focus();
      await page.keyboard.press(String(key));
      assert.equal(await page.locator(".camera-chips button").count(), key - 1, "Character shortcuts activate only within results");
      await page.getByTestId("camera-candidate-1").focus();
      await page.keyboard.press(String(key));
      await page.getByRole("heading", { name: `Câu đang ghép (${key} cụm)` }).waitFor();
      assert.equal(await page.locator(".camera-chips button").last().evaluate(el => el.firstChild.textContent), words[key - 1]);
      assert.ok(await page.locator("#camera-result-heading").evaluate(el => document.activeElement === el));
      if (key === 2) await suggestions.getByRole("button", { name: /bạn/ }).first().waitFor();
    }
    await page.getByRole("button", { name: "Dừng camera" }).click();
    assert.equal(fixture.translations.length, 0);
    await page.getByTestId("camera-mode-trigger").scrollIntoViewIfNeeded();
    const controls = await page.getByTestId("camera-mode-trigger").boundingBox();
    await page.getByTestId("camera-mode-trigger").click();
    await assertSettingsMenu(page);
    assert.deepEqual(await page.getByTestId("camera-mode-trigger").boundingBox(), controls, "Popover never pushes the trigger");
    await page.keyboard.press("Escape");
    assert.ok(await page.getByTestId("camera-mode-trigger").evaluate(el => document.activeElement === el));
    await page.getByTestId("camera-mode-trigger").click();
    await page.getByRole("option", { name: "Chữ số" }).focus();
    await page.keyboard.press("Home");
    assert.ok(await page.getByRole("option", { name: "Từ/cụm từ" }).evaluate(el => document.activeElement === el));
    await page.keyboard.press("Escape");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await context.close();
  }
  console.log("UICAM: segmented and legacy top three, keys 1/2/3, local suggestions, focus, settings and 360px passed.");
}

async function screenshots(browser, origin) {
  if (!shotDir) return;
  for (const colorScheme of ["light", "dark"]) {
    for (const [size, width, height] of [["1280", 1280, 900], ["360", 360, 800]]) {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme });
      const fixture = await setUp(context, { switchSources: true });
      const page = await context.newPage();
      const shot = async (state) => {
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: path.join(shotDir, `UI1213-UICAM-${size}-${colorScheme}-${state}.png`), fullPage: true });
      };
      await page.goto(origin + camera);
      await grant(page).waitFor();
      await shot("permission");
      await page.evaluate(() => { window.cameraChecks.failure = "NotAllowedError"; });
      await grant(page).click();
      await page.getByRole("alert").filter({ hasText: /Chưa mở được camera/ }).waitFor();
      await shot("permission-error");
      await page.evaluate(() => { window.cameraChecks.failure = undefined; });
      fixture.transport = "pending";
      await grant(page).click();
      await page.getByText(/Camera đã mở. Đang kết nối AI/).last().waitFor();
      await page.waitForFunction(() => document.querySelector("video")?.videoWidth > 0);
      await shot("connecting");
      await page.getByRole("button", { name: "Dừng camera" }).click();
      fixture.transport = "offline";
      await grant(page).click();
      await page.getByRole("alert").filter({ hasText: /Không thể kết nối/ }).waitFor();
      await shot("ai-error");
      fixture.transport = "ready";
      await page.getByRole("button", { name: "Thử lại" }).click();
      await page.getByText("Đưa một hoặc hai tay vào khung hình", { exact: true }).last().waitFor();
      await shot("no-hands");
      fixture.result = "xin chào";
      fixture.candidates = [{ label: "xin chào", score: .82 }, { label: "cảm ơn", score: .12 }, { label: "bạn", score: .04 }];
      await page.getByTestId("camera-candidate-3").waitFor();
      await shot("result");
      await page.locator(".camera-result-card").evaluate(element => window.scrollBy(0, element.getBoundingClientRect().top - 80));
      await page.screenshot({ path: path.join(shotDir, `UI1213-UICAM-${size}-${colorScheme}-result-detail.png`) });
      await page.getByTestId("camera-mode-trigger").click();
      await assertSettingsMenu(page);
      await shot("mode");
      await context.close();
    }
  }
}

async function run() {
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const app = express();
  app.use(createNextPublicProxy(next, [], true));
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const browser = await chromium.launch({
    executablePath: process.env.W3_CHROME || undefined, ignoreDefaultArgs: ["--disable-back-forward-cache"],
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    await screenshots(browser, origin);
    await candidateCoverage(browser, origin);
    await translationCoverage(browser, origin);
    await browserCoverage(browser, origin);
  } catch (error) {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      console.error("Camera fixture state:", await page.locator(".camera-page").textContent().catch(() => "page unavailable"));
    }
    console.error(error);
    throw error;
  } finally {
    // Keep a mock timeout from hanging again while Chromium closes held routes.
    const timer = setTimeout(() => {
      console.error("Camera fixture teardown timed out after 15000 ms; exiting with failure.");
      process.exit(1);
    }, 15000);
    try {
      for (const context of browser.contexts()) await context.close();
      await browser.close();
    } finally {
      clearTimeout(timer);
      server.closeAllConnections();
      server.close();
    }
  }
}

run().catch((error) => { console.error(error.stack); process.exitCode = 1; });
