// Local production UI, isolated API/session fixtures and real managed source videos; no live writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fixtures} = require('./web-performance.cjs');
const measuredFrames = require('./fixtures/caption-overlap-frames.json');
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.readdirSync(cache)) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname));
const images = process.env.R4B_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image';
const mediaRoot = process.env.R4B_MEDIA_DIR || 'E:/WorkSpace/SignVoice/SignVoice/.runtime/sign-library-media';
const id = '1'.repeat(24), code = 'a'.repeat(32), user = (9999).toString(16).padStart(24, '0');
const examples = [
  ['cha', '65da5d694c9bb09c957c11dfa3792bdbc9c08b65eff7f5e10f3b6c57659d5470', 'top', 'qipedc'],
  ['anh', 'cda2844e49b70f9a724189f069d43a2d8fd99b6fde74c2df170f85eb8c6c40f4', 'bottom', 'blue-anh'],
  ['chị gái', '0d106ef8e816e3b3ac8ef3eb9c721137727a6f203880d0028368564e436d7449', 'none', 'no-caption-chi-gai'],
  ['ngày thành lập quân đội nhân dân việt nam', '0fd730d69c10f62d5a872602175a8d7e2a4264443edda2de213f663504fdcfd9', 'top', 'qipedc-long-caption'],
  ['đồng hồ treo tường', '1a0b51cab4cd391f63433ae36fbddc7952c36d87a85193e6410742e4db636dab', 'bottom', 'blue-long-caption'],
  ['mẹ', '1f1be4d30fb1d1d2ac33106c2ebfca2939e25accb2d347bf85dbb9d76ede91e7', 'bottom', 'owner-me'],
  ['em', '1ed5bf82e340648d39e0b74449f070a97c0bd3eaa61a4d179b72d904a497e077', 'bottom', 'owner-em'],
  ['chị', 'e73e6a2df024541bc598c63c9cf91ba97d02ab375d0afe88a86eda236e4dc89a', 'top', 'owner-chi-qipedc'],
  ['khối hộp chữ nhật', '88c9c8c093adaeb92eac85ce418c515535bcd386010920cf8abc8ae596a3650d', 'bottom', 'unsafe-T0114'],
  ['ngày giỗ tổ hùng vương', '254f066e63e36c1781a340896dcd2fcf5b8cdda5d860d6fa791e8d158de8ca64', 'top', 'unsafe-qipedc'],
  ['con nai', '0551b795f9679df95e539ba47a0bb2f5d17323e25967fa1b14f8ac0a3a490084', 'top', 'con-nai'],
  ['đồng hồ báo thức', '5ba502a7ed2485e78ef90581c4526c758e0ec69bf4ff3d86d7999c29bcef5181', 'bottom', 'unsafe-bao-thuc'],
  ['tập thể', '0a717c6f4f10f39aec69c65b550914cd389a879eb005a03afc5875ab2bb206f8', 'top', 'tap-the'],
];
const words = examples.map(([word, hash, captionRegion], index) => ({_id: (index + 2).toString(16).padStart(24, '0'), word, definition: '', isPersonal: false, videoUrl: `/sign-media/${hash}.mp4`, captionRegion}));
words.push({...words[0], _id: 'a'.repeat(24), word: 'Video chưa rõ nguồn', captionRegion: 'unknown'});
const collection = {_id: id, name: 'Gia đình · Kiểm tra vùng che', wordCount: words.length, libraryWordCount: words.length, shareCode: code};
const lesson = {collection, items: words, pagination: {total: words.length, page: 1, pages: 1}, readOnly: false, attribution: '', shareCode: code};

