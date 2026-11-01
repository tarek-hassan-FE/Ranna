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
writeFileSync(join(dir,'app/page.jsx'),`import Places from ${JSON.stringify(join(root,'app/ui/creator-dashboard'))};export default function Page(){return <Places/>}`);
const server=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(port)],{cwd:dir,stdio:['ignore','pipe','pipe']});
let serverLog='';server.stdout.on('data',d=>serverLog+=d);server.stderr.on('data',d=>serverLog+=d);
mkdirSync('artifacts/creator-control',{recursive:true});
try {
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,serverLog);
 for(const width of [390,1440]){const browser=await chromium.launch();try{const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const data={generatedAt:new Date().toISOString(),summary:{places:10,active:4,setup:2,registeredGuests:20,uniqueVisitors:50,checkIns:100,errors:2,failedPush:1,followUps:3},businesses:[{id:'test',name:'مركز تجريبي',owner_email:'owner@example.test',demo:false,status:'active',staff:3,visitors:20,waiting:2,stalled:1,uncollected:2,errors:2,failed_push:1,last_activity:new Date().toISOString()}],incidents:[{id:'i',business:'مركز تجريبي',code:'api_unavailable',route:'/api/workspace',occurrences:2,last_seen:new Date().toISOString()}],businessPages:1,incidentPages:1};
 let fail=false;const queries=[];await page.route('**/api/creator**',async route=>{const url=new URL(route.request().url());if(url.pathname.endsWith('/requests'))return route.fulfill({json:{total:3}});queries.push(url.searchParams);return fail?route.fulfill({status:503,json:{error:'تعذّر التحديث'}}):route.fulfill({json:data});});
 await page.goto(base);await page.getByRole('heading',{name:'غرفة تحكّم رنّة'}).waitFor();await page.getByText('3 طلب في انتظار المراجعة',{exact:true}).waitFor();await page.getByText('40%',{exact:true}).waitFor();assert.ok((await page.getByRole('link',{name:'إدارة المكان',exact:true}).getAttribute('href')).includes('owner%40example.test'));
 await page.getByRole('button',{name:'راجع الأماكن تحت الإعداد'}).click();await page.waitForTimeout(500);assert.equal(queries.at(-1).get('status'),'setup');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:`artifacts/creator-control/${width}.png`,fullPage:true});
 fail=true;await page.getByRole('button',{name:'حدّث البيانات',exact:true}).click();await page.locator('.creator-error[role=alert]').waitFor();assert.ok((await page.locator('.creator-error[role=alert]').innerText()).includes('قديمة'));assert.deepEqual(errors,[]);
 console.log(`${width}px: KPIs, pending requests, management link, setup filter, stale-data warning, no overflow`);
 }finally{await browser.close();}}
}finally{if(server.exitCode===null&&server.signalCode===null){server.kill('SIGTERM');await new Promise(r=>server.once('exit',r));}rmSync(dir,{recursive:true,force:true});}
