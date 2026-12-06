// Real Profile rewards components with an isolated in-memory API; never writes live data.
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');const http=require('node:http');const {once}=require('node:events');
const root=path.resolve(__dirname,'../../..');
const esbuild=require(path.join(root,'backend/node_modules/esbuild'));
function installed(name){for(const entry of fs.readdirSync(path.join(os.homedir(),'AppData/Local/npm-cache/_npx'))){const candidate=path.join(os.homedir(),'AppData/Local/npm-cache/_npx',entry,'node_modules',name);if(fs.existsSync(candidate))return candidate;}return name;}
const {chromium}=require(process.env.W3_PLAYWRIGHT||installed('playwright'));
const out=path.resolve(root,'../tmp-work/R2/browser');
const fixture=`
import {createContext} from 'react';
import {ApiError} from './apps/website/lib/app-session';
export const AccountContext=createContext(null);
const params=new URLSearchParams(location.search);
const role=params.get('role')||'ADMIN';
let items=['BADGE','TITLE','AVATAR_FRAME','AVATAR_PICTURE'].map((kind,i)=>({_id:String(i+1),kind,name:['Học đều','Người chăm chỉ','Khung Đồng','Bạn đồng hành'][i],criteria:{type:'STREAK_DAYS',threshold:30},description:'Học đều mỗi ngày',message:'Chúc mừng {ten}',icon:'★',frameStyle:'bronze',avatarKey:'avatar-01',active:true,oncePerUser:true,grantedCount:i?0:1,maxGrants:null,validFrom:null,validTo:null}));
window.calls=[];window.failNext='';window.delayNext=0;
const account={id:'fixture',isGuest:false,request:async(path,decode,options={})=>{
window.calls.push({path,...options,signal:undefined});
if(path.endsWith('/auth/me'))return decode(role==='CUSTOM'?{role:'USER',customRoleId:'editor',permissions:['rewards:write','rewards:read']}:{role,permissions:role==='STAFF'?['rewards:write','rewards:read']:[]});
if(path.startsWith('/api/v1/admin/rewards')){
 const delay=window.delayNext;window.delayNext=0;if(delay)await new Promise(r=>setTimeout(r,delay));
 if(window.failNext){const failure=window.failNext;window.failNext='';throw new ApiError(Number(failure),'FIXTURE');}
 if(!options.method||options.method==='GET')return decode({enabled:true,items:params.has('empty')?[]:items});
 const id=path.split('/').pop();
 if(options.method==='POST'){const saved={...options.body,_id:String(Date.now()),grantedCount:0};items.unshift(saved);return decode(saved);}
 const item=items.find(row=>row._id===id);
 if(options.method==='PATCH'){Object.assign(item,options.body);return decode(item);}
 if(options.method==='DELETE'){items=items.filter(row=>row._id!==id);return decode({id,deleted:id!=='1',archived:id==='1'});}
}
return decode({enabled:true,streakDays:4,next:null,catalog:[],grants:[{_id:'earned',definitionId:'1',kind:'BADGE',name:'Huy hiệu đã nhận',status:'GRANTED',description:'Thành tích đã nhận',criteria:{type:'STREAK_DAYS',threshold:3}}]});
}};
AccountContext._currentValue=account;AccountContext._currentValue2=account;
export const useAppAccount=()=>account;
`;
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 await esbuild.build({stdin:{contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {ProfileRewardsSection} from './apps/website/app/(app)/app/ho-so/profile-rewards';import './apps/website/app/(app)/app/ho-so/account.css';createRoot(document.getElementById('root')).render(<main className="account-page"><section className="account-detail"><h3>Phần thưởng</h3><ProfileRewardsSection/></section></main>);`,resolveDir:root,loader:'tsx'},bundle:true,platform:'browser',format:'iife',jsx:'automatic',outfile:path.join(out,'ui.js'),define:{'process.env.NODE_ENV':'"production"','process.env':'{}'},plugins:[{name:'fixture-account',setup(build){build.onResolve({filter:/app-session-guard$/},()=>({path:'fixture-account',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:fixture,resolveDir:root}));}}]});
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://local');
  if(url.pathname==='/ui.js'||url.pathname==='/ui.css'){res.setHeader('Content-Type',url.pathname.endsWith('.js')?'text/javascript':'text/css');res.end(fs.readFileSync(path.join(out,url.pathname.slice(1))));return;}
  if(/^\/avatars\/avatar-\d{2}\.svg$/.test(url.pathname)){res.setHeader('Content-Type','image/svg+xml');res.end(fs.readFileSync(path.join(root,'apps/website/public',url.pathname)));return;}
  res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui.css"><style>*{box-sizing:border-box}body{margin:0;font:16px Arial;--ui-background:#f8fafc;--ui-card:#fff;--ui-border:#94a3b8;--ui-primary:#2563eb;color:#172033;background:var(--ui-background)}@media(prefers-color-scheme:dark){body{--ui-background:#111827;--ui-card:#1e293b;--ui-border:#64748b;color:#f1f5f9}}main{max-width:740px;padding:16px;margin:auto}.account-detail{padding:16px!important}button,input,select,textarea{font:inherit}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}</style><div id="root"></div><script src="/ui.js"></script></html>`);
 });server.listen(0,'127.0.0.1');await once(server,'listening');
 const browser=await chromium.launch({executablePath:process.env.W3_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900},colorScheme:'dark'});const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(base);const toggle=page.getByRole('button',{name:'Quản lý',exact:true});await toggle.waitFor();
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');
   assert.equal(await page.evaluate(()=>window.calls.filter(call=>call.path.startsWith('/api/v1/admin/rewards')).length),0);
   await toggle.focus();await page.keyboard.press('Enter');await page.getByRole('button',{name:'Sửa Học đều',exact:true}).waitFor();
   const manager=page.getByRole('region',{name:'Quản lý phần thưởng',exact:true});
   await page.evaluate(()=>{window.delayNext=300;window.failNext='403';});
   const status=page.getByRole('switch',{name:'Bật / Tắt Học đều'});await status.click();
   assert.equal(await status.getAttribute('aria-checked'),'false');await page.getByRole('alert').filter({hasText:'Bạn chưa có quyền'}).waitFor();assert.equal(await status.getAttribute('aria-checked'),'true');
   await status.click();await page.getByRole('status').filter({hasText:'Đã tắt phần thưởng.'}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.calls.filter(c=>c.method==='PATCH').at(-1).body),{active:false});
   await page.getByRole('button',{name:'Sửa Học đều',exact:true}).click();let form=page.getByRole('form',{name:'Sửa Học đều'});await form.waitFor();
   assert.equal(await form.getByLabel('Tên',{exact:true}).evaluate(el=>el===document.activeElement),true);
   await form.getByLabel('Tên',{exact:true}).fill('Chuỗi chăm chỉ');
   await form.getByLabel('Lời nhắn').fill('Chúc mừng {ten}!');
   await form.locator('summary').click();
   await form.getByLabel('Bắt đầu').fill('2026-12-08T10:00');await form.getByLabel('Kết thúc').fill('2026-12-07T10:00');
   await form.getByRole('button',{name:'Lưu',exact:true}).click();await form.getByRole('alert').filter({hasText:'Ngày kết thúc'}).waitFor();
   await form.getByLabel('Kết thúc').fill('2026-12-09T10:00');
   await page.evaluate(()=>{window.failNext='400';});await form.getByRole('button',{name:'Lưu',exact:true}).click();await form.getByRole('alert').filter({hasText:'Dữ liệu chưa hợp lệ'}).waitFor();assert.equal(await form.getByLabel('Tên',{exact:true}).inputValue(),'Chuỗi chăm chỉ');
   await form.getByRole('button',{name:'Lưu',exact:true}).click();await page.getByRole('button',{name:'Sửa Chuỗi chăm chỉ',exact:true}).waitFor();
   await page.getByRole('button',{name:'Xóa Chuỗi chăm chỉ',exact:true}).click();await page.getByText('Nếu đã có người nhận',{exact:false}).waitFor();await page.keyboard.press('Escape');assert.equal(await page.getByRole('group',{name:'Xác nhận xóa Chuỗi chăm chỉ'}).count(),0);
   await page.getByRole('button',{name:'Xóa Chuỗi chăm chỉ',exact:true}).click();await page.getByRole('button',{name:'Xác nhận xóa',exact:true}).click();await page.getByRole('status').filter({hasText:'Đã ẩn phần thưởng (lưu trữ)'}).waitFor();
   for(const [label,key] of [['Huy hiệu','BADGE'],['Danh hiệu','TITLE'],['Khung avatar','AVATAR_FRAME'],['Ảnh avatar','AVATAR_PICTURE']]){
    await manager.getByRole('button',{name:label,exact:true}).click();await page.getByRole('button',{name:'Thêm',exact:true}).click();form=page.getByRole('form',{name:'Thêm phần thưởng'});
    await form.getByLabel('Tên',{exact:true}).fill(`Mới ${label}`);
    if(key==='AVATAR_FRAME'){await form.getByLabel('Kiểu khung',{exact:true}).selectOption('ruby',{timeout:5000});}
    if(key==='AVATAR_PICTURE'){await form.getByLabel('Ảnh avatar',{exact:true}).selectOption('avatar-24');assert.equal(await form.locator('img').getAttribute('src'),'/avatars/avatar-24.svg');}
    assert.equal(await form.locator('details').getAttribute('open'),null);
    await page.screenshot({path:path.join(out,`editor-${key}-${width}.png`),fullPage:true});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await form.getByRole('button',{name:'Lưu',exact:true}).click();await page.getByRole('button',{name:`Sửa Mới ${label}`,exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.method==='POST').at(-1).body.kind),key);
   }
   await page.getByRole('button',{name:'Xóa Mới Ảnh avatar',exact:true}).click();await page.getByRole('button',{name:'Xác nhận xóa',exact:true}).click();await page.getByRole('status').filter({hasText:'Đã xóa phần thưởng.'}).waitFor();
   assert.equal(await page.getByText('Huy hiệu đã nhận',{exact:true}).count(),1);
   assert.equal(await page.getByRole('link',{name:'Mở trang quản trị đầy đủ'}).getAttribute('href'),'/app/quan-tri/phan-thuong');
   for(const target of await manager.locator('button,a,summary').all()){if(!await target.isVisible())continue;const box=await target.boundingBox();assert.ok(box.height>=44&&box.width>=44,`target ${await target.textContent()}: ${JSON.stringify(box)}`);}
   await page.screenshot({path:path.join(out,`manager-${width}.png`),fullPage:true});assert.deepEqual(errors,[]);await page.close();console.log(`R2 CRUD, rollback, validation, keyboard, preview, learner preserved, no overflow ${width}px PASS`);
  }
  const page=await browser.newPage({viewport:{width:390,height:900},colorScheme:'light'});
  for(const role of ['USER','STAFF','CUSTOM']){await page.goto(`${base}/?role=${role}`);await page.getByText('Huy hiệu đã nhận',{exact:true}).waitFor();
   if(role==='USER'){assert.equal(await page.getByRole('button',{name:'Quản lý',exact:true}).count(),0);assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.path.startsWith('/api/v1/admin/rewards')).length),0);}
   else{await page.getByRole('button',{name:'Quản lý',exact:true}).click();await page.getByRole('button',{name:'Sửa Học đều',exact:true}).waitFor();}
  }
  await page.goto(`${base}/?empty=1`);await page.getByRole('button',{name:'Quản lý',exact:true}).waitFor();await page.evaluate(()=>{window.delayNext=300;window.failNext='500';});await page.getByRole('button',{name:'Quản lý',exact:true}).click();await page.getByText('Đang tải danh sách…').waitFor();await page.getByRole('button',{name:'Thử lại',exact:true}).click();await page.getByText('Chưa có huy hiệu.',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.close();console.log('R2 permissions ADMIN/STAFF/custom/USER, loading/error/retry/empty, light theme PASS');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
