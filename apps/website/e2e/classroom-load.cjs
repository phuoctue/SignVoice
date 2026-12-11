// Run against a local production build: W3_LOCAL_ORIGIN=http://127.0.0.1:3199 node e2e/classroom-load.cjs [40].
// API reads go to a local fixture with a rolling 60/minute/IP limiter; no database or deployed service is used.
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function limiter() {
  const times = new Map();
  return (ip, now) => {
    const active = (times.get(ip) || []).filter(time => now - time < 60_000);
    const allowed = active.length < 60;
    if (allowed) active.push(now);
    times.set(ip, active);
    return allowed;
  };
}

const check = limiter();
for (let n = 0; n < 60; n++) assert.equal(check("one-ip", 0), true);
assert.equal(check("one-ip", 59_999), false);
assert.equal(check("another-ip", 0), true);
assert.equal(check("one-ip", 60_000), true);

async function main() {
  if (process.argv.includes("--self-check")) { console.log("PASS rolling limiter boundaries and IP isolation"); return; }
  const students = Number(process.argv[2] || 40);
  assert.ok(Number.isInteger(students) && students > 0 && students <= 100, "students must be 1..100");
  const origin = process.env.W3_LOCAL_ORIGIN || "http://127.0.0.1:3199";
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(new URL(origin).hostname), "local build only");
  const cache = path.join(os.homedir(), "AppData/Local/npm-cache/_npx");
  const installed = (fs.existsSync(cache) ? fs.readdirSync(cache) : []).map(entry => path.join(cache, entry, "node_modules/playwright")).find(file => fs.existsSync(file));
  const { chromium } = require(process.env.W3_PLAYWRIGHT || installed || "playwright");
  const code = "a".repeat(32);
  let now = 0;
  let allow = limiter();
  let stats;
  function reset() { allow = limiter(); now = 0; stats = { requests: 0, rateLimited: 0, ips: new Set() }; }
  reset();
  const server = http.createServer((req, res) => {
    stats.requests++;
    stats.ips.add(req.socket.remoteAddress);
    const ok = allow(req.socket.remoteAddress, now);
    if (!ok) stats.rateLimited++;
    res.writeHead(ok ? 200 : 429, { "Content-Type": "application/json", "Retry-After": "60" });
    res.end(JSON.stringify({ success: ok, data: { collection: { _id: "1".repeat(24), name: "Local classroom fixture" },
      items: [{ _id: "2".repeat(24), word: "Fixture" }], pagination: { total: 1, pages: 1, page: 1 } } }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/api/v1/shared-collections/${code}?page=1`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.W3_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
    // Explicitly model the former 60s polling plus one focus after 5s; this is not a measured old build.
    const burst = () => Promise.all(Array.from({ length: students }, () => fetch(endpoint).then(response => response.text())));
    await burst(); now = 5_000; await burst();
    for (let minute = 1; minute <= 10; minute++) { now = minute * 60_000; await burst(); }
    const before = { kind: "modeled former polling + one focus", requests: stats.requests, rateLimited: stats.rateLimited };
    reset();
    const context = await browser.newContext();
    const pages = await Promise.all(Array.from({ length: students }, () => context.newPage()));
    await context.route("**/api/**", async route => {
      assert.equal(route.request().method(), "GET");
      const response = await fetch(endpoint);
      await route.fulfill({ status: response.status, contentType: "application/json", body: await response.text() });
    });
    // Limit page startup concurrency so the test machine is not the simulated Wi-Fi bottleneck.
    for (let start = 0; start < students; start += 5) await Promise.all(pages.slice(start, start + 5).map(async page => {
      await page.clock.install();
      await page.goto(`${origin}/bo-suu-tap/chia-se/${code}?present=1`);
      await page.locator('[data-testid="present-term"], .present-state[role="alert"]').first().waitFor();
    }));
    now = 5_000;
    await Promise.all(pages.map(page => page.evaluate(() => window.dispatchEvent(new Event("focus")))));
    for (let minute = 1; minute <= 10; minute++) {
      now = minute * 60_000;
      await Promise.all(pages.map(page => page.clock.fastForward(60_000)));
    }
    assert.equal(stats.ips.size, 1, "all simulated students share one IP");
    assert.equal(stats.requests, students, "no polling or focus requests in ten minutes");
    assert.equal(stats.rateLimited, Math.max(0, students - 60));
    const after = { kind: "measured built viewer; accelerated ten minutes", requests: stats.requests, rateLimited: stats.rateLimited, ips: stats.ips.size };
    console.log(JSON.stringify({ students, window: "60 requests / rolling minute / IP", before, after }, null, 2));
    await context.close();
  } finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
