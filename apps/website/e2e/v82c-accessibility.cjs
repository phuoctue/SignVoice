// Fixture-only accessibility regression. Run against an isolated loopback Next build.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixtures, routes } = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(require('node:os').homedir(), 'AppData/Local/npm-cache/_npx');
  for (const entry of fs.existsSync(cache) ? fs.readdirSync(cache) : []) {
    const candidate = path.join(cache, entry, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const axe = fs.readFileSync(process.env.W3_AXE || installed('axe-core/axe.min.js'), 'utf8');
const origin = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3483';
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(origin).hostname));
const output = process.env.V82C_OUTPUT || path.join(require('node:os').tmpdir(), 'v82c-browser');
const extra = [
  ['collections-discover', '/app/tu-dien/bo-suu-tap/kham-pha', '[data-testid="collection-discover-grid"]'],
  ['collections-share', `/app/tu-dien/bo-suu-tap/chia-se/${'a'.repeat(32)}`, '.collection-shared'],
  ['profile', '/app/ho-so', '.account-hub'],
  ['notifications', '/app/thong-bao', '.account-inbox'],
  ['onboarding', '/app/ho-so', 'dialog.first-run[open]'],
  ['auth-login', '/dang-nhap', 'input[type="password"]'],
  ['auth-register', '/dang-ky', 'input[type="password"]'],
  ['auth-forgot', '/quen-mat-khau', 'input[type="email"]'],
];
async function check(browser, name, url, ready, width, theme) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce' });
  await fixtures(context, 0, name);
  await context.addInitScript(({theme, auth}) => {
    localStorage.setItem('signvoice-theme', theme);
    if (auth) {
      localStorage.removeItem('flutter.user_id');
      localStorage.removeItem('flutter.user_role');
      localStorage.removeItem('signvoice.member');
    }
  }, {theme, auth: name.startsWith('auth-')});
  const respond = (route, data) => route.fulfill({json: {success: true, data}});
  await context.route('**/api/v1/users/profile', route => respond(route, {id:'00000000000000000000270f', displayName:'Người học', email:'fixture@example.invalid', role:'USER', accountType:'LOCAL'}));
  await context.route('**/api/v1/users/settings', route => respond(route, {notificationEnabled:true}));
  await context.route('**/api/v1/users/notifications', route => respond(route, {items:[], unread:0}));
  const collection = {_id:'b'.repeat(24), name:'Bộ giao tiếp', description:'Ký hiệu hằng ngày.', shareCode:'a'.repeat(32), wordCount:1, saveCount:3};
  await context.route('**/api/v1/shared-collections?*', route => respond(route, {items:[collection], topics:[], pagination:{page:1,pages:1,total:1}}));
  await context.route(`**/api/v1/shared-collections/${'a'.repeat(32)}*`, route => respond(route, {collection, items:[{_id:'c'.repeat(24),word:'Xin chào',definition:'Lời chào khi gặp mặt.'}],pagination:{page:1,pages:1,total:1}}));
  const page = await context.newPage();
  const result = {name, width, theme, violations:[], keyboard:[], targets:[], motion:[], overflow:false, textOverflow:false, zoomOverflow:false};
  try {
    await page.goto(origin + url);
    if (name === 'onboarding') await page.getByRole('button', {name:'Xem lại hướng dẫn bắt đầu'}).click();
    await page.locator(ready).first().waitFor({timeout:20000});
    await page.waitForTimeout(300);
    if (name === 'lesson') {
      const video = page.getByLabel('Video mẫu Xin chào', {exact:true});
      assert.ok(await video.getAttribute('aria-describedby'),'sample video is linked to its available text alternative');
      await assert.doesNotReject(() => video.evaluate(el=>{
        if (!el.getAttribute('aria-describedby').split(' ').every(id=>document.getElementById(id)?.textContent.trim())) throw new Error('missing video description');
      }));
    }
    await page.addScriptTag({content:axe});
    result.violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
    result.motion = await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running' && Number(a.effect.getTiming().duration)>100).map(a=>({duration:a.effect.getTiming().duration,target:a.effect.target?.className})));
    // Walk the actual tab sequence, including both directions around modal boundaries.
    await page.evaluate(() => { if (!document.querySelector('dialog[open]')) { document.body.tabIndex=-1; document.body.focus(); document.body.removeAttribute('tabindex'); } });
    const seen = new Set();
    let first;
    for (let i=0; i<200; i++) {
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const el=document.activeElement, box=el.getBoundingClientRect(), css=getComputedStyle(el);
        window.__v82FocusIds ||= new WeakMap();
        window.__v82FocusSequence ||= 0;
        if (!window.__v82FocusIds.has(el)) window.__v82FocusIds.set(el,++window.__v82FocusSequence);
        const left=Math.max(0,box.left), right=Math.min(innerWidth,box.right), top=Math.max(0,box.top), bottom=Math.min(innerHeight,box.bottom);
        const points=right>left && bottom>top ? [[(left+right)/2,(top+bottom)/2],[(left+right)/2,top+1],[(left+right)/2,bottom-1]] : [];
        return {key:window.__v82FocusIds.get(el),html:el.outerHTML.slice(0,180),tag:el.tagName,outline:css.outlineStyle,shadow:css.boxShadow,
          visible:box.width>0 && box.height>0, obscured:!points.some(([x,y])=>{const hit=document.elementFromPoint(x,y);return hit && (hit===el || el.contains(hit));}),
          inDialog:!document.querySelector('dialog[open]') || !!el.closest('dialog[open]')};
      });
      if (i===0) first=focus.key;
      else if (focus.key===first) break;
      // Native video controls share one document.activeElement; inspect that host once.
      if (seen.has(focus.key)) continue;
      seen.add(focus.key);
      if (focus.tag !== 'BODY' && (!focus.visible || focus.obscured || !focus.inDialog || (focus.outline==='none' && focus.shadow==='none'))) result.keyboard.push(focus);
    }
    result.keyboardTargets=seen.size;
    if (name !== 'onboarding' && !name.startsWith('auth-')) {
      await page.getByRole('button',{name:'Đến nội dung chính',exact:true}).focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#noi-dung').evaluate(el=>el===document.activeElement),true,'skip control focuses main');
    }
    result.targets = await page.locator('button,a,input:not([type="hidden"]),select,textarea,summary').evaluateAll(els=>els.flatMap(el=>{
      const label=el.matches('input[type="radio"],input[type="checkbox"]') ? el.labels?.[0] : null;
      const b=(label || el).getBoundingClientRect();
      return b.width>0 && b.height>0 && !el.disabled && (b.width<24 || b.height<24) ? [{html:el.outerHTML.slice(0,180),width:b.width,height:b.height}] : [];
    }));
    result.overflow = await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    await page.evaluate(()=>{document.documentElement.style.fontSize='200%';});
    result.textOverflow = await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth || [...document.querySelectorAll('dialog[open]')].some(el=>el.scrollWidth>el.clientWidth));
    await page.screenshot({path:path.join(output,`${name}-${width}-${theme}-200pct.png`),fullPage:true});
    await page.evaluate(()=>{document.documentElement.style.fontSize='';});
    if (width === 1440) {
      // A 200% browser zoom halves the CSS viewport, including layouts using fixed font sizes.
      await page.setViewportSize({width:720,height:450});
      result.zoomOverflow = await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
      await page.setViewportSize({width,height:900});
    }
    if (name === 'onboarding') {
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog[open]').count(),0,'Escape closes onboarding');
      assert.equal(await page.getByRole('button',{name:'Xem lại hướng dẫn bắt đầu'}).evaluate(el=>el===document.activeElement),true,'modal restores focus');
    }
    if (name === 'camera') {
      assert.equal(await page.getByTestId('camera-practice-live').getAttribute('aria-live'),'polite');
      assert.equal(await page.getByTestId('camera-practice-live').getAttribute('aria-atomic'),'true');
    }
    if (name === 'collections-share') {
      const trigger=page.getByTestId(width===1440 ? 'shared-report-open-desktop' : 'shared-report-open');
      await trigger.focus();
      await page.keyboard.press('Enter');
      await page.getByTestId('shared-report-category').selectOption('SPAM');
      await page.getByTestId('shared-report-submit').focus();
      await page.keyboard.press('Enter');
      const toast=page.locator('[data-sonner-toast]').filter({hasText:'Đã ghi nhận báo cáo'});
      await toast.waitFor();
      assert.equal(await toast.evaluate(el=>!!el.closest('[aria-live="polite"]')),true,'toast is announced');
      assert.equal(await trigger.evaluate(el=>el===document.activeElement),true,'report restores focus without moving to toast');
    }
  } catch (error) { result.error=error.message; }
  await context.close();
  return result;
}
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  const results=[];
  try {
    for (const width of [1440,390]) for (const theme of ['light','dark']) for (const [name,url,ready] of [...routes,...extra].filter(r=>!process.env.V82C_ROUTES || process.env.V82C_ROUTES.split(',').includes(r[0]))) {
      const result=await check(browser,name,url,ready,width,theme); results.push(result);
      fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));
      console.log(JSON.stringify(result));
    }
    assert.deepEqual(results.filter(r=>r.error || r.violations.length || r.keyboard.length || r.targets.length || r.motion.length || r.overflow || r.textOverflow || r.zoomOverflow),[],'accessibility matrix');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
