const assert = require('node:assert/strict');
const {publicQuestion} = require('./presentation-question.cjs');

function gate() {
  let release, arrive;
  return {wait: new Promise(resolve => {release = resolve;}), arrived: new Promise(resolve => {arrive = resolve;}),
    release: value => release(value), arrive: () => arrive()};
}

// Exercise the actual teacher component: no source-expression replicas or real API.
async function teachingSync(browser, origin, fixtures) {
  const id = '1'.repeat(24), unknownId = 'f'.repeat(24), code = 'a'.repeat(32), session = 'c'.repeat(32);
  const unknownHash = 'f'.repeat(64);
  const words = [
    ['Mẹ', '1f1be4d30fb1d1d2ac33106c2ebfca2939e25accb2d347bf85dbb9d76ede91e7', 'bottom'],
    ['Cha', '65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470', 'top'],
    ['Anh', 'cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4', 'bottom'],
    ['Chị', 'e73e6a2df024541bc598c63c9cf91ba97d02ab375d0afe88a86eda236e4dc89a', 'top'],
    ['Em', '1ed5bf82e340648d39e0b74449f070a97c0bd3eaa61a4d179b72d904a497e077', 'bottom'],
  ].map(([word, hash, captionRegion], i) => ({_id: String(i + 2).repeat(24), word, definition: word,
    isPersonal: false, videoUrl: `/sign-media/${hash}.mp4`, captionRegion}));
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}, reducedMotion: 'reduce'});
  await fixtures(context);
  await context.addInitScript(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => {window.copied.push(text);}}});
    localStorage.setItem(`signvoice:teacher:student-sharing-understood:${'9'.repeat(24)}`, '1');
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let post = gate(), patch, state, deleted = 0;
  const contents = {collection: {_id: id, name: 'Sync fixture', shareCode: code, wordCount: 5, libraryWordCount: 5, personalWordCount: 0},
    items: words, pagination: {page: 1, pages: 1, total: 5}};
  const unknownContents = {collection: {...contents.collection, _id: unknownId, name: 'Unknown hash fixture'},
    items: words.map((item, i) => i === 0 ? {...item, videoUrl: `/sign-media/${unknownHash}.mp4`, captionRegion: 'unknown'} : item),
    pagination: {page: 1, pages: 1, total: 5}};
  await context.route('**/api/v1/**', async route => {
    const request = route.request(), p = new URL(request.url()).pathname;
    const ok = (data, status = 200) => route.fulfill({status, json: {success: true, data}});
    if (p === '/api/v1/auth/me') return ok({id: '9'.repeat(24), role: 'USER', isGuest: false, displayName: 'Fixture', permissions: ['teacher:use']});
    if (p === `/api/v1/collection-teaching/${id}/lesson`) return ok({...contents, readOnly: false, attribution: '', shareCode: code});
    if (p === `/api/v1/sign-collections/${id}`) return ok(contents);
    if (p === `/api/v1/collection-teaching/${unknownId}/lesson`) return ok({...unknownContents, readOnly: false, attribution: '', shareCode: code});
    if (p === `/api/v1/sign-collections/${unknownId}`) return ok(unknownContents);
    if (p === '/api/v1/classes') return ok({items: [], nextCursor: null});
    if (p === '/api/v1/presentations') {
      const body = request.postDataJSON(), held = post;
      if (held) {held.arrive(); if (await held.wait === 'fail') return route.fulfill({status: 503, json: {success: false}});}
      state = {...body, version: 1};
      return ok({id: session, ...publicQuestion(state, words, code, session)}, 201);
    }
    if (p === `/api/v1/presentations/${session}`) {
      if (request.method() === 'DELETE') {deleted++; return route.fulfill({status: 204});}
      const body = request.postDataJSON(), held = patch;
      if (held) {patch = undefined; held.arrive(); if (await held.wait === 'fail') return route.fulfill({status: 503, json: {success: false}});}
      state = {...state, ...body, version: state.version + 1};
      return ok(publicQuestion(state, words, code, session));
    }
    return route.fallback();
  });
  const options = page.locator('.present-quiz-choices');
  const next = page.getByRole('button', {name: 'Ký hiệu tiếp', exact: true});
  const open = () => page.getByRole('button', {name: 'Mã cho học viên', exact: true}).click();
  const close = () => page.getByRole('dialog').getByRole('button', {name: 'Đóng', exact: true}).click();
  async function noFallback(label) {
    const panel = page.locator('.present-share');
    assert.equal(await panel.locator('a, code').count(), 0, label);
    assert.equal(await panel.getByRole('button', {name: 'Sao chép liên kết', exact: true}).count(), 0, label);
    assert.doesNotMatch(await panel.innerHTML(), /(?:sign=|order=|masks=|follow=|session=|https?:)/, label);
    assert.deepEqual(await page.evaluate(() => window.copied), [], label);
  }
  async function position(number) {
    await page.waitForFunction(number => document.querySelector('.present-navigation p')?.textContent === `${number}/5`, number);
  }
  async function settled() {await options.getByRole('radio').first().waitFor();}
  try {
    const firstPost = post;
    await page.goto(`${origin}/app/giao-vien/trinh-chieu?collection=${id}&share=1&mode=quiz&choices=4&order=sync-regression`);
    await firstPost.arrived;
    await open();
    await noFallback('delayed POST has no link, URL text, code, aria or clipboard fallback');
    firstPost.release('fail');
    await page.locator('.present-status button').filter({hasText: 'Thử lại'}).waitFor();
    await noFallback('rejected POST stays closed');
    post = gate(); const retryPost = post;
    await close(); await page.locator('.present-status button').click();
    await retryPost.arrived; await open(); await noFallback('retry POST is also locked');
    post = undefined; retryPost.release('ok');
    await page.locator('.present-share a').waitFor();
    const link = await page.locator('.present-share a').getAttribute('href');
    assert.ok(link.includes(`session=${session}`)); assert.doesNotMatch(link, /sign=|order=|masks=/);
    await close(); await settled();
    // Five source words and shuffled positions: an old question must never attach to a new slide.
    await next.click(); await position(2); await settled();
    await page.getByTestId('present-answer-mask').first().waitFor();
    const confirmedVideo = await page.locator('.present-media video').getAttribute('src');
    const confirmedOptions = await options.locator('label span').allTextContents();
    patch = gate(); const slow = patch;
    await next.click(); await slow.arrived;
    assert.equal(await options.count(), 0, 'pending PATCH hides previous choices');
    await next.click(); await position(4);
    patch = gate(); const latest = patch;
    slow.release('ok');
    await latest.arrived;
    assert.equal(await options.count(), 0, 'late response for the skipped slide cannot project its choices');
    latest.release('ok');
    await settled();
    const currentVideo = await page.locator('.present-media video').getAttribute('src');
    const currentWord = words.find(word => word.videoUrl === currentVideo).word;
    assert.ok((await options.locator('label span').allTextContents()).some(text => text.endsWith(currentWord)), 'latest slide has its own correct option after stale response');
    assert.deepEqual(await options.locator('label span').allTextContents(), publicQuestion(state, words, code, session).question.answers
      .map((answer, index) => `${String.fromCharCode(65 + index)}. ${answer.word}`), 'projected choices exactly match the server-confirmed question');
    // Return to the confirmed second slide, then fail a PATCH with the share dialog open.
    const previous = page.getByRole('button', {name: 'Ký hiệu trước', exact: true});
    await previous.click(); await position(3); await settled();
    await previous.click(); await position(2); await settled();
    patch = gate(); const failed = patch;
    await next.click(); await failed.arrived; await open();
    failed.release('fail');
    await page.locator('.present-status button').waitFor(); await position(2);
    await noFallback('failed PATCH removes an already-open session link');
    assert.equal(await page.locator('.present-media video').getAttribute('src'), confirmedVideo, 'video rolls back to last server confirmation');
    assert.deepEqual(await options.locator('label span').allTextContents(), confirmedOptions, 'choices roll back with video');
    assert.ok(deleted > 0, 'failed session ends so students cannot keep following unconfirmed updates');
    await close(); assert.equal(await next.isDisabled(), true);
    assert.equal(await page.getByRole('button', {name: 'Hiện đáp án', exact: true}).isDisabled(), true);
    await page.locator('.present-status button').click(); await settled();
    assert.equal(await page.locator('.present-media video').getAttribute('src'), confirmedVideo);
    await next.click(); await position(3); await settled();
    // Unindexed media hash MUST be withheld in hidden quiz mode; reveal restores normal playback.
    await page.goto(`${origin}/app/giao-vien/trinh-chieu?collection=${unknownId}&share=0&mode=quiz&choices=4`);
    const withheld = page.getByTestId('present-video-withheld');
    await withheld.waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="present-video-withheld"]')?.getAttribute('data-caption-status') === 'unknown');
    assert.equal(await page.locator('.present-media video').count(), 0, 'unknown hash is withheld in hidden quiz mode');
    assert.equal(await page.getByTestId('present-answer-mask').count(), 0, 'unknown hash has no heuristic fallback mask');
    assert.equal(await page.getByTestId('caption-unverified-warning').count(), 1, 'unknown hash shows unverified warning badge');
    await page.getByText('Video chưa được kiểm vùng chữ - bấm Hiện đáp án để xem', {exact: true}).waitFor();
    await page.getByRole('button', {name: 'Hiện đáp án', exact: true}).click();
    assert.equal(await withheld.count(), 0, 'reveal removes withheld placeholder');
    assert.equal(await page.locator('.present-media video').getAttribute('src'), `/sign-media/${unknownHash}.mp4`, 'reveal restores normal video playback');
    assert.equal(await page.getByTestId('present-answer-mask').count(), 0, 'reveal has no caption mask');
    assert.deepEqual(errors, []);
    console.log('PASS TQUIZ sync: delayed/rejected POST, link and clipboard lock, slow PATCH, rapid shuffled navigation, stale response suppression, failed PATCH rollback/retry, and unknown-hash withholding');
  } finally {await context.close();}
}
module.exports = {teachingSync};
