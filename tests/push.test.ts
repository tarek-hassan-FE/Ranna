import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { safePushEndpoint, readyEvent, deliverPush } from '../lib/push.ts';
import { seed } from '../lib/model.ts';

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
test('service worker suppresses stale alerts and click only opens the correct ticket',async()=>{
  const handlers:Record<string,Function>={}; const shown:unknown[]=[]; const opened:string[]=[];
  const now=Date.now(); let current:unknown={readyAt:now};
  const self={addEventListener:(name:string,handler:Function)=>{handlers[name]=handler;},location:{origin:'https://caller.example'},registration:{showNotification:async(...args:unknown[])=>shown.push(args)},clients:{matchAll:async()=>[],openWindow:async(url:string)=>opened.push(url)}};
  vm.runInNewContext(readFileSync('public/sw.js','utf8'),{self,URL,Date,AbortSignal,fetch:async()=>({ok:true,json:async()=>({event:current})})});
  let pending:Promise<unknown>=Promise.resolve();
  const data={id:'ticket-1',access:'signed.token',kind:'ticket',readyAt:now,title:'Ready',body:'Open your ticket',language:'en'};
  const push=()=>handlers.push({data:{json:()=>data},waitUntil:(p:Promise<unknown>)=>{pending=p;}});
  push(); await pending; assert.equal(shown.length,1);
  current=null; push(); await pending; assert.equal(shown.length,1);
  let closed=false;
  handlers.notificationclick({notification:{data,close:()=>{closed=true;}},waitUntil:(p:Promise<unknown>)=>{pending=p;}});
  await pending; assert.ok(closed); assert.deepEqual(opened,['https://caller.example/?view=ticket&id=ticket-1&access=signed.token']);
});
