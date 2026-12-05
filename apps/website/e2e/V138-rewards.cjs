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
const origin=process.env.V138_ORIGIN || 'http://127.0.0.1:3498';
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
const output='E:/WorkSpace/SignVoice/Image';
const milestones=[3,7,14,21,30,45,60,100,150,200,250,300,365];
const styles=['bronze','bronze','silver','silver','gold','gold','emerald','sapphire','sapphire','ruby','rainbow','rainbow','legend'];
const labels={BADGE:'Huy hiệu',TITLE:'Danh hiệu',AVATAR_FRAME:'Khung avatar',EMOJI:'Emoji'};
const definitions=milestones.flatMap((days,i)=>Object.keys(labels).map((kind,k)=>({_id:(i*4+k+1).toString(16).padStart(24,'0'),name:`${labels[kind]} ${days === 365 ? 'Huyền thoại một năm' : `${days} ngày`}`,description:`Học liên tục ${days} ngày`,icon:['🌱','🔥','⭐','🌟','🏆','💪','✨','💯','💎','🚀','🌈','👑','🦋'][i],kind,frameStyle:kind==='AVATAR_FRAME'?styles[i]:undefined,criteria:{type:'STREAK_DAYS',threshold:days},active:true,oncePerUser:true,maxGrants:null,grantedCount:days<=7?2:0,validFrom:null,validTo:null})));
(async()=>{
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.W3_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  try {
    for(const phase of ['after']) {
      for(const width of [1440,390]) {
        const context=await browser.newContext({viewport:{width,height:900},colorScheme:'dark',reducedMotion:'reduce'});
        await fixtures(context); await context.addInitScript(()=>localStorage.setItem('signvoice.theme','dark'));
        const grants=definitions.filter(item=>item.criteria.threshold<=7).map(item=>({...item,definitionId:item._id,_id:`f${item._id.slice(1)}`,status:'GRANTED',seenAt:'seen',equipped:false}));
        let savedCount=0;
        await context.route('**/api/v1/**',async route=>{
          const url=new URL(route.request().url()),p=url.pathname,method=route.request().method(); let data;
          if(p.endsWith('/auth/me')) data={id:'c'.repeat(24),displayName:'Minh Anh',email:'fixture@example.invalid',isGuest:false,role:'ADMIN'};
          else if(p==='/api/v1/rewards') data={enabled:true,streakDays:11,next:{id:definitions[8]._id,name:definitions[8].name,icon:'⭐',threshold:14},catalog:definitions,grants};
          else if(p==='/api/v1/rewards/equipment') data={items:grants.filter(item=>item.equipped)};
          else if(p.endsWith('/equip')) {
            const grant=grants.find(item=>item._id===p.split('/').at(-2)); assert.ok(grant);
            grants.filter(item=>item.kind===grant.kind).forEach(item=>item.equipped=false); grant.equipped=route.request().postDataJSON().equipped; data={equipped:grant.equipped};
          }
          else if(p==='/api/v1/admin/rewards/stats') data={byReward:[],distribution:[],evaluated:2,grantedThisWeek:16};
          else if(p==='/api/v1/admin/rewards/grants') data={items:[],total:0};
          else if(p==='/api/v1/admin/rewards' && method==='GET') data={enabled:true,items:phase==='before'?definitions.slice(0,8):definitions};
          else if(p.startsWith('/api/v1/admin/rewards/') && method==='PATCH') {const body=route.request().postDataJSON();assert.equal(Object.hasOwn(body,'grantedCount'),false);savedCount++;data={_id:p.split('/').at(-1),...body};}
          else return route.fallback();
          return route.fulfill({json:{success:true,data}});
        });
        const page=await context.newPage();page.setDefaultTimeout(45000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
        console.log(`V138 ${phase} ${width}: admin`);
        await page.goto(`${origin}/app/quan-tri/phan-thuong`,{waitUntil:'domcontentloaded'});
        await page.getByRole('button',{name:'Chỉnh sửa',exact:true}).first().click();
        {
          const editor=page.locator('#reward-editor');await editor.waitFor();
          assert.equal(await editor.getByLabel('Tên',{exact:true}).evaluate(node=>node===document.activeElement),true);
          assert.equal(await editor.evaluate(node=>node.parentElement.querySelector('.reward-catalog-row')!==null),true);
          await page.getByRole('button',{name:'Chỉnh sửa',exact:true}).nth(1).click();
          assert.equal(await editor.count(),1);
          await page.keyboard.press('Escape');await editor.waitFor({state:'hidden'});
          assert.equal(await page.getByRole('button',{name:'Chỉnh sửa',exact:true}).nth(1).evaluate(node=>node===document.activeElement),true);
          const add=page.getByRole('button',{name:'Thêm phần thưởng',exact:true});await add.click();
          assert.equal(await editor.evaluate(node=>node.parentElement===document.querySelector('.reward-catalog-list > li')),true);
          await editor.getByRole('button',{name:'Hủy',exact:true}).click();assert.equal(await add.evaluate(node=>node===document.activeElement),true);
          await page.getByRole('button',{name:'Khung avatar',exact:true}).click();
          await page.getByRole('button',{name:'Chỉnh sửa',exact:true}).first().click();
          await editor.getByRole('button',{name:'Vàng',exact:true}).click();
          await editor.getByRole('button',{name:'Lưu phần thưởng',exact:true}).click();
          await page.getByText('Đã lưu phần thưởng.',{exact:true}).waitFor();assert.equal(savedCount,1);
          console.log(`V138 ${width}: saved; checking focus`);
          await page.waitForFunction(()=>document.activeElement?.textContent==='Chỉnh sửa',null,{timeout:5000});
          await page.getByRole('button',{name:'Chỉnh sửa',exact:true}).first().click();
          await editor.waitFor();
          const manual=page.locator('details.reward-manual');
          assert.equal(await manual.getAttribute('open'),null);
          await manual.locator('summary').click();
          await manual.locator('select').selectOption(definitions[4]._id);
          assert.equal(await editor.getByLabel('Tên',{exact:true}).inputValue(),definitions[2].name);
          await manual.locator('summary').click();
          await page.locator('.reward-catalog-list > li').first().scrollIntoViewIfNeeded();
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
          await page.screenshot({path:path.join(output,`V138-admin-after-edit-${width}-dark.png`)});
          await page.goto(`${origin}/app/phan-thuong`,{waitUntil:'domcontentloaded'});await page.locator('.reward-roadmap').waitFor();
          assert.equal(await page.locator('.reward-roadmap li').count(),13);
          assert.match(await page.locator('.reward-roadmap .is-next').innerText(),/Còn 3 ngày/);
          await page.getByRole('button',{name:'Trang bị',exact:true}).first().click();await page.getByText('Đã trang bị cho hồ sơ.',{exact:true}).waitFor();
          assert.equal(grants.filter(item=>item.equipped).length,1);
          await page.evaluate(()=>window.scrollTo(0,0));
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
          await page.screenshot({path:path.join(output,`V138-learner-${width}-dark.png`)});
        }
        assert.deepEqual(errors,[]);await context.close();
      }
    }
    console.log('V138 admin accordion, focus, Esc, add/cancel, save, roadmap, equipment and 390px overflow: PASS');
  } catch(error) {console.error('V138 interaction failed:',error);throw error;}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
