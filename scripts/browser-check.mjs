import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3000';
mkdirSync('artifacts/browser',{recursive:true});
const report=[];const errors=[];
const context=await browser.newContext({viewport:{width:390,height:844}});const page=await context.newPage();
page.on('pageerror',e=>errors.push(e.message));
async function check(label){const dims=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dims.scroll<=dims.width+1,label+' horizontal overflow '+JSON.stringify(dims));report.push(label);}
try{
 await page.goto(base,{waitUntil:'networkidle'});await page.getByRole('heading',{name:'A clearer wait. A calmer business.'}).waitFor();
 await check('English landing at 390px');await page.screenshot({path:'artifacts/browser/landing-en-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Waiting list',exact:true}).click();await page.getByRole('button',{name:'Call next',exact:true}).click();await page.getByRole('heading',{name:'Your turn',exact:true}).waitFor();
 await page.getByRole('button',{name:'Noted, on my way',exact:true}).click();await page.getByRole('heading',{name:'On my way',exact:true}).waitFor();
 await page.getByRole('button',{name:'Start service',exact:true}).click();await page.getByRole('heading',{name:'Service started',exact:true}).waitFor();report.push('Waiting-list demo completes all four steps');
 await page.getByRole('button',{name:'العربية',exact:true}).click();assert.equal(await page.locator('html').getAttribute('dir'),'rtl');await page.setViewportSize({width:320,height:760});await check('Arabic RTL landing at 320px');await page.screenshot({path:'artifacts/browser/landing-ar-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'English',exact:true}).click();await page.setViewportSize({width:1440,height:1000});await check('English landing at 1440px');await page.screenshot({path:'artifacts/browser/landing-desktop.png',fullPage:true});
 await page.goto(base+'/auth',{waitUntil:'networkidle'});await page.setViewportSize({width:390,height:844});await check('Sign-in at 390px');await page.getByRole('button',{name:'Invited? Create your account',exact:true}).click();await page.getByRole('heading',{name:'Join your workspace',exact:true}).waitFor();
 await page.getByRole('button',{name:'العربية',exact:true}).click();await check('Arabic signup at 390px');await page.screenshot({path:'artifacts/browser/auth-ar-mobile.png',fullPage:true});
 // UI-only fixtures; actual domain/SQL authorization is exercised separately by npm test.
 let role='owner';let version=0;
 const workspace={business:{name:'Ranna Service Centre',nameAr:'مركز خدمة رنّة',branch:'Cairo',pickup:'Collect at desk 2 · الاستلام من شباك ٢',configured:true,waitlist:true,loyalty:false,target:8},tickets:[{id:'ticket-fixture',number:1,name:'Test customer',reference:'JOB-001',note:'Example job',status:'preparing',createdAt:Date.now()-60000}],guests:[],members:[],activities:[],nextTicket:2,nextGuest:1,requests:[]};
 await page.route('**/api/workspace',async route=>{await route.fulfill({json:{workspace,version:version++,role,tokens:{'ticket-fixture':'test-ui-token'}}});});
 await page.route('**/api/staff',async route=>{await route.fulfill({json:{members:[]}});});
 await page.goto(base+'/?view=settings',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Team access',exact:true}).waitFor();await check('Owner settings and team management at 390px');await page.screenshot({path:'artifacts/browser/settings-mobile.png',fullPage:true});
 await page.getByRole('button',{name:'Open menu',exact:true}).click();await page.keyboard.press('Escape');await page.getByRole('button',{name:'Open menu',exact:true}).waitFor();report.push('Mobile drawer opens and closes by Escape');
 await page.getByRole('button',{name:'العربية',exact:true}).click();await page.setViewportSize({width:320,height:760});await check('Arabic owner settings at 320px');
 role='cashier';await page.goto(base+'/?view=overview',{waitUntil:'networkidle'});await page.getByRole('button',{name:'افتح شاشتي',exact:true}).click();await page.getByRole('heading',{name:'تذكرة استلام جديدة',exact:true}).waitFor();await check('Arabic restricted check-in at 320px');assert.equal(await page.getByRole('button',{name:'الإعدادات',exact:true}).count(),0);
 report.push('Cashier restricted navigation hides owner settings');
 await page.screenshot({path:'artifacts/browser/checkin-ar-mobile.png',fullPage:true});
 const customer={...workspace,tickets:[{...workspace.tickets[0],name:'',note:'',reference:'',status:'ready',readyAt:Date.now()}],activities:[],members:[],requests:[]};
 await page.route('**/api/ticket?**',async route=>{assert.ok(route.request().url().includes('access=ui-test'));if(route.request().method()==='POST'){const input=route.request().postDataJSON();assert.equal(input.command.action,'alert.acknowledge');customer.tickets[0].acknowledgedAt=Date.now();}await route.fulfill({json:{workspace:customer,version:version++}});});
 await page.route('**/api/alerts?**',async route=>{await route.fulfill({json:{enabled:false,publicKey:null}});});
 await page.goto(base+'/?view=ticket&id=ticket-fixture&access=ui-test',{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'تمام، جاي',exact:true}).click();await page.getByText('تمام. مستنيينك!',{exact:true}).waitFor();
 await check('Anonymous Arabic ticket acknowledgement at 320px');assert.ok(!(await page.locator('body').innerText()).includes('Test customer'));
 await page.screenshot({path:'artifacts/browser/customer-ar-mobile.png',fullPage:true});
 report.push('Customer API preserves ticket capability and acknowledgement is separate from collection');
 assert.deepEqual(errors,[]);writeFileSync('artifacts/browser/report.json',JSON.stringify({checks:report,errors,fixtureNote:'Staff UI checks use mocked API data; not a live Supabase auth test.'},null,2));console.log(JSON.stringify(report,null,2));
}catch(e){await page.screenshot({path:"artifacts/browser/failure.png",fullPage:true});console.error((await page.locator("body").innerText()).slice(0,4000));throw e;}finally{await browser.close();}
