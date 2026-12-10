// X6: loopback-only fixtures; never connects to a database or an external API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
const playwright = process.env.W3_PLAYWRIGHT || fs.readdirSync(cache).map(id => path.join(cache, id, 'node_modules/playwright')).find(fs.existsSync);
const {chromium} = require(playwright || 'playwright');
const site = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3266';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(site).hostname));
const output = process.env.X6_SCREENSHOTS;
const userId = '2123456789abcdef01234567';
const conversationId = '6123456789abcdef01234567';
const conversation = {_id: conversationId, content: 'Xin chào', direction: 'TEXT', favorite: false, createdAt: '2026-12-10T02:30:00Z'};
const topic = {_id: '5123456789abcdef01234567', name: 'Giao tiếp', wordCount: 10, enrolled: true, learnerCount: 3};
const screens = [
  {name: 'home', route: '/app', ready: '[data-testid="home-shortcuts"], [data-testid="home-features"]', en: /Sign to speech/},
  {name: 'communication', route: '/app/giao-tiep', ready: '[data-testid="sign-to-speech-page"]', en: /Two-way communication/},
  {name: 'speech', route: '/app/giao-tiep/giong-noi-thanh-ky-hieu', ready: '[data-testid="speech-to-sign-page"]', en: /Transcript/},
  {name: 'conversations', route: '/app/hoi-thoai', ready: '[data-testid="conversations-page"]', en: /Favorite/},
  {name: 'conversation-detail', route: `/app/hoi-thoai/${conversationId}`, ready: '[data-testid="conversation-detail-content"]', en: /Conversation details/},
  {name: 'topics', route: '/app/tu-dien', ready: '[data-testid="topic-card"], [data-testid="hub-tree-child"], .hub-search', en: /Learn signs by topic/},
  {name: 'rewards', route: '/app/phan-thuong', ready: '.rewards', en: /Rewards/},
  {name: 'profile', route: '/app/ho-so?muc=phan-thuong', ready: '.account-page', en: /Profile/},
  {name: 'notifications', route: '/app/thong-bao', ready: '.notification-row', en: /Time to review/},
];

async function contextFor(browser, locale, width) {
  const context = await browser.newContext({viewport: {width, height: 900}, reducedMotion: 'reduce', timezoneId: 'Asia/Ho_Chi_Minh'});
  await context.addInitScript(({id}) => {
    if (location.origin === 'null') return;
    localStorage.setItem('flutter.user_id', JSON.stringify(id));
    localStorage.setItem('flutter.user_role', JSON.stringify('USER'));
    localStorage.setItem('signvoice.member', '1');
    localStorage.setItem(`signvoice.first-run.v1:${id}`, 'done');
    navigator.mediaDevices.getUserMedia = async () => {throw new DOMException('Fixture camera denial', 'NotAllowedError');};
    window.SpeechRecognition = class {
      start() {window.fixtureSpeechLanguage = this.lang; queueMicrotask(() => {this.onerror?.({error: 'not-allowed'}); this.onend?.();});}
      abort() {}
      stop() {}
    };
  }, {id: userId});
  await context.route('**/sign-media/**', route => route.fulfill({contentType: 'image/jpeg', body: fs.readFileSync(path.join(__dirname, 'fixtures/sign.jpg'))}));
  await context.route('**/api/v1/**', route => {
    const api = new URL(route.request().url()).pathname.slice(7);
    const reply = data => route.fulfill({json: {success: true, data}});
    if (api === '/auth/refresh') return reply({accessToken: 'fixture'});
    if (api === '/auth/me' || api === '/users/profile') return reply({_id: userId, displayName: 'Minh Anh', email: 'x6@example.invalid', role: 'USER', accountType: 'LOCAL', isGuest: false});
    if (api === '/users/settings') return reply({language: locale, notificationsEnabled: true, avatarColor: 0, onboardingCompleted: true});
    if (api === '/users/me/deletion-request') return reply({status: 'NONE'});
    if (api === '/users/notifications') return reply({items: [{_id: conversationId, title: 'Đến lúc ôn lại', body: 'Bạn có 3 từ cần ôn tập. Cùng củng cố ký hiệu đã học nhé.', kind: 'REVIEW', route: '/learn?tab=1', read: false}], unread: 1});
    if (api === '/conversations') return reply({items: [conversation], total: 1, page: 1, pages: 1});
    if (api.startsWith('/conversations/')) return reply(conversation);
    if (api === '/sign-sequence') return reply({text: 'Xin chào', segments: [{type: 'sign', text: 'Xin chào', word: 'Xin chào', start: 0, thumbnailUrl: `/sign-media/${'a'.repeat(64)}-1.jpg`, imageUrls: [`/sign-media/${'a'.repeat(64)}-1.jpg`, `/sign-media/${'b'.repeat(64)}-1.jpg`]}]});
    if (api === '/rewards') return reply({enabled: true, streakDays: 2, grants: [], catalog: [], next: null});
    if (api === '/learning/topics') return reply({items: [topic], pagination: {page: 1, pages: 1, total: 1}});
    if (api === '/learning/progress') return reply({summary: {total: 10, learning: 7, remembered: 3, review: 0}, items: [], pagination: {page: 1, pages: 1, total: 0}});
    if (api === '/learning/insights') return reply({timeZone: 'Asia/Ho_Chi_Minh', today: {date: '2026-12-11', learned: 1, newWords: 1, reviewed: 0}, goals: {newWords: 5, reviewWords: 10}, activity: [], weakWords: {items: [], pagination: {page: 1, pages: 1, total: 0}}, retention: {weekly: {target: 30, done: 1}, streak: {days: 2}}});
    if (api === '/learning/today') return reply({today: {date: '2026-12-11', learned: 1, newWords: 1, reviewed: 0}, goals: {newWords: 5, reviewWords: 10}});
    if (api === '/learning/review/queue') return reply({items: [], counts: {words: 0, sentences: 0, total: 0, reviewedToday: 0, remaining: 20}, dailyLimit: 20, estimatedMinutes: 0, timeZone: 'Asia/Ho_Chi_Minh', date: '2026-12-11'});
    if (api === '/dictionary/popular') return reply([]);
    return reply({items: [], pagination: {page: 1, pages: 1, total: 0}});
  });
  return context;
}

