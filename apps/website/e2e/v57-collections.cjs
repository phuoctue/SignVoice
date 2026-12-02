// Fixture-only collection lifecycle regression and screenshots; never contacts a real API.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fixtures } = require('./web-performance.cjs');
function installed(name) {
  const cache = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx');
  for (const dir of fs.readdirSync(cache)) {
    const candidate = path.join(cache, dir, 'node_modules', name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const { chromium } = require(installed('playwright'));
const axe = fs.readFileSync(installed('axe-core/axe.min.js'), 'utf8');
const site = process.env.V57_ORIGIN || 'http://127.0.0.1:3486';
assert.equal(new URL(site).hostname, '127.0.0.1');
const output = 'E:/WorkSpace/SignVoice/Image';
const code = 'a'.repeat(32), id = 'b'.repeat(24), wordId = 'c'.repeat(24);
const collection = {_id:id,name:'Giao tiếp khi đi khám',description:'Các ký hiệu thường dùng ở phòng khám và bệnh viện.',wordCount:1,libraryWordCount:1,shareCode:'',moderationState:'CLEAR',discoverable:false};
const words = [{_id:wordId,word:'Bác sĩ',definition:'Người khám và điều trị bệnh.',usageExample:'Tôi cần gặp bác sĩ.'}];
const pagination = {page:1,pages:1,total:1};
(async () => {
  fs.mkdirSync(output,{recursive:true});
  const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const results=[];
  try {
    for (const width of [1440,390]) for (const theme of ['light','dark']) {
      const context = await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
      await fixtures(context);
      await context.addInitScript(scheme=>localStorage.setItem('signvoice.theme',scheme),theme);
      let sharing=false,gone=false,empty=false;
      await context.route('**/api/v1/**',async route=>{
        const url=new URL(route.request().url()),p=url.pathname;
        const reply=data=>route.fulfill({json:{success:true,data}});
        if(p===`/api/v1/sign-collections/${id}/share`){sharing=route.request().postDataJSON().enabled;return reply({shared:sharing,shareCode:sharing?code:'',discoverable:false,discoveryRequested:false});}
        if(p===`/api/v1/sign-collections/${id}`)return reply({collection:{...collection,shareCode:sharing?code:''},items:words,pagination,summary:{total:1,learning:1,review:0}});
        if(p==='/api/v1/shared-collections')return reply({items:empty?[]:[{...collection,shareCode:code}],pagination:{...pagination,total:empty?0:1}});
        if(p===`/api/v1/shared-collections/${code}`){if(gone)return route.fulfill({status:404,json:{success:false,code:'COLLECTION_SHARE_NOT_FOUND'}});return reply({collection,items:words,pagination});}
        return route.fallback();
      });
      const page=await context.newPage();
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.goto(`${site}/app/tu-dien/bo-suu-tap/${id}`);
      await page.getByRole('button',{name:'Quản lý bộ',exact:true}).click();
      await page.getByRole('menuitem',{name:'Chia sẻ bộ',exact:true}).click();
      await page.getByRole('button',{name:'Bật chia sẻ',exact:true}).click();
      await page.getByRole('button',{name:'Sao chép liên kết',exact:true}).waitFor();
      assert.equal(sharing,true);
      await page.getByRole('button',{name:'Sao chép liên kết',exact:true}).click();
      assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),`${site}/bo-suu-tap/chia-se/${code}`);
      await page.screenshot({path:path.join(output,`V57-share-${width}-${theme}.png`)});
      await page.getByRole('button',{name:'Tắt mã chia sẻ',exact:true}).click();
      await page.getByRole('button',{name:'Bật chia sẻ',exact:true}).waitFor();
      assert.equal(sharing,false);
      assert.equal(await page.getByRole('button',{name:'Sao chép liên kết',exact:true}).count(),0);
      await page.getByRole('button',{name:'Đóng',exact:true}).click();
      await page.goto(`${site}/app/tu-dien/bo-suu-tap/kham-pha`);
      await page.getByTestId('collection-discover-grid').waitFor();
      assert.equal(await page.getByRole('searchbox',{name:'Tìm bộ công khai'}).getAttribute('maxlength'),'80');
      await page.screenshot({path:path.join(output,`V57-discover-${width}-${theme}.png`)});
      empty=true;
      await page.getByRole('button',{name:'Làm mới bộ công khai',exact:true}).last().click();
      await page.getByTestId('collection-discover-empty').waitFor();
      await page.screenshot({path:path.join(output,`V57-empty-${width}-${theme}.png`)});
      await page.goto(`${site}/bo-suu-tap/chia-se/${code}`);
      await page.getByTestId('shared-public-words').waitFor();
      await page.getByText('Bác sĩ',{exact:true}).click();
      await page.getByText('Người khám và điều trị bệnh.',{exact:true}).waitFor();
      await page.evaluate(axe);
      const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
      await page.screenshot({path:path.join(output,`V57-public-${width}-${theme}.png`)});
      gone=true;await page.reload();
      await page.getByRole('alert').filter({hasText:'Mã chia sẻ không còn hiệu lực.'}).waitFor();
      assert.equal(await page.getByTestId('shared-public-words').count(),0);
      assert.equal(await page.getByTestId('shared-public-login').count(),0);
      await page.screenshot({path:path.join(output,`V57-revoked-${width}-${theme}.png`)});
      results.push({width,theme,violations,overflow,errors});
      await context.close();
    }
  } finally {await browser.close();fs.writeFileSync(path.join(output,'V57-web-results.json'),JSON.stringify(results,null,2));}
  assert.equal(results.length,4);assert.ok(results.every(r=>!r.violations.length&&!r.overflow&&!r.errors.length),JSON.stringify(results));
  console.log('V57 fixture lifecycle passed in four viewport/theme combinations.');
})().catch(error=>{console.error(error);process.exitCode=1;});