async function audit(page, label) {
  await page.evaluate(axe);
  const issues = await page.evaluate(async () => (await window.axe.run(document, {runOnly: {type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']}})).violations.map(row => ({id: row.id, targets: row.nodes.map(node => node.target)})));
  assert.deepEqual(issues, [], `${label}: accessibility`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no horizontal overflow`);
}
async function decodeFrame(video) {
    video.pause();
    const target = Math.min(1, video.duration / 2);
    if (Math.abs(video.currentTime - target) > .01) {
      await new Promise(resolve => {video.addEventListener('seeked', resolve, {once: true}); video.currentTime = target;});
    }
    // Submit one decoded frame before pausing so screenshots never capture the native seek spinner.
    await video.play();
    await new Promise(resolve => video.requestVideoFrameCallback(resolve));
    video.pause();
}
async function settleVideo(page) {
  await page.waitForFunction(() => document.querySelector('.present-media video')?.readyState >= 2);
  await page.locator('.present-media video').evaluate(decodeFrame);
  await page.waitForFunction(() => {const video = document.querySelector('.present-media video'); return video && video.readyState >= 3 && !video.seeking && video.paused;});
}
async function assertIndexedGeometry(page, points) {
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="present-answer-mask"]').length >= 1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const result = await page.locator('.present-video-frame').evaluate((frame, points) => {
    const video = frame.querySelector('video'), bounds = video.getBoundingClientRect();
    const scale = Math.min(bounds.width / video.videoWidth, bounds.height / video.videoHeight);
    const width = video.videoWidth * scale, height = video.videoHeight * scale;
    const x = bounds.x + (bounds.width - width) / 2, y = bounds.y + (bounds.height - height) / 2;
    const covered = points.every(([px, py]) =>
      [...frame.querySelectorAll('[data-testid="present-answer-mask"]')].some(mask => {
        const box = mask.getBoundingClientRect(), style = getComputedStyle(mask);
        return box.left <= x + px * width && box.right >= x + px * width && box.top <= y + py * height && box.bottom >= y + py * height &&
          style.opacity === '1' && /^rgb\(/.test(style.backgroundColor) && style.mixBlendMode === 'normal';
      }));
    const masksInsideFrame = [...frame.querySelectorAll('[data-testid="present-answer-mask"]')].every(mask => {
      const box = mask.getBoundingClientRect();
      return box.left >= x - 1 && box.right <= x + width + 1 && box.top >= y - 1 && box.bottom <= y + height + 1;
    });
    return {covered, masksInsideFrame, pillarboxed: bounds.width > width + 20};
  }, points);
  assert.ok(result.covered, 'opaque overlays cover caption points in the decoded frame');
  assert.ok(result.masksInsideFrame, 'overlays follow media rather than the wider element');
  return result;
}
// Install before navigation: check the first submitted decoded frame, without settling.
async function watchCaptionPaints(page, points) {
  await page.addInitScript(points => {
    window.captionPaintFailures = [];
    window.captionPaintChecks = 0;
    window.captionDecodedChecks = 0;
    const check = () => {
      const video = document.querySelector('.present-media video');
      if (!video || getComputedStyle(video).visibility === 'hidden') return;
      const masks = [...document.querySelectorAll('[data-testid="present-answer-mask"]')];
      const b = video.getBoundingClientRect();
      const scale = Math.min(b.width / video.videoWidth, b.height / video.videoHeight);
      const x = b.x + (b.width - video.videoWidth * scale) / 2;
      const y = b.y + (b.height - video.videoHeight * scale) / 2;
      if (!scale || !Number.isFinite(scale)) return;
      window.captionPaintChecks++;
      for (const [px, py] of points) {
        const cx = x + px * video.videoWidth * scale, cy = y + py * video.videoHeight * scale;
        if (!masks.some(mask => {const r = mask.getBoundingClientRect(); return r.left <= cx && r.right >= cx && r.top <= cy && r.bottom >= cy;})) {
          window.captionPaintFailures.push({height: b.height, px, py});
        }
      }
    };
    window.checkCaptionPaint = check;
    const attached = new WeakSet();
    new MutationObserver(() => {
      const video = document.querySelector('.present-media video');
      if (!video || attached.has(video)) return;
      attached.add(video);
      // Stay attached across fullscreen entry/exit, including their first layout delivery.
      const observer = new ResizeObserver(check);
      observer.observe(video);
      const frame = () => {window.captionDecodedChecks++; check(); if (video.isConnected) video.requestVideoFrameCallback(frame);};
      video.requestVideoFrameCallback(frame);
    }).observe(document, {childList: true, subtree: true});
  }, points);
}
async function resizeBeforePaint(page) {
  const checks = await page.locator('.present-media video').evaluate(async video => {
    let count = 0;
    // Registered after the component observer, so deferred React state fails here.
    const observer = new ResizeObserver(() => {window.checkCaptionPaint(); count++;});
    observer.observe(video);
    for (const height of [400, 100, 300, 80, 360, 100]) {
      await new Promise(resolve => requestAnimationFrame(() => {video.style.setProperty('height', `${height}px`, 'important'); resolve();}));
    }
    await new Promise(resolve => requestAnimationFrame(resolve));
    observer.disconnect();
    return count;
  });
  assert.ok(checks >= 6, 'coverage checked in the resize delivery, before paint');
}
async function liveMeasuredRegression(browser) {
  const session = 'd'.repeat(32);
  for (const width of [1440, 360]) {
    const context = await browser.newContext({viewport: {width, height: 900}, reducedMotion: 'reduce'});
    await fixtures(context);
    await context.route('**/sign-media/**', route => route.fulfill({path: path.join(mediaRoot, new URL(route.request().url()).pathname.split('/').at(-1)), contentType: 'video/mp4'}));
    await context.addInitScript(({code, session}) => {
      const original = window.fetch;
      window.fetch = (url, init) => {
        if (String(url) !== `/api/v1/shared-collections/${code}/presentations/${session}/events`) return original(url, init);
        return Promise.resolve(new Response(new ReadableStream({start(controller) {
          let version = 0;
          window.selectCaptionFixture = hash => controller.enqueue(new TextEncoder().encode(`event: position\ndata: ${JSON.stringify({hidden: true, quiz: true, version: ++version, question: {id: hash, answers: [], video: `/sign-media/${hash}.mp4`}})}\n\n`));
          init?.signal?.addEventListener('abort', () => controller.close(), {once: true});
        }}), {headers: {'Content-Type': 'text/event-stream'}}));
      };
    }, {code, session});
    const page = await context.newPage();
    await page.goto(`${origin}/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&session=${session}`);
    await page.waitForFunction(() => typeof window.selectCaptionFixture === 'function');
    await page.addStyleTag({content: '.present-caption-mask {backdrop-filter:none !important; -webkit-backdrop-filter:none !important;}'});
    for (const frame of measuredFrames) {
      await page.evaluate(hash => window.selectCaptionFixture(hash), frame.hash);
      await settleVideo(page);
      const video = page.locator('.present-media video');
      const decodedTime = await video.evaluate(async (element, {target, fps}) => {
        element.pause();
        const decoded = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error(`Live frame ${target} was not presented`)), 10000);
          const check = (_, metadata) => {
            if (Math.abs(metadata.mediaTime - target) < .5 / fps) {element.pause(); clearTimeout(timeout); resolve(metadata.mediaTime);}
            else element.requestVideoFrameCallback(check);
          };
          element.requestVideoFrameCallback(check);
        });
        await new Promise(resolve => {element.addEventListener('seeked', resolve, {once: true}); element.currentTime = target;});
        await element.play();
        return decoded;
      }, {target: frame.frame / frame.fps, fps: frame.fps});
      assert.ok(Math.abs(decodedTime - frame.frame / frame.fps) < .5 / frame.fps, 'live regression submits the annotated source frame');
      const masks = page.getByTestId('present-answer-mask');
      assert.equal(await masks.count(), frame.text.length ? 1 : 0, `${frame.clip}: live hidden media uses hash-specific measurements`);
      if (frame.text.length) {
        const bounds = await masks.evaluate(mask => {
          const video = mask.parentElement.querySelector('video'), v = video.getBoundingClientRect(), r = mask.getBoundingClientRect();
          const scale = Math.min(v.width / video.videoWidth, v.height / video.videoHeight);
          const x = v.x + (v.width - video.videoWidth * scale) / 2, y = v.y + (v.height - video.videoHeight * scale) / 2;
          const style = getComputedStyle(mask);
          return {box: [(r.left-x)/scale, (r.top-y)/scale, (r.right-x)/scale, (r.bottom-y)/scale], background: style.backgroundColor, opacity: style.opacity, filter: style.backdropFilter};
        });
        assert.ok(bounds.box[0] <= frame.text[0] && bounds.box[1] <= frame.text[1] && bounds.box[2] >= frame.text[2] && bounds.box[3] >= frame.text[3]);
        assert.match(bounds.background, /^rgb\(/);
        assert.equal(bounds.opacity, '1');
        assert.equal(bounds.filter, 'none', 'live concealment survives unavailable filters');
        if (frame.allowedOverlap.length === 0) assert.ok(bounds.box[0] > frame.hand[2] || bounds.box[2] < frame.hand[0] || bounds.box[1] > frame.hand[3] || bounds.box[3] < frame.hand[1], 'live con nai frame 76 leaves both raised hands clear');
      }
      await page.screenshot({path: path.join(images, `FIX2-live-${width}-${frame.clip}-${frame.frame}.png`)});
    }
    await context.close();
    console.log(`PASS FIX2 live/${width}: A0556 unobstructed, measured text opaque without filters or metadata`);
  }
}
async function missingCaptionRegression(browser) {
  const session = 'c'.repeat(32);
  // 1. Indexed clips without metadata: verify pre-paint geometry, resize, pillarbox/letterbox, fullscreen and reveal.
  for (const [layout, fixtureIndex, points] of [
    ['top', 0, [[607 / 640, 36 / 360]]],
    ['bottom', 1, [[510 / 640, 302 / 360]]],
  ]) for (const width of [1440, 360]) {
    const hash = examples[fixtureIndex][1];
    const context = await browser.newContext({viewport: {width, height: 900}, reducedMotion: 'reduce'});
    await context.addInitScript(() => {
      const supports = CSS.supports.bind(CSS);
      CSS.supports = (...args) => args[0].includes('backdrop-filter') ? false : supports(...args);
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.present-caption-mask {backdrop-filter:none !important; -webkit-backdrop-filter:none !important;}';
        document.head.append(style);
      });
    });
    await fixtures(context);
    await context.route('**/sign-media/**', route => route.fulfill({path: path.join(mediaRoot, `${hash}.mp4`), contentType: 'video/mp4'}));
    const items = Array.from({length: 4}, (_, index) => ({...words[0], _id: String(index + 2).repeat(24), word: ['cha', 'anh', 'mẹ', 'em'][index], videoUrl: `/sign-media/${hash}.mp4`, captionRegion: undefined}));
    const data = {...lesson, items, pagination: {total: 4, page: 1, pages: 1}};
    await context.route('**/api/v1/**', route => {
      const p = new URL(route.request().url()).pathname;
      const ok = data => route.fulfill({json: {success: true, data}});
      if (p.endsWith('/auth/me')) return ok({id: user, displayName: 'Teacher', isGuest: false, role: 'USER', permissions: ['teacher:use']});
      if (p === `/api/v1/collection-teaching/${id}/lesson` || p === `/api/v1/shared-collections/${code}`) return ok(data);
      return route.fallback();
    });
    await context.addInitScript(({code, session, hash}) => {
      const original = window.fetch;
      window.fetch = (url, init) => {
        if (String(url) !== `/api/v1/shared-collections/${code}/presentations/${session}/events`) return original(url, init);
        return Promise.resolve(new Response(new ReadableStream({start(controller) {
          const emit = hidden => controller.enqueue(new TextEncoder().encode(`event: position\ndata: ${JSON.stringify({hidden, quiz: true, version: hidden ? 1 : 2, question: {id: hash, answers: [], video: `/sign-media/${hash}.mp4`, ...(!hidden ? {word: 'cha'} : {})}})}\n\n`));
          emit(true);
          window.revealCaptionFixture = () => emit(false);
          init?.signal?.addEventListener('abort', () => controller.close(), {once: true});
        }}), {headers: {'Content-Type': 'text/event-stream'}}));
      };
    }, {code, session, hash});
    const page = await context.newPage(), errors = [];
    await watchCaptionPaints(page, points);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = '.present-media video {height:100px !important; max-height:none !important; object-fit:contain !important;}';
        document.head.append(style);
      });
    });
    for (const route of [
      `/app/giao-vien/trinh-chieu?collection=${id}&share=0&mode=quiz`,
      `/app/giao-vien/trinh-chieu?collection=${id}&share=0&mode=quiz&choices=4`,
      `/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz`,
      `/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&session=${session}`,
    ]) {
      await page.goto(origin + route);
      await settleVideo(page);
      await resizeBeforePaint(page);
      assert.ok((await page.locator('video').first().evaluate(video => video.currentSrc)).includes(hash));
      assert.ok((await assertIndexedGeometry(page, points)).pillarboxed, `${width}: pillarboxed fixture`);
      assert.equal(await page.locator('.present-media video').getAttribute('poster'), null, 'hidden answers never display a poster');
      await audit(page, `PRESMASK/${width}`);
      await page.screenshot({path: path.join(images, `PRESMASK-${layout}-${width}-${route.includes('session=') ? 'live' : route.includes('follow=') ? 'follow' : route.includes('choices=') ? 'quiz' : 'guess'}-hidden.png`)});
      await page.locator('.presentation').evaluate(element => element.requestFullscreen());
      await page.waitForFunction(() => Boolean(document.fullscreenElement));
      await resizeBeforePaint(page);
      await assertIndexedGeometry(page, points);
      await page.evaluate(() => document.exitFullscreen());
      await resizeBeforePaint(page);
      await page.locator('.present-media video').evaluate(video => video.style.setProperty('height', '300px', 'important'));
      await assertIndexedGeometry(page, points);
      assert.deepEqual(await page.evaluate(() => window.captionPaintFailures), [], 'first decoded frame and each resize/fullscreen delivery retain coverage');
      assert.ok(await page.evaluate(() => window.captionPaintChecks > 0));
      assert.ok(await page.evaluate(() => window.captionDecodedChecks > 0), 'coverage checked on the first submitted decoded frame');
      if (route.includes('session=')) await page.evaluate(() => window.revealCaptionFixture());
      else await page.locator('button[data-answers-hidden=true]').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="present-answer-mask"]').length === 0);
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`PASS PRESMASK/${layout}/${width}: missing metadata, pillarbox/letterbox, teacher guess/quiz, manual/live follow, fullscreen, reveal`);
  }

  // 2. Unindexed (unknown) and uncertain clips: MUST be withheld in hidden mode (zero <video>, exact copy, warning badge), normal playback on reveal.
  for (const [expectedStatus, hash, sourceFile] of [
    ['unknown', 'b'.repeat(64), `${examples[0][1]}.mp4`],
    ['uncertain', '960b3923d507c84de1123cf5943c7269c15e21c26f5795f92b35dac661637da5', '960b3923d507c84de1123cf5943c7269c15e21c26f5795f92b35dac661637da5.mp4'],
  ]) for (const width of [1440, 360]) {
    const context = await browser.newContext({viewport: {width, height: 900}, reducedMotion: 'reduce'});
    await fixtures(context);
    await context.route('**/sign-media/**', route => route.fulfill({path: path.join(mediaRoot, sourceFile), contentType: 'video/mp4'}));
    const items = Array.from({length: 4}, (_, index) => ({...words[0], _id: String(index + 2).repeat(24), word: ['Unverified', '10', 'ức chế', 'cha'][index], videoUrl: `/sign-media/${hash}.mp4`, captionRegion: undefined}));
    const data = {...lesson, items, pagination: {total: 4, page: 1, pages: 1}};
    await context.route('**/api/v1/**', route => {
      const p = new URL(route.request().url()).pathname;
      const ok = data => route.fulfill({json: {success: true, data}});
      if (p.endsWith('/auth/me')) return ok({id: user, displayName: 'Teacher', isGuest: false, role: 'USER', permissions: ['teacher:use']});
      if (p === `/api/v1/collection-teaching/${id}/lesson` || p === `/api/v1/shared-collections/${code}`) return ok(data);
      return route.fallback();
    });
    await context.addInitScript(({code, session, hash}) => {
      const original = window.fetch;
      window.fetch = (url, init) => {
        if (String(url) !== `/api/v1/shared-collections/${code}/presentations/${session}/events`) return original(url, init);
        return Promise.resolve(new Response(new ReadableStream({start(controller) {
          const emit = hidden => controller.enqueue(new TextEncoder().encode(`event: position\ndata: ${JSON.stringify({hidden, quiz: true, version: hidden ? 1 : 2, question: {id: hash, answers: [], video: `/sign-media/${hash}.mp4`, ...(!hidden ? {word: 'Unverified'} : {})}})}\n\n`));
          emit(true);
          window.revealCaptionFixture = () => emit(false);
          init?.signal?.addEventListener('abort', () => controller.close(), {once: true});
        }}), {headers: {'Content-Type': 'text/event-stream'}}));
      };
    }, {code, session, hash});
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const route of [
      `/app/giao-vien/trinh-chieu?collection=${id}&share=0&mode=quiz`,
      `/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz`,
      `/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&session=${session}`,
    ]) {
      await page.goto(origin + route);
      const card = page.getByTestId('present-video-withheld');
      await card.waitFor();
      await page.waitForFunction(st => document.querySelector('[data-testid="present-video-withheld"]')?.getAttribute('data-caption-status') === st, expectedStatus);
      assert.equal(await page.locator('.present-media video').count(), 0, `${expectedStatus}: hidden video must be withheld completely`);
      assert.equal(await page.getByTestId('present-answer-mask').count(), 0, `${expectedStatus}: no heuristic fallback masks`);
      await page.getByText('Video chưa được kiểm vùng chữ - bấm Hiện đáp án để xem', {exact: true}).waitFor();
      assert.equal(await page.getByTestId('caption-unverified-warning').count(), 1, `${expectedStatus}: warning badge visible`);
      await audit(page, `WITHHOLD/${expectedStatus}/${width}`);
      await page.screenshot({path: path.join(images, `PRESMASK-FIX5-withhold-${expectedStatus}-${width}-${route.includes('session=') ? 'live' : route.includes('follow=') ? 'follow' : 'teacher'}.png`)});
      if (route.includes('session=')) await page.evaluate(() => window.revealCaptionFixture());
      else await page.locator('button[data-answers-hidden=true]').click();
      await settleVideo(page);
      assert.equal(await card.count(), 0, `${expectedStatus}: reveal restores normal video playback`);
      assert.equal(await page.getByTestId('present-answer-mask').count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
    await context.close();
    console.log(`PASS PRESMASK-FIX5 withhold/${expectedStatus}/${width}: hidden video withheld, exact copy & badge, reveal restores video`);
  }
}
async function run() {
  fs.mkdirSync(images, {recursive: true});
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    await liveMeasuredRegression(browser);
    await missingCaptionRegression(browser);
    if (process.argv.includes('--presmask-only')) return;
    for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({viewport: {width, height: 900}, colorScheme: theme, reducedMotion: 'reduce'});
      await context.addInitScript(() => {
        const supports = CSS.supports.bind(CSS);
        CSS.supports = (...args) => args[0].includes('backdrop-filter') ? false : supports(...args);
        document.addEventListener('DOMContentLoaded', () => {
          const style = document.createElement('style');
          style.textContent = '.present-caption-mask {backdrop-filter:none !important; -webkit-backdrop-filter:none !important;}';
          document.head.append(style);
        });
      });
      await fixtures(context);
      const writes = [], errors = [];
      await context.route('**/sign-media/**', route => {
        const filename = new URL(route.request().url()).pathname.split('/').at(-1);
        assert.match(filename, /^[a-f0-9]{64}(?:-[1-5])?\.(mp4|jpg)$/);
        return route.fulfill({path: path.join(mediaRoot, filename), contentType: filename.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg'});
      });
      await context.route('**/api/v1/**', route => {
        const request = route.request(), p = new URL(request.url()).pathname;
        const ok = data => route.fulfill({json: {success: true, data}});
        if (p.endsWith('/auth/me')) return ok({id: user, displayName: 'Giáo viên', isGuest: false, role: 'USER', permissions: ['teacher:use']});
        if (p === '/api/v1/teachers/me') return ok(null);
        if (p === '/api/v1/presentations' || p.startsWith('/api/v1/presentations/')) {writes.push(request.method() + ' ' + p); return ok({id: 'c'.repeat(32)});}
        if (p === '/api/v1/collection-teaching/granted') return ok({items: [], page: 1, pages: 1});
        if (p === `/api/v1/collection-teaching/${id}/lesson`) return ok(lesson);
        if (p === `/api/v1/shared-collections/${code}`) {
          const page = Number(new URL(request.url()).searchParams.get('page') || 1);
          return ok({...lesson, items: words.slice((page - 1) * 10, page * 10), pagination: {total: words.length, page, pages: Math.ceil(words.length / 10)}});
        }
        if (p === '/api/v1/sign-collections') return ok({items: [collection], pagination: {total: 1, page: 1, pages: 1}});
        return route.fallback();
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      const shot = async name => {await audit(page, name); await page.screenshot({path: path.join(images, `UI1213-TMASK-VI-${width}-${theme}-${name}.png`), fullPage: true});};
      // Owner image 13 matches anh T0010, so cover it in English as well as Vietnamese.
      for (const index of [1, 5, 6, 7]) {
        await page.goto(`${origin}/en/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&sign=${index + 1}`);
        await settleVideo(page);
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        assert.ok((await page.locator('.present-media video').evaluate(video => video.currentSrc)).includes(examples[index][1]), `EN decodes ${examples[index][0]} fixture`);
        assert.equal(await page.getByTestId('present-answer-mask').count(), 1);
        await audit(page, `EN/${examples[index][3]}`);
        await page.screenshot({path: path.join(images, `UI1213-TMASK-EN-${width}-${theme}-${examples[index][3]}.png`), fullPage: true});
        await page.getByRole('button', {name: 'View answer', exact: true}).press('Enter');
        assert.equal(await page.getByTestId('present-answer-mask').count(), 0, 'English keyboard reveal removes caption mask');
      }
      if (process.argv.includes('--english-only')) {
        assert.deepEqual(errors, []);
        await context.close();
        console.log(`PASS TMASK EN/${width}/${theme}: owner clips, keyboard reveal and accessibility`);
        continue;
      }
      // Before = original unmasked source; after = hidden-answer regional overlay, same video bounds.
      for (const [index, [, , source, name]] of examples.entries()) {
        const region = source;
        await page.goto(`${origin}/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&sign=${index + 1}`);
        await settleVideo(page);
        if (region !== 'none') await page.getByTestId('present-answer-mask').first().waitFor();
        else assert.equal(await page.getByTestId('present-answer-mask').count(), 0);
        const hiddenBox = await page.locator('.present-media video').boundingBox();
        await shot(`${name}-after`);
        if (region !== 'none' && name !== 'blue-long-caption' && !name.startsWith('unsafe-')) {
          const mask = page.getByTestId('present-answer-mask').first();
          assert.equal(await mask.getAttribute('data-caption-region'), region);
          assert.equal(await page.getByTestId('present-answer-mask').count(), 1, 'only measured lettering is covered');
          for (const block of await page.getByTestId('present-answer-mask').all()) {
            assert.deepEqual(await block.evaluate(element => {
              const style = getComputedStyle(element);
              return [style.backgroundColor, style.backdropFilter, style.borderRadius];
            }), [(await block.getAttribute('style')).includes('31, 111, 139') ? 'rgb(31, 111, 139)' : 'rgb(25, 73, 157)', 'none', '0px']);
          }
          const maskBox = await mask.boundingBox();
          assert.ok(maskBox.width * maskBox.height < hiddenBox.width * hiddenBox.height * .07, 'mask covers under 7% of the video box');
          assert.ok(maskBox.x > hiddenBox.x + hiddenBox.width * (region === 'top' ? .3 : .45), 'only the source caption region is covered');
          assert.ok(region === 'top' ? maskBox.y < hiddenBox.y + hiddenBox.height * .2 : maskBox.y > hiddenBox.y + hiddenBox.height * .7);
        }
        await page.getByRole('button', {name: 'Xem đáp án', exact: true}).click();
        const revealedBox = await page.locator('.present-media video').boundingBox();
        assert.deepEqual(revealedBox, hiddenBox, 'reveal cannot move or resize video');
        assert.equal(await page.getByTestId('present-answer-mask').count(), 0);
        await shot(`${name}-before`);
      }
      await page.goto(`${origin}/app/giao-vien/chuan-bi?collection=${id}`);
      await page.getByRole('heading', {name: collection.name, exact: true}).waitFor();
      await page.getByText('Video này có thể có chữ — xem trước khi đố.', {exact: true}).first().waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('.teacher-caption-frame video')].every(video => video.readyState >= 2));
      for (const preview of await page.locator('.teacher-caption-frame video').all()) await preview.evaluate(decodeFrame);
      await page.locator('.teacher-sign').first().getByTestId('present-answer-mask').first().waitFor();
      assert.equal(await page.getByTestId('present-answer-mask').count(), 7);
      await page.getByText(/Vùng che đáp án có thể che một phần tay/).first().waitFor();
      await shot('prepare-profiles');
      const cards = page.locator('.teacher-sign');
      assert.equal(await cards.nth(11).getByTestId('caption-overlap-warning').count(), 1, 'bao thuc warns about actual caption/arm overlap');
      assert.equal(await cards.nth(12).getByTestId('caption-overlap-warning').count(), 0, 'tap the does not warn for its separate raised fist');
      await cards.nth(0).getByRole('combobox').selectOption('none');
      await cards.nth(1).getByRole('combobox').selectOption('bottom');
      for (const [index, choices] of [[0, ['auto', 'top', 'none']], [1, ['auto', 'bottom', 'none']], [2, ['none']], [examples.length, ['none']]]) {
        assert.deepEqual(await cards.nth(index).getByRole('combobox').locator('option').evaluateAll(options => options.map(option => option.value)), choices);
      }
      const unsafeChoice = cards.nth(4).getByRole('combobox');
      assert.equal(await unsafeChoice.inputValue(), 'none');
      assert.deepEqual(await unsafeChoice.locator('option').evaluateAll(options => options.map(option => option.value)), ['none']);
      assert.ok(await unsafeChoice.locator('option[value="none"]').isEnabled());
      assert.match(await cards.nth(4).locator('.teacher-caption-hint').innerText(), /Vùng che đáp án có thể che một phần tay/);
      assert.equal(await cards.nth(4).getByTestId('present-answer-mask').count(), 0);
      await cards.nth(examples.length).getByRole('combobox').selectOption('none');
      assert.equal(await cards.nth(2).getByTestId('present-answer-mask').count(), 0);
      await shot('prepare-overrides');
      await page.getByRole('radio', {name: /Đố lớp/}).check();
      await page.getByRole('checkbox', {name: /Chia sẻ.*học viên/}).check();
      await page.getByRole('button', {name: 'Bắt đầu trình chiếu', exact: true}).click();
      await settleVideo(page);
      assert.equal(await page.getByTestId('present-answer-mask').count(), 1, 'preparation no-mask choice cannot reveal a hidden answer');
      await page.getByRole('button', {name: 'Ký hiệu tiếp', exact: true}).click();
      await settleVideo(page);
      await page.getByTestId('present-answer-mask').first().waitFor();
      assert.equal(await page.getByTestId('present-answer-mask').first().getAttribute('data-caption-region'), 'bottom');
      await page.getByRole('button', {name: 'Ký hiệu tiếp', exact: true}).click();
      await settleVideo(page);
      assert.equal(await page.getByTestId('present-answer-mask').count(), 0);
      await shot('teacher-override');
      await page.getByRole('button', {name: 'Mã cho học viên', exact: true}).click();
      const link = await page.locator('.present-share > a').getAttribute('href');
      const follow = new URL(link, origin);
      assert.ok(follow.searchParams.has('session'), 'live links use a session instead of carrying preparation choices');
      follow.searchParams.set('masks', `${words[1]._id}:b`);
      follow.searchParams.set('sign', '3');
      follow.searchParams.delete('session'); // Region capability works for manual followers as well as the existing SSE position stream.
      await page.goto(follow.href);
      await settleVideo(page);
      assert.equal(await page.getByTestId('present-answer-mask').count(), 0);
      await shot('student-override');
      await page.evaluate(() => {document.documentElement.style.fontSize = '200%';});
      await audit(page, 'student override 200% text');
      // Regress decoded clock and uncaptioned A0556 frames with forged choices in every shared render path.
      for (const [clipIndex, frames, choices, name] of [[4, [33, 36, 39, 68], ['t', 'b'], 'clock'], [8, [45], ['t', 'b'], 'T0114'], [9, [45, 82], ['t', 'b'], 'unsafe-qipedc'], [2, [49, 50], ['t', 'b'], 'chi-gai'], [10, [76], ['t', 'b'], 'con-nai'], [11, [31], ['t', 'b'], 'bao-thuc'], [12, [51], ['t', 'b'], 'tap-the']]) for (const choice of choices) {
        const masks = `${words[clipIndex]._id}:${choice}`;
        for (const route of [
          `/app/giao-vien/chuan-bi?collection=${id}&masks=${masks}`,
          `/app/giao-vien/trinh-chieu?collection=${id}&mode=quiz&sign=${clipIndex + 1}&masks=${masks}`,
          `/bo-suu-tap/chia-se/${code}?follow=1&mode=quiz&sign=${clipIndex + 1}&masks=${masks}`,
        ]) {
          if ([10, 12].includes(clipIndex) && route.includes('chuan-bi')) continue;
          await page.goto(`${origin}${route}`);
          const preview = route.includes('chuan-bi');
          if (route.includes('trinh-chieu')) {
            await settleVideo(page);
            for (let index = 0; index < clipIndex; index++) {
              const next = page.getByRole('button', {name: 'Ký hiệu tiếp', exact: true});
              await next.click();
              await settleVideo(page);
            }
          }
          const container = preview ? page.locator('.teacher-sign').nth(clipIndex) : page.locator('.present-media');
          const video = container.locator('video');
          await video.waitFor();
          await page.waitForFunction(element => element.readyState >= 2, await video.elementHandle());
          assert.ok((await video.getAttribute('src')).includes(examples[clipIndex][1]), `regression decodes ${name}`);
          for (const frame of frames) {
            const fps = [2, 10, 12].includes(clipIndex) ? 30000 / 1001 : 30;
            const decodedTime = await video.evaluate(async (element, {frame, fps}) => {
              element.pause();
              const decoded = new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error(`Frame ${frame} was not presented`)), 10000);
                const check = (_, metadata) => {
                  if (Math.abs(metadata.mediaTime - frame / fps) < .5 / fps) {element.pause(); clearTimeout(timeout); resolve(metadata.mediaTime);}
                  else element.requestVideoFrameCallback(check);
                };
                element.requestVideoFrameCallback(check);
              });
              await new Promise(resolve => {element.addEventListener('seeked', resolve, {once: true}); element.currentTime = frame / fps;});
              await element.play();
              return decoded;
            }, {frame, fps});
            assert.ok(Math.abs(decodedTime - frame / fps) < .5 / fps, `${name}: decoded frame ${frame}`);
            assert.equal(await container.getByTestId('present-answer-mask').count(), (preview && clipIndex !== 10) || clipIndex === 2 ? 0 : 1, `${route}: ${name} frame ${frame} uses only its caption band while hidden`);
            if (!preview && clipIndex !== 2) {
              const actual = await container.getByTestId('present-answer-mask').first().evaluate(mask => {
                const video = mask.parentElement.querySelector('video'), v = video.getBoundingClientRect(), r = mask.getBoundingClientRect();
                const scale = Math.min(v.width / 640, v.height / 360), x = v.x + (v.width - 640 * scale) / 2, y = v.y + (v.height - 360 * scale) / 2;
                const style = getComputedStyle(mask);
                return {bounds: [(r.x-x)/scale, (r.y-y)/scale, (r.right-x)/scale, (r.bottom-y)/scale], tolerance: 2/scale, background: style.backgroundColor, blur: style.backdropFilter};
              });
              const expectedText = clipIndex === 12 ? [560, 27, 623, 47] : clipIndex === 11 ? [317, 291, 609, 323] : clipIndex === 10 ? [561, 29, 621, 43] : clipIndex === 4 ? [311, 293, 614, 323] : clipIndex === 8 ? [345, 295, 603, 323] : [291, 26, 621, 47];
              assert.ok(actual.bounds[0] <= expectedText[0] + actual.tolerance && actual.bounds[1] <= expectedText[1] + actual.tolerance && actual.bounds[2] >= expectedText[2] - actual.tolerance && actual.bounds[3] >= expectedText[3] - actual.tolerance, `${name}: lettering box is completely covered`);
              if (clipIndex === 10) assert.ok(actual.bounds[0] > 379, 'con nai frame 76: both raised hands remain outside the overlay');
              if (clipIndex === 12) assert.ok(actual.bounds[0] > 412, 'tap the frame 51: raised fist stays outside the overlay');
              assert.match(actual.background, /^rgb\(/, 'opaque text coverage without backdrop-filter');
              assert.equal(actual.blur, 'none', 'no filter needed for concealment');
            }
          }
          if (preview && clipIndex !== 10) {
            assert.equal(await container.getByRole('combobox').inputValue(), 'none', 'stale choice cannot select an unsafe preview mask');
            assert.equal(await container.getByTestId('caption-overlap-warning').count(), clipIndex === 2 ? 0 : 1);
          }
          await shot(`${name}-locked-${preview ? 'prepare' : route.includes('follow=1') ? 'follow' : 'teacher'}-${choice}`);
        }
      }
      assert.deepEqual(errors, []);
      assert.ok(writes.every(value => /^(POST|PATCH|DELETE) \/api\/v1\/presentations/.test(value)), 'only isolated presentation session writes');
      await context.close();
      console.log(`PASS R4B VI/${width}/${theme}: real QIPEDC, blue anh, uncaptioned chị gái; no video shift; prepare choices; teacher/student parity; accessibility and 200% text`);
    }
  } catch (error) {
    console.error('Caption assertions failed:', error);
    throw error;
  } finally {
    console.log('Closing Chromium (15000 ms deadline)...');
    const timer = setTimeout(() => {
      console.error('Chromium teardown timed out after 15000 ms; exiting with failure.');
      process.exit(1);
    }, 15000);
    try {
      await browser.close();
      console.log('Chromium teardown complete.');
    } finally {clearTimeout(timer);}
  }
}
run().catch(error => {console.error(error); process.exitCode = 1;});
