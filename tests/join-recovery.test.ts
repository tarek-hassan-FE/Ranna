import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {emptyWorkspace,signJoin,signJoinDevice,verifyTicket} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
import {z} from '../lib/validation.ts';
// Import the real route with synthetic provider/cookie boundaries. Signing,
// marker verification, active-status filtering and request validation stay real.
const secret='synthetic-ticket-signing-secret-at-least-32',wid=crypto.randomUUID();
let workspace=emptyWorkspace('car_wash');Object.assign(workspace.business,{configured:true,joinEnabled:true});
const id=crypto.randomUUID();workspace=applyCommand(workspace,{action:'guest.join',id,keysHandedOver:false,name:'Guest',phone:'01012345678',carModel:'Car',plate:''},crypto.randomUUID());
let marker:string|undefined;
class HttpError extends Error{status:number;constructor(status:number,message:string){super(message);this.status=status;}}
const fixture={
 plan:{publicPlanWorkspace:async(_wid:string,s:unknown)=>s},
 security:{query:(request:Request)=>({access:new URL(request.url).searchParams.get('access')}),accessQuery:{}},
 rate:{rateLimit:async()=>{}},customer:{customerAccount:async()=>null},
 server:{HttpError,json:(data:unknown)=>Response.json(data),failure:(e:HttpError)=>Response.json({error:e.message},{status:e instanceof z.ZodError?400:e.status||500}),ticketSecret:()=>secret,readWorkspace:async()=>({workspace,version:1}),body:async(request:Request)=>request.json()},
 cookies:{cookies:async()=>({get:()=>marker?{value:marker}:undefined})},
 mutations:{mutate:async()=>{throw new Error('New intake must use the normal admission path');}},
 queue:{settleQueue:async()=>({workspace,version:1})},
};
Object.assign(globalThis,{__rannaJoinFixture:fixture});
const boundary:Record<string,keyof typeof fixture>={'../../../lib/business-plan':'plan','../../../lib/http-security':'security','../../../lib/rate-limit':'rate','../../../lib/customer':'customer','../../../lib/server':'server','next/headers':'cookies','../../../lib/mutations':'mutations','../../../lib/queue-server':'queue'};
const hooks=registerHooks({
 resolve(specifier,context,next){
  if(context.parentURL?.endsWith('/app/api/join/route.ts')){
   const key=boundary[specifier];if(key)return {url:'fixture:'+key,shortCircuit:true};
   if(specifier.startsWith('.')&&!specifier.endsWith('.ts'))return next(specifier+'.ts',context);
  }
  return next(specifier,context);
 },
 load(url,context,next){
  if(url.startsWith('fixture:')){
   const key=url.slice(8) as keyof typeof fixture;
   const names=Object.keys(fixture[key]);
   return {format:'module',shortCircuit:true,source:names.map(name=>`export const ${name}=globalThis.__rannaJoinFixture.${key}.${name};`).join('\n')};
  }
  return next(url,context);
 },
});
const route=await import('../app/api/join/route.ts');hooks.deregister();
const token=signJoin(wid,0,secret),request=()=>new Request('https://ranna.example/api/join?access='+token);
test('active browser visit is recoverable and POST does not create another',async()=>{
 marker=signJoinDevice({workspace:wid,id,exp:Date.now()+60000},secret);
 const response=await route.GET(request());assert.equal(response.status,200);
 const data=await response.json(),url=new URL(data.activeVisit,'https://ranna.example');
 assert.equal(url.searchParams.get('id'),id);assert.equal(verifyTicket(url.searchParams.get('access')!,secret)?.workspace,wid);
 const post=await route.POST(new Request(request(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:crypto.randomUUID(),details:{name:'Guest',phone:'01012345678',carModel:'Car',plate:''},keysHandedOver:false})}));
 assert.equal(post.status,200);assert.equal((await post.json()).existing,true);
});
test('missing, foreign, forged and expired markers show check-in without recovering a visit',async()=>{
 const valid=signJoinDevice({workspace:wid,id,exp:Date.now()+60000},secret);
 for(const value of [undefined,valid+'x',signJoinDevice({workspace:crypto.randomUUID(),id,exp:Date.now()+60000},secret),signJoinDevice({workspace:wid,id,exp:Date.now()-1},secret)]){
  marker=value;const response=await route.GET(request());
  assert.equal(response.status,200);assert.equal((await response.json()).activeVisit,undefined);
 }
});
test('a completed visit does not get recovered as an active visit',async()=>{
 marker=signJoinDevice({workspace:wid,id,exp:Date.now()+60000},secret);workspace.guests[0].status='completed';
 const response=await route.GET(request());assert.equal(response.status,200);assert.equal((await response.json()).activeVisit,undefined);
});


test('a new guest check-in rejects an unknown model even when a plate is provided',async()=>{
 marker=undefined;
 const response=await route.POST(new Request(request(),{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({requestId:crypto.randomUUID(),details:{name:'Guest',phone:'01012345678',carModel:'Invented model',plate:'ABC123'},keysHandedOver:false}),
 }));
 assert.equal(response.status,400);
});
