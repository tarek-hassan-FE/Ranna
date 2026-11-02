// Isolated UI host imports the real component; no authentication bypass in Ranna.
import {chromium,webkit} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
const root=process.cwd(),dir=mkdtempSync(join(tmpdir(),'ranna-plan-qa-')),port=3015,base=`http://127.0.0.1:${port}`;
mkdirSync(join(dir,'app'));symlinkSync(join(root,'node_modules'),join(dir,'node_modules'));symlinkSync(join(root,'public'),join(dir,'public'));
writeFileSync(join(dir,'package.json'),JSON.stringify({name:'isolated-payment-ui-qa',private:true,type:'module'}));
const styles=['app/globals.css','app/responsive.css','app/design-tokens.css','app/ui/ranna-fonts.css','app/ranna-theme.css','app/ui/vehicle.css','app/ui/workspace-mobile.css','app/ui/settings-pages.css','app/ui/system.css'];
writeFileSync(join(dir,'app/layout.jsx'),styles.map(p=>`import ${JSON.stringify(join(root,p))};`).join('\n')+'\nexport default function Layout({children}){return <html lang="ar" dir="rtl"><body>{children}</body></html>}');
writeFileSync(join(dir,'app/page.jsx'),`import Places from ${JSON.stringify(join(root,'app/ui/creator-places'))};export default function Page(){return <Places/>}`);
mkdirSync(join(dir,'app/owner'));
writeFileSync(join(dir,'app/owner/page.jsx'),`"use client";import {useState,useEffect} from "react";import Plan from ${JSON.stringify(join(root,'app/ui/business-plan'))};export default function Page(){const [en,setEn]=useState(false),[compact,setCompact]=useState(false);useEffect(()=>{setEn(location.search.includes("en"));setCompact(location.search.includes("dash"))},[]);return <main className="app-shell" dir={en?"ltr":"rtl"}><Plan t={(e,a)=>en?e:a} compact={compact}/><p id="after-plan">dashboard</p></main>}`);
const server=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(port)],{cwd:dir,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);
const checks=[];mkdirSync('artifacts/plan-requests',{recursive:true});
try {
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,serverLog);
 for(const [engine,width] of [[chromium,390],[webkit,320]]) {
  const browser=await engine.launch();try {
   const page=await browser.newPage({viewport:{width,height:844}}), errors=[], submissions=[];
   page.on('pageerror',e=>errors.push(e.message));
   const plan={selected_plan:'growth',billing_cycle:'monthly',access_mode:'pilot',trial_started_at:null,trial_ends_at:null,change_request:null};
   let failed=false;
   await page.route('**/api/plan',async route=>{
    if(route.request().method()==='POST') {
     const input=route.request().postDataJSON();submissions.push(input);
     if(!failed){failed=true;return route.fulfill({status:503,json:{error:'Temporary failure'}});}
     plan.change_request={...input,status:'pending',requested_at:new Date().toISOString()};
    }
    return route.fulfill({json:{plan}});
   });
   // Dashboard stays quiet without a request or ending trial; no refresh button without a pending request.
   await page.goto(base+'/owner?en&dash');await page.locator('#after-plan').waitFor();await page.waitForTimeout(500);
   assert.equal(await page.locator('.plan-alerts').count(),0);
   await page.goto(base+'/owner?en');await page.locator('.plan-summary').getByText('Growth',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Check status'}).count(),0);
   await page.locator('.pricing-card').last().getByRole('button').click();await page.locator('p[role=alert]').waitFor();
   await page.locator('.pricing-card').last().getByRole('button').click();
   await page.getByText(/Change requested: Business · Monthly/).waitFor();await page.getByRole('button',{name:'Check status'}).waitFor();
   assert.equal(submissions[0].id,submissions[1].id);assert.equal(plan.selected_plan,'growth');
   assert.equal(await page.locator('.pricing-card button:disabled').count(),3);
   await page.reload();await page.getByText(/Change requested:/).waitFor();
   await page.goto(base+'/owner?en&dash');await page.getByRole('button',{name:'Check status'}).waitFor();
   const place={id:'00000000-0000-4000-8000-000000000001',name:'مكان تجريبي',owner_email:'owner@example.test',selected_plan:'growth',billing_cycle:'monthly',access_mode:'pilot',access_enabled:true,access_version:0,plan_request:plan.change_request};
   const decisions=[];let stale=true;
   await page.route('**/api/creator/places**',async route=>{
    if(route.request().method()==='POST') {
     const input=route.request().postDataJSON();decisions.push(input);
     if(stale){stale=false;return route.fulfill({status:409,json:{error:'حدّث القائمة وراجع الطلب'}});}
     if(input.decision==='approved'){plan.selected_plan=place.plan_request.selected_plan;plan.billing_cycle=place.plan_request.billing_cycle;place.selected_plan=plan.selected_plan;place.billing_cycle=plan.billing_cycle;}
     plan.change_request={...place.plan_request,status:input.decision};place.plan_request=null;
     return route.fulfill({json:{request:plan.change_request}});
    }
    return route.fulfill({json:{places:[place],total:1,page:1,pages:1}});
   });
   await page.goto(base);await page.getByRole('button',{name:'وافق على تغيير الباقة',exact:true}).click();
   await page.getByRole('dialog').waitFor();assert.equal(await page.getByRole('button',{name:'رجوع',exact:true}).evaluate(e=>e===document.activeElement),true);
   await page.screenshot({path:`artifacts/plan-requests/${engine.name()}-${width}-approval.png`,fullPage:true});
   await page.keyboard.press('Escape');assert.equal(decisions.length,0);
   await page.getByRole('button',{name:'وافق على تغيير الباقة',exact:true}).click();
   await page.getByRole('button',{name:'أكّد الموافقة وتطبيق الباقة',exact:true}).click();await page.locator('p[role=alert]').waitFor();
   assert.equal(plan.selected_plan,'growth');
   await page.getByRole('button',{name:'أكّد الموافقة وتطبيق الباقة',exact:true}).click();await page.getByText(/تم قبول طلب/).waitFor();
   assert.equal(decisions[0].id,decisions[1].id);assert.equal(plan.selected_plan,'business');
   await page.goto(base+'/owner?en&dash');await page.getByText('Package change approved').waitFor();
   assert.equal(await page.getByRole('button',{name:'Check status'}).count(),0);
   await page.screenshot({path:`artifacts/plan-requests/${engine.name()}-${width}-dashboard-approved.png`});
   // Approval is announced once per device.
   await page.reload();await page.locator('#after-plan').waitFor();await page.waitForTimeout(500);assert.equal(await page.locator('.plan-alerts').count(),0);
   await page.goto(base+'/owner?en');await page.locator('.plan-summary').getByText('Business',{exact:true}).waitFor();
   assert.equal(await page.getByText('Package change approved').count(),0);
   // Rejection keeps the approved package and allows another owner request.
   place.plan_request={id:crypto.randomUUID(),selected_plan:'starter',billing_cycle:'annual',requested_at:new Date().toISOString()};
   await page.goto(base);await page.getByRole('button',{name:'ارفض الطلب',exact:true}).click();
   await page.getByRole('button',{name:'أكّد رفض الطلب',exact:true}).click();await page.getByText(/تم رفض طلب/).waitFor();
   assert.equal(plan.selected_plan,'business');
   await page.goto(base+'/owner');await page.getByText('طلب تغيير الباقة اترفض').waitFor();
   await page.getByRole('button',{name:'إخفاء'}).click();assert.equal(await page.locator('.plan-notice').count(),0);
   assert.equal(await page.locator('.pricing-card button:not(:disabled)').count(),2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'owner has no overflow');
   await page.screenshot({path:`artifacts/plan-requests/${engine.name()}-${width}-owner.png`,fullPage:true});
   assert.deepEqual(errors,[]);checks.push(`${engine.name()} ${width}px: owner pending/reload/retry, creator approval/rejection/conflict/Escape, Arabic/English and fit`);
  } finally {await browser.close();}
 }
 console.log(checks.join('\n'));writeFileSync('artifacts/plan-requests/browser.json',JSON.stringify(checks,null,2));
} finally {if(server.exitCode===null&&server.signalCode===null){server.kill('SIGTERM');await new Promise(r=>server.once('exit',r));}rmSync(dir,{recursive:true,force:true});}
