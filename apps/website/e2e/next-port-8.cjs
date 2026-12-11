// NEXT-PORT-8: reset-password page and speech-to-sign microphone. Runs against a Next.js listener with intercepted API fixtures.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");

const site = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:45128";
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(site).hostname), "Use a loopback Next.js listener");
const shotDir = process.env.NEXT_PORT_8_SCREENSHOTS;
const userId = "100000000000000000000004";
const token = "0123456789abcdef".repeat(4);
const resetPath = "/dat-lai-mat-khau";
const speechPath = "/app/giao-tiep/giong-noi-thanh-ky-hieu";
const user = { _id: userId, id: userId, displayName: "Minh Anh", email: "next-port-8@example.invalid", role: "USER", accountType: "LOCAL", isGuest: false };

// A controllable stand-in for the browser recognizer; real audio cannot be driven headlessly.
function installRecognizer({ supported }) {
  if (!supported) {
    delete window.SpeechRecognition;
    delete window.webkitSpeechRecognition;
    return;
  }
  window.__sr = { created: 0, started: 0, aborted: 0, stopped: 0, current: null, lang: "", failStart: null };
  window.webkitSpeechRecognition = class {
    constructor() {
      window.__sr.created++;
      window.__sr.current = this;
    }
    start() {
      window.__sr.started++;
      window.__sr.lang = this.lang;
      if (window.__sr.failStart) {
        const code = window.__sr.failStart;
        setTimeout(() => { this.onerror?.({ error: code }); this.onend?.(); });
      }
    }
    stop() { window.__sr.stopped++; setTimeout(() => this.onend?.()); }
    abort() { window.__sr.aborted++; sessionStorage.setItem("sr-aborted", String(window.__sr.aborted)); }
  };
}

async function newPage(browser, { supported = true, viewport = { width: 1280, height: 900 }, colorScheme = "light", api = {} } = {}) {
  const context = await browser.newContext({ viewport, colorScheme });
  await context.addInitScript(({ userId }) => {
    if (!sessionStorage.getItem("e2e-started")) {
      localStorage.setItem("flutter.user_id", JSON.stringify(userId));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      sessionStorage.setItem("e2e-started", "1");
    }
  }, { userId });
  await context.addInitScript(installRecognizer, { supported });
  const seen = [];
  await context.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const apiPath = new URL(request.url()).pathname.slice(7);
    seen.push({ path: apiPath, url: request.url(), body: request.postData() });
    const reply = (data, status = 200) => route.fulfill({ status, json: { success: true, data } });
    if (api[apiPath]) return api[apiPath](route, request);
    if (apiPath === "/users/me/deletion-request") return reply({ status: "NONE" });
    if (apiPath === "/auth/refresh") return reply({ accessToken: "fixture-bearer" });
    if (apiPath === "/auth/me" || apiPath === "/users/profile") return reply(user);
    if (apiPath === "/auth/oauth/providers") return reply({ google: false });
    return reply({ items: [], unread: 0 });
  });
  const page = await context.newPage();
  return { page, context, seen };
}

async function shot(page, name) {
  if (shotDir) await page.screenshot({ path: `${shotDir}/NEXT-PORT-8B-next-${name}.png`, fullPage: true });
}

const apiError = (status, code) => (route) => route.fulfill({ status, json: { success: false, error: { code } } });

