// One fixture-backed rewards suite; no external services or real database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {fixtures} = require('./web-performance.cjs');
function installed(name) {
  for (const entry of fs.readdirSync(path.join(os.homedir(),'AppData/Local/npm-cache/_npx'))) {
    const candidate=path.join(os.homedir(),'AppData/Local/npm-cache/_npx',entry,'node_modules',name);
    if(fs.existsSync(candidate)) return candidate;
  }
  return name;
}
const {chromium}=require(process.env.W3_PLAYWRIGHT || installed('playwright'));
const origin=process.env.V143_ORIGIN || 'http://127.0.0.1:3503';
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
const output='E:/WorkSpace/SignVoice/Image',id=n=>n.toString(16).padStart(24,'0');
const student={_id:id(8),displayName:'Minh Anh',email:'minhanh@example.test'};
const definitions=Array.from({length:24},(_,i)=>({_id:id(i+1),name:['Bạn tay chào','Mèo mây','Mầm xanh','Tên lửa nhỏ','Ngôi sao','Hành tinh'][i%6]+' '+(i+1),description:`Đạt chuỗi ${[3,7,14,21,30,45,60,100,150,200,250,300,365][i%13]} ngày`,message:'{ten} ơi, mỗi bước nhỏ đều đáng tự hào!',icon:'',kind:'AVATAR_PICTURE',avatarKey:`avatar-${String(i+1).padStart(2,'0')}`,criteria:{type:'STREAK_DAYS',threshold:[3,7,14,21,30,45,60,100,150,200,250,300,365][i%13]},active:true,oncePerUser:true,maxGrants:null,grantedCount:0,validFrom:null,validTo:null}));
(async()=>{fs.mkdirSync(output,{recursive:true});const browser=await chromium.launch({executablePath:process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});try{
for(const width of [1440,390]){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme:'dark',reducedMotion:'reduce'});await fixtures(context);await context.addInitScript(()=>localStorage.setItem('signvoice.theme','dark'));
 const grants=[],notices=[];let selected='';
 await context.route('**/api/v1/**',async route=>{const url=new URL(route.request().url()),p=url.pathname,method=route.request().method();let data;
 if(p.endsWith('/auth/me'))data={id:id(9999),displayName:'Minh Anh',email:student.email,isGuest:false,role:'ADMIN'};
 else if(p==='/api/v1/rewards')data={enabled:true,streakDays:3,next:{id:id(2),name:definitions[1].name,icon:'',threshold:7},catalog:definitions,grants};
 else if(p==='/api/v1/rewards/equipment')data={items:grants.filter(g=>g.equipped)};
 else if(p==='/api/v1/admin/rewards/students'){assert.match(url.searchParams.get('q'),/minh/i);data={items:[student]};}
 else if(p==='/api/v1/admin/rewards/stats')data={byReward:[],distribution:[],evaluated:2,grantedThisWeek:1};
 else if(p==='/api/v1/admin/rewards/grants')data={items:grants,total:grants.length};
 else if(p==='/api/v1/admin/rewards')data={enabled:true,items:definitions};
 else if(p.endsWith('/grant')){const body=route.request().postDataJSON();assert.equal(body.userId,student._id);assert.equal(body.reason,'Thưởng thêm');grants.push({...definitions[0],_id:id(800),definitionId:definitions[0]._id,userId:student._id,message:'Minh Anh ơi, mỗi bước nhỏ đều đáng tự hào!',status:'GRANTED',seenAt:null,equipped:false,grantedAt:new Date().toISOString()});notices.push({_id:id(801),title:'Bạn nhận được phần thưởng mới',body:grants[0].message,kind:'REWARD',route:'/rewards',read:false});data={id:id(800)};}
 else if(p.endsWith('/equip')){grants[0].equipped=true;data={equipped:true};}
 else if(p.endsWith('/seen')){grants[0].seenAt='seen';data={seen:true};}
 else if(p==='/api/v1/users/notifications')data={items:notices,unread:notices.filter(n=>!n.read).length};
 else if(p.startsWith('/api/v1/users/notifications/')){notices[0].read=true;data={read:true};}
 else if(p==='/api/v1/users/profile')data={_id:id(9999),displayName:'Minh Anh',email:student.email,accountType:'LOCAL',role:'ADMIN'};
 else if(p==='/api/v1/users/settings'){if(method==='PATCH'){selected=route.request().postDataJSON().avatarPicture || '';grants[0].equipped=Boolean(selected);}data={avatarColor:0,avatarPicture:selected};}
 else return route.fallback();return route.fulfill({json:{success:true,data}});
 });
 const page=await context.newPage();page.setDefaultTimeout(60000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`${origin}/app/quan-tri/phan-thuong`,{waitUntil:'domcontentloaded'});const manual=page.locator('.reward-manual');await manual.getByLabel('1 · Chọn phần thưởng').selectOption(id(1));await manual.getByRole('combobox',{name:'Tìm học viên theo tên / email'}).fill('minh');await manual.getByRole('option').filter({hasText:student.email}).click();await manual.getByRole('button',{name:'Thưởng thêm',exact:true}).click();await manual.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,`V143-admin-grant-${width}-dark.png`)});await manual.getByRole('button',{name:'Cấp',exact:true}).click();await page.getByText('Đã cấp phần thưởng cho Minh Anh.',{exact:true}).waitFor();assert.equal(grants.length,1);
 await page.goto(`${origin}/app/phan-thuong`,{waitUntil:'domcontentloaded'});const popup=page.locator('.reward-popup');await popup.getByText('Bạn nhận được phần thưởng mới',{exact:true}).waitFor();await page.screenshot({path:path.join(output,`V143-popup-${width}-dark.png`)});await popup.getByRole('button',{name:'Đeo ngay',exact:true}).click();await popup.waitFor({state:'hidden'});assert.equal(grants[0].equipped,true);assert.equal(grants[0].seenAt,'seen');
 await page.goto(`${origin}/app/ho-so?muc=ho-so`,{waitUntil:'domcontentloaded'});const picker=page.getByRole('region',{name:'Ảnh đại diện đã nhận'});await picker.getByRole('button').first().waitFor();await picker.scrollIntoViewIfNeeded();await picker.getByRole('button').first().click();await page.waitForFunction(()=>document.querySelector('.reward-picture-grid button')?.getAttribute('aria-pressed')==='true');assert.equal(await picker.locator('button:disabled').count(),23);await page.screenshot({path:path.join(output,`V143-avatar-picker-${width}-dark.png`)});
 await page.evaluate(()=>window.scrollTo(0,0));await page.getByTestId('app-notifications').click();await page.getByTestId('app-notifications-panel').getByText('Bạn nhận được phần thưởng mới',{exact:true}).waitFor();await page.screenshot({path:path.join(output,`V143-notification-${width}-dark.png`)});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);await context.close();console.log(`V143 admin search/grant, popup seen/equip, avatar picker, notifications ${width} dark PASS`);
}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
