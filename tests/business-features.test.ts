import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyWorkspace,canCommand,canCustomerCommand,customerWorkspace} from '../lib/access.ts';
import {applyCommand,commandSchema,type Workspace,type Command} from '../lib/model.ts';
import {canStartVisit,serviceQueue} from '../lib/vehicle.ts';
import {readyEvent} from '../lib/push.ts';
import {nextAction,shiftVisits} from '../lib/shift-board.ts';
const time=Date.now();
const run=(s:Workspace,c:Command,at=time)=>applyCommand(s,c,crypto.randomUUID(),at);
const workspace=()=>{const s=emptyWorkspace('car_wash');Object.assign(s.business,{configured:true,joinEnabled:true});return s;};
const join=(s:Workspace,keys:boolean,phone='01012345678')=>run(s,{action:'guest.join',keysHandedOver:keys,id:crypto.randomUUID(),name:'Guest',phone,carModel:'Corolla',plate:''});
test('six switches are owner-only; guest keys are capability-scoped and unavailable to staff',()=>{
 for(const feature of ['pickup','join','return','assignment','loyalty','promotions'] as const){const c={action:'feature.toggle' as const,feature,enabled:false};assert.equal(canCommand('owner',c),true);for(const role of ['admin','cashier','counter','operator','display'] as const)assert.equal(canCommand(role,c),false);}
 const c={action:'guest.keys' as const,id:crypto.randomUUID(),handedOver:true};
 for(const role of ['owner','admin','cashier','counter','operator','display'] as const)assert.equal(canCommand(role,c),false);
 const claims={workspace:crypto.randomUUID(),id:c.id,kind:'guest' as const,exp:time+10000};
 assert.equal(canCustomerCommand(claims,c),true);assert.equal(canCustomerCommand({...claims,id:crypto.randomUUID()},c),false);assert.equal(canCustomerCommand({...claims,kind:'ticket'},c),false);
 assert.equal(commandSchema.safeParse({action:'guest.join',id:crypto.randomUUID(),name:'',phone:'01012345678',carModel:'A',plate:''}).success,false);
});
test('handed-over cars wait for staff start, without call or deadline, and still receive ready alerts',()=>{
 let s=join(workspace(),true);const id=s.guests[0].id;
 assert.equal(s.guests[0].status,'waiting');assert.equal(s.tickets.length,0);assert.equal(canStartVisit(s,id),true);
 assert.equal(nextAction(s,shiftVisits(s)[0],{manage:true,assign:true}),'start');
 assert.throws(()=>run(s,{action:'guest.status',id,status:'called'}),/already handed over/);
 s=run(s,{action:'guest.start',id});assert.equal(s.guests[0].status,'in_service');
 s=run(s,{action:'ticket.status',id:s.tickets[0].id,status:'ready'});assert.ok(readyEvent(s,'guest',id));
});
test('returning guest can acknowledge, then declare keys after a call without losing their reservation',()=>{
 let s=join(workspace(),false);const id=s.guests[0].id;s=join(s,true,'01012345679');
 assert.equal(canStartVisit(s,id),false);assert.throws(()=>run(s,{action:'guest.start',id}),/must return/);
 s=run(s,{action:'guest.status',id,status:'called'});s=run(s,{action:'alert.acknowledge',kind:'guest',id,readyAt:time});
 assert.equal(s.guests[0].keysHandedOver,false);assert.equal(s.guests[0].status,'called');
 const order=serviceQueue(s).map(g=>g.id),position=s.guests[0].queueOrder;
 s=run(s,{action:'guest.keys',id,handedOver:true});
 assert.deepEqual(serviceQueue(s).map(g=>g.id),order);assert.equal(s.guests[0].queueOrder,position);assert.equal(s.guests[0].deadlineAt,undefined);assert.equal(s.guests[0].calledAt,undefined);assert.equal(s.guests[0].acknowledgedAt,undefined);assert.throws(()=>run(s,{action:'guest.status',id,status:'no_show'}),/already here/);assert.equal(readyEvent(s,'guest',id),null);
 assert.equal(canStartVisit(s,id),true);assert.throws(()=>run(s,{action:'guest.keys',id,handedOver:false}),/already recorded/);
 const projection=customerWorkspace(s,{workspace:crypto.randomUUID(),id,kind:'guest',exp:time+10000});assert.equal(projection.guests[0].keysHandedOver,true);assert.equal(projection.guests[0].phone,undefined);
 s=run(s,{action:'guest.start',id});assert.throws(()=>run(s,{action:'guest.keys',id,handedOver:true}),/no longer/);
});
test('handover before call preserves position; skipped turns cannot declare keys',()=>{
 let s=join(workspace(),false);const id=s.guests[0].id,position=s.guests[0].queueOrder;s=run(s,{action:'guest.keys',id,handedOver:true});assert.equal(s.guests[0].queueOrder,position);assert.equal(s.guests[0].status,'waiting');
 s=join(workspace(),false);const other=s.guests[0].id;s=run(s,{action:'guest.status',id:other,status:'called'});s=run(s,{action:'guest.status',id:other,status:'no_show'},time+600000);s=run(s,{action:'guest.status',id:other,status:'called'},time+600000);s=run(s,{action:'guest.status',id:other,status:'no_show'},time+1200000);assert.throws(()=>run(s,{action:'guest.keys',id:other,handedOver:true},time+1200001),/no longer/);
});
test('disabled features reject new use while existing visits, queue and saved data remain',()=>{
 let s=workspace();s=run(s,{action:'ticket.create'});const ticket=s.tickets[0].id;s=run(s,{action:'feature.toggle',feature:'pickup',enabled:false});assert.throws(()=>run(s,{action:'ticket.create'}),/disabled/);assert.equal(s.tickets[0].id,ticket);
 s=run(s,{action:'feature.toggle',feature:'return',enabled:false});assert.throws(()=>join(s,false),/Hand over/);s=join(s,true);
 s=run(s,{action:'feature.toggle',feature:'join',enabled:false});assert.throws(()=>join(s,true,'01012345679'),/unavailable/);assert.doesNotThrow(()=>run(s,{action:'guest.create',size:1,name:'',phone:'01012345679',carModel:'A'}));assert.equal(s.business.waitlist,true);
 s=run(s,{action:'employee.create',name:'Worker'});s.employees![0].availability='break';s=run(s,{action:'feature.toggle',feature:'assignment',enabled:false});assert.equal(canStartVisit(s,s.guests[0].id),true);s=run(s,{action:'guest.start',id:s.guests[0].id});assert.equal(s.tickets.at(-1)!.employeeId,undefined);assert.equal(s.employees![0].name,'Worker');
 assert.throws(()=>run(s,{action:'employee.assign',kind:'ticket',id:s.tickets.at(-1)!.id,employeeId:s.employees![0].id}),/disabled/);
});
test('turning off return mode affects new visits; existing guests can still be called and hand over keys',()=>{
 let s=join(workspace(),false);const id=s.guests[0].id;s=run(s,{action:'feature.toggle',feature:'return',enabled:false});s=run(s,{action:'guest.status',id,status:'called'});s=run(s,{action:'guest.keys',id,handedOver:true});assert.equal(canStartVisit(s,id),true);
});

