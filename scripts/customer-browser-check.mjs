import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyWorkspace,customerWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
const context=await browser.newContext({viewport:{width:320,height:820}});const page=await context.newPage();const checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3001';mkdirSync('artifacts/customer-browser',{recursive:true});
let state=emptyWorkspace('car_wash');Object.assign(state.business,{configured:true,joinEnabled:true,loyalty:true});let version=1,joinPosts=0,subscriptions=0,account=null;
const change=c=>{state=applyCommand(state,c,crypto.randomUUID());version++;};
for(let i=0;i<18;i++)change({action:'ticket.create',phone:'+120255501'+String(i).padStart(2,'0'),carModel:'Corolla',name:'Test '+i});
await context.addInitScript(()=>{
 const sub={toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}})};
 const reg={pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub},getNotifications:async()=>[]};
 Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission:async()=>{window.permissionPrompts=(window.permissionPrompts||0)+1;return 'granted';}}});
 Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>reg,ready:Promise.resolve(reg),getRegistration:async()=>reg}});window.PushManager=function(){};
});
await page.route('**/api/workspace',async route=>{if(route.request().method()==='POST'){change(route.request().postDataJSON().command);}await route.fulfill({json:{workspace:state,version,role:'owner',joinAccess:'join',tokens:Object.fromEntries(state.tickets.map(x=>[x.id,'fixture-'+x.id]))}});});
await page.route('**/api/ticket?*',async route=>{const id=new URL(route.request().url()).searchParams.get('access').slice(8);if(route.request().method()==='POST')change(route.request().postDataJSON().command);await route.fulfill({json:{workspace:customerWorkspace(state,{workspace:crypto.randomUUID(),id,kind:'ticket',exp:Date.now()+10000}),version}});});
await page.route('**/api/alerts?*',async route=>{if(route.request().method()==='POST')subscriptions++;await route.fulfill({json:{enabled:true,publicKey:'B'.repeat(87)}});});
await page.route('**/api/customer/profile',route=>route.fulfill({json:{profile:null}}));
await page.route('**/api/customer/loyalty?*',async route=>{if(route.request().method()==='POST'){const data=route.request().postDataJSON();assert.equal(data.consent,true);await route.fulfill({json:{message:'أكّد بريدك من الرسالة'}});return;}await route.fulfill({json:{business:{name:'Test center',nameAr:'مركز تجريبي',enabled:state.business.loyalty},intakeComplete:true,account,member:null,ticketPath:'/'}});});
await page.route('**/api/join?*',async route=>{if(route.request().method()==='POST'){joinPosts++;const {details,requestId}=route.request().postDataJSON();await route.fulfill({json:{url:'/?view=guest&id='+requestId+'&access=fixture'}});return;}await route.fulfill({json:{business:state.business}});});
await page.route('**/api/staff',route=>route.fulfill({json:{members:[]}}));
await page.route('**/api/guests?*',route=>route.fulfill({json:{guests:[],total:1}}));
async function check(name){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow');checks.push(name);}
try{
 for(const [status,title] of [['preparing','شغالين على عربيتك'],['ready','عربيتك جاهزة للاستلام'],['collected','تم التسليم. نشوفك قريب!'],['cancelled','الزيارة اتلغت']]){
  const ticket=state.tickets[0];ticket.status=status;if(status==='ready')ticket.readyAt=Date.now();version++;
  await page.goto(base+`/?view=ticket&id=${ticket.id}&access=fixture-${ticket.id}`,{waitUntil:'networkidle'});await page.getByRole('heading',{name:title,exact:true}).waitFor();await check('Guest '+status+' status at 320px');if(status==='ready')await page.screenshot({path:'artifacts/customer-browser/ready-320.png',fullPage:true});
 }
 let ticket=state.tickets[1];await page.goto(base+`/?view=ticket&id=${ticket.id}&access=fixture-${ticket.id}`,{waitUntil:'networkidle'});await page.getByText('الإشعارات مفعّلة',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'فعّل الإشعارات',exact:true}).count(),0);
 ticket=state.tickets[2];await page.goto(base+`/?view=ticket&id=${ticket.id}&access=fixture-${ticket.id}`,{waitUntil:'networkidle'});await page.getByText('الإشعارات مفعّلة',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.permissionPrompts||0),0);assert.ok(subscriptions>=2);checks.push('Granted notifications re-enroll for new tickets without another permission prompt');
 await page.evaluate(()=>localStorage.setItem('ranna-guest-memory-v1',JSON.stringify({last:'+12025550180',profiles:{'+12025550180':{name:'Returning guest',phone:'+12025550180',carModel:'Kia',plate:'TEST 80',savedAt:Date.now()}}})));
 await page.goto(base+'/join?access=join',{waitUntil:'networkidle'});assert.equal(await page.getByLabel('رقم الموبايل',{exact:true}).inputValue(),'+12025550180');assert.equal(await page.getByLabel('موديل العربية',{exact:true}).inputValue(),'Kia');assert.equal(joinPosts,0);await check('Returning details prefill without submitting or creating another visit');
 await page.goto(base+'/loyalty?access=fixture',{waitUntil:'networkidle'});await page.getByLabel('الاسم الكامل',{exact:true}).fill('Test guest');await page.getByLabel('البريد الإلكتروني',{exact:true}).fill('test@example.test');await page.getByLabel('كلمة المرور · ١٢ حرف على الأقل',{exact:true}).fill('Test-password-12345');await page.getByRole('checkbox').check();await page.getByRole('button',{name:'اعمل حساب عميل',exact:true}).click();await page.getByRole('status').waitFor();await check('Customer account registration requires name/email/password and consent');
 await page.goto(base+'/?view=loyalty',{waitUntil:'networkidle'});const toggle=page.getByRole('switch',{name:'تفعيل برنامج الولاء',exact:true});await toggle.waitFor();assert.equal(await toggle.getAttribute('aria-checked'),'true');assert.equal(await page.locator('input[type=number]').count(),0);const target=page.getByLabel('الزيارات المكتملة لكل دورة',{exact:true});await target.fill('٠');assert.equal(await target.evaluate(e=>e.validity.patternMismatch),true);await target.fill('5');assert.equal(await target.inputValue(),'5');await check('Top loyalty switch and positive numeric text inputs');
 await page.goto(base+'/?view=counter',{waitUntil:'networkidle'});assert.ok(await page.locator('.order-card').count()<=8);await page.locator('.counter-column.preparing').getByRole('button',{name:'التالي',exact:true}).click();await check('Service queue pagination');
 await page.setViewportSize({width:390,height:844});await page.goto(base+'/?view=cashier',{waitUntil:'networkidle'});assert.equal(await page.locator('.recent-tickets>button').count(),8);await page.locator('.recent-panel').getByRole('button',{name:'التالي',exact:true}).click();await check('Reception ticket history pagination at 390px');
 assert.deepEqual(errors,[]);writeFileSync('artifacts/customer-browser/report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}catch(e){await page.screenshot({path:'artifacts/customer-browser/failure.png',fullPage:true});throw e;}finally{await browser.close();}
