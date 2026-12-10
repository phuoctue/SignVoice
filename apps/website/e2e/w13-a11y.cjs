// Invoked by resume-acceptance.cjs --w13: real local gateway/cursor, intercepted Today fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

module.exports = async function ({page, context, site, nextPort, topicId, ids, api, showWord, check, output, mongoose, axePath: configuredAxe}) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  const axePath = configuredAxe || (fs.existsSync(cache) && fs.readdirSync(cache)
    .map(dir => path.join(cache, dir, 'node_modules/axe-core/axe.min.js')).find(file => fs.existsSync(file)));
  assert.ok(axePath, 'Install/provide axe-core before this acceptance run');
  const axe = fs.readFileSync(axePath, 'utf8');
  async function audit(name) {
    await page.evaluate(axe);
    const violations = await page.evaluate(async () => (await window.axe.run(document, {
      runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']},
    })).violations.map(v => ({id: v.id, nodes: v.nodes.map(n => n.target)})));
    assert.deepEqual(violations, [], name);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${name}: horizontal overflow`);
    await page.screenshot({path: path.join(output, `${name}.png`), fullPage: true});
    check(name, {axeViolations: 0, width: 360, textPercent: 200});
  }
  async function resize() {
    await page.setViewportSize({width: 360, height: 800});
    await page.evaluate(() => {document.documentElement.style.fontSize = '200%';});
  }
  async function keyboardActivate(locator, beforeEnter = () => {}) {
    // Find the control through native Tab navigation; never click or programmatically focus it.
    for (let i = 0; i < 160; i++) {
      if (await locator.evaluate(el => el === document.activeElement)) {
        beforeEnter();
        await page.keyboard.press('Enter');
        return;
      }
      await page.keyboard.press('Tab');
    }
    assert.fail('Control unreachable with Tab');
  }
  async function focused(locator, name) {
    await page.waitForFunction(el => el === document.activeElement, await locator.elementHandle());
    check(name);
  }

  await resize();
  await audit('cursor-resume');
  const remote = await api('PATCH', {entryId: ids[22], expectedVersion: 1});
  assert.equal(remote.status, 200);
  await keyboardActivate(page.getByTestId('study-next-lesson-btn'));
  await page.getByText('Vị trí đã thay đổi trên thiết bị khác', {exact: true}).waitFor();
  assert.equal((await api('GET')).data.entryId, ids[22], '409 must not overwrite the remote cursor');
  await audit('cursor-conflict');
  await keyboardActivate(page.getByRole('button', {name: 'Dùng vị trí đã lưu', exact: true}));
  await showWord(23);
  await focused(page.getByRole('heading', {level: 1, name: /QA word 23/}), 'cursor adopt restores heading focus');

  // A real browser media error; retry then plays the bundled local MP4, with no score writes.
  const video = page.locator('video').first();
  let mediaDown = true;
  await context.route('**/sign-media/*.mp4', route => mediaDown ? route.abort() : route.continue());
  await video.dispatchEvent('error');
  const retry = page.getByRole('button', {name: /Thử tải lại/});
  await retry.waitFor();
  await audit('video-error');
  await keyboardActivate(retry);
  await focused(retry, 'failed video retry keeps retry focus');
  await audit('video-retry-failed');
  await keyboardActivate(retry, () => {mediaDown = false;});
  await focused(video, 'video retry restores video focus');
  await audit('video-recovered');

  const today = '/app/tu-dien/on-tap/hom-nay';
  const queue = {items: [{type: 'SENTENCE', entryId: null, unitId: ids[0], topicId,
    topicTitle: 'QA câu', word: 'Xin chào bạn', stage: 'REVIEW', dueAt: null, stubborn: false}],
    counts: {words: 0, sentences: 1, total: 1, reviewedToday: 0, remaining: 10},
    dailyLimit: 10, timeZone: 'Asia/Ho_Chi_Minh', date: '2026-12-10', estimatedMinutes: 1, degraded: false, message: ''};
  let queueDown = true;
  const respond = (route, data) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({success: true, data})});
  await context.route('**/api/v1/learning/review/queue', route => queueDown
    ? route.fulfill({status: 503, contentType: 'application/json', body: JSON.stringify({success: false, error: {code: 'DATABASE_UNAVAILABLE', message: 'Fixture unavailable'}})})
    : respond(route, queue));
  await context.route('**/api/v1/learning/sentences/review-due*', route => respond(route, {units: [], summary: {due: 0}}));
  await page.goto(site + today);
  await page.getByRole('alert').waitFor();
  await resize();
  await audit('today-unavailable');
  await keyboardActivate(page.getByRole('button', {name: 'Thử lại', exact: true}), () => {queueDown = false;});
  const sentences = page.getByTestId('today-review-sentences-cta');
  await sentences.waitFor();
  await audit('today-sentences');
  await keyboardActivate(sentences);
  const back = page.getByTestId('sentence-empty-back-btn');
  await back.waitFor();
  await resize();
  await audit('sentence-empty');
  await keyboardActivate(back);
  await page.getByTestId('today-review-page').waitFor();
  await focused(page.getByRole('heading', {level: 1, name: 'Ôn hôm nay', exact: true}), 'Today sentence back restores heading focus');

  for (const route of ['/privacy', '/data-deletion', '/', '/dang-nhap', '/dang-ky', '/quen-mat-khau', '/dat-lai-mat-khau',
    '/tu-dien', `/tu-dien/${ids[20]}`, '/app', `/app/tu-dien/chu-de/${topicId}`, `/app/tu-dien/chu-de/${topicId}/cau`,
    '/app/tu-dien/on-tap/hom-nay', `/app/tu-dien/on-tap/${ids[0]}`, '/robots.txt']) {
    // Warm SSR independently; assertions below always hit the one public Express origin.
    if (!route.startsWith('/privacy') && !route.startsWith('/data-deletion')) await fetch(`http://127.0.0.1:${nextPort}${route}`);
    const response = await fetch(site + route);
    const html = await response.text();
    assert.equal(response.status, 200, route);
    if (route.startsWith('/dang-') || route.includes('mat-khau') || route.startsWith('/app')) {
      assert.match(response.headers.get('cache-control'), /no-store/, route);
      assert.match(html, /<meta name="robots" content="[^"]*noindex/, route);
    }
    if (route === '/robots.txt') assert.match(html, /Disallow:\s*\//);
    check(`gateway ${route}`, {status: response.status, cacheControl: response.headers.get('cache-control'), robots: response.headers.get('x-robots-tag')});
  }
  for (const route of ['/privacy', '/data-deletion']) {
    await page.goto(site + route);
    await resize();
    await audit(route.slice(1));
  }
  // Disconnect only this runner's disposable Mongo. The real dictionary API and Next SSR must fail safely.
  await mongoose.disconnect();
  const response = await fetch(site + '/api/v1/dictionary');
  // Closing the driver produces MongoNotConnectedError (500), rather than a retryable network outage (503).
  assert.ok(response.status >= 500 && response.status <= 599, 'disconnected dictionary API must fail');
  await page.goto(site + '/tu-dien');
  const dictionaryRetry = page.getByRole('link', {name: 'Thử lại', exact: true});
  await dictionaryRetry.waitFor();
  await resize();
  await audit('dictionary-api-down');
  await keyboardActivate(dictionaryRetry);
  await dictionaryRetry.waitFor();
  check('dictionary API down keeps keyboard retry', {apiStatus: response.status});
};
