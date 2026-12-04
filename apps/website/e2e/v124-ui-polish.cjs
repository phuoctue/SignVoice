// Fixture-only V124 visual and interaction regression matrix; no backend/database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {fixtures} = require('./web-performance.cjs');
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
const origin = process.env.V124_ORIGIN || 'http://127.0.0.1:3494';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const output = 'E:/WorkSpace/SignVoice/Image';
const userId = (9999).toString(16).padStart(24, '0');
const topicId = (2000).toString(16).padStart(24, '0');
const retention = {date:'2026-12-04',timeZone:'Asia/Ho_Chi_Minh', weekly:{unit:'words',target:35,done:12},streak:{days:3,studiedToday:true}};
const profile = {id:userId, _id:userId,displayName:'Minh Anh',email:'fixture@example.invalid',role:'ADMIN',isGuest:false,accountType:'LOCAL'};
const report = {entryId:'a'.repeat(24),word:'Bạn khỏe không? Một tên từ đủ dài để kiểm tra giao diện',count:12,avgScore:.42,lastSeen:'2026-12-04T09:30:00.000Z'};
(async () => {
  fs.mkdirSync(output,{recursive:true});
  const browser = await chromium.launch({executablePath: process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless:true});
  try {
    for (const width of [1440,1366,390]) for (const theme of ['light','dark']) {
      const context = await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce'});
      await fixtures(context);
      await context.addInitScript(mode => localStorage.setItem('signvoice.theme', mode),theme);
      const calls = []; let resolved = false, goalSaved = false, reminderSaved = false;
      await context.route('**/api/v1/**',async route => {
        const url = new URL(route.request().url()); const p = url.pathname;
        calls.push({path:p,method:route.request().method()}); let data;
        if (p.endsWith('/auth/me') || p.endsWith('/users/profile')) data = profile;
        else if (p.endsWith('/users/settings')) {data = {studyReminder:{enabled:true,hour:19,minute:0,weekdays:[1,3,5],timezone:'Asia/Ho_Chi_Minh'}}; if(route.request().method()==='PATCH')reminderSaved=true;}
        else if (p.endsWith('/learning/retention')) data = retention;
        else if (p.endsWith('/learning/weekly-goal')) {goalSaved=true;data={updated:true};}
        else if (p.endsWith('/learning/insights')) data = {retention,today:{newWords:3,reviewed:2},goals:{newWords:5,reviewWords:10},activity:[]};
        else if (p.endsWith('/admin/stats')) data = {usersTotal:10,contentTotal:100,contentPublished:90,contentPending:10,sessionsActive:2};
        else if (p.endsWith('/admin/collections')) data = {items:[],total:0};
        else if (p.endsWith('/resolve')) {assert.deepEqual(route.request().postDataJSON(),{through:report.lastSeen});resolved=true;data={resolved:12};}
        else if (p.endsWith('/scoring-reports/admin')) data = {items:resolved || url.searchParams.get('status')==='RESOLVED' ? [] : [report],total:resolved || url.searchParams.get('status')==='RESOLVED' ? 0 : 21};
        else return route.fallback();
        return route.fulfill({json:{success:true,data}});
      });
      const page = await context.newPage(); page.setDefaultTimeout(30000); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
      async function capture(name, selector) {
        await page.locator(selector).waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,`${name} overflow ${width}`);
        await page.evaluate(axe);
        const violations = await page.evaluate(async selector => (await window.axe.run(document.querySelector(selector),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations,selector);
        assert.deepEqual(violations.map(x=>({id:x.id,nodes:x.nodes.map(n=>n.target)})),[],`${name} axe`);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({path:path.join(output,`V124-web-${name}-${width}-${theme}.png`),fullPage:true});
      }
      await page.goto(origin+'/app');
      await page.locator('.retention-card').waitFor();
      assert.equal(await page.locator('.retention-card').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('[data-testid="home-review-card"]')) & Node.DOCUMENT_POSITION_FOLLOWING)),true);
      assert.doesNotMatch(await page.locator('.retention-card').innerText(),/Asia\//);
      assert.equal(await page.getByRole('link',{name:'Sửa mục tiêu tuần'}).getAttribute('href'),'/app/ho-so?muc=lich-hoc');
      await capture('home','[data-testid="app-home"]');
      await page.goto(origin+'/app/tu-dien/chu-de/'+topicId);
      const cta = page.locator('.learn-topic-cta').filter({hasText:'Học tiếp'}); await cta.waitFor();
      assert.equal((await cta.innerText()).trim(),'Học tiếp');
      assert.match(await cta.getAttribute('title'),/Bài/);
      assert.ok((await cta.boundingBox()).height>=44);
      await capture('topic','[data-testid="learn-topic"]');
      await page.goto(origin+'/app/ho-so?muc=lich-hoc');
      await page.getByRole('button',{name:'Lưu mục tiêu tuần'}).waitFor();
      const details = page.locator('.settings-details');
      assert.equal(await details.count(),2); assert.equal(await details.first().getAttribute('open'),null);
      await details.first().locator('summary').click();
      await page.getByText('Một ngày có học hoặc ôn', {exact:false}).waitFor({state:'visible'});
      await details.first().locator('summary').click();
      await details.nth(1).locator('summary').click();
      await page.getByText('Giờ yên tĩnh:',{exact:false}).waitFor({state:'visible'});
      await details.nth(1).locator('summary').click();
      await page.getByRole('button',{name:'Lưu mục tiêu tuần'}).click();
      await page.getByText('Đã lưu mục tiêu tuần.',{exact:true}).waitFor(); assert.equal(goalSaved,true);
      await page.getByRole('button',{name:'Lưu cài đặt',exact:true}).click();
      await page.waitForFunction(()=>document.body.innerText.includes('Đã lưu lịch học.')); assert.equal(reminderSaved,true);
      await capture('settings','.account-reminder');
      await page.goto(origin+'/app/quan-tri');
      const section = page.locator('.scoring-reports'); await section.getByText(report.word,{exact:true}).waitFor();
      assert.match(await section.innerText(),/Trang 1\/2 · 21 từ/);
      await capture('admin','.scoring-reports');
      await section.getByRole('button',{name:'Sau',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('.scoring-reports').innerText.includes('Trang 2/2'));
      await section.getByRole('button',{name:'Đã xử lý',exact:true}).click();
      await section.getByText('Chưa có báo cáo.',{exact:true}).waitFor();
      assert.equal(await section.getByRole('button',{name:'Đã xử lý',exact:true}).getAttribute('aria-pressed'),'true');
      await capture('admin-empty','.scoring-reports');
      await section.getByRole('button',{name:'Chưa xử lý',exact:true}).click();
      await section.getByRole('button',{name:'Đánh dấu đã thu lại mẫu cho '+report.word}).click();
      await section.getByText('Chưa có báo cáo.',{exact:true}).waitFor(); assert.equal(resolved,true);
      assert.deepEqual(errors,[]);
      await context.close(); console.log(`PASS V124 ${width} ${theme}: 5 screenshots, disclosure/save/status/pagination/resolve, axe`);
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
