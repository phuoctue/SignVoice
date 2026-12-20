// Run against a local website build: W3_LOCAL_ORIGIN=http://127.0.0.1:3198 node apps/website/e2e/sign-sentence-regressions.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { prepareContext, resolvePlaywright } = require("./commui-mobile-layout.cjs");

async function run() {
  const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3198";
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname));
  const executablePath = [process.env.W3_CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(p => p && fs.existsSync(p));
  const browser = await resolvePlaywright().chromium.launch({ headless: true, executablePath });
  try {
    const context = await browser.newContext();
    await prepareContext(context);
    await context.route("**/sign-ai/v1/compose", route => route.fulfill({json: {text: "Xin chào.", used_lm: true, status: "punctuated"}}));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${origin}/en/app/giao-tiep/ky-hieu-thanh-giong-noi`);
    await page.getByRole("button", {name: "Allow camera", exact: true}).click();
    await page.getByTestId("camera-result").filter({hasText: "xin chào"}).waitFor();
    await page.getByRole("button", {name: "Add to sentence", exact: true}).click();
    await page.getByRole("button", {name: "Translate sentence", exact: true}).click();
    const editor = page.locator("textarea");
    await editor.fill("Tôi muốn học.");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {configurable: true, value: true});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.equal(await editor.inputValue(), "Tôi muốn học.");
    await page.getByTestId("camera-mode-trigger").click();
    const settings = page.getByTestId("camera-mode-panel");
    for (const name of ["Sentence translation language", "Speech language"]) {
      await settings.getByRole("group", {name, exact: true}).getByRole("button", {name: "English", exact: true}).click();
      assert.equal(await editor.inputValue(), "Tôi muốn học.");
    }
    assert.equal(await page.getByRole("button", {name: "Translate to English", exact: true}).isEnabled(), true);
    await page.keyboard.press("Escape");
    console.log("PASS real DOM: draft survives visibility and both language settings");

    const clear = page.getByRole("button", {name: "Clear sentence", exact: true});
    for (const cancel of ["button", "escape"]) {
      await clear.click();
      const dialog = page.getByRole("dialog", {name: "Clear sentence", exact: true});
      assert.equal(await dialog.getByRole("button", {name: "Cancel", exact: true}).evaluate(el => el === document.activeElement), true);
      if (cancel === "button") await dialog.getByRole("button", {name: "Cancel", exact: true}).click();
      else await page.keyboard.press("Escape");
      await dialog.waitFor({state: "detached"});
      assert.equal(await clear.evaluate(el => el === document.activeElement), true);
      assert.equal(await editor.inputValue(), "Tôi muốn học.");
    }
    await clear.click();
    const dialog = page.getByRole("dialog", {name: "Clear sentence", exact: true});
    await dialog.getByRole("button", {name: "Clear", exact: true}).click();
    await dialog.waitFor({state: "detached"});
    await page.waitForFunction(() => document.activeElement?.id === "camera-result-heading");
    assert.equal(await page.locator("#camera-result-heading").evaluate(el => Boolean(el.closest("[inert]"))), false);
    assert.equal(await clear.count(), 0);
    assert.equal(await editor.count(), 0);
    assert.deepEqual(errors, []);
    console.log("PASS real DOM: Cancel/Escape restore trigger; confirm restores heading after inert cleanup");
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