async function run() {
  const browser = await chromium.launch({headless: true, executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const failures = [];
  let passed = 0;
  try {
    for (const locale of ['en', 'vi']) for (const width of [390, 1440]) {
      const context = await contextFor(browser, locale, width);
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {if (/MISSING_MESSAGE|FORMATTING_ERROR/.test(message.text())) errors.push(message.text());});
      for (const screen of screens.filter(screen => !process.env.X6_ONLY || process.env.X6_ONLY.split(',').includes(screen.name))) {
        const name = `${screen.name}-${locale}-${width}`;
        try {
          await page.goto(`${site}${locale === 'en' ? '/en' : ''}${screen.route}`);
          await page.locator(screen.ready).first().waitFor();
          await page.locator('[data-testid="onboarding-overlay"]').waitFor({state: 'hidden'}).catch(() => {});
          if (screen.name === 'conversations') await (width === 390 ? page.getByText('Xin chào', {exact: true}).last() : page.getByText('Xin chào', {exact: true}).first()).waitFor();
          if (screen.name === 'topics') await page.getByText('Giao tiếp', {exact: true}).first().waitFor();
          const body = await page.locator('body').innerText();
          fs.writeFileSync(path.join(os.tmpdir(), `X6-${name}.txt`), body);
          if (locale === 'en') assert.match(body, screen.en, name);
          if (screen.name === 'rewards') await page.getByRole('heading', {name: locale === 'en' ? 'Rewards' : 'Phần thưởng', exact: true}).first().waitFor();
          if (locale === 'en') assert.doesNotMatch(body, /Hôm nay bạn muốn|Thử lại|Làm mới|Chế độ giao tiếp|Bản chép lời|Phần thưởng|Đến giờ ôn tập|Chưa có hội thoại/, name);
          assert.equal(await page.locator('html').getAttribute('lang'), locale);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, `${name}: horizontal overflow`);
          if (output) {fs.mkdirSync(output, {recursive: true}); await page.screenshot({path: path.join(output, `X6-${name}.png`), fullPage: true});}
          if (screen.name === 'communication') {
            await page.getByRole('button', {name: locale === 'en' ? 'Allow camera' : 'Cho phép camera', exact: true}).click();
            await page.waitForURL(`${site}${locale === 'en' ? '/en' : ''}/app/giao-tiep/ky-hieu-thanh-giong-noi`);
            await page.getByText(locale === 'en' ? /Camera access is blocked/ : /Quyền camera đang bị chặn/).waitFor();
            if (output) await page.screenshot({path: path.join(output, `X6-camera-denied-${locale}-${width}.png`), fullPage: true});
          }
          if (screen.name === 'speech') {
            await page.getByTestId('speech-mic-toggle').click();
            await page.getByTestId('speech-mic-error').waitFor();
            assert.equal(await page.evaluate(() => window.fixtureSpeechLanguage), 'vi-VN');
            if (locale === 'en') assert.match(await page.getByTestId('speech-mic-error').innerText(), /Unable to access the microphone/);
            await page.getByTestId('communicate-input').fill('Xin chào');
            await page.getByTestId('communicate-submit').click();
            await page.getByRole('button', {name: locale === 'en' ? /^Details/ : /^Chi tiết/}).click();
            await page.getByTestId('segment-figure-zoom').first().click();
            await page.getByRole('dialog', {name: locale === 'en' ? /Enlarged image/ : /Xem ảnh phóng to/}).waitFor();
            if (locale === 'en') assert.doesNotMatch(await page.getByRole('dialog', {name: /Enlarged image/}).innerText(), /\bSau\b/);
            if (output) await page.screenshot({path: path.join(output, `X6-image-dialog-${locale}-${width}.png`), fullPage: true});
            await page.keyboard.press('Escape');
          }
          if (screen.name === 'conversations') {
            await page.getByRole('button', {name: locale === 'en' ? 'Delete all conversations' : 'Xóa tất cả hội thoại', exact: true}).click();
            const dialog = page.getByTestId('conversations-clear-dialog');
            await dialog.waitFor();
            if (locale === 'en') assert.match(await dialog.innerText(), /This deletes all 1 conversation in your account/);
            if (output) await page.screenshot({path: path.join(output, `X6-delete-dialog-${locale}-${width}.png`), fullPage: true});
            await page.keyboard.press('Escape');
          }
          passed++;
          console.log('ok', name);
        } catch (error) {
          failures.push(`${name}: ${error.message}`);
          console.log('FAIL', name, error.message);
          if (output) {fs.mkdirSync(output, {recursive: true}); await page.screenshot({path: path.join(output, `X6-failed-${name}.png`), fullPage: true});}
        }
      }
      if (errors.length) failures.push(`${locale}-${width}: ${[...new Set(errors)].join(' | ')}`);
      await context.close();
    }
  } finally {await browser.close();}
  console.log(`X6: ${passed} passed, ${failures.length} failures`);
  if (failures.length) {console.error(failures.join('\n')); process.exitCode = 1;}
}
run().catch(error => {console.error(error); process.exitCode = 1;});
