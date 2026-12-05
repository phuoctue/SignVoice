// Requires a fresh isolated F6 stack and its seed.json; never targets remote services.
const fs=require('node:fs'),assert=require('node:assert/strict');
assert(process.env.F6_WORK_DIR, 'Set F6_WORK_DIR to the fresh isolated F6 fixture directory');
const {chromium}=require(process.env.W3_PLAYWRIGHT || 'playwright');
const site='http://127.0.0.1:4271',work=process.env.F6_WORK_DIR,images=process.env.F6_IMAGE_DIR || 'E:/WorkSpace/SignVoice/Image',seed=JSON.parse(fs.readFileSync(work+'/seed.json','utf8'));
const rows=[],api=[];let browser,page;
async function shot(name){const path=images+'/F6-'+name+'.png';await page.screenshot({path,fullPage:true});return path;}
async function flow(name,run){try{await run();rows.push({name,result:'PASS',screenshot:await shot(name)});}catch(e){rows.push({name,result:'FAIL',error:e.message,screenshot:await shot(name+'-failure').catch(()=>null)});}fs.writeFileSync(work+'/web-rerun.json',JSON.stringify(rows,null,2));}
async function login(email){await page.goto(site+'/dang-nhap');await page.waitForFunction(()=>{const b=document.querySelector('[data-testid="auth-submit"]');return b&&Object.keys(b).some(k=>k.startsWith('__reactProps'));});await page.getByLabel('Email',{exact:true}).fill(email);await page.getByLabel('Mật khẩu',{exact:true}).fill('F6LocalQa2026!');await page.getByTestId('auth-submit').click();await page.waitForURL('**/app');}
async function call(path,method='GET',body,token){const response=await fetch(site+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();return {status:response.status,data};}
(async()=>{
 const auth=await call('/api/v1/auth/login','POST',{email:'f6-learner@example.invalid',password:'F6LocalQa2026!'});assert.equal(auth.status,200);const token=auth.data.data.tokens.accessToken;
 const detail=await call('/api/v1/staff/content/'+seed.entries[1],'GET',null,token);assert.equal(detail.status,200);assert.equal(detail.data.data.createdBy.displayName,'F6 Creator');api.push({name:'staff creator DTO',...detail});
 const bad=await call('/api/v1/admin/dictionary/'+seed.entries[1],'PATCH',{videoUrl:site+'/sign-media/'+ 'f'.repeat(64)+'.mp4'},token);assert.equal(bad.status,422);api.push({name:'managed media still rejected',...bad});
 fs.writeFileSync(work+'/api-rerun.json',JSON.stringify(api,null,2));
 fs.mkdirSync(images,{recursive:true});browser=await chromium.launch({executablePath:process.env.W3_CHROME,headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000},bypassCSP:true});page=await context.newPage();page.setDefaultTimeout(45000);
 page.on('pageerror',e=>fs.appendFileSync(work+'/browser-errors.log',e.message+'\n'));
 await login('f6-learner@example.invalid');
 await flow('US022-preview-save',async()=>{
   await page.goto(site+'/app/quan-tri/tu-dien');await page.getByTestId('admin-action-edit-'+seed.entries[1]).click();
   const video=page.getByTestId('admin-field-videoUrl'),save=page.getByTestId('admin-editor-submit');
   const original=await video.inputValue();await video.fill(site+'/sign-media/'+ 'f'.repeat(64)+'.mp4');
   await page.getByText('Video không tải được, kiểm tra lại đường dẫn',{exact:true}).waitFor();assert(await save.isDisabled());
   // Regression against both button and keyboard/form submission bypasses.
   let writes=0;const observe=r=>{if(r.method()==='PATCH'&&r.url().includes('/admin/dictionary/'))writes++;};page.on('request',observe);
   await video.press('Enter');await page.waitForTimeout(300);assert.equal(writes,0);page.off('request',observe);
   await shot('US022-error-blocked');await video.fill(original);await page.waitForFunction(()=>!document.querySelector('[data-testid="admin-editor-submit"]').disabled);assert(await save.isEnabled());
 });
 await flow('US023-creator',async()=>{
   await page.goto(site+'/app/quan-tri/noi-dung/'+seed.entries[1]);await page.getByText('Người tạo: F6 Creator',{exact:false}).waitFor();
   const body=await page.locator('body').innerText();assert(body.includes('Ngày tạo:'));assert(body.includes('Người xử lý: Chưa có quyết định'));
 });
 await flow('US028-report-back',async()=>{
   await page.goto(site+'/app/quan-tri');const reports=page.getByRole('region',{name:'Báo cáo nội dung'});
   await reports.getByRole('button',{name:'Tất cả',exact:true}).click();await reports.locator('input[name=search]').fill('F6 QA 1');await reports.getByRole('button',{name:'Tìm',exact:true}).click();
   await reports.getByRole('button',{name:'Xem chi tiết',exact:true}).first().click();const before=new URL(page.url());assert.equal(before.searchParams.get('status'),'');assert.equal(before.searchParams.get('search'),'F6 QA 1');assert.equal(before.searchParams.get('page'),'1');
   await reports.getByRole('link',{name:'Xem mục từ liên quan'}).click();await page.waitForURL(url=>url.pathname==='/app/tu-dien/'+seed.entries[0],{waitUntil:'domcontentloaded'});await page.goBack();
   await reports.locator('input[name=search]').waitFor();assert.equal(await reports.locator('input[name=search]').inputValue(),'F6 QA 1');assert.equal(await reports.getByRole('button',{name:'Tất cả',exact:true}).getAttribute('aria-pressed'),'true');
   await page.reload();assert.equal(await reports.locator('input[name=search]').inputValue(),'F6 QA 1');
 });
 await context.close();const deleteContext=await browser.newContext({viewport:{width:1440,height:1000},bypassCSP:true});page=await deleteContext.newPage();page.setDefaultTimeout(45000);
 await login('f6-delete@example.invalid');
 await flow('US021-delete-login',async()=>{
   await page.goto(site+'/app/ho-so?muc=quyen-rieng-tu');await page.getByRole('button',{name:'Xóa tài khoản',exact:true}).click();await page.getByLabel('Mật khẩu hiện tại',{exact:true}).fill('F6LocalQa2026!');
   const deletion=page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith('/api/v1/users/account'));
   await page.getByRole('button',{name:'Xóa vĩnh viễn',exact:true}).click();assert.equal((await deletion).status(),200);
   await page.waitForURL('**/dang-nhap?reason=account-deleted');await page.getByText('Tài khoản đã được xóa',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>localStorage.getItem('flutter.user_id')),null);assert.equal(await page.evaluate(()=>localStorage.getItem('flutter.user_role')),null);
   const denied=await call('/api/v1/auth/login','POST',{email:'f6-delete@example.invalid',password:'F6LocalQa2026!'});assert.equal(denied.status,401);api.push({name:'deleted account cannot log back in',status:denied.status});fs.writeFileSync(work+'/api-rerun.json',JSON.stringify(api,null,2));
 });
 assert(rows.every(r=>r.result==='PASS'),JSON.stringify(rows));console.log(JSON.stringify(rows));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();});
