// Real Chromium fake device + real ingress policy; API/landmarks are isolated fixtures.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const cachedPlaywright = 'C:/Users/Phuoc Tue/AppData/Local/npm-cache/_npx/31e32ef8478fbf80/node_modules/playwright';
const { chromium } = require(process.env.W3_PLAYWRIGHT || (fs.existsSync(cachedPlaywright) ? cachedPlaywright : 'playwright'));
const scratch = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'V126-camera-'));
process.env.NODE_ENV = 'test';
process.env.SIGNVOICE_ENV_FILE = path.join(scratch,'empty.env');
fs.writeFileSync(process.env.SIGNVOICE_ENV_FILE,'');
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/signvoice_v126_fixture';
process.env.JWT_ACCESS_SECRET = 'V126-fixture-access-secret-at-least-32';
process.env.JWT_REFRESH_SECRET = 'V126-fixture-refresh-secret-at-least-32';
const backend = createRequire(path.resolve(__dirname, '../../../backend/package.json'));
backend('tsx/cjs');
const express = backend('express');
const { createNextPublicProxy } = backend('./src/next-public-proxy.ts');
const topicId = '1123456789abcdef01234567';
const hash = '1'.padStart(64, '0');
const study = `/app/tu-dien/dang-hoc?topic=${topicId}`;
const camera = '/app/giao-tiep/ky-hieu-thanh-giong-noi';
const tpl = fs.readFileSync(path.join(__dirname, '../lib/sign-practice/__fixtures__/d1-packed.json'), 'utf8');
const summary = {total:1, learning:1, remembered:0, review:0};
const topic = {_id:topicId, name:'V126 camera', learnerCount:1};

async function setup(context) {
  await context.addInitScript(() => {
    localStorage.setItem('flutter.user_id', JSON.stringify('2123456789abcdef01234567'));
    localStorage.setItem('flutter.user_role', JSON.stringify('USER'));
    localStorage.setItem('signvoice.member', JSON.stringify('2123456789abcdef01234567'));
    localStorage.setItem('signvoice.camera-guide-seen', '1');
    localStorage.setItem('signvoice-camera-skeleton', 'off');
    window.v126 = {tracks:[], calls:0, failure:null, remaining:0, constraints:[]};
    const native = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = descriptor => descriptor.name === 'camera' && sessionStorage.getItem('v126-stale')
      ? Promise.resolve(Object.assign(new EventTarget(), {state:'denied'})) : query(descriptor);
    navigator.mediaDevices.getUserMedia = async constraints => {
      window.v126.calls++;
      window.v126.constraints.push(constraints);
      if (window.v126.failure && window.v126.remaining-- > 0) throw new DOMException('V126 fixture', window.v126.failure);
      const stream = await native(constraints);
      window.v126.tracks.push(...stream.getTracks());
      for (const track of stream.getTracks()) {
        sessionStorage.setItem('v126-live', String(Number(sessionStorage.getItem('v126-live') || 0) + 1));
        const stop = track.stop.bind(track);
        track.stop = () => {
          if (track.readyState !== 'ended') sessionStorage.setItem('v126-live', String(Number(sessionStorage.getItem('v126-live')) - 1));
          stop();
        };
      }
      return stream;
    };
    // Scoring is out of scope: only model readiness is stubbed, never camera access.
    window.Worker = class {
      postMessage(message) {
        const reply = message.type === 'init' ? {type:'ready', ready:{delegate:'CPU'}} :
          {type:'result', frame:{timestampMs:performance.now(), hands:[null,null], pose:[]}};
        setTimeout(() => this.onmessage?.({data:{id:message.id, ...reply}}), 0);
      }
      terminate() {}
    };
  });
  await context.route('**/sign-media/tpl/*.json', route => route.fulfill({contentType:'application/json', body:tpl}));
  for (const ext of ['mp4','jpg']) await context.route(`**/sign-media/*.${ext}`, route => route.fulfill({
    contentType:ext === 'mp4' ? 'video/mp4':'image/jpeg', body:fs.readFileSync(path.join(__dirname, `fixtures/sign.${ext}`))}));
  await context.route('**/api/v1/**', route => {
    const endpoint = new URL(route.request().url()).pathname;
    let data = {};
    if (endpoint.endsWith('/auth/refresh')) data = {accessToken:'fixture-only'};
    if (endpoint.endsWith('/auth/me')) data = {id:'2123456789abcdef01234567',displayName:'V126',role:'USER',isGuest:false};
    if (endpoint.endsWith('/notifications')) data = {items:[],unread:0};
    if (endpoint.endsWith('/learning/progress')) data = {items:[{topic,summary}],summary,pagination:{page:1,pages:1,total:1}};
    if (endpoint.endsWith('/learning/topics')) data = {items:[],pagination:{page:1,pages:1,total:0}};
    if (endpoint.endsWith(`/topics/${topicId}`)) data = {topic,enrolled:true,summary,pagination:{page:1,pages:1,total:1},resumePage:1,items:[{
      _id:'000000000000000000000001',word:'Xin chào',definition:'Lời chào',stage:'LEARNING',cameraStatus:'NONE',unlocked:true,
      videoUrl:`/sign-media/${hash}.mp4`,thumbnailUrl:`/sign-media/${hash}-1.jpg`,imageUrls:[],
      signTemplate:{status:'READY',url:`/sign-media/tpl/${hash}.json`,version:'1'},
    }]};
    if (endpoint.endsWith('/camera-policy')) data = {enabled:true,thresholds:{score:.5,quality:.8},scorerVersion:'landmark-dtw-v1',requiredForProgress:true,
      allowedTemplateStatuses:['READY'],bypassReasons:['NO_CAMERA','PERMISSION_DENIED','ACCESSIBILITY','NO_TEMPLATE','DEVICE_UNSUPPORTED']};
    return route.fulfill({json:{success:true,data}});
  });
}

