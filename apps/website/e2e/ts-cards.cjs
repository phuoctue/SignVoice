// Focused regression check for TSPERF2: owned teacher collection cards without per-card detail GETs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fixtures} = require('./web-performance.cjs');

function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));

const id = n => (7000 + n).toString(16).padStart(24, '0');
const userId = '2'.repeat(24);
const validMedia = `/sign-media/${'a'.repeat(64)}-3.jpg`;
const brokenMedia = `/sign-media/${'f'.repeat(64)}-3.jpg`;
const avatarPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const teacherPageReads = new Set([
  '/api/v1/collection-teaching/owned?page=1',
  '/api/v1/collection-teaching/granted?page=1',
  '/api/v1/teachers/onboarding',
]);

const ownedCollections = Array.from({length: 10}, (_, index) => ({
  _id: id(index),
  name: index === 0 ? 'Gia đình thân yêu' : index === 1 ? 'Ảnh đại diện riêng' : index === 2 ? 'Ảnh hỏng tự dự phòng' : `Bộ dạy ${index + 1}`,
  wordCount: 5 + index,
  libraryWordCount: 5 + index,
  personalWordCount: 0,
  shared: index % 2 === 0,
  discoverable: false,
  shareCode: index % 2 === 0 ? 'a'.repeat(32) : '',
  ...(index === 0 || index >= 4 ? {thumbnailUrl: validMedia} : {}),
  ...(index === 1 ? {avatarImage: avatarPng, thumbnailUrl: validMedia} : {}),
  ...(index === 2 ? {thumbnailUrl: brokenMedia} : {}),
}));

const lessonWords = [{
  _id: '5'.repeat(24),
  word: 'Xin chào',
  definition: 'Lời chào lịch sự.',
  thumbnailUrl: validMedia,
  imageUrls: [validMedia],
  videoUrl: `/sign-media/${'a'.repeat(64)}.mp4`,
  isPersonal: false,
}];

