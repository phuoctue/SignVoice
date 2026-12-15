// Fixture-only browser regressions; uses the existing performance fixture and installed browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {fixtures} = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(require('node:os').homedir(), 'AppData/Local/npm-cache/_npx');
  for (const dir of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, dir, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const root = path.resolve(__dirname, '../../..');
const runtime = process.env.V76_RUNTIME || root;
const output = process.env.V76_OUTPUT || path.join(process.env.TEMP, 'v76-browser');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3498';
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname));
const topic = 'c'.repeat(24), cursor = 'fixture.' + 'a'.repeat(43);
const retention = {date:'2026-12-03',timeZone:'Asia/Ho_Chi_Minh',weekly:{unit:'words',target:35,done:12},streak:{days:7,studiedToday:true,canExtendToday:true,milestone:7,recentDays:Array.from({length:7},(_,i)=>({date:new Date(Date.UTC(2026,10,27+i)).toISOString().slice(0,10),active:true,isToday:i===6}))}};
const results = [];
async function discovery(browser, width, theme) {
  const context = await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion:'reduce'});
  await fixtures(context);
  await context.addInitScript(theme=>localStorage.setItem('signvoice.theme',theme),theme);
  const calls = [];
  await context.route('**/api/v1/shared-collections?*', route => {
    const q = Object.fromEntries(new URL(route.request().url()).searchParams); calls.push(q);
    if(q.cursor?.startsWith('expired.')) return route.fulfill({status:400,json:{success:false,error:{code:'INVALID_DISCOVERY_CURSOR',message:'Expired'}}});
    const start = q.cursor ? 11 : 1;
    return route.fulfill({json:{success:true,data:{items:Array.from({length:q.cursor?2:10},(_,i)=>({_id:(i+start).toString(16).padStart(24,'0'),shareCode:(i+start).toString(16).padStart(32,'0'),name:`Collection ${i+start} ${q.sort} ${q.topic || "all"} ${q.search || ""}`,wordCount:4})),topics:[{_id:topic,name:'Gia đình'}],nextCursor:q.cursor?null:cursor,pagination:{page:1,pages:2,total:12}}}});
  });
  const page = await context.newPage();
  const url = `${origin}/app/tu-dien/bo-suu-tap/kham-pha?search=Gia%20dinh&sort=popular&topic=${topic}`;
  async function loaded() {await page.waitForFunction(()=>document.querySelector('[data-testid="collection-discover"]')?.getAttribute('aria-busy')==='false');}
  await page.goto(url); await loaded();
  const input = page.getByRole('searchbox');
  assert.equal(await input.inputValue(),'Gia dinh');
  await input.press('Enter'); await loaded();
  assert.equal(new URL(page.url()).searchParams.get('search'),'Gia dinh');
  await page.getByRole('button',{name:'Tải thêm',exact:true}).click();
  await page.getByText('Đã tải 12 bộ',{exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('cursor'),cursor);
  const shared = page.url();
  const sortBoxes = await page.locator('[data-testid="collection-discover-sort"] button').evaluateAll((els) => els.map((el) => ({
    label: el.textContent?.trim(),
    width: el.getBoundingClientRect().width,
    height: el.getBoundingClientRect().height,
  })));
  assert.equal(sortBoxes.length, 2);
  for (const box of sortBoxes) {
    assert.ok(box.height >= 48, `sort button "${box.label}" height ${box.height}px < 48px at ${width}px`);
    assert.ok(box.width >= 48, `sort button "${box.label}" width ${box.width}px < 48px at ${width}px`);
  }
  const callsAfterMore = calls.length;
  await page.getByRole('button',{name:'Phổ biến',exact:true}).click();
  await page.waitForTimeout(150);
  assert.equal(page.url(),shared);
  assert.equal(await page.locator('article').count(),12);
  assert.equal(calls.length,callsAfterMore);
  await page.reload(); await loaded();
  assert.equal(calls.at(-1).cursor,cursor);
  assert.equal(await input.inputValue(),'Gia dinh');
  const callsAfterReload = calls.length;
  const rowsAfterReload = await page.locator('article').count();
  await page.getByRole('button',{name:'Phổ biến',exact:true}).click();
  await page.waitForTimeout(150);
  assert.equal(page.url(),shared);
  assert.equal(await page.locator('article').count(),rowsAfterReload);
  assert.equal(calls.length,callsAfterReload);
  await page.getByRole('button',{name:'Mới nhất',exact:true}).click(); await loaded();
  assert.equal(calls.at(-1).cursor,undefined);
  assert.equal(await page.locator('article').count(),10);
  await input.fill('new query'); await input.press('Enter'); await loaded();
  await page.goBack(); await loaded(); assert.equal(await input.inputValue(),'Gia dinh');
  await page.goBack(); await loaded();
  assert.equal(page.url(),shared); assert.equal(calls.at(-1).cursor,cursor);
  assert.equal(await page.getByRole('button',{name:'Phổ biến',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('button',{name:'Gia đình',exact:true}).getAttribute('aria-pressed'),'true');
  await page.goForward(); await loaded(); assert.equal(calls.at(-1).sort,'newest');
  await page.goForward(); await loaded(); assert.equal(await input.inputValue(),'new query');
  await input.fill('typed query');
  await page.waitForResponse(response=>response.url().includes('/shared-collections?') && new URL(response.url()).searchParams.get('search')==='typed query');
  await loaded(); assert.equal(await input.inputValue(),'typed query');
  assert.equal(await input.evaluate(el=>el===document.activeElement),true);
  await input.fill('pending draft'); await page.goBack(); await loaded();
  await page.waitForTimeout(600);
  assert.equal(await input.inputValue(),'new query'); assert.equal(calls.at(-1).search,'new query');
  await page.goto(shared); await loaded(); assert.equal(calls.at(-1).cursor,cursor);
  await Promise.all([
    page.waitForResponse(response=>response.url().includes('/shared-collections?') && !new URL(response.url()).searchParams.has('cursor')),
    page.goto(`${url}&cursor=expired.${'a'.repeat(43)}`),
  ]); await loaded();
  assert.equal(calls.at(-1).cursor,undefined); assert.equal(new URL(page.url()).searchParams.has('cursor'),false);
  await page.goto(`${origin}/app/tu-dien/bo-suu-tap/kham-pha?sort=bad&topic=no&cursor=bad&search=${'x'.repeat(100)}`); await loaded();
  assert.equal(calls.at(-1).sort,'newest'); assert.equal(calls.at(-1).topic,undefined); assert.equal(calls.at(-1).cursor,undefined); assert.equal(calls.at(-1).search.length,80);
  // V80: freeze timers so both filter selections precede the pending search.
  await page.goto(`${origin}/app/tu-dien/bo-suu-tap/kham-pha?sort=popular`); await loaded();
  const errors=[]; page.on('pageerror', error=>errors.push(error.message));
  await page.clock.install(); await page.clock.pauseAt(new Date(Date.now()+100));
  await input.fill('pending');
  await page.getByRole('button',{name:'Mới nhất',exact:true}).click();
  await page.getByRole('button',{name:'Gia đình',exact:true}).click();
  await page.clock.runFor(500); await loaded();
  assert.equal(new URL(page.url()).searchParams.get('topic'),topic);
  assert.equal(new URL(page.url()).searchParams.get('sort'),'newest');
  assert.equal(new URL(page.url()).searchParams.get('search'),'pending');
  assert.equal(calls.at(-1).topic,topic); assert.equal(calls.at(-1).sort,'newest');
  assert.equal(await page.getByRole('button',{name:'Gia đình',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByRole('button',{name:'Mới nhất',exact:true}).getAttribute('aria-pressed'),'true');
  await page.getByText(`Collection 1 newest ${topic} pending`,{exact:true}).waitFor();
  const beforeRapid=calls.length;
  await input.fill('r'); await page.clock.runFor(100);
  await input.fill('ra'); await page.clock.runFor(100);
  await input.fill('rapid final'); await page.clock.runFor(500); await loaded();
  assert.equal(calls.length,beforeRapid+1); assert.equal(calls.at(-1).search,'rapid final');
  assert.equal(calls.at(-1).topic,topic); assert.equal(calls.at(-1).sort,'newest');
  const settled=page.url();
  await input.fill('cancel on back'); await page.goBack();
  await page.clock.runFor(500); await loaded();
  assert.equal(await input.inputValue(),'pending'); assert.equal(calls.at(-1).search,'pending');
  assert.equal(new URL(page.url()).searchParams.get('topic'),topic);
  await input.fill('cancel on forward'); await page.goForward();
  await page.clock.runFor(500); await loaded();
  assert.equal(page.url(),settled); assert.equal(await input.inputValue(),'rapid final');
  assert.equal(calls.at(-1).search,'rapid final'); assert.equal(calls.at(-1).topic,topic);
  assert.deepEqual(errors,[]);
  await page.clock.resume();
  results.push({name:'discovery',width,theme,passed:true}); await context.close();
}
async function permission(browser) {
  for(const width of [320,390]) for(const theme of ['light','dark']) for(const permission of ['denied','granted']) {
    const context = await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion:'reduce'});
    await fixtures(context);
    await context.addInitScript(({theme,permission})=>{
      localStorage.setItem('signvoice.theme',theme);
      class FakeNotification {static permission=permission; static async requestPermission(){return permission;} close(){}}
      Object.defineProperty(window,'Notification',{value:FakeNotification});
    },{theme,permission});
    await context.route('**/api/v1/users/settings',route=>route.fulfill({json:{success:true,data:{fontSize:24,studyReminder:{enabled:false,hour:19,minute:0,weekdays:[1],timezone:'Asia/Ho_Chi_Minh'}}}}));
    const page=await context.newPage(); await page.goto(origin+'/app/ho-so?muc=lich-hoc');
    const reminder=page.getByRole('region',{name:'Cài đặt nhắc học',exact:true});
    await reminder.locator('summary').click();
    const button=page.getByRole('button',{name:'Cho phép thông báo trình duyệt',exact:true});
    await button.click();
    if(permission==='granted') await page.getByRole('button',{name:'Tắt thông báo trình duyệt',exact:true}).click();
    await page.waitForTimeout(600);
    const geometry=await button.evaluate(el=>({width:innerWidth,scroll:document.documentElement.scrollWidth,height:el.getBoundingClientRect().height,right:el.getBoundingClientRect().right,scale:getComputedStyle(document.documentElement).getPropertyValue('--app-font-scale')}));
    results.push({name:'permission',width,theme,permission,...geometry});
    assert.equal(geometry.scale.trim(),'1.5'); assert.ok(geometry.height>=44); assert.ok(geometry.scroll<=width); assert.ok(geometry.right<=width);
    await context.close();
  }
}
async function performance(browser) {
  for(const width of [320,390,1366]) for(const theme of ['light','dark']) {
    const context=await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion:'reduce'});
    await fixtures(context);
    await context.addInitScript(theme=>{
      localStorage.setItem('signvoice.theme',theme);
      window.metrics={cls:0,lcp:0,shifts:[]};
      new PerformanceObserver(list=>{
        for(const e of list.getEntries()) if(!e.hadRecentInput) {
          window.metrics.cls+=e.value;
          window.metrics.shifts.push({value:e.value,sources:e.sources.map(({node,previousRect,currentRect})=>({
            element:node instanceof Element ? `${node.tagName}.${node.className}` : 'removed node',
            before:{y:previousRect.y,height:previousRect.height},after:{y:currentRect.y,height:currentRect.height},
          }))});
        }
      }).observe({type:'layout-shift',buffered:true});
      new PerformanceObserver(list=>{for(const e of list.getEntries())window.metrics.lcp=e.startTime;}).observe({type:'largest-contentful-paint',buffered:true});
    },theme);
    await context.route('**/api/v1/learning/insights?*',async route=>{
      await new Promise(resolve=>setTimeout(resolve,300));
      return route.fulfill({json:{success:true,data:{today:{newWords:3,reviewedWords:2},goals:{newWords:5,reviewWords:5},streak:{current:3},totals:{total:34,remembered:2,learning:32,review:0},daily:[],items:[],pagination:{page:1,pages:1,total:1},retention}}});
    });
    const page=await context.newPage(); await page.goto(origin+'/app'); await page.getByTestId('app-home').waitFor(); await page.waitForTimeout(2500);
    const cold=await page.evaluate(()=>({...window.metrics}));
    await page.reload(); await page.getByTestId('app-home').waitFor(); await page.getByRole('region',{name:'Mục tiêu tuần',exact:true}).waitFor(); await page.waitForTimeout(4500);
    const metric=await page.evaluate(()=>({...window.metrics,overflow:document.documentElement.scrollWidth>innerWidth,retentionHeight:document.querySelector('.home-review-mobile-slot .retention-card')?.getBoundingClientRect().height}));
    metric.cold=cold;
    results.push({name:'home',width,theme,...metric}); await page.screenshot({path:path.join(output,`home-${width}-${theme}.png`)});
    if(!process.argv.includes('--baseline')) {
      assert.ok(metric.cls<0.1,`Home ${width} ${theme} CLS ${metric.cls}`);
      assert.ok(cold.cls<0.1,`Cold Home ${width} ${theme} CLS ${cold.cls}`);
    }
    assert.equal(metric.overflow,false); await context.close();
  }
}
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(SYSTEMROOT|WINDIR|COMSPEC|PATH|PATHEXT|TEMP|TMP|USERPROFILE|HOME|LOCALAPPDATA|APPDATA)$/i.test(key)));
  const log=fs.openSync(path.join(output,'next.log'),'w');
  const server=process.env.W3_LOCAL_ORIGIN ? undefined : spawn(process.execPath,[path.join(runtime,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3498'],{cwd:path.join(runtime,'apps/website'),env:{...env,NODE_ENV:'production'},stdio:['ignore',log,log],windowsHide:true});
  let browser;
  try {
    let ready=false; for(let i=0;i<100;i++){try{if((await fetch(origin+'/health')).ok){ready=true;break;}}catch{} await new Promise(r=>setTimeout(r,200));} assert.ok(ready,'Next server ready');
    browser=await chromium.launch({headless:true,executablePath:process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
    if(!process.argv.includes('--perf-only')) {
      if(!process.argv.includes('--permission-only')) {
        for(const width of [1440,390]) for(const theme of ['light','dark']) await discovery(browser,width,theme);
      }
      if(!process.argv.includes('--discovery-only')) await permission(browser);
    }
    if(!process.argv.includes('--functional-only')) await performance(browser);
  } finally {await browser?.close();server?.kill();fs.closeSync(log);fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));}
})().catch(error=>{console.error(error);process.exitCode=1;});