async function resetFlow(browser) {
  // Valid token: read once, removed from the URL, sent only in the POST body.
  let { page, context, seen } = await newPage(browser, {
    api: { "/auth/reset-password": (route) => route.fulfill({ json: { success: true, data: { message: "ok" } } }) },
  });
  await page.goto(`${site}${resetPath}#token=${token}`);
  await page.locator("#reset-password").waitFor();
  assert.equal(new URL(page.url()).hash, "", "token removed from the address bar");
  assert.ok(!page.url().includes(token));
  await shot(page, "reset-form-light");
  await page.getByRole("button", { name: "Hiện mật khẩu" }).click();
  assert.equal(await page.locator("#reset-password").getAttribute("type"), "text");
  await page.locator("#reset-password").fill("abcdefgh");
  await page.locator("#reset-confirmation").fill("abcdefgh");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByText("Mật khẩu cần từ 8 đến 128 ký tự").waitFor();
  await shot(page, "reset-form-error-light");
  await page.locator("#reset-password").fill("Abcdef12");
  await page.locator("#reset-confirmation").fill("Abcdef13");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByText("Mật khẩu nhập lại không khớp.").waitFor();
  assert.equal(seen.filter((r) => r.path === "/auth/reset-password").length, 0, "invalid input never reaches the API");
  await page.locator("#reset-confirmation").fill("Abcdef12");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByTestId("reset-done").waitFor();
  const post = seen.filter((r) => r.path === "/auth/reset-password");
  assert.equal(post.length, 1);
  assert.deepEqual(JSON.parse(post[0].body), { token, newPassword: "Abcdef12" });
  assert.ok(seen.every((r) => !r.url.includes(token)), "token never appears in a request URL");
  assert.equal(await page.locator("#reset-password, #reset-confirmation").count(), 0, "password inputs are gone after success");
  await shot(page, "reset-done-light");
  await page.getByRole("link", { name: "Quay lại đăng nhập" }).click();
  await page.waitForURL("**/dang-nhap");
  await context.close();

  // Secrecy: the token must not appear in any URL, header, log, storage, history state or later page.
  ({ page, context, seen } = await newPage(browser, {
    api: { "/auth/reset-password": (route) => route.fulfill({ json: { success: true, data: { message: "ok" } } }) },
  }));
  const wire = [];
  const logs = [];
  context.on("request", (request) => wire.push(`${request.method()} ${request.url()} ${JSON.stringify(request.headers())}`));
  page.on("console", (message) => logs.push(message.text()));
  page.on("pageerror", (error) => logs.push(String(error)));
  await page.goto(`${site}${resetPath}#token=${token}`);
  await page.locator("#reset-password").waitFor();
  const stored = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, document.referrer, document.cookie, document.title]));
  assert.ok(!(await stored()).includes(token), "token absent from storage, history state, referrer, cookies and title right after reading");
  assert.ok(!(await page.content()).includes(token), "token absent from the DOM");
  await page.locator("#reset-password").fill("Abcdef12");
  await page.locator("#reset-confirmation").fill("Abcdef12");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByTestId("reset-done").waitFor();
  await page.getByRole("link", { name: "Quay lại đăng nhập" }).click();
  // The hinted fixture session redirects through sign-in to the app.
  await page.waitForURL("**/app");
  assert.ok(!(await stored()).includes(token), "token absent after leaving the page");
  assert.deepEqual(wire.filter((line) => line.includes(token)), [], "token never in a request URL or header (it is only in the POST body)");
  assert.ok(!logs.join(" ").includes(token), "token never logged to the console");
  assert.ok(!seen.some((r) => r.url.includes(token)));
  await context.close();

  // Missing and malformed tokens.
  for (const hash of ["", "#token=abc", `#token=${token}x`, `?token=${token}`]) {
    ({ page, context } = await newPage(browser));
    await page.goto(`${site}${resetPath}${hash}`);
    await page.getByTestId("reset-invalid").waitFor();
    assert.equal(await page.locator("#reset-password, #reset-confirmation").count(), 0);
    await context.close();
  }

  // Expired token: server says 400, the form is replaced by the "request a new link" state.
  ({ page, context, seen } = await newPage(browser, { api: { "/auth/reset-password": apiError(400, "BAD_REQUEST") } }));
  await page.goto(`${site}${resetPath}#token=${token}`);
  await page.locator("#reset-password").fill("Abcdef12");
  await page.locator("#reset-confirmation").fill("Abcdef12");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByTestId("reset-invalid").getByText("Liên kết đã hết hạn").waitFor();
  await shot(page, "reset-invalid-light");
  await page.getByRole("link", { name: "Yêu cầu liên kết mới" }).click();
  await page.waitForURL("**/quen-mat-khau");
  await context.close();

  // Rate limit keeps the form usable for a retry.
  ({ page, context } = await newPage(browser, { api: { "/auth/reset-password": (route) => route.fulfill({ status: 429, headers: { "Retry-After": "30" }, json: { success: false, error: { code: "TOO_MANY_REQUESTS" } } }) } }));
  await page.goto(`${site}${resetPath}#token=${token}`);
  await page.locator("#reset-password").fill("Abcdef12");
  await page.locator("#reset-confirmation").fill("Abcdef12");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await page.getByText("thử lại sau 30 giây").waitFor();
  assert.equal(await page.locator("#reset-password").isVisible(), true);
  await context.close();

  // Legacy-style fragment on the root is forwarded with the token kept in the fragment only.
  ({ page, context, seen } = await newPage(browser));
  await page.goto(`${site}/#/reset-password?token=${token}`);
  await page.locator("#reset-password").waitFor();
  assert.equal(new URL(page.url()).pathname, resetPath);
  assert.equal(new URL(page.url()).hash, "");
  await context.close();

  // Dark + mobile captures.
  for (const [name, options] of [
    ["reset-form-dark", { colorScheme: "dark" }],
    ["reset-form-mobile-light", { viewport: { width: 390, height: 844 } }],
    ["reset-form-mobile-dark", { viewport: { width: 390, height: 844 }, colorScheme: "dark" }],
  ]) {
    ({ page, context } = await newPage(browser, options));
    await page.goto(`${site}${resetPath}#token=${token}`);
    await page.locator("#reset-password").waitFor();
    await shot(page, name);
    await context.close();
  }
}

