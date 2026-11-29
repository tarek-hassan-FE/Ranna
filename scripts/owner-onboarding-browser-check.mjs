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
  await route.fulfill({json:{workspace:state,version,role,tokens:{},planAccess:{selected_plan:'starter',staffLimit:3}}});return;
 }
 await route.fulfill({json:{members:[],roles:[],requests:[],total:1,enabled:false}});
});
const next=()=>page.locator('.onboarding-next').click();
async function check(name){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');checks.push(name);}
try {
  const name = page.locator('input[name="name"]');
  const branch = page.locator('input[name="branch"]');
  await page.goto(base + '/?view=overview');
  await name.waitFor();
  await next();
  assert.equal(state.business.setupDraft, undefined);
  await name.fill('بلو باي');
  await next();
  await branch.waitFor();
  assert.equal(state.business.name, 'Your business');
  assert.equal(state.business.configured, false);
  assert.equal(state.business.setupDraft.name, 'بلو باي');
  await page.reload();
  await branch.waitFor();
  assert.equal(await page.locator('h1').evaluate(el => el === document.activeElement), true);
  await page.locator('.onboarding-back').click();
  assert.equal(await name.inputValue(), 'بلو باي');
  await next();
  await branch.fill('المعادي');
  fail = true;
  await next();
  await page.locator('.onboarding-error').waitFor();
  assert.equal(await branch.inputValue(), 'المعادي');
  fail = false;
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await check(`Branch question at ${width}px`);
  }
  await page.locator('.language-button').click();
  assert.equal(await page.locator('.owner-onboarding').getAttribute('dir'), 'ltr');
  assert.equal(await branch.inputValue(), 'المعادي');
  await check('Language change preserves the branch answer');
  await next();
  await page.getByRole('radio', {name: 'I’ll handle check-in', exact:true}).check();
  await next();
  await page.getByRole('radio', {name: 'No, we can start without one', exact:true}).check();
  await next();
  await page.getByRole('button', {name:'Finish setup', exact:true}).click();
  await page.getByRole('button', {name:'Go to overview', exact:true}).click();
  await page.locator('.app-shell').waitFor();
  assert.equal(state.business.configured, true);
  assert.equal(state.business.joinEnabled, true);
  assert.equal(state.business.returnEnabled, false);
  await page.reload();
  await page.locator('.app-shell').waitFor();
  await check('Completion persists after refresh');
  state = emptyWorkspace('car_wash');
  version++;
  role = 'cashier';
  await page.goto(base + '/?view=shift');
  await page.locator('.app-shell').waitFor();
  assert.equal(await page.locator('.owner-onboarding').count(), 0);
  await check('Staff open My shift directly');
  assert.deepEqual(errors, []);
  writeFileSync('artifacts/owner-onboarding/report.json', JSON.stringify({ checks, errors }, null, 2));
  console.log(JSON.stringify({ passed: checks.length, checks }));
} finally {
  await browser.close();
}
