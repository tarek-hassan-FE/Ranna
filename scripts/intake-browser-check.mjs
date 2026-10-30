import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyWorkspace,customerWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
const context=await browser.newContext({viewport:{width:320,height:800}});const page=await context.newPage();
let state=emptyWorkspace('car_wash');Object.assign(state.business,{configured:true,joinEnabled:true,loyalty:true});let version=1;let role='owner';
const checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3000';
mkdirSync('artifacts/intake-browser',{recursive:true});
await page.route('**/api/workspace',async route=>{try{if(route.request().method()==='POST'){const data=route.request().postDataJSON();state=applyCommand(state,data.command,data.requestId);version++;}await route.fulfill({json:{workspace:state,version,role,joinAccess:'fixture-join',tokens:Object.fromEntries(state.tickets.map(t=>[t.id,'fixture-'+t.id]))}});}catch(e){await route.fulfill({status:409,json:{error:e.message}});}});
await page.route('**/api/staff',route=>route.fulfill({json:{members:[]}}));
await page.route('**/api/alerts?*',route=>route.fulfill({json:{enabled:false}}));
await page.route('**/api/ticket?*',async route=>{const id=new URL(route.request().url()).searchParams.get('access').slice('fixture-'.length);if(route.request().method()==='POST'){const d=route.request().postDataJSON();state=applyCommand(state,d.command,d.requestId);version++;}await route.fulfill({json:{workspace:customerWorkspace(state,{workspace:crypto.randomUUID(),kind:'ticket',id,exp:Date.now()+10000}),version}});});
await page.route('**/api/join?*',route=>route.fulfill({json:{business:state.business}}));
async function check(name){const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+1,name+' overflow '+JSON.stringify(size));checks.push(name);}
try {
 await page.goto(base+'/auth',{waitUntil:'networkidle'});assert.equal(await page.locator('html').getAttribute('dir'),'rtl');await page.getByRole('button',{name:'جديد هنا؟ اعمل حسابك'}).click();assert.equal(await page.locator('[name=businessType] option:not([disabled])').count(),1);await check('Arabic auth and one business category at 320px');
 await page.goto(base+'/?view=cashier',{waitUntil:'networkidle'});assert.equal(await page.locator('input[name=phone]').count(),0);await page.locator('input[name=name]').fill('Optional staff name');await page.locator('textarea[name=note]').fill('Private staff note');await page.getByRole('button',{name:'إنشاء التذكرة',exact:true}).click();await page.locator('.issued-number').waitFor();assert.equal(state.tickets.length,1);assert.equal(state.tickets[0].phone,undefined);await check('Staff creates QR without phone or vehicle at 320px');await page.screenshot({path:'artifacts/intake-browser/reception-320.png',fullPage:true});
 const id=state.tickets[0].id;await page.goto(base+`/?view=ticket&id=${id}&access=fixture-${id}`,{waitUntil:'networkidle'});await page.getByRole('heading',{name:'سجّل بيانات عربيتك'}).waitFor();await page.getByLabel('رقم الموبايل',{exact:true}).fill('01012345678');await page.getByLabel('موديل العربية',{exact:true}).fill('Corolla');await page.getByRole('button',{name:'احفظ وتابع عربيتك'}).click();await page.locator('.pickup-intake').waitFor({state:'detached'});assert.equal(state.tickets[0].phone,'+201012345678');assert.equal(state.tickets[0].note,'Private staff note');assert.ok(!(await page.locator('body').innerText()).includes('Private staff note'));await check('Customer QR intake then private tracking at 320px');
 await page.goto(base+'/?view=waitlist',{waitUntil:'networkidle'});await page.locator('.vehicle-join-qr').waitFor();assert.equal(await page.locator('input[name=phone]').count(),0);await check('Waiting list provides guest QR instead of staff intake');
 await page.goto(base+'/?view=loyalty',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'قواعد برنامج الولاء'}).waitFor();assert.equal(await page.locator('input[name=phone]').count(),0);assert.equal(await page.getByRole('heading',{name:'اعمل كارت عميل'}).count(),0);await check('Loyalty page has rules and no new customer card');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});await page.goto(base+'/?view=overview',{waitUntil:'networkidle'});await page.locator('.owner-stats').waitFor();await check(`Owner statistics and chart at ${width}px`);if(width===320)await page.screenshot({path:'artifacts/intake-browser/dashboard-320.png',fullPage:true});}
 role='operator';await page.setViewportSize({width:320,height:800});await page.goto(base+'/?view=overview',{waitUntil:'networkidle'});await page.locator('.work-tabs').waitFor();await page.locator('.work-tabs').getByRole('button',{name:/فريق الخدمة/}).click();await page.locator('.counter-board').waitFor();assert.equal(await page.getByRole('button',{name:'الإعدادات',exact:true}).count(),0);await check('Combined staff automatically land on reception and switch service tabs at 320px');await page.screenshot({path:'artifacts/intake-browser/service-320.png',fullPage:true});
 assert.deepEqual(errors,[]);writeFileSync('artifacts/intake-browser/report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
} finally {await browser.close();}
