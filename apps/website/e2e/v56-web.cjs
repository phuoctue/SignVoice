// Local fixture audit; all API and media requests are intercepted.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { fixtures, routes } = require('./web-performance.cjs');
const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
function installed(name) {
  for (const entry of fs.readdirSync(cache)) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(installed('playwright'));
const axe = fs.readFileSync(installed('axe-core/axe.min.js'), 'utf8');
const output = process.env.V56_OUTPUT || 'E:/WorkSpace/SignVoice/Image';
const site = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3486';
assert.equal(new URL(site).hostname, '127.0.0.1');
const mode = process.argv[2] || 'before';
(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const results = [];
  try {
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      for (const [name, url, ready] of [...routes, ['notifications', '/app/thong-bao', '.account-inbox']]) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce' });
        await fixtures(context, 0, name);
        const page = await context.newPage();
        const result = { name, width, theme, errors: [] };
        page.on('pageerror', e => result.errors.push(e.message));
        try {
          await page.goto(site + url);
          await page.locator(ready).first().waitFor({ timeout: 45000 });
          await page.waitForTimeout(700);
          await page.evaluate(axe);
          result.violations = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] } })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) })));
          Object.assign(result, await page.evaluate(() => ({
            overflow: document.documentElement.scrollWidth > innerWidth,
            smallTargets: [...document.querySelectorAll('main button, main a, .app-notifications-panel button')].filter(el => {
              const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44);
            }).map(el => ({ text: el.textContent.trim().slice(0, 60), class: el.className, width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) })).slice(0, 30),
          })));
          await page.screenshot({ path: path.join(output, `V56-web-${mode}-${name}-${width}-${theme}.png`) });
        } catch (error) { result.failure = error.message; }
        results.push(result);
        fs.writeFileSync(path.join(output, `V56-web-${mode}.json`), JSON.stringify(results, null, 2));
        console.log(JSON.stringify(result));
        await context.close();
      }
    }
  } finally { await browser.close(); }
  if (mode === 'after') assert.ok(results.every(r => !r.failure && !r.overflow && !r.errors.length && !r.violations.length && !r.smallTargets.length), 'See V56-web-after.json for matrix failures, including targets below 44px');
})().catch(e => { console.error(e); process.exitCode = 1; });
