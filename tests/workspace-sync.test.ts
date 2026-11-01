import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRefreshQueue,startWorkspaceSync} from '../app/ui/workspace-sync.ts';
import {invalidationStream} from '../lib/invalidation-stream.ts';

test('overlapping invalidations coalesce into one follow-up read without losing changes',async()=>{
 const pending:((ok:boolean)=>void)[]=[];let reads=0;
 const queue=createRefreshQueue(()=>{reads++;return new Promise(resolve=>pending.push(resolve));});
 const first=queue.request();queue.request();queue.request();assert.equal(reads,1);
 pending.shift()!(true);await new Promise(resolve=>setImmediate(resolve));assert.equal(reads,2);
 pending.shift()!(true);assert.equal(await first,true);queue.stop();assert.equal(await queue.request(),false);
});
function fixture(live=true){
 let now=0,id=0,reads=0,clocks=0,visible=true,online=true;
 const timers=new Map<number,{at:number;fn:()=>void}>(),listeners=new Map<string,()=>void>();
 const streams:{closed:boolean;emit:(event:string)=>void}[]=[];
 const environment={visible:()=>visible,online:()=>online,
  later:(fn:()=>void,ms:number)=>{const key=++id;timers.set(key,{at:now+ms,fn});return key as unknown as ReturnType<typeof setTimeout>;},
  cancel:(key:ReturnType<typeof setTimeout>)=>{timers.delete(key as unknown as number);},
  listen:(event:string,fn:()=>void)=>{listeners.set(event,fn);return()=>{listeners.delete(event);};},
  stream:()=>{const callbacks=new Map<string,()=>void>();const item={closed:false,emit:(event:string)=>callbacks.get(event)?.()};streams.push(item);return{addEventListener:(event:string,fn:()=>void)=>{callbacks.set(event,fn);},close:()=>{item.closed=true;}};},
 };
 const stop=startWorkspaceSync({live,url:'/api/events',refresh:async()=>{reads++;return true;},clock:()=>clocks++,environment});
 return{streams,timers,stop,get reads(){return reads;},get clocks(){return clocks;},
  async advance(ms:number){const target=now+ms;while(true){const next=[...timers.entries()].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();await Promise.resolve();}now=target;},
  hide(){visible=false;listeners.get('visibilitychange')?.();},show(){visible=true;listeners.get('visibilitychange')?.();},
  beforeunload(){listeners.get('beforeunload')?.();},pagehide(){listeners.get('pagehide')?.();},pageshow(){listeners.get('pageshow')?.();},
  offline(){online=false;listeners.get('offline')?.();},focus(){listeners.get('focus')?.();},
 };
}
test('live screens fetch on signals, coalesce bursts, tick locally and use a slow fallback',async()=>{
 const f=fixture();assert.equal(f.streams.length,1);await f.advance(3000);assert.equal(f.reads,0);
 f.streams[0].emit('ready');f.streams[0].emit('changed');f.streams[0].emit('changed');await f.advance(150);assert.equal(f.reads,1);
 await f.advance(15000);assert.equal(f.reads,1);assert.equal(f.clocks,1);
 await f.advance(42000);assert.equal(f.reads,2);f.stop();assert.equal(f.timers.size,0);assert.ok(f.streams[0].closed);
});
test('onboarding and settings have no stream or periodic reads, but refresh on focus',async()=>{
 const f=fixture(false);await f.advance(300000);assert.equal(f.reads,0);assert.equal(f.streams.length,0);f.focus();await f.advance(150);assert.equal(f.reads,1);f.stop();
});
test('hidden/offline tabs disconnect and resume with a catch-up read; failures reconnect with backoff',async()=>{
 const f=fixture();f.streams[0].emit('error');await f.advance(999);assert.equal(f.streams.length,1);await f.advance(1);assert.equal(f.streams.length,2);
 f.streams[1].emit('error');await f.advance(1999);assert.equal(f.streams.length,2);await f.advance(1);assert.equal(f.streams.length,3);
 f.hide();assert.ok(f.streams[2].closed);await f.advance(120000);assert.equal(f.reads,0);
 f.show();await f.advance(150);assert.equal(f.streams.length,4);assert.equal(f.reads,1);
 f.streams[3].emit('access');assert.equal(f.reads,2);assert.ok(f.streams[3].closed);f.offline();f.stop();assert.equal(f.timers.size,0);
});
test('SSE frames contain no data, and abort/access/expiry release the upstream subscription',async()=>{
 const abort=new AbortController();let emit!:(event:'ready'|'changed'|'renew'|'access')=>void,closed=0;
 const response=invalidationStream({signal:abort.signal,subscribe:fn=>{emit=fn;return()=>closed++;}});
 assert.match(response.headers.get('cache-control')!,/no-store/);
 const reader=response.body!.getReader(),decoder=new TextDecoder();assert.match(decoder.decode((await reader.read()).value),/: connected/);
 emit('ready');assert.equal(decoder.decode((await reader.read()).value),'event: ready\ndata: {}\n\n');
 emit('changed');assert.equal(decoder.decode((await reader.read()).value),'event: changed\ndata: {}\n\n');
 abort.abort();assert.equal((await reader.read()).done,true);assert.equal(closed,1);
 const expiring=invalidationStream({signal:new AbortController().signal,lifetime:5,subscribe:()=>()=>closed++});
 await expiring.text();assert.equal(closed,2);
 const access=invalidationStream({signal:new AbortController().signal,subscribe:fn=>{fn('access');return()=>closed++;}});assert.match(await access.text(),/event: access/);assert.equal(closed,3);
});

test('cancelling a response releases subscriptions without closing an already cancelled controller',async()=>{
 let closed=0;
 const response=invalidationStream({signal:new AbortController().signal,subscribe:()=>()=>closed++});
 await response.body!.cancel();assert.equal(closed,1);
});

test('document navigation stops streams and focus refreshes until a BFCache pageshow restores the page',async()=>{
 const f=fixture();f.streams[0].emit('changed');f.pagehide();assert.ok(f.streams[0].closed);
 f.focus();await f.advance(120000);assert.equal(f.reads,0);assert.equal(f.streams.length,1);assert.equal(f.clocks,0);
 f.pageshow();await f.advance(150);assert.equal(f.reads,1);assert.equal(f.streams.length,2);f.stop();
});

test('beforeunload cancels a debounced refresh before navigation reaches pagehide',async()=>{
 const f=fixture();f.streams[0].emit('ready');await f.advance(100);f.beforeunload();
 f.focus();await f.advance(500);assert.equal(f.reads,0);assert.ok(f.streams[0].closed);assert.equal(f.timers.size,0);
 f.pagehide();f.pageshow();await f.advance(150);assert.equal(f.reads,1);f.stop();
});
