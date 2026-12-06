// Fixture browser check of the actual profile picker and shared avatar renderer; no API/DB.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const {once} = require('node:events');
const root = path.resolve(__dirname, '../../..');
const esbuild = require(path.join(root, 'backend/node_modules/esbuild'));
function installed(name) {
  for (const entry of fs.readdirSync(path.join(os.homedir(), 'AppData/Local/npm-cache/_npx'))) {
    const candidate = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx', entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const out = path.join(root, 'tmp-work/R1/browser');
const definitions = Array.from({length: 24}, (_, i) => ({_id: String(i), name: `Ảnh đại diện người bạn đồng hành ${i + 1}`, kind: 'AVATAR_PICTURE', avatarKey: `avatar-${String(i + 1).padStart(2, '0')}`, description: 'Hoàn thành mục tiêu học tập', criteria: {type: 'STREAK_DAYS', threshold: i + 3}}));
const data = {enabled: true, streakDays: 3, next: null, catalog: definitions, grants: [{_id: 'grant', definitionId: '0', name: definitions[0].name, kind: 'AVATAR_PICTURE', avatarKey: 'avatar-01', equipped: true, status: 'GRANTED'}]};
(async () => {
  fs.mkdirSync(out, {recursive: true});
  await esbuild.build({stdin: {contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {EarnedAvatarPicker} from './apps/website/app/(app)/app/ho-so/account-ui'; import {AvatarPicture,RewardAppearance} from './apps/website/components/reward-cosmetics'; createRoot(document.getElementById('root')).render(<main><div id="header"><RewardAppearance><span className="account-avatar">M</span></RewardAppearance></div><div id="preview"><AvatarPicture avatarKey="avatar-01" name="Ảnh đại diện xem trước" /></div><EarnedAvatarPicker/></main>);`, resolveDir: root, loader: 'tsx'}, bundle: true, platform: 'browser', format: 'iife', jsx: 'automatic', outfile: path.join(out, 'ui.js'), define: {'process.env.NODE_ENV': '"production"', 'process.env': '{}'}, plugins: [{name: 'fixture-account', setup(build) {
    build.onResolve({filter: /app-session-guard$/}, () => ({path: 'fixture-account', namespace: 'fixture'}));
    build.onLoad({filter: /.*/, namespace: 'fixture'}, () => ({contents: `import {createContext} from 'react'; export const AccountContext=createContext(null); const account={id:'fixture',isGuest:false,request:async(path,decode,options)=>{if(path.endsWith('/settings')){window.saved=options.body.avatarPicture;return decode({});}return decode(path.endsWith('/equipment')?{items:[{kind:'AVATAR_PICTURE',avatarKey:'avatar-01',name:'Ảnh header'}]}:${JSON.stringify(data)});}}; AccountContext._currentValue=account; AccountContext._currentValue2=account; export const useAppAccount=()=>account;`, resolveDir: root}));
  }}]});
  const server = http.createServer((req, res) => {
    if (req.url === '/ui.js' || req.url === '/ui.css') {res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'text/css'); res.end(fs.readFileSync(path.join(out, req.url.slice(1)))); return;}
    if (/^\/avatars\/avatar-\d{2}\.svg$/.test(req.url)) {res.setHeader('Content-Type', 'image/svg+xml');res.end(fs.readFileSync(path.join(root, 'apps/website/public', req.url)));return;}
    res.setHeader('Content-Type', 'text/html');res.end('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui.css"><style>*{box-sizing:border-box}body{margin:0;background:#111827;color:#f3f4f6;font:16px Arial}main{padding:16px;max-width:1000px;margin:auto}.account-avatar{display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:#245de9}button{font:inherit}button:focus-visible{outline:3px solid #93c5fd;outline-offset:2px}</style><div id="root"></div><script src="/ui.js"></script></html>');
  }); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true});
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({viewport: {width, height: 900}, colorScheme: 'dark'});
      const errors = []; page.on('pageerror', e => {errors.push(e.message); console.error('browser pageerror:',e.message);});
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      const buttons = page.locator('.reward-picture-grid button'); await buttons.first().waitFor();
      assert.equal(await buttons.count(), 24);
      await page.waitForFunction(() => [...document.querySelectorAll('.reward-picture-grid img')].every(img => img.complete && img.naturalWidth > 0));
      for (const button of await buttons.all()) {const box = await button.boundingBox(); assert.ok(box.width >= 96 && box.width <= 112 && Math.abs(box.width - box.height) < 1, `square card ${JSON.stringify(box)}`);}
      assert.equal(await buttons.first().getAttribute('aria-pressed'), 'true');
      assert.match(await buttons.nth(1).getAttribute('aria-label'), /Đạt chuỗi 4 ngày/);
      assert.equal(await buttons.nth(1).isDisabled(), true);
      await buttons.first().click(); assert.equal(await page.evaluate(() => window.saved), 'avatar-01');
      await page.screenshot({path: path.join(out, `picker-${width}.png`), fullPage: true});
      await page.route('**/avatars/*.svg', route => route.fulfill({status: 404, body: 'missing'}));
      await page.reload(); await page.locator('.reward-picture-grid').waitFor();
      await page.waitForFunction(() => document.querySelectorAll('.reward-avatar-fallback').length >= 24);
      assert.equal(await page.locator('.reward-picture-grid img').count(), 0);
      assert.equal(await page.locator('#header .reward-avatar-fallback').count(), 1);
      assert.equal(await page.locator('#preview .reward-avatar-fallback').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({path: path.join(out, `fallback-${width}.png`), fullPage: true});
      assert.deepEqual(errors, []); await page.close();
      console.log(`R1 actual picker, served images, missing-image fallback/header/preview ${width}px PASS`);
    }
  } finally {await browser.close(); await new Promise(resolve => server.close(resolve));}
})().catch(error => {console.error(error); process.exitCode = 1;});
