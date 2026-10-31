// Synthetic API fixtures against real components in an isolated UI host.
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
const root=process.cwd(),dir=mkdtempSync(join(tmpdir(),'ranna-roles-ui-')),port=3016,base=`http://127.0.0.1:${port}`;
mkdirSync(join(dir,'app'));symlinkSync(join(root,'node_modules'),join(dir,'node_modules'));
writeFileSync(join(dir,'package.json'),JSON.stringify({private:true,type:'module'}));
writeFileSync(join(dir,'app/layout.jsx'),['app/globals.css','app/design-tokens.css','app/ui/ranna-fonts.css','app/ranna-theme.css','app/ui/system.css'].map(p=>`import ${JSON.stringify(join(root,p))};`).join('\n')+'\nexport default function Layout({children}){return <html lang="ar" dir="rtl"><body>{children}</body></html>}');
writeFileSync(join(dir,'app/page.jsx'),`"use client";import Roles from ${JSON.stringify(join(root,'app/ui/role-settings'))};import Team from ${JSON.stringify(join(root,'app/ui/staff-settings'))};export default function Page(){const t=(en,ar)=>ar;return <main><Roles t={t}/><Team t={t}/></main>}`);
const server=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'dev','--webpack','--hostname','127.0.0.1','--port',String(port)],{cwd:dir,stdio:'ignore'});
try{
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready);
 const browser=await chromium.launch();try{
 for(const width of [390,1280]){
 const page=await browser.newPage({viewport:{width,height:900}}),posts=[];const roles=[];
 await page.route('**/api/roles',async route=>{if(route.request().method()==='POST'){const data=route.request().postDataJSON();posts.push(data);if(data.action==='save'){const r={...data,id:data.id||'00000000-0000-4000-8000-000000000001'};const index=roles.findIndex(x=>x.id===r.id);if(index<0)roles.push(r);else roles[index]=r;}return route.fulfill({json:{ok:true}});}return route.fulfill({json:{roles}});});
 await page.route('**/api/staff',route=>route.fulfill({json:{members:[]}}));
 await page.goto(base);await page.getByLabel('اسم الدور',{exact:true}).fill('فريق المساء');
 await page.getByRole('checkbox',{name:/الاستقبال وتسجيل الولاء/}).check();await page.getByRole('checkbox',{name:/الخدمة وإدارة الانتظار/}).check();
 await page.getByRole('button',{name:'احفظ الدور'}).click();await page.getByRole('status').filter({hasText:'اتحفظ'}).waitFor();assert.deepEqual(posts[0].permissions,['cashier','counter']);
 await page.reload();await page.getByLabel('إيميل الموظف').fill('staff@example.test');await page.locator('summary').click();await page.getByRole('checkbox',{name:'فريق المساء',exact:true}).check();assert.equal(await page.locator('input[name=roles]:checked').count(),1);
 await page.keyboard.press('Escape');assert.equal(await page.locator('details').evaluate(e=>e.open),false);
 await page.getByRole('button',{name:'تعديل',exact:true}).click();assert.equal(await page.getByLabel('اسم الدور',{exact:true}).inputValue(),'فريق المساء');await page.getByRole('checkbox',{name:/الخدمة وإدارة الانتظار/}).uncheck();await page.getByRole('button',{name:'احفظ الدور'}).click();await page.getByRole('status').filter({hasText:'اتحفظ'}).waitFor();assert.deepEqual(posts[1].permissions,['cashier']);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.close();
 }console.log('PASS: create/edit role, multi-select access, dynamic Team roles, Escape and Arabic 390/1280px layout');
 }finally{await browser.close();}
}finally{server.kill('SIGTERM');rmSync(dir,{recursive:true,force:true});}
