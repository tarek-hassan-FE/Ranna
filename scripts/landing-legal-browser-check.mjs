import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const base=process.env.BROWSER_TEST_URL||'http://127.0.0.1:3002';
const context=await browser.newContext({viewport:{width:320,height:800}});
const page=await context.newPage(),checks=[],errors=[];
page.on('pageerror',error=>errors.push(error.message));
mkdirSync('artifacts/landing-legal',{recursive:true});
const fit=async label=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflows');checks.push(label);};
const settled=async()=>{
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.waitForFunction(()=>document.getAnimations().filter(animation=>animation.timeline===document.timeline).every(animation=>animation.playState!=='running'));
};
try{
 const nonces=new Set();
 for(const path of ['/privacy','/privacy?lang=en','/terms','/terms?lang=en']){
  const response=await context.request.get(base+path);assert.equal(response.status(),200);
  const headers=response.headers(),policy=headers['content-security-policy']||'';
  assert.match(policy,/nonce-/);assert.match(headers['cache-control']||'',/no-store/);nonces.add(policy.match(/nonce-([^']+)/)[1]);
 }
 assert.equal(nonces.size,4);checks.push('Public bilingual legal routes have unique nonce CSP and no-store headers');
 await page.goto(base,{waitUntil:'networkidle'});
 assert.equal(await page.locator('.rnp-story-step').count(),3);await fit('Arabic scroll story and expanded footer at 320px');
 await page.locator('.rnp-site-footer').scrollIntoViewIfNeeded();
 assert.ok(await page.locator('.rnp-site-footer').evaluate(e=>e.offsetHeight>600));
 assert.equal(await page.locator('.rnp-site-footer a[href="mailto:tarekhassan3874@gmail.com"]').count(),1);
 await settled();await page.screenshot({path:'artifacts/landing-legal/footer-ar-mobile.png',animations:'disabled'});
 await page.locator('.rnp-site-footer a[href="/privacy"]').click();await page.getByRole('heading',{name:'سياسة الخصوصية',exact:true}).waitFor();
 assert.ok((await page.locator('main').innerText()).includes('مشروع تجريبي غير مسجّل'));
 await fit('Arabic privacy notice at 320px');
 assert.equal(await page.locator('a[href="mailto:tarekhassan3874@gmail.com"]').count(),2);
 await page.getByRole('link',{name:'English',exact:true}).click();await page.getByRole('heading',{name:'Privacy notice',exact:true}).waitFor();
 assert.equal(await page.locator('.rnp-legal').getAttribute('dir'),'ltr');
 assert.ok((await page.locator('main').innerText()).includes('Frankfurt, Germany'));
 assert.ok((await page.locator('main').innerText()).includes('general automatic deletion schedule'));
 await fit('English privacy notice and truthful retention disclosure');
 await page.goto(base+'/terms',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'شروط الاستخدام',exact:true}).waitFor();await fit('Arabic terms at 320px');
 await page.goto(base+'/terms?lang=en',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Terms of use',exact:true}).waitFor();
 assert.ok((await page.locator('main').innerText()).includes('no card collection or automatic charge'));
 await page.screenshot({path:'artifacts/landing-legal/terms-en-mobile.png',animations:'disabled'});checks.push('Terms match unregistered pilot and disabled billing');
 await page.goto(base,{waitUntil:'networkidle'});await page.getByRole('button',{name:'English',exact:true}).click();await page.setViewportSize({width:1440,height:1000});
 const cards=page.locator('.rnp-story-step');
 await cards.nth(1).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await page.waitForFunction(()=>document.querySelectorAll('.rnp-story-step')[1].dataset.active==='true');
 assert.equal(await page.locator('.rnp-story-count').innerText(),'02');
 await cards.nth(2).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await page.waitForFunction(()=>document.querySelectorAll('.rnp-story-step')[2].dataset.active==='true');
 assert.equal(await page.locator('.rnp-story-count').innerText(),'03');checks.push('Scroll position drives story steps and progress');
 await page.locator('.rnp-header a[href="#pricing"]').click();await page.waitForURL('**/#pricing');
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'pricing');
 const bounds=await page.locator('#pricing').boundingBox();assert.ok(bounds.y>=70&&bounds.y<180);checks.push('Eased anchor scrolling finishes below sticky header and moves focus');
 await page.evaluate(()=>document.querySelector('.rnp-header a[href="#how"]').click());await page.waitForFunction(()=>Math.abs(document.querySelector('#pricing').getBoundingClientRect().top-130)>30);
 await page.keyboard.press('Escape');
 const position=await page.evaluate(async()=>{await new Promise(requestAnimationFrame);return scrollY;});
 const next=await page.evaluate(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);return scrollY;});
 assert.ok(Math.abs(next-position)<2);checks.push('Escape interrupts scrolling without locking the page');
 await page.locator('.rnp-site-footer').scrollIntoViewIfNeeded();await fit('English expanded footer at 1440px');await settled();await page.screenshot({path:'artifacts/landing-legal/footer-en-desktop.png',animations:'disabled'});
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).scrollBehavior),'auto');
 assert.equal(await page.locator('.rnp-hero-art').evaluate(e=>getComputedStyle(e).transform),'none');
 assert.equal(await page.locator('.rnp-story-step').first().evaluate(e=>getComputedStyle(e).opacity),'1');checks.push('Reduced motion removes parallax and keeps every story readable');
 await page.goto(base+'/auth?signup=1',{waitUntil:'networkidle'});await page.getByRole('heading',{name:'Create your account',exact:true}).waitFor();
 for(const name of ['Privacy notice','Terms of use']){const link=page.getByRole('link',{name,exact:true});assert.equal(await link.getAttribute('target'),'_blank');assert.match(await link.getAttribute('rel'),/noreferrer/);assert.ok(!(await link.getAttribute('href')).includes('access='));}
 await page.setViewportSize({width:320,height:800});await fit('Signup policy links preserve form and do not carry ticket capabilities');
 assert.deepEqual(errors,[]);writeFileSync('artifacts/landing-legal/report.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify(checks,null,2));
}finally{await browser.close();}