test('database rejects non-owner switches and cross-ticket key updates under the workspace lock',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const {readdirSync,readFileSync}=await import('node:fs');const db=new PGlite();
 try{
  await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
  for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
  const owner=crypto.randomUUID(),admin=crypto.randomUUID();await db.query('insert into auth.users values($1),($2)',[owner,admin]);let s=workspace();await db.query("select public.ranna_provision_owner($1,'owner@example.test',$2)",[owner,JSON.stringify(s)]);
  await db.query("insert into public.ranna_members(workspace_id,user_id,email,role) values($1,$2,'admin@example.test','admin')",[owner,admin]);
  let version=0;const commit=async(next:Workspace,action:string,actor=owner)=>{const r=await db.query<{ranna_commit:boolean}>('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[owner,version,JSON.stringify(next),crypto.randomUUID(),actor,action]);if(r.rows[0].ranna_commit){s=next;version++;}return r;};
  const off=run(s,{action:'feature.toggle',feature:'pickup',enabled:false});await assert.rejects(commit(off,'feature.toggle',admin),/require owner/);await commit(off,'feature.toggle');
  await assert.rejects(commit({...s,tickets:[{id:crypto.randomUUID(),number:1,name:'',note:'',reference:'',status:'preparing',createdAt:time}]},'ticket.create'),/disabled/);
  await commit(join(s,false),'guest.join',`join:${owner}:0`);const id=s.guests[0].id;
  await commit(join(s,false,'01012345679'),'guest.join',`join:${owner}:0`);const second=s.guests[1].id;
  const keys=run(s,{action:'guest.keys',id,handedOver:true});await assert.rejects(commit(keys,'guest.keys',`ticket:${second}`),/scope/);await commit(keys,'guest.keys',`ticket:${id}`);
  await assert.rejects(commit({...s,guests:s.guests.map(g=>g.id===id?{...g,keysHandedOver:false}:g)},'guest.keys',`ticket:${id}`),/Invalid keys/);
  await commit(run(s,{action:'feature.toggle',feature:'assignment',enabled:false}),'feature.toggle');await commit(run(s,{action:'guest.start',id}),'guest.start');assert.equal(s.guests[0].status,'in_service');
  await db.exec('set role anon');await assert.rejects(db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[owner,version,JSON.stringify(s),crypto.randomUUID(),owner,'guest.start']),/permission denied/);
 }finally{await db.close();}
});