async function audit(page, label) {
  await page.evaluate(axe);
  const violations = await page.evaluate(async () =>
    (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}}))
      .violations.map(row => ({id: row.id, targets: row.nodes.map(node => node.target)})));
  assert.deepEqual(violations, [], `${label}: axe violations`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: horizontal overflow`);
}

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    for (const [width, theme] of [[360, 'light'], [1440, 'dark']]) {
      const context = await browser.newContext({
        viewport: {width, height: width === 360 ? 800 : 900},
        colorScheme: theme,
        reducedMotion: 'reduce',
      });
      await fixtures(context);
      await context.addInitScript(mode => {localStorage.setItem('signvoice.theme', mode);}, theme);
      await context.route(`**${brokenMedia}`, route => route.fulfill({status: 404, body: ''}));
      await context.route('**/api/v1/**', route => {
        const p = new URL(route.request().url()).pathname;
        const ok = data => route.fulfill({json: {success: true, data}});
        if (p.endsWith('/auth/me')) return ok({id: userId, displayName: 'Cô Mai', isGuest: false, role: 'USER', permissions: ['teacher:use']});
        if (p === '/api/v1/teachers/onboarding') return ok({understood: true});
        if (p === '/api/v1/users/notifications') return ok({items: [], total: 0, unread: 0});
        if (p === '/api/v1/collection-teaching/owned') return ok({items: ownedCollections, pagination: {page: 1, pages: 1, total: 10}});
        if (p === '/api/v1/collection-teaching/granted') return ok({items: [], page: 1, pages: 1});
        if (/^\/api\/v1\/collection-teaching\/[a-f0-9]{24}\/lesson$/.test(p)) {
          return ok({collection: ownedCollections[0], items: lessonWords, pagination: {page: 1, pages: 1, total: 1}, readOnly: false, attribution: '', shareCode: 'a'.repeat(32)});
        }
        if (p === '/api/v1/realtime') return route.fulfill({status: 503, body: ''});
        return route.fallback();
      });

      const page = await context.newPage();
      const errors = [];
      const apiGets = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {
        const url = new URL(request.url());
        if (request.method() === 'GET' && url.pathname.startsWith('/api/v1/')) apiGets.push(url.pathname + url.search);
      });

      await page.goto(`${origin}/app/giao-vien`);
      const cards = page.locator('.teacher-collection-card:not(.teacher-granted-card)');
      await cards.nth(9).waitFor();
      await page.waitForTimeout(800);

      // 1. Exact teacher-overview GET count: 3 list/onboarding GETs, 0 collection detail GETs.
      const overviewReads = apiGets.filter(entry => teacherPageReads.has(entry));
      const detailReads = apiGets.filter(entry => /^\/api\/v1\/(sign-collections\/[a-f0-9]{24}|collection-teaching\/[a-f0-9]{24}\/lesson)/.test(entry));
      assert.equal(overviewReads.length, 3, `${width}: expected 3 teacher overview GETs, got ${overviewReads.join(', ')}`);
      assert.deepEqual(detailReads, [], `${width}: expected 0 collection detail GETs`);

      // 2. Cover states across the 10 cards: valid thumbnail, inline avatar canvas, broken thumbnail fallback, missing image fallback.
      assert.equal(await cards.count(), 10, `${width}: 10 owned cards`);

      const thumbCard = cards.nth(0);
      await thumbCard.locator('.teacher-thumbnail-strip img').waitFor();
      assert.equal(await thumbCard.locator('.teacher-thumbnail-strip img').evaluate(img => img.complete && img.naturalWidth > 0), true, `${width}: valid thumbnail loaded`);
      assert.equal(await thumbCard.locator('h3').innerText(), 'Gia đình thân yêu');
      assert.match(await thumbCard.locator('.teacher-card-count').innerText(), /5 ký hiệu/);
      assert.equal(await thumbCard.locator('.teacher-card-sharing').getAttribute('data-shared'), 'true');
      assert.equal(await thumbCard.getByRole('link', {name: 'Dạy bộ này', exact: true}).getAttribute('href'), `/app/giao-vien/chuan-bi?collection=${id(0)}`);
      assert.equal(await thumbCard.getByRole('link', {name: 'Chuẩn bị buổi dạy', exact: true}).getAttribute('href'), `/app/tu-dien/bo-suu-tap/${id(0)}`);

      const avatarCard = cards.nth(1);
      await avatarCard.locator('.teacher-thumbnail-strip canvas:not([hidden])').waitFor();
      assert.equal(await avatarCard.locator('.teacher-thumbnail-strip img').count(), 0, `${width}: avatar canvas avoids img fallback`);
      assert.equal(await avatarCard.locator('.teacher-card-sharing').getAttribute('data-shared'), 'false');

      const brokenCard = cards.nth(2);
      await brokenCard.locator('.teacher-cover-fallback').waitFor();
      assert.equal(await brokenCard.locator('.teacher-thumbnail-strip img').count(), 0, `${width}: broken image replaced cleanly`);
      assert.equal(await brokenCard.locator('.teacher-cover-fallback').innerText(), 'ẢH');

      const missingCard = cards.nth(3);
      await missingCard.locator('.teacher-cover-fallback').waitFor();
      assert.equal(await missingCard.locator('.teacher-thumbnail-strip img').count(), 0, `${width}: missing image uses fallback`);
      assert.equal(await missingCard.locator('.teacher-cover-fallback').innerText(), 'BD');
      assert.match(await missingCard.locator('.teacher-card-count').innerText(), /8 ký hiệu/);

      await audit(page, `ts-cards-${width}-${theme}`);

      // 3. Opening a card routes to the right collection lesson.
      await thumbCard.getByRole('link', {name: 'Dạy bộ này', exact: true}).click();
      await page.waitForURL(`${origin}/app/giao-vien/chuan-bi?collection=${id(0)}`);
      await page.getByRole('checkbox', {name: 'Xin chào', exact: true}).waitFor();

      assert.deepEqual(errors, [], `${width}: page errors`);
      await context.close();
      console.log(`PASS ts-cards (${width}px/${theme}): 10 collections -> 3 overview GETs, 0 detail GETs, thumbnail/avatar/broken/missing fallback, links, axe`);
    }
  } finally {
    await browser.close();
  }
}

run().catch(error => {console.error(error); process.exitCode = 1;});
