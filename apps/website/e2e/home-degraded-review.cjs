// Local intercepted fixtures only; no real API or database access.
const assert = require('node:assert/strict');
const {createMockContext, runAxe, assertNoHorizontalOverflow, shot, chromium, chromePath, site, SCENARIOS} = require('./home-review-card.cjs');

async function run() {
  const browser = await chromium.launch({executablePath: chromePath, headless: true});
  try {
    for (const scenario of ['queue-null', 'unknown', 'degraded', 'queue-degraded', 'sentence-only', 'mixed']) {
      const {context, page, state} = await createMockContext(browser, 'caught_up', {viewport: {width: 390, height: 844}});
      let recovered = false;
      const fixture = structuredClone(SCENARIOS.caught_up.progress);
      fixture.summary.sentenceReview = scenario === 'unknown' ? null : ['degraded', 'queue-degraded', 'queue-null'].includes(scenario) ? 0 : 3;
      fixture.degraded = scenario === 'unknown' || scenario === 'degraded';
      if (scenario === 'mixed') fixture.summary.review = 4;
      await context.route('**/api/v1/learning/progress**', route => route.fulfill({json: {success: true, data: recovered
        ? {...fixture, degraded: false, summary: {...fixture.summary, review: 0, sentenceReview: 0}} : fixture}}));
      await context.route('**/api/v1/learning/review/queue', route => recovered || ['queue-degraded', 'queue-null'].includes(scenario)
        ? route.fulfill({json: {success: true, data: {items: [], counts: {words: 0, sentences: recovered ? 0 : null,
          total: recovered ? 0 : null, reviewedToday: 0, remaining: 10}, dailyLimit: 10, timeZone: 'Asia/Ho_Chi_Minh',
          date: '2026-12-10', estimatedMinutes: 0, degraded: !recovered && scenario !== 'queue-null', message: recovered ? '' : 'Chưa tải đủ câu. Hãy thử lại.'}}})
        : route.fulfill({status: 503, json: {success: false, error: {code: 'SERVICE_UNAVAILABLE'}}}));
      await page.goto(`${site}/app`);
      const card = page.getByTestId('home-review-card');
      await card.waitFor();
      await page.getByTestId('home-review-queue-soft-error').waitFor();
      const text = await card.textContent();
      assert.doesNotMatch(text, /đã ôn xong|Đã hoàn tất hôm nay/i);
      assert.equal(await card.getAttribute('data-mode'), ['unknown', 'degraded', 'queue-degraded', 'queue-null'].includes(scenario) ? 'unknown' : 'due');
      if (scenario === 'sentence-only') {
        assert.match(text, /3.*câu đến hạn/s);
        assert.match(await card.getByTestId('home-review-cta').getAttribute('href'), /cau/);
      }
      await assertNoHorizontalOverflow(page, scenario);
      await runAxe(page, scenario);
      await shot(page, `N1-${scenario}-390`);
      // Text at 200% must retain the status and keyboard reachable retry.
      await page.addStyleTag({content: 'html {font-size: 200% !important}'});
      await assertNoHorizontalOverflow(page, `${scenario}-200`);
      await shot(page, `N1-${scenario}-390-text200`);
      if (['unknown', 'degraded', 'queue-degraded', 'queue-null'].includes(scenario)) {
        recovered = true;
        const retry = card.getByRole('button', {name: 'Thử lại lịch ôn', exact: true});
        await retry.focus();
        await Promise.all([page.waitForResponse(response => response.url().includes('/learning/progress') && response.status() === 200), page.keyboard.press('Enter')]);
        await page.waitForFunction(() => document.querySelector('[data-testid="home-review-card"]')?.getAttribute('data-mode') === 'caught_up');
        assert.equal(await card.getByTestId('home-review-queue-soft-error').count(), 0);
      }
      assert.deepEqual(state.pageErrors, []);
      await context.close();
      console.log(`PASS ${scenario}: queue failure, retry/status, 390px/text200, axe`);
    }
    {
      const {context, page} = await createMockContext(browser, 'caught_up');
      let release;
      const gate = new Promise(resolve => {release = resolve;});
      const fixture = structuredClone(SCENARIOS.caught_up.progress);
      fixture.summary.sentenceReview = 0;
      await context.route('**/api/v1/learning/progress**', route => route.fulfill({json: {success: true, data: fixture}}));
      await context.route('**/api/v1/learning/topics/*/cursor', async route => {
        await gate;
        await route.fulfill({json: {success: true, data: {entryId: null, version: 0, page: 1, ordinal: 0, pageSize: 20}}});
      });
      await page.goto(`${site}/app`);
      await page.getByTestId('home-review-card').waitFor();
      assert.equal(await page.getByTestId('home-review-skeleton').count(), 0);
      await shot(page, 'N1-core-before-cursor');
      release();
      await context.close();
      console.log('PASS core Home renders before optional cursor settles');
    }
  } finally {await browser.close();}
}
run().catch(error => {console.error(error); process.exitCode = 1;});
