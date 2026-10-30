import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3002';
const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
const checks=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
mkdirSync('artifacts/pinned-journey',{recursive:true});
async function position(progress){
 await page.evaluate(progress=>{const story=document.querySelector('.rnp-journey'),stage=document.querySelector('.rnp-scene-stage'),header=document.querySelector('.rnp-header');window.scrollTo({top:story.getBoundingClientRect().top+scrollY-header.offsetHeight+(story.offsetHeight-stage.offsetHeight)*progress,behavior:'instant'});},progress);
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 return page.evaluate(()=>({top:document.querySelector('.rnp-scene-stage').getBoundingClientRect().top,header:document.querySelector('.rnp-header').offsetHeight,active:[...document.querySelectorAll('.rnp-scene')].findIndex(p=>p.getAttribute('aria-hidden')==='false'),transforms:[...document.querySelectorAll('.rnp-scene')].map(p=>p.style.transform)}));
}
async function fit(){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow');}
try{
 await page.goto(base,{waitUntil:'networkidle'});await page.waitForFunction(()=>document.querySelector('.rnp-journey').dataset.pinned==='true');await page.evaluate(()=>document.fonts.ready);
 const first=await position(.2);assert.equal(first.active,0);assert.ok(Math.abs(first.top-first.header)<2);await page.screenshot({path:'artifacts/pinned-journey/checkin-desktop.png',animations:'disabled'});
 const second=await position(.52);assert.equal(second.active,1);assert.ok(Math.abs(second.top-first.top)<2);
 const third=await position(.9);assert.equal(third.active,2);assert.ok(Math.abs(third.top-first.top)<2);await page.screenshot({path:'artifacts/pinned-journey/handover-desktop.png',animations:'disabled'});checks.push('Desktop viewport stays pinned through three illustrated chapters');
 await position(.91/3);
 const boundary=await page.evaluate(()=>{const panels=document.querySelectorAll('.rnp-scene');return{previous:panels[0].getBoundingClientRect().bottom,next:panels[1].getBoundingClientRect().top};});
 assert.ok(Math.abs(boundary.previous-boundary.next)<2);checks.push('Transition panels share an edge without overlapping text');
 const reversed=await position(.2);assert.deepEqual(reversed.transforms,first.transforms);checks.push('Scrolling backward restores the exact same scene without timer resets');
 const released=await position(1.02);assert.ok(released.top<released.header-2);checks.push('Walkthrough releases back to page scrolling after completion');
 await page.evaluate(()=>document.querySelector('[data-scene-target="1"]').click());await page.waitForFunction(()=>document.querySelector('[data-scene-target="1"]').getAttribute('aria-current')==='step');
 await page.locator('.rnp-scene-skip').click();await page.waitForURL('**/#businesses');assert.equal(await page.evaluate(()=>document.activeElement.id),'businesses');checks.push('Chapter navigation and keyboard-focusable skip exit work');
 await page.locator('.rnp-header a[href="#pricing"]').click();await page.waitForURL('**/#pricing');
 assert.ok(await page.locator('.pricing-card').evaluateAll(cards=>cards.every(card=>getComputedStyle(card).opacity==='1'&&card.getAnimations().length===0)));checks.push('Newly visible pricing content never disappears into an entry animation');
 await page.setViewportSize({width:320,height:800});await page.waitForFunction(()=>document.querySelector('.rnp-journey').dataset.pinned==='true');await fit();
 for(const progress of [.2,.52,.9]){await position(progress);assert.ok(await page.evaluate(()=>{const pane=document.querySelector('.rnp-scene-panels').getBoundingClientRect(),active=document.querySelector('.rnp-scene[aria-hidden=false] .rnp-scene-inner').getBoundingClientRect();return active.top>=pane.top-1&&active.bottom<=pane.bottom+1;}),'Mobile scene must fit inside the pin');}
 await page.screenshot({path:'artifacts/pinned-journey/handover-ar-mobile.png',animations:'disabled'});checks.push('Arabic 320px scenes and illustrations fit without clipping');
 await page.setViewportSize({width:320,height:568});await page.waitForFunction(()=>!document.querySelector('.rnp-journey').hasAttribute('data-pinned'));await fit();
 assert.ok(await page.locator('.rnp-scene').evaluateAll(panels=>panels.every(panel=>!panel.inert&&!panel.hasAttribute('aria-hidden'))));checks.push('Short screens use a complete naturally scrolling walkthrough');
 await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await page.waitForFunction(()=>!document.querySelector('.rnp-journey').hasAttribute('data-pinned'));
 assert.ok(await page.locator('.rnp-scene').evaluateAll(panels=>panels.every(panel=>getComputedStyle(panel).opacity==='1'&&getComputedStyle(panel).transform==='none'&&!panel.inert)));checks.push('Reduced motion removes pinning and exposes all chapters');
 await page.emulateMedia({reducedMotion:'no-preference'});await page.getByRole('button',{name:'English',exact:true}).click();await page.setViewportSize({width:1440,height:1000});await page.waitForFunction(()=>document.querySelector('.rnp-journey').dataset.pinned==='true');await position(.52);await fit();await page.screenshot({path:'artifacts/pinned-journey/team-en-desktop.png',animations:'disabled'});checks.push('Language and viewport changes recalculate pin geometry');
 const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});const plain=await nojs.newPage();await plain.goto(base);assert.equal(await plain.locator('.rnp-scene').count(),3);assert.ok(!await plain.locator('.rnp-journey').getAttribute('data-pinned'));await nojs.close();checks.push('No-JavaScript fallback keeps all illustrated chapters');
 assert.deepEqual(errors,[]);writeFileSync('artifacts/pinned-journey/report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify(checks,null,2));
}finally{await browser.close();}