async function lesson(page, origin) {
  await page.goto(origin + '/app/tu-dien', {waitUntil:'domcontentloaded'});
  await page.evaluate(() => { window.v126Document = 'original'; });
  await page.getByRole('link', {name:'Đang học',exact:true}).click({timeout:15000}).catch(async error => {
    console.log('BODY', await page.locator('body').innerText()); throw error;
  });
  await page.locator(`a[href="${study}"]`).first().click();
  await page.getByTestId('study-next-lesson-btn').click();
  await page.getByTestId('camera-practice-panel').waitFor();
  assert.equal(await page.evaluate(() => window.v126Document), 'original', 'real client navigation retains the document');
}

(async () => {
  const app = express();
  app.use(createNextPublicProxy(new URL(process.env.V126_NEXT || 'http://127.0.0.1:3326'), [], true));
  const server = createServer(app).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({headless:true,executablePath:process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args:['--use-fake-device-for-media-stream']});
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1000},permissions:process.env.V126_BASELINE ? [] : ['camera']});
    await setup(context);
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    page.setDefaultNavigationTimeout(30000);
    page.on('pageerror',error=>console.log('PAGEERROR',error.message));
    page.on('console',msg=>{if(msg.type()==='error') console.log('CONSOLE',msg.text().slice(0,500));});
    await lesson(page,origin);
    const evidence = await page.evaluate(async () => ({secure:isSecureContext,policy:document.featurePolicy.allowsFeature('camera'),
      permission:(await navigator.permissions.query({name:'camera'})).state, calls:window.v126.calls}));
    console.log('V126 initial document evidence', JSON.stringify(evidence));
    if (process.env.V126_BASELINE) {
      assert.equal(evidence.policy,false);
      assert.equal(evidence.permission,'denied');
      assert.equal(evidence.calls,0);
      await page.getByTestId('camera-permission-guide').waitFor();
      await page.screenshot({path:'E:/WorkSpace/SignVoice/Image/V126-before-policy.png'});
      await page.reload();
      console.log('V126 direct document', await page.evaluate(async () => ({policy:document.featurePolicy.allowsFeature('camera'), permission:(await navigator.permissions.query({name:'camera'})).state})));
      await context.grantPermissions(['camera']);
      assert.equal(await page.evaluate(async () => {
        const stream = await navigator.mediaDevices.getUserMedia({video:true});
        stream.getTracks().forEach(track => track.stop()); return true;
      }),true);
      return;
    }
    assert.equal(evidence.policy,true);
    await page.getByTestId('camera-open-btn').click();
    await page.getByTestId('camera-preview-controls').waitFor().catch(async error => {
      console.log('PANEL',await page.getByTestId('camera-practice-panel').innerText());
      console.log('DEVICE',await page.evaluate(()=>({calls:window.v126.calls,constraints:window.v126.constraints,tracks:window.v126.tracks.map(track=>track.readyState)})));
      throw error;
    });
    await page.getByTestId('app-nav').getByRole('link',{name:'Từ điển',exact:true}).click();
    await page.waitForFunction(() => window.v126.tracks.every(track => track.readyState === 'ended'));
    assert.equal(await page.evaluate(() => window.v126.tracks.every(track => track.readyState === 'ended')),true,'client navigation releases lesson tracks');
    // A stale denied query is advisory: actual getUserMedia must still succeed.
    await page.goto(origin+camera);
    await page.getByRole('button',{name:'Cho phép camera',exact:true}).click();
    await page.getByRole('button',{name:'Dừng camera',exact:true}).waitFor();
    // AppLink intentionally loads a document when leaving the dedicated camera route.
    await page.getByTestId('app-nav').getByRole('link',{name:'Từ điển',exact:true}).click();
    await page.waitForURL(origin+'/app/tu-dien');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('v126-live')), '0', 'communication pagehide releases all tracks');
    await page.getByRole('link',{name:'Đang học',exact:true}).click();
    await page.locator(`a[href="${study}"]`).first().click();
    await page.getByTestId('study-next-lesson-btn').click();
    await page.getByTestId('camera-open-btn').click();
    await page.getByTestId('camera-preview-controls').waitFor();
    await page.screenshot({path:'E:/WorkSpace/SignVoice/Image/V126-after-navigation.png'});
    // Exhaust the bounded busy retry, then the visible retry must open the device.
    await page.reload();
    await page.getByTestId('study-next-lesson-btn').click();
    await page.evaluate(() => { window.v126.failure='NotReadableError'; window.v126.remaining=3; });
    await page.getByTestId('camera-open-btn').click();
    await page.getByTestId('camera-capture-error').filter({hasText:/đang được dùng bởi ứng dụng\/tab khác/}).waitFor();
    assert.equal(await page.evaluate(() => window.v126.calls),3);
    await page.screenshot({path:'E:/WorkSpace/SignVoice/Image/V126-busy-retry.png'});
    await page.getByTestId('camera-retry-open').click();
    await page.getByTestId('camera-preview-controls').waitFor();
    await page.evaluate(() => sessionStorage.setItem('v126-stale','1'));
    await page.reload();
    await page.getByTestId('study-next-lesson-btn').click();
    await page.getByTestId('camera-permission-guide').waitFor();
    await page.getByTestId('camera-retry-open').click();
    await page.getByTestId('camera-preview-controls').waitFor();
    await page.evaluate(() => sessionStorage.removeItem('v126-stale'));
    for (const [name,text] of [
      ['AbortError','Thiết bị đã gián đoạn'],
      ['SecurityError','chính sách bảo mật'],
      ['NotFoundError','Không tìm thấy camera.'],
      ['OverconstrainedError','không đáp ứng cấu hình'],
      ['NotAllowedError','Quyền camera đang bị chặn.'],
    ]) {
      await page.reload();
      await page.getByTestId('study-next-lesson-btn').click();
      await page.evaluate(name => {window.v126.failure=name;window.v126.remaining=10;},name);
      await page.getByTestId('camera-open-btn').click();
      await page.getByTestId('camera-capture-error').filter({hasText:text}).waitFor();
    }
    await page.reload();
    await page.getByTestId('study-next-lesson-btn').click();
    await page.evaluate(() => {window.v126.failure='OverconstrainedError';window.v126.remaining=1;});
    await page.getByTestId('camera-open-btn').click();
    await page.getByTestId('camera-preview-controls').waitFor().catch(async error => {
      console.log('RELAXED PANEL',await page.getByTestId('camera-practice-panel').innerText());
      console.log('RELAXED DEVICE',await page.evaluate(()=>({calls:window.v126.calls,constraints:window.v126.constraints,tracks:window.v126.tracks.map(track=>track.readyState)})));
      throw error;
    });
    assert.deepEqual(await page.evaluate(() => window.v126.constraints[1]),{audio:false,video:{facingMode:{ideal:'user'}}});
    const insecure = await browser.newContext();
    await insecure.route('http://camera-v126.invalid/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>V126 insecure context</title>'}));
    const insecurePage=await insecure.newPage();
    await insecurePage.goto('http://camera-v126.invalid/');
    assert.deepEqual(await insecurePage.evaluate(()=>({secure:isSecureContext,media:!!navigator.mediaDevices})),{secure:false,media:false});
    await insecure.close();
    console.log('V126 PASS: client navigation, communication → lesson, busy message and retry');
    await context.close();
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(scratch,{recursive:true,force:true});
  }
})().catch(error => {console.error(error);process.exitCode=1;});
