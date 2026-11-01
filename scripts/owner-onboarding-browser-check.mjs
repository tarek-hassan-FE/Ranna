// Synthetic API fixtures only: never provisions a real owner or writes provider data.
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE});
const page=await browser.newPage({viewport:{width:390,height:844}});
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3011';
let state=emptyWorkspace('car_wash'),version=1,role='owner',fail=false;
mkdirSync('artifacts/owner-onboarding',{recursive:true});
const checks=[],errors=[];
page.on('pageerror',error=>errors.push(error.stack||error.message));
await page.route('**/api/**',async route=>{
 const url=new URL(route.request().url());
 if(url.pathname==='/api/workspace'){
  if(route.request().method()==='POST'){
   if(fail){await route.fulfill({status:503,json:{error:'Synthetic save failure'}});return;}
   const data=route.request().postDataJSON();state=applyCommand(state,data.command,data.requestId);version++;
  }
  await route.fulfill({json:{workspace:state,version,role,tokens:{},planAccess:{premium:false,selected_plan:'starter',used:0,limit:300,staffLimit:3,period:'2026-11',resetsAt:'2026-12-01T00:00:00Z'}}});return;
 }
 await route.fulfill({json:{members:[],roles:[],requests:[],total:1,enabled:false}});
});
const next=()=>page.locator('.onboarding-next').click();
async function check(name){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');checks.push(name);}
try{
 await page.goto(base+'/?view=overview');await page.locator('.owner-onboarding').waitFor();
 await check('New owner sees full-screen setup before dashboard');
 assert.equal(await page.locator('.app-shell').count(),0);
 await page.evaluate(()=>Promise.all(document.querySelector(".onboarding-step").getAnimations().map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'/tmp/ranna-onboarding-welcome.png',fullPage:true});
 await next();await page.locator('.onboarding-fields input').first().waitFor();
 await next();assert.equal(state.business.onboarding.step,1); // Native validation keeps empty form in place.
 const inputs=page.locator('.onboarding-fields input');await inputs.nth(0).fill('Shine Auto');await inputs.nth(1).fill('شاين');await inputs.nth(2).fill('المعادي');
 await next();await page.locator('.onboarding-feature-note').waitFor();
 assert.equal(await page.locator('input[type=radio]').count(),0);
 await page.locator('.onboarding-fields input').fill('الاستلام من الاستقبال');
 await next();await page.locator('.onboarding-choice').first().waitFor();
 await page.locator('input[type=checkbox]').nth(1).check();
 await page.evaluate(()=>Promise.all(document.querySelector(".onboarding-step").getAnimations().map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'artifacts/owner-onboarding/waiting-ar-390.png',fullPage:true});
 await page.reload();await page.locator('.onboarding-choice').first().waitFor();
 assert.equal(state.business.configured,false);await check('Refresh resumes persisted waiting step');
 // Both the queue and entrance QR are independent of the always-available ticket flow.
 await page.locator('input[type=checkbox]').nth(0).uncheck();
 assert.equal(await page.locator('input[type=checkbox]').nth(1).isDisabled(),true);
 await page.locator('input[type=checkbox]').nth(0).check();await page.locator('input[type=checkbox]').nth(1).check();
 fail=true;await next();await page.locator('.onboarding-error').waitFor();assert.equal(await page.locator('input[type=checkbox]').nth(1).isChecked(),true);await check('Failed save retains answers and displays retry feedback');fail=false;
 await next();await page.locator('.onboarding-options').waitFor();
 await page.locator('.onboarding-fields input:not([type=radio])').fill('8');
 await page.locator('input[type=radio]').nth(1).check();
 await next();await page.locator('.onboarding-fields input').first().waitFor();
 for(const [i,value] of ['٣٠','60','20'].entries())await page.locator('.onboarding-fields input').nth(i).fill(value);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});await check(`Timing settings at ${width}px`);if(width===390){await page.evaluate(()=>Promise.all(document.querySelector(".onboarding-step").getAnimations().map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'artifacts/owner-onboarding/timing-ar-390.png',fullPage:true});}}
 await next();await page.locator('.onboarding-choice').first().waitFor();await check('Predefined role permissions are visible');await next();await page.locator('.onboarding-review').waitFor();assert.equal(await page.locator('h1').evaluate(el=>el===document.activeElement),true);
 await page.reload();await page.locator('.onboarding-review').waitFor();assert.equal(state.business.onboarding.operations.serviceMinutes,30);assert.equal(state.business.onboarding.waitPolicy.graceMinutes,8);await check('New preferences resume after refresh without going live early');
 assert.equal(state.business.joinEnabled,undefined);
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:844});await check(`Arabic review at ${width}px`);}
 mkdirSync('artifacts/owner-onboarding',{recursive:true});await page.setViewportSize({width:390,height:844});await page.evaluate(()=>Promise.all(document.querySelector(".onboarding-step").getAnimations().map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'artifacts/owner-onboarding/review-ar-390.png',fullPage:true});
 await page.locator('.onboarding-back').click();assert.equal(await page.locator('.onboarding-choice input:checked').count(),4);await next();await page.locator('.onboarding-review').waitFor();
 await page.locator('.language-button').click();assert.equal(await page.locator('.owner-onboarding').getAttribute('dir'),'ltr');await check('Language changes preserve setup answers');
 await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>Promise.all(document.querySelector(".onboarding-step").getAnimations().map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'artifacts/owner-onboarding/review-en-desktop.png',fullPage:true});
 await next();await page.locator('.app-shell').waitFor();assert.equal(state.business.configured,true);assert.equal(state.business.waitlist,true);assert.equal(state.business.joinEnabled,true);assert.equal(state.business.operations.serviceMinutes,30);assert.equal(state.business.waitPolicy.mode,'auto');
 await page.reload();await page.locator('.app-shell').waitFor();assert.equal(await page.locator('.owner-onboarding').count(),0);await check('Completion persists and refresh never reopens setup');
 state=emptyWorkspace('car_wash');version++;role='cashier';await page.goto(base+'/?view=cashier');await page.locator('.app-shell').waitFor();assert.equal(await page.locator('.owner-onboarding').count(),0);await check('Staff never enter owner onboarding');
 role='owner';version++;await page.emulateMedia({reducedMotion:'reduce'});await page.goto(base+'/?view=overview');await page.locator('.owner-onboarding').waitFor();assert.equal(await page.locator('.onboarding-step').evaluate(el=>getComputedStyle(el).animationName),'none');await check('Reduced motion disables step animation');
 state={...emptyWorkspace('car_wash'),business:{...emptyWorkspace('car_wash').business,onboarding:{step:4,waitlist:false,completed:false}}};version++;await page.reload();await page.getByText('No queue, no arrival deadline').waitFor();assert.equal(await page.locator('input[type=radio]').count(),0);await next();await page.getByLabel(/^Typical service duration/).waitFor();await check('Waiting-off businesses continue without irrelevant arrival controls');
 assert.deepEqual(errors,[]);writeFileSync('artifacts/owner-onboarding/report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}finally{await browser.close();}
