import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {emptyWorkspace,customerWorkspace,canCommand} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
const browser=await chromium.launch({headless:true});
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3100';
const checks=[],errors=[];
mkdirSync('artifacts/business-features',{recursive:true});
try{
 for(const ar of [true,false]){
 const context=await browser.newContext({viewport:{width:ar?390:1440,height:900}}),page=await context.newPage();
 let state=emptyWorkspace('car_wash');Object.assign(state.business,{configured:true,name:'Test Centre',nameAr:'مركز تجريبي',joinEnabled:true,loyalty:true,promotion:{enabled:true,title:'Offer',description:'Ask reception',url:'',startAt:null,endAt:null}});let version=1,role='owner';
 const act=c=>{state=applyCommand(state,c,crypto.randomUUID());version++;};
 page.on('pageerror',e=>errors.push(e.message));
 await context.addInitScript(ar=>localStorage.setItem('ranna-language-v2',ar?'ar':'en'),ar);
 await page.route('**/api/workspace',async route=>{try{if(route.request().method()==='POST'){const d=route.request().postDataJSON();if(!canCommand(role,d.command))return route.fulfill({status:403,json:{error:'Denied'}});act(d.command);}await route.fulfill({json:{workspace:state,version,role,permissions:[],planAccess:{selected_plan:'growth',used:0,limit:2500,premium:true,staffLimit:10,period:'2026-11',resetsAt:'2026-12-01'},joinAccess:'fixture',tokens:Object.fromEntries([...state.guests,...state.tickets].map(g=>[g.id,'fixture-'+g.id]))}});}catch(e){await route.fulfill({status:409,json:{error:e.message}});}});
 await page.route('**/api/customer/profile',r=>r.fulfill({json:{profile:null}}));
 await page.route('**/api/staff',r=>r.fulfill({json:{members:[]}}));
 await page.route('**/api/alerts?*',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/ticket?*',async r=>{try{const id=new URL(r.request().url()).searchParams.get('access').slice(8);const kind=state.guests.some(g=>g.id===id)?'guest':'ticket';if(r.request().method()==='POST')act(r.request().postDataJSON().command);await r.fulfill({json:{version,workspace:customerWorkspace(state,{workspace:crypto.randomUUID(),id,kind,exp:Date.now()+60000})}});}catch(e){await r.fulfill({status:409,json:{error:e.message}});}});
 await page.route('**/api/join?*',async r=>{if(r.request().method()==='GET')return r.fulfill({json:{business:state.business}});const d=r.request().postDataJSON();act({action:'guest.join',id:d.requestId,...d.details,keysHandedOver:d.keysHandedOver});return r.fulfill({json:{url:`/?view=guest&id=${d.requestId}&access=fixture-${d.requestId}`}});});
 const check=async name=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow');checks.push((ar?'Arabic mobile: ':'English desktop: ')+name);};
 await page.goto(base+'/?view=settings',{waitUntil:'networkidle'});await page.locator('.business-features').waitFor();assert.equal(await page.getByRole('switch').count(),6);await check('six owner switches');
 const pickup=page.locator('.business-features [role=switch]').nth(0);await pickup.click();await page.waitForFunction(()=>document.querySelector('.business-features [role=switch]')?.getAttribute('aria-checked')==='false');assert.equal(state.business.pickupEnabled,false);await page.screenshot({path:`artifacts/business-features/settings-${ar?'ar':'en'}.png`,fullPage:true});
 for(const section of ['waiting','loyalty','promotions']){await page.goto(base+'/?view=settings-'+section,{waitUntil:'networkidle'});await page.locator('.vehicle-settings').waitFor();assert.equal(await page.getByRole('switch').count(),0);assert.equal(await page.locator('.vehicle-settings input[type=checkbox]').count(),0);}await check('flow settings retain configuration without switches');
 role='admin';await page.goto(base+'/?view=settings',{waitUntil:'networkidle'});await page.locator('.settings-single-page').waitFor();assert.equal(await page.locator('.business-features').count(),0);await check('admin cannot see owner switches');role='owner';
 await page.goto(base+'/join?access=fixture',{waitUntil:'networkidle'});await page.locator('.guest-stepped-form').waitFor();assert.equal(await page.locator('input[name=keys]:checked').count(),0);
 await page.locator('input[name=phone]').fill('01012345678');await page.getByRole('button',{name:ar?'كمّل':'Continue',exact:true}).click();await page.locator('input[name=carModel]').fill('Corolla');await page.getByRole('button',{name:ar?'كمّل':'Continue',exact:true}).click();await page.locator('input[name=keys][value=no]').check();await page.getByRole('button',{name:ar?'سجّل وصولي':'Check in',exact:true}).click();await page.getByRole('button',{name:ar?'تخطّي وافتح تذكرتي':'Skip — open my ticket'}).click();await page.locator('.guest-keys').waitFor();let g=state.guests[0];assert.equal(g.keysHandedOver,false);assert.equal(g.status,'waiting');await check('explicit guest keys choice enters queue without automatic start');
 act({action:'guest.status',id:g.id,status:'called'});await page.reload({waitUntil:'networkidle'});await page.locator('.customer-acknowledgement').waitFor();await page.getByRole('button',{name:ar?'تمام، جاي':'Noted, on my way',exact:true}).click();assert.ok(state.guests[0].acknowledgedAt);assert.equal(state.guests[0].status,'called');
 const position=state.guests[0].queueOrder;await page.getByRole('button',{name:ar?'أنا سلّمت المفتاح دلوقتي':'I’ve now handed over my keys',exact:true}).click();await page.locator('.guest-keys button').waitFor({state:'detached'});assert.equal(state.guests[0].keysHandedOver,true);assert.equal(state.guests[0].queueOrder,position);assert.equal(state.guests[0].deadlineAt,undefined);assert.equal(await page.locator('.customer-acknowledgement').count(),0);await check('keys update clears return deadline and acknowledgement without moving the guest');await page.screenshot({path:`artifacts/business-features/guest-${ar?'ar':'en'}.png`,fullPage:true});
 act({action:'feature.toggle',feature:'return',enabled:false});await page.goto(base+'/join?access=fixture',{waitUntil:'networkidle'});await page.locator('.guest-stepped-form').waitFor();assert.equal(await page.locator('input[name=keys][value=no]').count(),0);assert.equal(await page.locator('input[name=keys]:checked').count(),0);await check('return disabled requires explicit handover confirmation');
 await context.close();
 }
 assert.deepEqual(errors,[]);writeFileSync('artifacts/business-features/report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}finally{await browser.close();}
