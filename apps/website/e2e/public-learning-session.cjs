// Real Express documents/CSP + Chromium; identity changes are storage fixtures, no DB/account/API.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { chromium } = require(process.env.W3_PLAYWRIGHT || "playwright");
const root = path.resolve(__dirname, "../../..");
const prefix = "signvoice.home.learning.v1:";
const owner = "2123456789abcdef01234567";
const other = "3123456789abcdef01234567";

async function run(configured) {
  const scratch = mkdtempSync(path.join(tmpdir(), "signvoice-public-session-"));
  const dummy = path.join(scratch, "dummy-config");
  writeFileSync(dummy, "");
  const allowed = new Set(["SYSTEMROOT", "WINDIR", "COMSPEC", "PATH", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOME", "LOCALAPPDATA", "APPDATA"]);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.has(key.toUpperCase())));
  Object.assign(env, { NODE_ENV: "test", SIGNVOICE_ENV_FILE: dummy,
    MONGODB_URI: "mongodb://127.0.0.1:1/signvoice_test_public_session_unused",
    NEXT_PROXY_ENABLED: "false", JWT_ACCESS_SECRET: "isolated-fixture-access-at-least-32-chars",
    JWT_REFRESH_SECRET: "isolated-fixture-refresh-at-least-32-chars",
    PRIVACY_OPERATOR_NAME: configured ? "Fixture operator" : "",
    SUPPORT_EMAIL: configured ? "fixture@example.test" : "" });
  // run-all builds this artifact; TypeScript compilation should not consume Express's readiness budget.
  const code = `const {createApp}=require('./dist/app.js'); createApp().then(app=>{const server=app.listen(0,'127.0.0.1',()=>console.log('V69_ORIGIN=http://127.0.0.1:'+server.address().port));process.on('SIGTERM',()=>server.close(()=>process.exit(0)));});`;
  const child = spawn(process.execPath, ["-e", code], { cwd: path.join(root, "backend"), env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let browser, step = 'Express startup';
  try {
    const site = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Express startup timeout")), 30000);
      let output = "";
      child.stdout.on("data", chunk => {
        output += chunk;
        const match = /V69_ORIGIN=(http:\/\/127\.0\.0\.1:\d+)/.exec(output);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      child.stderr.on("data", chunk => { output += chunk; });
      child.once("exit", code => { clearTimeout(timer); reject(new Error(`Express exited ${code}: ${output}`)); });
    });
    step = 'browser launch';
    browser = await chromium.launch({ ...(process.env.W3_CHROME ? { executablePath: process.env.W3_CHROME } : {}) });
    const context = await browser.newContext();
    context.setDefaultTimeout(30000);
    context.setDefaultNavigationTimeout(30000);
    const privacy = await context.newPage();
    const violations = [];
    await privacy.exposeFunction("recordCsp", directive => violations.push(directive));
    await privacy.addInitScript(() => document.addEventListener("securitypolicyviolation", event => window.recordCsp(event.violatedDirective)));
    step = 'privacy document';
    const response = await privacy.goto(site + "/privacy");
    assert.equal(response.status(), configured ? 200 : 503);
    const changeTab = await context.newPage();
    await changeTab.goto(site + "/data-deletion");
    // Opening the writer tab backgrounds privacy; Chrome can defer its reload resources.
    await privacy.bringToFront();
    const identity = id => changeTab.evaluate(id => {
      if (id === null) { localStorage.removeItem("flutter.user_role"); localStorage.removeItem("flutter.user_id"); }
      else { localStorage.setItem("flutter.user_id", JSON.stringify(id)); localStorage.setItem("flutter.user_role", '\"USER\"'); }
    }, id);
    const seed = () => privacy.evaluate(({ prefix, owner, other }) => {
      sessionStorage.setItem(prefix + owner, "private");
      sessionStorage.setItem(prefix + other, "stale");
      sessionStorage.setItem("signvoice.home.learning.v1", "legacy");
      sessionStorage.setItem("unrelated", "keep");
    }, { prefix, owner, other });
    const snapshots = () => privacy.evaluate(prefix => Object.keys(sessionStorage).filter(key => key.startsWith(prefix)), prefix);
    step = 'initial ownership and reload';
    await identity(owner);
    await seed();
    await privacy.reload();
    assert.deepEqual(await snapshots(), [prefix + owner], "initial ownership and same-account reload");
    await privacy.evaluate(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange")); });
    assert.deepEqual(await snapshots(), [prefix + owner], "same account resume keeps snapshot");
    step = 'cross-tab logout';
    await identity(null);
    await privacy.waitForFunction(prefix => !Object.keys(sessionStorage).some(key => key.startsWith(prefix)), prefix);
    step = 'account switch';
    await identity(owner);
    await privacy.reload();
    await seed();
    await identity(other);
    await privacy.waitForFunction(prefix => !Object.keys(sessionStorage).some(key => key.startsWith(prefix)), prefix);
    assert.equal(await privacy.evaluate(() => sessionStorage.getItem("unrelated")), "keep");
    assert.deepEqual(violations, [], "self-hosted script executes under the unchanged CSP");
    console.log(`PASS Express /privacy ${configured ? 200 : 503}: initial ownership, same account, cross-tab logout, account switch, CSP`);
  } catch (error) {
    console.error(`FAIL public learning session (${configured ? 'configured' : 'unconfigured'}): ${step}`, error);
    throw error;
  } finally {
    if (browser) await browser.close();
    if (child.exitCode === null) {
      const exited = new Promise(resolve => child.once("exit", resolve));
      child.kill();
      await exited;
    }
    rmSync(scratch, { recursive: true, force: true });
  }
}
(async () => { await run(true); await run(false); })().catch(error => { console.error(error); process.exitCode = 1; });
