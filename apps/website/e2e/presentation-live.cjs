// Shared two-context acceptance for both presentation and teacher-role journeys.
const assert = require('node:assert/strict');
const {publicQuestion} = require('./presentation-question.cjs');

async function liveFollow(browser, origin, fixtures, audit) {
  const code = 'a'.repeat(32), id = '1'.repeat(24), session = 'c'.repeat(32);
  const words = ['Mẹ', 'Cha'].map((word, index) => ({_id: String(index + 2).repeat(24), word, isPersonal: false, videoUrl: `/sign-media/65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470.mp4`, captionRegion: 'top'}));
  const teacher = await browser.newContext({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
  const student = await browser.newContext({viewport: {width: 390, height: 844}, reducedMotion: 'reduce'});
  let state = {position: 1, hidden: true, quiz: true, version: 1}, ended = false;
  const publicState = () => publicQuestion(state, words, code, session);
  const writes = [], errors = [], publicReads = [];
  await fixtures(teacher);
  for (const context of [teacher, student]) await context.route('**/sign-media/**', route => route.fulfill({path: require('node:path').join(__dirname, 'fixtures/sign.mp4'), contentType: 'video/mp4'}));
  await student.addInitScript(({code, session}) => {
    const fetch = window.fetch;
    window.presentationFixture = {opened: 0, active: 0, credentials: null};
    window.fetch = (url, init) => {
      if (String(url) !== `/api/v1/shared-collections/${code}/presentations/${session}/events`) return fetch(url, init);
      window.presentationFixture.opened++; window.presentationFixture.credentials = init?.credentials;
      if (sessionStorage.getItem('fixture:fail-live') === 'yes') return Promise.resolve(new Response('', {status: 503}));
      window.presentationFixture.active++;
      let cleanup;
      const body = new ReadableStream({start(controller) {
        let closed = false;
        cleanup = () => {
          if (closed) return;
          closed = true; window.presentationFixture.active--;
          window.removeEventListener('fixture:presentation', emit);
        };
        const emit = event => {
          if (closed) return;
          controller.enqueue(new TextEncoder().encode(`event: ${event.detail.ended ? 'ended' : 'position'}\ndata: ${JSON.stringify(event.detail)}\n\n`));
        };
        window.addEventListener('fixture:presentation', emit);
        init?.signal?.addEventListener('abort', () => {if (!closed) {cleanup(); controller.close();}}, {once: true});
        window.dispatchEvent(new Event('fixture:connected'));
      }, cancel() {cleanup?.();}});
      return Promise.resolve(new Response(body, {headers: {'Content-Type': 'text/event-stream'}}));
    };
  }, {code, session});
  const studentPage = await student.newPage();
  await studentPage.exposeFunction('fixtureCurrentPresentation', async () => {
    await studentPage.evaluate(value => window.dispatchEvent(new CustomEvent('fixture:presentation', {detail: value})), ended ? {ended: true} : publicState());
  });
  await studentPage.addInitScript(() => {window.addEventListener('fixture:connected', () => {void window.fixtureCurrentPresentation();});});
  const contents = {collection: {_id: id, name: 'Fixture live lesson', wordCount: 2, libraryWordCount: 2, personalWordCount: 0, shareCode: code}, items: words,
    pagination: {total: 2, pages: 1, page: 1}};
  await teacher.route('**/api/v1/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    const ok = (data, status = 200) => route.fulfill({status, json: {success: true, data}});
    if (path === '/api/v1/auth/me') return ok({id: '9'.repeat(24), displayName: 'Fixture teacher', isGuest: false, role: 'USER', permissions: ['teacher:use']});
    if (path === `/api/v1/sign-collections/${id}`) return ok(contents);
    if (path === `/api/v1/collection-teaching/${id}/lesson`) return ok({...contents, readOnly: false, attribution: '', shareCode: code});
    if (path === '/api/v1/collection-teaching/granted') return ok({items: [], page: 1, pages: 1});
    if (path === '/api/v1/sign-collections') return ok({items: [contents.collection], pagination: contents.pagination});
    if (path === '/api/v1/presentations') {
      assert.equal(request.method(), 'POST'); assert.ok(request.headers().authorization);
      const body = request.postDataJSON(); assert.equal(body.collectionId, id);
      state = {...state, position: body.position, hidden: body.hidden, quiz: body.quiz}; writes.push('start');
      return ok({id: session, ...publicState()}, 201);
    }
    if (path === `/api/v1/presentations/${session}`) {
      assert.ok(request.headers().authorization);
      if (request.method() === 'PATCH') {state = {...state, ...request.postDataJSON(), version: state.version + 1}; writes.push('position'); await ok(publicState());}
      else {assert.equal(request.method(), 'DELETE'); ended = true; writes.push('end'); await route.fulfill({status: 204});}
      if (!studentPage.isClosed()) await studentPage.evaluate(value => window.dispatchEvent(new CustomEvent('fixture:presentation', {detail: value})), ended ? {ended: true} : publicState());
      return;
    }
    return route.fallback();
  });
  await student.route('**/api/v1/**', route => {
    if (route.request().url().includes(`/presentations/${session}/media/`)) return route.fulfill({path: require('node:path').join(__dirname, 'fixtures/sign.mp4'), contentType: 'video/mp4'});
    assert.equal(route.request().method(), 'GET', 'anonymous student only reads');
    assert.equal(route.request().headers().authorization, undefined);
    publicReads.push(route.request().url());
    return route.fulfill({json: {success: true, data: contents}});
  });
  const teacherPage = await teacher.newPage();
  teacherPage.on('pageerror', error => errors.push(error.message)); studentPage.on('pageerror', error => errors.push(error.message));
  try {
    // Install before the hook creates intervals so advancing the clock drives the real renewal timer.
    await teacherPage.clock.install();
    await teacherPage.goto(`${origin}/app/giao-vien/trinh-chieu?collection=${id}&mode=quiz&share=1`);
    await teacherPage.getByTestId('present-answer-mask').first().waitFor();
    await teacherPage.getByRole('button', {name: 'Mã cho học viên', exact: true}).click();
    await teacherPage.waitForFunction(() => document.querySelector('.present-share a')?.getAttribute('href')?.includes('&session='));
    const link = await teacherPage.locator('.present-share a').getAttribute('href');
    await teacherPage.getByRole('dialog').getByRole('button', {name: 'Đóng', exact: true}).click();
    await teacherPage.clock.pauseAt(Date.now() + 1000);
    await teacherPage.clock.runFor(200);
    const beforeHidden = writes.filter(value => value === 'position').length;
    await teacherPage.evaluate(() => {
      Object.defineProperty(document, 'hidden', {configurable: true, value: true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hiddenRenewal = teacherPage.waitForResponse(response => response.url().endsWith(`/api/v1/presentations/${session}`) && response.request().method() === 'PATCH');
    await teacherPage.clock.fastForward(180000);
    await teacherPage.clock.runFor(200);
    await hiddenRenewal;
    assert.ok(writes.filter(value => value === 'position').length > beforeHidden, 'teacher renews while hidden beyond two minutes');
    const beforeVisible = writes.filter(value => value === 'position').length;
    const visibleRenewal = teacherPage.waitForResponse(response => response.url().endsWith(`/api/v1/presentations/${session}`) && response.request().method() === 'PATCH');
    await teacherPage.evaluate(() => {Object.defineProperty(document, 'hidden', {configurable: true, value: false}); document.dispatchEvent(new Event('visibilitychange'));});
    await teacherPage.clock.runFor(200);
    await visibleRenewal;
    assert.ok(writes.filter(value => value === 'position').length > beforeVisible, 'teacher renews immediately on return');
    assert.equal(writes.filter(value => value === 'start').length, 1, 'hidden-tab return preserves the same student link');
    await teacherPage.evaluate(() => {delete document.hidden;});
    await teacherPage.clock.resume();
    console.log('PASS RTSCALE hidden teacher: three-minute pause, background renewal, immediate visible renewal, same session link');
    await studentPage.goto(new URL(link, origin).href);
    await studentPage.getByText('Đang theo thầy cô · Không ghi tiến độ.', {exact: true}).waitFor();
    assert.equal(await studentPage.evaluate(() => window.presentationFixture.credentials), 'omit');
    await studentPage.getByText(/Xem ký hiệu trên màn hình/).waitFor();
    if (audit) await audit(studentPage, 'RTSCALE/live-follow/390');
    await studentPage.screenshot({path: require('node:path').join(process.env.TEACHP0_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image', 'RTSCALE-live-follow.png'), fullPage: true});
    await teacherPage.getByRole('button', {name: 'Hiện đáp án', exact: true}).click();
    await studentPage.getByTestId('present-term').filter({hasText: 'Mẹ'}).waitFor();
    await teacherPage.getByRole('button', {name: 'Ký hiệu tiếp', exact: true}).click();
    await studentPage.getByTestId('present-term').filter({hasText: 'Đoán ký hiệu'}).waitFor();
    assert.equal(new URL(studentPage.url()).searchParams.has('sign'), false, 'live links do not reveal source position');
    await teacherPage.getByRole('button', {name: 'Hiện đáp án', exact: true}).click();
    await studentPage.getByTestId('present-term').filter({hasText: 'Cha'}).waitFor();
    assert.equal(await studentPage.getByRole('checkbox', {name: 'Tự theo thầy cô', exact: true}).count(), 0);
    await teacherPage.getByRole('button', {name: 'Ký hiệu trước', exact: true}).click();
    await teacherPage.waitForFunction(() => document.querySelector('.present-navigation [role=status]')?.textContent === '1/2');
    await studentPage.getByTestId('present-term').filter({hasText: 'Đoán ký hiệu'}).waitFor();
    // Failed SSE makes one attempt, keeps local controls unavailable, and never starts browser polling.
    await studentPage.evaluate(() => sessionStorage.setItem('fixture:fail-live', 'yes'));
    await studentPage.reload();
    await studentPage.getByText(/Chưa kết nối cùng xem/).waitFor();
    const before = await studentPage.evaluate(() => window.presentationFixture.opened), reads = publicReads.length;
    await studentPage.clock.install(); await studentPage.clock.fastForward(600000);
    assert.equal(await studentPage.evaluate(() => window.presentationFixture.opened), before);
    assert.equal(publicReads.length, reads, 'failed SSE does not poll content');
    assert.equal(await studentPage.getByRole('button', {name: 'Ký hiệu tiếp', exact: true}).count(), 0);
    assert.equal(await studentPage.getByRole('button', {name: /Hiện đáp án|Xem đáp án/}).count(), 0);
    await studentPage.evaluate(() => sessionStorage.removeItem('fixture:fail-live')); await studentPage.reload();
    await studentPage.getByText('Đang theo thầy cô · Không ghi tiến độ.', {exact: true}).waitFor();
    await teacherPage.getByRole('link', {name: 'Kết thúc', exact: true}).click();
    await studentPage.getByText('Buổi cùng xem đã kết thúc. Đóng trang này hoặc quay lại bộ sưu tập.', {exact: true}).first().waitFor();
    assert.ok(writes.includes('start') && writes.includes('position') && writes.includes('end'));
    assert.deepEqual(errors, []);
    assert.equal(publicReads.length, 0, 'session students never load public collection pages');
    console.log('PASS RTSCALE: teacher moves/reveals, opaque student questions, no local reveal or opt out, SSE failure stays locked without polling, end');
  } finally {await student.close(); await teacher.close();}
}

module.exports = {liveFollow};
