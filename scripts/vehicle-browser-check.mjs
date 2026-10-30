import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyWorkspace,customerWorkspace,publicBusiness} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
import {joinSchema} from '../lib/vehicle.ts';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3000';
mkdirSync('artifacts/vehicle-browser',{recursive:true});
let state=emptyWorkspace('car_wash');state.business.configured=true;state.business.joinEnabled=true;state.business.loyalty=true;let version=1;
const change=command=>{state=applyCommand(state,command,crypto.randomUUID());version++;};
change({action:'employee.create',name:'Ali'});change({action:'employee.create',name:'Mona'});
change({action:'member.create',name:'Customer',phone:'01012345678'});
change({action:'loyalty.configure',program:{target:3,milestones:[{visit:1,note:'Offer tyre shine'}],startAt:null,endAt:null,validityDays:90}});
change({action:'promotion.configure',promotion:{enabled:true,title:'Explore detailing',description:'Ask reception about interior detailing.',url:'https://example.com/detailing',startAt:null,endAt:null}});
const checks=[],errors=[];
const context=await browser.newContext({viewport:{width:390,height:844}});await context.addInitScript(()=>{if(!localStorage.getItem('ranna-language-v2'))localStorage.setItem('ranna-language-v2','en');});const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
const wid=crypto.randomUUID();const tokens=()=>Object.fromEntries([...state.tickets,...state.guests].map(item=>[item.id,'fixture:'+item.id]));
await page.route('**/api/workspace',async route=>{
 try{if(route.request().method()==='POST'){const data=route.request().postDataJSON();state=applyCommand(state,data.command,data.requestId);version++;}await route.fulfill({json:{workspace:state,version,role:'owner',tokens:tokens(),joinAccess:'public-fixture'}});}catch(e){await route.fulfill({status:409,json:{error:e.message}});}
});
await page.route('**/api/staff',route=>route.fulfill({json:{members:[]}}));
await page.route('**/api/join?*',async route=>{
 if(route.request().method()==='GET'){await route.fulfill({json:{business:publicBusiness(state)}});return;}
 const {requestId,details}=route.request().postDataJSON();state=applyCommand(state,{action:'guest.join',id:requestId,...joinSchema.parse(details)},requestId);version++;
 await route.fulfill({json:{url:`/?view=guest&id=${requestId}&access=${encodeURIComponent('fixture:'+requestId)}`}});
});
await page.route('**/api/ticket?*',async route=>{
 const id=new URL(route.request().url()).searchParams.get('access').slice('fixture:'.length);
 if(route.request().method()==='POST'){const data=route.request().postDataJSON();state=applyCommand(state,data.command,data.requestId);version++;}
 await route.fulfill({json:{workspace:customerWorkspace(state,{workspace:wid,id,kind:'guest',exp:Date.now()+100000}),version}});
});
await page.route('**/api/alerts?*',route=>route.fulfill({json:{enabled:false}}));
async function check(name){const dims=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dims.scroll<=dims.width+1,name+' overflow '+JSON.stringify(dims));checks.push(name);}
try{
 await page.goto(base+'/join?access=public-fixture',{waitUntil:'networkidle'});
 await page.getByLabel('Phone number',{exact:true}).fill('01012345678');
 await page.getByRole('button',{name:'Join waiting list',exact:true}).click();await page.locator('.join-error').waitFor();assert.equal(state.guests.length,0);checks.push('Customer intake requires vehicle identification');
 await page.getByLabel('License plate',{exact:true}).fill('أ ب ١٢٣');await page.getByRole('button',{name:'Join waiting list',exact:true}).click();
 await page.getByRole('heading',{name:'Your place is saved',exact:true}).waitFor();const customerUrl=page.url();assert.ok(customerUrl.includes('access='));assert.equal(state.guests[0].plate,'أ ب 123');await check('QR intake returns a private tracking page at 390px');
 await page.getByRole('heading',{name:'Explore detailing',exact:true}).waitFor();assert.equal(await page.getByRole('link',{name:'Explore this offer',exact:true}).getAttribute('referrerpolicy'),'no-referrer');checks.push('Customer offer uses owner content and no-referrer link');
 await page.goto(base+'/?view=waitlist',{waitUntil:'networkidle'});
 let employees=page.getByRole('combobox',{name:'Employee in rotation order',exact:true});await employees.selectOption(state.employees[0].id);await page.getByRole('button',{name:'Assign to this car/order',exact:true}).click();
 await page.getByText('Employee assigned',{exact:true}).waitFor();assert.equal(state.guests[0].employeeId,state.employees[0].id);
 const optionNames=await employees.locator('option').allTextContents();assert.ok(optionNames[1].includes('Mona'));assert.ok(optionNames[2].includes('Ali'));assert.equal(await employees.locator('option').nth(2).evaluate(el=>el.disabled),true,await employees.evaluate(el=>el.outerHTML));checks.push('Manager dropdown reorders rotation and disables busy employee');
 await page.getByRole('combobox',{name:'Confirm customer’s loyalty card',exact:true}).selectOption(state.members[0].id);await page.getByRole('button',{name:'Confirm card link',exact:true}).click();await page.getByText(/Next completed visit \(1\)/).waitFor();
 await page.getByRole('button',{name:'Call vehicle',exact:true}).click();await page.getByRole('button',{name:'Start service',exact:true}).waitFor();assert.ok(state.guests[0].deadlineAt);await page.getByRole('button',{name:'Start service',exact:true}).click();await page.getByRole('button',{name:'Vehicle ready',exact:true}).waitFor();assert.equal(state.tickets[0].employeeId,state.guests[0].employeeId);checks.push('Call captures deadline; service order retains employee mapping');
 await check('Vehicle operations at 390px');await page.screenshot({path:'artifacts/vehicle-browser/operations-en.png',fullPage:true});
 await page.getByRole('button',{name:'Vehicle ready',exact:true}).click();await page.getByRole('button',{name:'Complete & hand over',exact:true}).click();await page.getByRole('heading',{name:'No vehicles here yet',exact:true}).waitFor();assert.equal(state.members[0].stamps,1);assert.equal(state.guests[0].status,'completed');checks.push('Completion earns one visit and preserves milestone note');
 await page.goto(customerUrl,{waitUntil:'networkidle'});await page.getByRole('heading',{name:'All done. See you next time!',exact:true}).waitFor();await page.getByText(/Your loyalty progress/).waitFor();assert.ok(!(await page.locator('body').innerText()).includes('Offer tyre shine'));checks.push('Original customer link shows completion and progress without staff notes');
 await page.goto(base+'/?view=settings',{waitUntil:'networkidle'});
 const waitSection=page.locator('.vehicle-settings > section').filter({has:page.getByRole('heading',{name:'Waiting and online check-in',exact:true})});await waitSection.getByRole('spinbutton').fill('7');await waitSection.getByRole('combobox').selectOption('auto');await waitSection.getByRole('button',{name:'Save waiting rules',exact:true}).click();await page.getByText('Waiting policy saved',{exact:true}).waitFor();assert.equal(state.business.waitPolicy.graceMinutes,7);assert.equal(state.business.waitPolicy.mode,'auto');checks.push('Owner saves arrival allowance and automatic skipping');
 await page.goto(base+'/?view=loyalty',{waitUntil:'networkidle'});
 const loyalty=page.locator('.vehicle-settings > section').filter({has:page.getByRole('heading',{name:'Loyalty program',exact:true})});await loyalty.getByLabel('Visit 2 note',{exact:true}).fill('Offer interior clean');await loyalty.getByRole('button',{name:'Save loyalty program',exact:true}).click();await page.getByText('Program saved; existing cycles keep their rules',{exact:true}).waitFor();assert.ok(state.business.program.milestones.some(n=>n.visit===2));assert.equal(state.members[0].program.version,1);checks.push('Owner saves milestone instructions without replacing earned-cycle rules');
 await page.goto(base+'/?view=settings',{waitUntil:'networkidle'});
 const offers=page.locator('.vehicle-settings > section').filter({has:page.getByRole('heading',{name:'Offer on customer waiting page',exact:true})});await offers.getByLabel('Offer title',{exact:true}).fill('Premium detailing');await offers.getByRole('button',{name:'Save offer',exact:true}).click();await page.getByText('Customer offer saved',{exact:true}).waitFor();assert.equal(state.business.promotion.title,'Premium detailing');checks.push('Owner updates customer promotion');
 await page.setViewportSize({width:320,height:760});await page.getByRole('button',{name:'العربية',exact:true}).click();await check('Arabic owner configuration at 320px');await page.screenshot({path:'artifacts/vehicle-browser/settings-ar.png',fullPage:true});
 assert.deepEqual(errors,[]);writeFileSync('artifacts/vehicle-browser/report.json',JSON.stringify({checks,errors,fixtureNote:'UI uses API fixtures backed by the real domain model. SQL is tested separately in PGlite; this is not live Supabase auth.'},null,2));console.log(JSON.stringify(checks,null,2));
}catch(e){await page.screenshot({path:'artifacts/vehicle-browser/failure.png',fullPage:true});console.error((await page.locator('body').innerText()).slice(0,4500));throw e;}finally{await browser.close();}
