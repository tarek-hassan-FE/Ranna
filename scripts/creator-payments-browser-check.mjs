// Isolated UI host imports the real component; no authentication bypass in Ranna.
import {chromium,webkit} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
const root=process.cwd(),dir=mkdtempSync(join(tmpdir(),'ranna-payments-qa-')),port=3014,base=`http://127.0.0.1:${port}`;
mkdirSync(join(dir,'app'));symlinkSync(join(root,'node_modules'),join(dir,'node_modules'));symlinkSync(join(root,'public'),join(dir,'public'));
writeFileSync(join(dir,'package.json'),JSON.stringify({name:'isolated-payment-ui-qa',private:true,type:'module'}));
const styles=['app/globals.css','app/responsive.css','app/design-tokens.css','app/ui/ranna-fonts.css','app/ranna-theme.css','app/ui/vehicle.css','app/ui/workspace-mobile.css','app/ui/settings-pages.css','app/ui/system.css'];
writeFileSync(join(dir,'app/layout.jsx'),styles.map(p=>`import ${JSON.stringify(join(root,p))};`).join('\n')+'\nexport default function Layout({children}){return <html lang="ar" dir="rtl"><body>{children}</body></html>}');
writeFileSync(join(dir,'app/page.jsx'),`import Places from ${JSON.stringify(join(root,'app/ui/creator-places'))};export default function Page(){return <Places/>}`);
const server=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(port)],{cwd:dir,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);
const checks=[];mkdirSync('artifacts/creator-payments',{recursive:true});
try{
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,'UI fixture server starts: '+serverLog);
 for(const [engine,width] of [[chromium,390],[webkit,320]]){
  const browser=await engine.launch();try{
   const page=await browser.newPage({viewport:{width,height:844}}),errors=[],posts=[];let fail=true;
   page.on('pageerror',e=>errors.push(e.message));
   const places=Array.from({length:14},(_,i)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,name:'مكان '+i,owner_email:`owner${i}@example.test`,demo:i===13,selected_plan:i===0?'starter':'growth',billing_cycle:'monthly',access_mode:'trial',access_enabled:true,access_version:0,trial_ends_at:'2026-11-02T12:00:00Z',last_payment_id:null,recent_receipt_id:null,last_paid_on:null,last_paid_plan:null,last_paid_cycle:null,last_recorded_at:null,last_payment_note:null}));
   await page.route('**/api/creator/places**',async route=>{
    const req=route.request(),url=new URL(req.url());if(req.method()==='POST'){
     const input=req.postDataJSON();posts.push(input);
     if(url.pathname.endsWith('/access')){const p=places.find(p=>p.id===input.workspace);p.access_enabled=input.enabled;p.access_version++;return route.fulfill({json:{enabled:p.access_enabled,version:p.access_version}});}
     if(fail){fail=false;return route.fulfill({status:503,json:{error:'تعذّر الحفظ مؤقتًا. حاول تاني.'}});}
     const p=places.find(p=>p.id===input.workspace);Object.assign(p,{recent_receipt_id:input.id,last_payment_id:input.id,last_paid_on:input.paid_on,last_paid_plan:input.selected_plan,last_paid_cycle:input.billing_cycle,last_recorded_at:new Date().toISOString(),last_payment_note:input.note});
     return route.fulfill({json:{payment:{id:input.id}}});
    }
    const filtered=places.filter(p=>(url.searchParams.get('demos')==='1'||!p.demo)&&(p.name+' '+p.owner_email).includes(url.searchParams.get('search')||''));const pages=Math.max(1,Math.ceil(filtered.length/12)),current=Math.min(Number(url.searchParams.get('page')||1),pages);
    return route.fulfill({json:{places:filtered.slice((current-1)*12,current*12),total:filtered.length,pages,page:current}});
   });
   await page.goto(base);await page.getByRole('heading',{name:'مكان 0',exact:true}).waitFor();
   assert.equal(await page.locator('.trial-request').count(),12);
   await page.getByRole('checkbox').check();await page.getByText('14 مكان مطابق').waitFor();
   await page.getByRole('searchbox').fill('owner0@');await page.getByText('1 مكان مطابق').waitFor();
   await page.getByRole('button',{name:'سجّل إن المكان دفع'}).click();await page.getByRole('dialog').waitFor();
   await page.keyboard.press('Escape');assert.equal(await page.locator('dialog').count(),1);assert.equal(await page.locator('dialog').evaluate(e=>e.open),false);assert.equal(posts.length,0);
   await page.getByRole('button',{name:'سجّل إن المكان دفع'}).click();
   await page.getByLabel('ملاحظة اختيارية').fill('تم الاستلام نقدًا');
   await page.screenshot({path:`artifacts/creator-payments/${engine.name()}-${width}-dialog.png`,fullPage:true});
   await page.getByRole('button',{name:'رجوع',exact:true}).focus();await page.keyboard.press('Tab');assert.equal(await page.getByLabel('تاريخ الدفع').evaluate(e=>e===document.activeElement),true);
   await page.getByRole('button',{name:'أكّد استلام الدفع'}).click();await page.locator('.creator-error[role=alert]').waitFor();
   assert.ok(await page.locator('dialog').evaluate(e=>e.open));
   await page.getByRole('button',{name:'أكّد استلام الدفع'}).click();await page.getByText(/اتسجّل دفع مكان 0/).waitFor();
   assert.equal(posts.length,2);assert.equal(posts[0].id,posts[1].id);assert.equal(posts[1].selected_plan,'starter');assert.equal(posts[1].previous_payment,null);
   await page.getByText('تم الاستلام نقدًا',{exact:true}).waitFor();
   await page.getByRole('button',{name:'وقّف الوصول',exact:true}).click();
   await page.getByRole('button',{name:'أكّد إيقاف الوصول'}).click();await page.getByText('الوصول متوقف',{exact:true}).waitFor();
   assert.equal(posts.at(-1).enabled,false);assert.equal(posts.at(-1).version,0);
   await page.getByRole('button',{name:'فعّل الوصول',exact:true}).click();
   await page.getByRole('button',{name:'أكّد تفعيل الوصول'}).click();await page.getByText('الوصول مفعّل',{exact:true}).waitFor();
   assert.equal(posts.at(-1).enabled,true);assert.equal(posts.at(-1).version,1);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'no horizontal overflow');
   await page.screenshot({path:`artifacts/creator-payments/${engine.name()}-${width}.png`,fullPage:true});
   await page.getByRole('searchbox').fill('no-such-place');await page.getByText(/مفيش أماكن مطابقة/).waitFor();
   assert.deepEqual(errors,[]);checks.push(`${engine.name()} ${width}px: list/filter/empty, modal Escape/focus, failure/retry with same receipt ID, saved payment, deactivate/reactivate and no overflow`);
  }finally{await browser.close();}
 }
 writeFileSync('artifacts/creator-payments/browser.json',JSON.stringify(checks,null,2));console.log(checks.join('\n'));
}finally{if(server.exitCode===null&&server.signalCode===null){server.kill('SIGTERM');await new Promise(r=>server.once('exit',r));}rmSync(dir,{recursive:true,force:true});}
