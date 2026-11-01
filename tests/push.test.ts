import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { safePushEndpoint, readyEvent, deliverPush, statusEvent, statusChanges, pushMessage } from '../lib/push.ts';
import { seed, applyCommand } from '../lib/model.ts';

test('push targets are restricted to HTTPS browser push providers',()=>{
  for(const url of ['https://fcm.googleapis.com/fcm/send/test','https://web.push.apple.com/test','https://updates.push.services.mozilla.com/wpush/v2/test']) assert.ok(safePushEndpoint(url));
  for(const url of ['http://fcm.googleapis.com/test','https://127.0.0.1/','https://fcm.googleapis.com.evil.example/','https://evil.example/?next=fcm.googleapis.com','https://user:pass@fcm.googleapis.com/test','https://fcm.googleapis.com:8443/test']) assert.equal(safePushEndpoint(url),false);
});
test('noted, inactive, and missing tickets cannot generate ready alerts',()=>{
  const s=seed(); assert.ok(readyEvent(s,'ticket','sample-102'));
  assert.equal(readyEvent(s,'ticket','sample-103'),null); assert.equal(readyEvent(s,'ticket','missing'),null);
  s.tickets[1].acknowledgedAt=Date.now(); assert.equal(readyEvent(s,'ticket','sample-102'),null);
});
test('delivery encrypts Web Push and forbids redirects',async t=>{
  const pair=createECDH('prime256v1'); pair.generateKeys();
  const device=createECDH('prime256v1'); device.generateKeys();
  const subscription={endpoint:'https://fcm.googleapis.com/fcm/send/test',expirationTime:null,keys:{p256dh:device.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit)=>{
    assert.equal(url,subscription.endpoint); assert.equal(init.redirect,'error');
    const headers=init.headers as Record<string,string>;
    assert.equal(headers['content-encoding'],'aes128gcm');assert.match(headers.authorization,/^vapid /);
    assert.equal(headers.ttl,'300');assert.equal(init.method,'post');
    assert.equal(Buffer.from(init.body as ArrayBuffer).includes(Buffer.from('private-ticket-token')),false);
    return new Response(null,{status:410});
  });
  const response=await deliverPush({VAPID_PUBLIC_KEY:pair.getPublicKey().toString('base64url'),VAPID_PRIVATE_KEY:pair.getPrivateKey().toString('base64url'),VAPID_SUBJECT:'https://example.com'},subscription,{access:'private-ticket-token',title:'Ready'});
  assert.equal(response.status,410);
});
test('service worker always shows pushes (iPhone revokes silent ones) and clicks open the correct ticket',async()=>{
  const handlers:Record<string,Function>={}; const shown:unknown[]=[]; const opened:string[]=[]; const navigated:string[]=[];
  let windows:unknown[]=[];
  const self={addEventListener:(name:string,handler:Function)=>{handlers[name]=handler;},location:{origin:'https://caller.example'},registration:{showNotification:async(...args:unknown[])=>shown.push(args)},clients:{matchAll:async()=>windows,openWindow:async(url:string)=>opened.push(url)}};
  vm.runInNewContext(readFileSync('public/sw.js','utf8'),{self,URL,String});
  let pending:Promise<unknown>=Promise.resolve();
  const data={id:'ticket-1',access:'signed.token',kind:'ticket',readyAt:Date.now()-600_000,title:'Ready',body:'Open your ticket',language:'en'};
  const push=(payload:unknown)=>{pending=Promise.resolve();handlers.push({data:{json:()=>payload},waitUntil:(p:Promise<unknown>)=>{pending=p;}});};
  push(data); await pending; push(data); await pending; assert.equal(shown.length,2);
  push({...data,access:'x'.repeat(2000)}); await pending; assert.equal(shown.length,2);
  const ticketUrl='https://caller.example/?view=ticket&id=ticket-1&access=signed.token';
  let closed=false;
  const click=()=>handlers.notificationclick({notification:{data,close:()=>{closed=true;}},waitUntil:(p:Promise<unknown>)=>{pending=p;}});
  click(); await pending; assert.ok(closed); assert.deepEqual(opened,[ticketUrl]);
  const app={url:'https://caller.example/',focus:async()=>app,navigate:async(url:string)=>navigated.push(url)};
  windows=[app]; click(); await pending; assert.deepEqual(navigated,[ticketUrl]); assert.equal(opened.length,1);
});

test('status events cover called, next in line, service started and ready, keyed by when they happened',()=>{
  const s=seed();
  assert.equal(statusEvent(s,'guest','guest-11')?.type,'called');
  assert.equal(statusEvent(s,'guest','guest-12'),null,'joining at the front is not news');
  s.guests[1].nextAt=1000; assert.deepEqual(statusEvent(s,'guest','guest-12'),{kind:'guest',id:'guest-12',readyAt:1000,number:'W-12',type:'next'});
  s.guests[2].nextAt=2000; assert.equal(statusEvent(s,'guest','guest-13'),null,'only the first waiting guest is next');
  s.guests[1].status='in_service'; s.guests[1].ticketId='sample-103';
  assert.deepEqual(statusEvent(s,'guest','guest-12'),{kind:'guest',id:'guest-12',readyAt:s.tickets[2].createdAt,number:'W-12',type:'started'});
  assert.equal(statusEvent(s,'ticket','sample-102')?.type,'ready');
});
test('status changes notify whoever moves to the front, and closed visits unless the guest left',()=>{
  const before=seed();
  const called=applyCommand(before,{action:'guest.status',id:'guest-12',status:'called'},'r1');
  const first=statusChanges(before,called,'staff',5000);
  assert.deepEqual(first.events.map(e=>[e.id,e.type]),[['guest-12','called'],['guest-13','next']]);
  assert.equal(called.guests.find(g=>g.id==='guest-13')?.nextAt,5000);
  assert.deepEqual(statusChanges(called,structuredClone(called),'staff').events,[],'unchanged state sends nothing');
  const cancelled=applyCommand(called,{action:'guest.status',id:'guest-13',status:'cancelled'},'r2');
  const staff=statusChanges(called,cancelled,'staff',6000);
  assert.deepEqual(staff.closed,[{kind:'guest',id:'guest-13',number:13,type:'cancelled'}]);
  assert.deepEqual(staff.events.map(e=>[e.id,e.type]),[['guest-14','next']]);
  assert.deepEqual(statusChanges(called,applyCommand(called,{action:'guest.status',id:'guest-13',status:'cancelled'},'r3'),'ticket:guest-13').closed,[]);
});
test('push messages are bilingual and only ready/called stay on screen',()=>{
  assert.deepEqual(pushMessage('ready','A-001','en'),{title:'A-001 — Ready',body:'Open your ticket and tap “Noted, on my way”',urgent:1});
  assert.equal(pushMessage('next','W-4','ar').title,'W-4 — إنت اللي عليك الدور');
  assert.equal(pushMessage('started','W-4','en').urgent,0);
  assert.equal(pushMessage('no_show','W-4','en').urgent,0);
});
