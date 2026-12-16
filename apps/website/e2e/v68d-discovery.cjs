// Fixture APIs only. This runner never starts the backend or connects to a database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {fixtures} = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
  for (const dir of fs.readdirSync(cache)) {
    const candidate = path.join(cache,dir,'node_modules',name);
    if(fs.existsSync(candidate))return candidate;
  }
  return name;
}
const {chromium}=require(installed('playwright'));
const axe=fs.readFileSync(installed('axe-core/axe.min.js'),'utf8');
const origin=process.env.V68D_ORIGIN || 'http://127.0.0.1:3496';
assert.equal(new URL(origin).hostname,'127.0.0.1');
const output='E:/WorkSpace/SignVoice/Image',topic='c'.repeat(24);
const rows=Array.from({length:12},(_,i)=>({_id:(i+1).toString(16).padStart(24,'0'),name:`Bộ giao tiếp ${i+1}`,description:'Ký hiệu dùng trong sinh hoạt hằng ngày.',wordCount:8,shareCode:(i+1).toString(16).padStart(32,'0'),saveCount:12-i,importCount:12-i}));
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const results=[];
  try {
    for(const width of [1440,390])for(const theme of ['light','dark']){
      const context=await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce'});
      await fixtures(context);
      await context.addInitScript(value=>localStorage.setItem('signvoice.theme',value),theme);
      let fail=false;
      const calls=[];
      await context.route('**/api/v1/shared-collections?*',async route=>{
        const q=new URL(route.request().url()).searchParams;calls.push(Object.fromEntries(q));
        if(fail)return route.fulfill({status:503,json:{success:false,message:'Fixture unavailable'}});
        const empty=q.get('search')==='Không có';
        return route.fulfill({json:{success:true,data:{items:empty?[]:q.has('cursor')?rows.slice(10):rows.slice(0,10),topics:[{_id:topic,name:'Gia đình'}],nextCursor:empty || q.has('cursor')?null:'fixture.signed',pagination:{page:1,pages:2,total:empty?0:12}}}});
      });
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(`${origin}/app/tu-dien/bo-suu-tap/kham-pha?sort=popular&topic=${topic}`);
      const root=page.getByTestId('collection-discover');
      await root.getByTestId('collection-discover-grid').waitFor();
      assert.equal(await root.getByRole('button',{name:'Phổ biến',exact:true}).getAttribute('aria-pressed'),'true');
      assert.equal(await root.getByRole('button',{name:'Mới nhất',exact:true}).getAttribute('aria-pressed'),'false');
      assert.equal(await root.getByRole('button',{name:'Gia đình',exact:true}).getAttribute('aria-pressed'),'true');
      assert.equal(await root.getByRole('searchbox').getAttribute('maxlength'),'80');
      await page.screenshot({path:path.join(output,`V68D-discover-${width}-${theme}.png`)});
      await root.getByRole('button',{name:'Tải thêm',exact:true}).click();
      await root.getByText('Đã tải 12 bộ',{exact:true}).waitFor();
      assert.equal(await root.locator('article').count(),12);
      assert.equal(calls.at(-1).cursor,'fixture.signed');
      await root.getByRole('button',{name:'Mới nhất',exact:true}).click();
      await root.getByText('Đã tải 10 bộ',{exact:true}).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('sort'),'newest');
      assert.equal(calls.at(-1).cursor,undefined);
      await Promise.all([
        page.waitForResponse(response=>response.url().includes('/shared-collections?')&&!new URL(response.url()).searchParams.has('topic')),
        root.getByRole('button',{name:'Tất cả chủ đề',exact:true}).click(),
      ]);
      await root.getByRole('searchbox').fill('Không có');
      await root.getByRole('searchbox').press('Enter');
      await root.getByTestId('collection-discover-empty').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('search'),'Không có');
      await page.screenshot({path:path.join(output,`V68D-empty-${width}-${theme}.png`)});
      fail=true;
      await page.getByRole('button',{name:'Làm mới bộ công khai',exact:true}).last().click();
      await root.getByRole('alert').waitFor();
      await page.screenshot({path:path.join(output,`V68D-error-${width}-${theme}.png`)});
      fail=false;
      await root.getByRole('button',{name:'Thử lại',exact:true}).click();
      await root.getByTestId('collection-discover-empty').waitFor();
      await page.evaluate(axe);
      const violations=await root.evaluate(async element=>(await axe.run(element,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
      results.push({width,theme,violations,overflow,errors});
      assert.deepEqual(errors,[]);assert.deepEqual(violations,[]);assert.equal(overflow,false);
      await context.close();
    }
  } finally {await browser.close();fs.writeFileSync(path.join(output,'V68D-web-results.json'),JSON.stringify(results,null,2));}
  console.log('V68D discovery fixture matrix passed: four viewports/themes.');
})().catch(error=>{console.error(error);process.exitCode=1;});
