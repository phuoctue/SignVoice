// Focused recovery, keyboard, loading, and dictionary checks on a local fixture server.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { fixtures } = require('./web-performance.cjs');
const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
const pw = fs.readdirSync(cache).map(e => path.join(cache, e, 'node_modules/playwright')).find(p => fs.existsSync(p));
const { chromium } = require(pw);
const output = 'E:/WorkSpace/SignVoice/Image';
const site = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3486';
const mode = process.argv[2] || 'before';
(async () => {
 const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
 try {
  for (const width of [1440, 390]) for (const theme of ['light','dark']) {
   const context = await browser.newContext({ viewport:{ width, height:900 }, colorScheme:theme, reducedMotion:'reduce' });
   await fixtures(context);
   const page = await context.newPage();
   const shot = name => page.screenshot({ path:path.join(output, `V56-web-${mode}-${name}-${width}-${theme}.png`) });
   await page.goto(site + '/app/tu-dien');
   await page.getByTestId('hub-tree-child').first().waitFor();
   await page.getByRole('searchbox').fill('khong-co-chu-de-xyz');
   await page.waitForTimeout(500);
   await shot('explore-empty');
   await page.goto(site + '/app/thong-bao');
   await page.locator('.account-inbox').waitFor();
   const bell = page.getByTestId('app-notifications');
   await bell.focus();
   await page.keyboard.press('Enter');
   await page.getByTestId('app-notifications-panel').waitFor();
   await shot('notification-popover');
   await page.keyboard.press('Escape');
   assert.equal(await bell.evaluate(el => el === document.activeElement), true, 'Escape returns focus to bell');
   await page.route('**/api/v1/learning/insights?*', route => route.fulfill({ status:503, json:{success:false} }));
   await page.goto(site + '/app/tu-dien/tien-do');
   await page.getByRole('button', {name:'Thử lại',exact:true}).waitFor();
   await shot('progress-error');
   await page.getByRole('button', {name:'Thử lại',exact:true}).focus();
   let retry = 0;
   await page.route('**/api/v1/learning/insights?*', route => { retry++; return route.fulfill({json:{success:true,data:{today:{newWords:0,reviewedWords:0},goals:{newWords:5,reviewWords:5},streak:{current:0},totals:{total:0,remembered:0,learning:0,review:0},daily:[],items:[],pagination:{page:1,pages:1,total:0}}}}); });
   await page.keyboard.press('Enter');
   await page.getByTestId('learn-insights').waitFor();
   assert.ok(retry > 0, 'Keyboard retry performs a fresh request');
   await shot('progress-empty');
   await page.route('**/api/v1/learning/insights?*', async route => { await new Promise(r=>setTimeout(r,1800)); await route.fulfill({status:503,json:{success:false}}); });
   await page.reload();
   await page.getByTestId('app-main').waitFor();
   await shot('progress-loading');
   await page.waitForTimeout(2000);
   await page.route('**/api/v1/dictionary?*', route => route.fulfill({json:{success:true,data:[{_id:'000000000000000000000001',word:'Xin chào',definition:'Lời chào khi gặp mặt.',categoryId:{name:'Giao tiếp'},thumbnailUrl:'/sign-media/'+'a'.repeat(64)+'-3.jpg'}],pagination:{total:1,page:1,pages:1}}}));
   await page.route('**/api/v1/users/favorites?*',route=>route.fulfill({json:{success:true,data:[]}}));
   await page.goto(site + '/app/tu-dien/kham-pha');
   await page.locator('.lib-card-word').filter({hasText:'Xin chào'}).first().waitFor();
   await shot('dictionary');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if (mode === 'after') {
    const checkTarget = async locator => {
     const box = await locator.boundingBox();
     assert.ok(box && box.width >= 44 && box.height >= 44, 'Revealed control has a 44px target');
    };
    await page.goto(site + '/app/tu-dien/chu-de/0000000000000000000007d0');
    await page.locator('.learn-topic-search input').fill('Xin');
    await checkTarget(page.locator('.learn-topic-search-clear'));
    await page.goto(site + '/app/tu-dien/dang-hoc?topic=0000000000000000000007d0&word=000000000000000000000001');
    await page.locator('[aria-controls="study-steps-strip"]').click();
    await checkTarget(page.getByTestId('study-zoom-btn'));
   }
   console.log(`PASS ${width}/${theme}: empty, error, keyboard retry, loading, popover Escape, dictionary`);
   await context.close();
  }
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
