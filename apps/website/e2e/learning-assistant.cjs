// V125: intercepted account/data only; no database or external provider.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const npx = path.join(os.homedir(),'AppData/Local/npm-cache/_npx');
const installed = fs.existsSync(npx) ? fs.readdirSync(npx).map(name => path.join(npx,name,'node_modules/playwright')).find(file => fs.existsSync(file)) : undefined;
const {chromium} = require(process.env.W3_PLAYWRIGHT || installed || 'playwright');
const site = process.env.W3_LOCAL_ORIGIN || 'http://127.0.0.1:3199';
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(site).hostname));
const output = process.env.W3_OUTPUT_DIR || 'E:/WorkSpace/SignVoice/Image';
const id='0123456789abcdef01234567', owner='2123456789abcdef01234567';
const data={actions:[
  {kind:'review',label:'Ôn 3 từ',detail:'Ưu tiên những từ đã đến hạn trong chủ đề này.',topicId:id,count:3},
  {kind:'practice',label:'Luyện lại “Xin chào”',detail:'Điểm camera tốt nhất 40%. Xem mẫu rồi thử lại.',topicId:id,entryId:id,page:1},
  {kind:'lesson',label:'Học tiếp bài 2',detail:'Cảm ơn. Còn 27 từ để đạt mục tiêu tuần.',topicId:id,entryId:id,page:1,lesson:2},
],weekly:{text:'Tuần này bạn đã hoàn thành 8/35 từ, tăng 5 từ so với cùng thời điểm tuần trước (3 từ). Có 3 từ đến hạn ôn; hãy ưu tiên ôn trước khi học tiếp.',source:'rules'},generatedAt:'2026-12-04T00:00:00Z'};
async function run(){
  const browser=await chromium.launch({headless:true,executablePath:process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
    let mode='loading', release;
    const waiting=new Promise(resolve => {release=resolve;});
    const errors=[];
    await context.addInitScript(uid => {localStorage.setItem('flutter.user_id',JSON.stringify(uid));localStorage.setItem('flutter.user_role',JSON.stringify('USER'));},owner);
    await context.route('**/api/v1/**',async route => {
      const url=new URL(route.request().url());
      const reply=value => route.fulfill({json:{success:true,data:value}});
      if(url.pathname.endsWith('/auth/refresh'))return reply({accessToken:'fixture'});
      if(url.pathname.endsWith('/auth/me') || url.pathname.endsWith('/users/profile'))return reply({id:owner,_id:owner,displayName:'Người học mẫu',email:'fixture@example.invalid',role:'USER',status:'ACTIVE',isGuest:false,accountType:'LOCAL'});
      if(url.pathname.endsWith('/users/settings'))return reply({notificationsEnabled:false});
      if(url.pathname.endsWith('/users/notifications'))return reply({items:[],unread:0});
      if(url.pathname.endsWith('/learning/assistant')){
        if(mode==='loading')await waiting;
        if(mode==='error')return route.fulfill({status:503,json:{success:false,error:{code:'UNAVAILABLE'}}});
        return reply({...data,weekly:{...data.weekly,source:mode==='ai'?'ai':'rules'}});
      }
      if(url.pathname.endsWith('/learning/progress'))return reply({items:[],summary:{total:10,learning:5,remembered:2,review:3},pagination:{page:1,pages:1,total:0}});
      if(url.pathname.endsWith('/learning/retention'))return reply({});
      return reply({items:[],pagination:{page:1,pages:1,total:0}});
    });
    const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
    await page.goto(site+'/app/tu-dien/dang-hoc');
    const card=page.getByTestId('learning-assistant');await card.waitFor();
    const toggle=card.getByRole('button',{expanded:false});
    await toggle.click();
    await card.getByRole('status').waitFor();
    assert.equal(await card.getAttribute('aria-busy'),'true');
    mode='rules';release();await card.getByRole('heading',{name:'Hôm nay nên làm'}).waitFor();
    assert.equal(await card.locator('ol > li').count(),3);
    assert.equal(await page.getByRole('button',{name:'Phân tích tiến độ cá nhân',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Gợi ý ôn tập',exact:true}).count(),0);
    assert.equal(await card.getByRole('link',{name:'Ôn 3 từ',exact:true}).getAttribute('href'),`/app/tu-dien/on-tap?topic=${id}`);
    assert.match(await card.getByRole('link',{name:'Luyện lại “Xin chào”',exact:true}).getAttribute('href'),/step=camera/);
    assert.match(await card.getByRole('link',{name:'Học tiếp bài 2',exact:true}).getAttribute('href'),/word=/);
    for(const link of await card.getByRole('link').all()){
      await link.focus();assert.equal(await link.evaluate(el=>el===document.activeElement),true);
      assert.ok((await link.boundingBox()).height>=44);
    }
    fs.mkdirSync(output,{recursive:true});
    await card.screenshot({path:path.join(output,'V125-desktop.png')});
    await page.setViewportSize({width:360,height:1000});await page.emulateMedia({colorScheme:'dark'});
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth));
    await card.screenshot({path:path.join(output,'V125-mobile-dark.png')});
    mode='error';await card.getByRole('button',{name:'Cập nhật',exact:true}).click();await card.getByRole('alert').waitFor();
    await card.screenshot({path:path.join(output,'V125-error.png')});
    mode='ai';await card.getByRole('button',{name:'Thử lại',exact:true}).click();await card.getByText('Nhận xét có AI hỗ trợ',{exact:true}).waitFor();
    assert.equal(await card.getByRole('heading',{name:'Tuần này'}).count(),1);
    await card.screenshot({path:path.join(output,'V125-ai.png')});
    assert.deepEqual(errors,[]);
    await context.close();console.log('PASS V125 assistant: loading, three actions, direct routes, keyboard, mobile/dark, error/retry, AI/rules.');
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
