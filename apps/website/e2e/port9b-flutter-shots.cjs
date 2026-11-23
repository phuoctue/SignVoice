// NEXT-PORT-9B: capture Flutter web reference screens (Lịch học, Thông tin ứng dụng) with intercepted API fixtures.
const { createServer } = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const dp = "C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright";
const { chromium } = require(process.env.W3_PLAYWRIGHT || (fs.existsSync(dp) ? dp : "playwright"));
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const web = path.join(root, "build/web");
const out = "E:/WorkSpace/SignVoice/Image";
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png", ".css": "text/css" };
const userId = "51a110ca1d1c700000000003";
const user = { _id: userId, id: userId, displayName: "Học viên QA", email: "qa-user@signvoice.test", role: "USER", isGuest: false, accountType: "LOCAL", status: "ACTIVE", createdAt: "2026-01-01T00:00:00.000Z", permissions: [] };
const settings = { studyReminder: { enabled: true, hour: 7, minute: 30, weekdays: [1, 3, 7], timezone: "Asia/Ho_Chi_Minh" }, notificationsEnabled: true };

(async () => {
  const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = path.join(web, p === "/" ? "index.html" : p);
    if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(web, "index.html");
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  }).listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  const site = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, executablePath: chrome });
  for (const scheme of ["light", "dark"]) for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, colorScheme: scheme });
    await ctx.addInitScript(({ uid, scheme }) => {
      localStorage.setItem("flutter.user_id", JSON.stringify(uid));
      localStorage.setItem("flutter.user_role", JSON.stringify("USER"));
      localStorage.setItem("flutter.theme", JSON.stringify(scheme.toUpperCase()));
    }, { uid: userId, scheme });
    await ctx.route("**/api/v1/**", (route) => {
      const p = new URL(route.request().url()).pathname.slice(7);
      const ok = (data) => route.fulfill({ status: 200, json: { success: true, data } });
      if (p === "/auth/refresh") return ok({ accessToken: "fixture", refreshToken: "fixture-refresh" });
      if (p === "/auth/me" || p === "/users/profile") return ok(user);
      if (p === "/users/settings") return ok(settings);
      if (p === "/users/bootstrap") return ok({ profile: user, settings, conversations: { items: [], total: 0, page: 1, pages: 0 }, favorites: [] });
      if (p === "/library/version") return ok({ version: 1 });
      return ok([]);
    });
    const page = await ctx.newPage();
    for (const [route, label] of [["study-reminder", "lich-hoc"], ["S31", "thong-tin"]]) {
      await page.goto(`${site}/#/${route}`, { waitUntil: "networkidle" });
      await page.waitForTimeout(4000);
      await page.screenshot({ path: path.join(out, `NEXT-PORT-9B-${label}-${name}-${scheme}-flutter.png`) });
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