async function speechFlow(browser) {
  const textarea = (page) => page.getByTestId("communicate-textarea");
  // Supported: nothing starts until the button is pressed.
  let { page, context } = await newPage(browser);
  await page.goto(site + speechPath);
  await page.getByTestId("speech-mic-toggle").waitFor();
  assert.equal(await page.evaluate(() => window.__sr.created), 0, "recognizer is not created before the click");
  assert.equal(await page.getByText("Sẽ có trên web").count(), 0);
  await shot(page, "speech-idle-light");
  await page.getByTestId("speech-mic-toggle").click();
  await page.getByRole("heading", { name: "Đang nghe giọng nói…" }).waitFor();
  assert.equal(await page.evaluate(() => window.__sr.lang), "vi-VN");
  assert.equal(await page.getByRole("button", { name: "Dừng", exact: true }).count(), 1);
  assert.equal(await textarea(page).getAttribute("readonly"), "");
  await page.evaluate(() => window.__sr.current.onresult({ results: [[{ transcript: "xin" }], [{ transcript: " chào bạn" }]] }));
  assert.equal(await textarea(page).inputValue(), "xin chào bạn");
  await shot(page, "speech-listening-light");
  await page.getByRole("button", { name: "Dừng", exact: true }).click();
  await page.getByRole("button", { name: "Nói lại" }).waitFor();
  assert.equal(await page.evaluate(() => window.__sr.stopped), 1);
  assert.equal(await textarea(page).inputValue(), "xin chào bạn");
  assert.equal(await textarea(page).getAttribute("readonly"), null);
  await shot(page, "speech-stopped-light");

  // Second round appends to the existing text and caps at 2,000 characters.
  await page.getByTestId("speech-mic-toggle").click();
  await page.evaluate(() => window.__sr.current.onresult({ results: [[{ transcript: "x".repeat(2500) }]] }));
  assert.equal((await textarea(page).inputValue()).length, 2000);
  assert.equal(await page.getByTestId("speech-mic-error").count(), 0);

  // Leaving the page while listening stops recording.
  await page.getByTestId("app-nav").getByRole("link", { name: "Giao tiếp" }).click();
  await page.waitForURL("**/app/giao-tiep");
  await page.waitForFunction(() => sessionStorage.getItem("sr-aborted") === "1", null, { timeout: 5000 });
  await context.close();

  // Denied permission explains how to reopen browser settings and allows a retry.
  ({ page, context } = await newPage(browser));
  await page.addInitScript(() => { window.__sr.failStart = "not-allowed"; });
  await page.goto(site + speechPath);
  await page.getByTestId("speech-mic-toggle").click();
  await page.getByTestId("speech-mic-error").getByText("Cài đặt trang web").waitFor();
  await page.getByRole("button", { name: "Thử lại" }).waitFor();
  await shot(page, "speech-denied-light");
  await page.evaluate(() => { window.__sr.failStart = null; });
  await page.getByRole("button", { name: "Thử lại" }).click();
  await page.getByRole("heading", { name: "Đang nghe giọng nói…" }).waitFor();
  assert.equal(await page.getByTestId("speech-mic-error").count(), 0, "error clears on retry");
  await context.close();

  // Unsupported browser: message, no mic button, typing still works.
  ({ page, context } = await newPage(browser, { supported: false }));
  await page.goto(site + speechPath);
  await page.getByTestId("speech-mic-error").getByText("chưa hỗ trợ nhận dạng giọng nói").waitFor();
  assert.equal(await page.getByTestId("speech-mic-toggle").count(), 0);
  await shot(page, "speech-unsupported-light");
  await textarea(page).fill("Xin chào");
  assert.equal(await textarea(page).inputValue(), "Xin chào");
  await context.close();

  // No audio or recognizer data is ever sent to our API.
  ({ page, context } = await newPage(browser));
  const seen = [];
  context.on("request", (request) => seen.push(request));
  await page.goto(site + speechPath);
  await page.getByTestId("speech-mic-toggle").waitFor();
  seen.length = 0;
  await page.getByTestId("speech-mic-toggle").click();
  await page.evaluate(() => window.__sr.current.onresult({ results: [[{ transcript: "xin chào" }]] }));
  assert.equal(seen.filter((request) => request.method() === "POST").length, 0, "recognition triggers no POST");
  await context.close();

  for (const [name, options] of [
    ["speech-idle-dark", { colorScheme: "dark" }],
    ["speech-idle-mobile-light", { viewport: { width: 390, height: 844 } }],
    ["speech-idle-mobile-dark", { viewport: { width: 390, height: 844 }, colorScheme: "dark" }],
  ]) {
    ({ page, context } = await newPage(browser, options));
    await page.goto(site + speechPath);
    await page.getByTestId("speech-mic-toggle").waitFor();
    await shot(page, name);
    await context.close();
  }
}

(async () => {
  if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
  const chrome = process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath: fs.existsSync(chrome) ? chrome : undefined });
  try {
    await resetFlow(browser);
    await speechFlow(browser);
    console.log("NEXT-PORT-8 e2e passed");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
