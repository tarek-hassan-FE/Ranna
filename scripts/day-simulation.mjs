// Synthetic, chronological 08:00–16:00 Cairo day. Never connects to hosted data.
import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyWorkspace,canCommand,canCustomerCommand,customerWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
import {canStartVisit,serviceQueue,employeeAssignment,dueQueue} from '../lib/vehicle.ts';
import {dashboard} from '../lib/dashboard.ts';
import {estimatedWait,ticketAttention} from '../lib/operations.ts';
import {shiftVisits,nextAction,abilities} from '../lib/shift-board.ts';
const workerCount=Number(process.env.SIM_WORKERS||3);assert.ok(Number.isInteger(workerCount)&&workerCount>=2&&workerCount<=10);
const output='artifacts/center-day/'+workerCount+'-workers';mkdirSync(output,{recursive:true});
const db=new PGlite(),start=Date.parse('2026-11-02T06:00:00Z'),minute=60000;
const users=Object.fromEntries(['owner','reception','service','operator','guest'].map(role=>[role,crypto.randomUUID()]));
let state=emptyWorkspace('car_wash'),version=0,clock=start,lastClock=start;
const actions={},events=[],samples=[],visits=new Map(),pending=[],checks=[];
const schedule=(at,run)=>pending.push({at,run});
try{
 await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 await db.query("select set_config('ranna.sim_now',$1,false)",[new Date(start).toISOString()]);
 // Only this in-memory database gets a virtual clock. Apply ALL current migrations
 // in order, instead of replacing the latest commit function with an old version.
 const migrations=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
 for(const file of migrations)await db.exec(readFileSync('supabase/migrations/'+file,'utf8').replace(/\bnow\(\)/gi,"current_setting('ranna.sim_now')::timestamptz"));
 for(const id of Object.values(users))await db.query('insert into auth.users values($1)',[id]);
 await db.query('select public.ranna_provision_owner($1,$2,$3)',[users.owner,'owner@example.test',JSON.stringify(state)]);
 for(const [role,mapped] of [['reception','cashier'],['service','counter'],['operator','operator']])await db.query('insert into public.ranna_members(workspace_id,email,user_id,role) values($1,$2,$3,$4)',[users.owner,role+'@example.test',users[role],mapped]);
 await db.query("insert into public.ranna_customer_accounts(id,name,email,phone,consent_at) values($1,'Synthetic guest','guest@example.test','+12025550100',now())",[users.guest]);
 await db.exec('grant select,insert,update,delete on all tables in schema public to service_role;set role service_role;');
 async function step(role,command,claims){
  assert.ok(clock>=lastClock,'Simulation clock must never go backwards');lastClock=clock;
  let actor=users[role],rid=crypto.randomUUID();
  if(role==='join'){actor='join:'+users.owner+':'+(state.business.joinVersion||0);rid=command.id;}
  else if(role==='customer')actor='customer:'+users.guest;
  else if(role==='guest'){assert.equal(canCustomerCommand(claims,command),true);actor='ticket:'+claims.id;}
  else if(role==='system')actor='system:queue';
  else assert.equal(canCommand(role==='reception'?'cashier':role==='service'?'counter':role,command),true,command.action);
  await db.query("select set_config('ranna.sim_now',$1,false)",[new Date(clock).toISOString()]);
  const next=applyCommand(state,command,rid,clock);
  // Match server audit enrichment; never bypass the SQL checks.
  for(const t of next.tickets){if(t.loyaltyAward&&!t.loyaltyAward.by)t.loyaltyAward.by=actor;if(t.loyaltyRedeem&&!t.loyaltyRedeem.by)t.loyaltyRedeem.by=actor;}
  if(command.action==='guest.keysReceived')next.guests.find(g=>g.id===command.id).keysReceivedBy=actor;
  assert.equal((await db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[users.owner,version,JSON.stringify(next),rid,actor,command.action])).rows[0].ranna_commit,true,command.action);
  state=next;version++;actions[role]=(actions[role]||0)+1;
  events.push({minute:(clock-start)/minute,role,action:command.action});
 }
 const claims=(id,kind='guest')=>({workspace:users.owner,id,kind,exp:start+7*86400000});
 await step('owner',{action:'business.update',type:'car_wash',name:'Synthetic center',nameAr:'مركز تجريبي',branch:'Simulation only',pickup:'Collect at reception',waitlist:true,loyalty:false,target:5});
 for(const feature of ['join','loyalty','pickup','assignment','return'])await step('owner',{action:'feature.toggle',feature,enabled:true});
 await step('owner',{action:'waiting.configure',policy:{mode:'auto',graceMinutes:5},joinEnabled:true});
 await step('owner',{action:'operations.configure',policy:{serviceMinutes:20,stalledMinutes:45,pickupMinutes:15}});
 for(const name of Array.from({length:workerCount},(_,i)=>'Worker '+(i+1)))await step('owner',{action:'employee.create',name});
 // A pre-issued pickup QR sits unscanned for an hour. This exposed service-age
 // inflation: the draft must not count as an hour of work when details arrive.
 await step('reception',{action:'ticket.create',name:'Delayed QR intake'});
 const draft=state.tickets.at(-1).id;
 schedule(60,async()=>{
  await step('guest',{action:'ticket.details',id:draft,details:{name:'Pickup guest',phone:'+12025550999',carModel:'Sedan',plate:'TEST DRAFT'}},claims(draft,'ticket'));
  assert.equal(ticketAttention(state,state.tickets.find(t=>t.id===draft),clock),null);
  assert.equal(shiftVisits(state).find(v=>v.id===draft).since,clock);
  schedule(80,async()=>step('service',{action:'ticket.status',id:draft,status:'ready'}));
  schedule(100,async()=>step('operator',{action:'ticket.status',id:draft,status:'collected'}));
 });
 // Morning/lunch bursts, quieter periods and repeated account visits.
 const arrivals=[...Array.from({length:18},(_,i)=>10+i*2),...Array.from({length:12},(_,i)=>100+i*5),...Array.from({length:18},(_,i)=>225+i*2),...Array.from({length:8},(_,i)=>340+i*8)];
 for(const [i,at] of arrivals.entries())schedule(at,async()=>{
  const id=crypto.randomUUID(),repeat=i===0||i===30||i===55,returning=i%7===1;
  await step('join',{action:'guest.join',id,name:'Synthetic '+i,phone:repeat?'+12025550100':'+1202555'+String(1000+i),carModel:'Sedan',plate:'TEST '+i,keysHandedOver:!returning});
  visits.set(id,{i,at,returning,noShow:i===8||i===22,service:i===15?55:15+(i%4)*5,pickup:i%10===0?25:3});
  if(repeat)await step('customer',{action:'member.enroll',customerId:users.guest,name:'Synthetic guest',kind:'guest',id});
  if(i===20)schedule(at+1,async()=>step('guest',{action:'guest.status',id,status:'cancelled'},claims(id)));
 });
 // A lunch break reduces capacity; busy work finishes before the worker returns.
 schedule(220,async()=>step('owner',{action:'employee.status',id:state.employees[0].id,availability:'break'}));
 schedule(260,async()=>step('owner',{action:'employee.status',id:state.employees[0].id,availability:'available'}));
 for(let m=0;m<=480;m++){
  clock=start+m*minute;
  for(;;){const index=pending.findIndex(e=>e.at<=m);if(index<0)break;await pending.splice(index,1)[0].run();}
  if(dueQueue(state,clock))await step('system',{action:'queue.expire'});
  for(const g of [...state.guests]){
   const v=visits.get(g.id);if(!v)continue;
   if(g.status==='called'&&g.keysHandedOver===false&&!v.noShow&&m-v.called>=2){
    await step('guest',{action:'alert.acknowledge',kind:'guest',id:g.id,readyAt:g.calledAt},claims(g.id));
    assert.equal(state.guests.find(x=>x.id===g.id).status,'called');
    await step('reception',{action:'guest.keysReceived',id:g.id});
   }
   const ticket=state.tickets.find(t=>t.guestId===g.id);
   if(ticket?.status==='preparing'&&clock-ticket.createdAt>=v.service*minute){
    if(ticketAttention(state,ticket,clock)==='service')checks.push('long-service alert');
    await step('service',{action:'ticket.status',id:ticket.id,status:'ready'});
   }
   const ready=state.tickets.find(t=>t.guestId===g.id);
   if(ready?.status==='ready'&&clock-ready.readyAt>=v.pickup*minute){
    if(ticketAttention(state,ready,clock)==='pickup')checks.push('overdue-pickup alert');
    await step('guest',{action:'alert.acknowledge',kind:'ticket',id:ready.id,readyAt:ready.readyAt},claims(ready.id,'ticket'));
    assert.equal(state.tickets.find(t=>t.id===ready.id).status,'ready');
    await step('operator',{action:'ticket.status',id:ready.id,status:'collected'});
   }
  }
  // Staff act from the same combined board/next-action logic as My shift.
  for(let attempt=0;attempt<state.guests.length;attempt++){
   const queue=serviceQueue(state),g=queue[0];if(!g)break;
   const v=visits.get(g.id),view=shiftVisits(state).find(x=>x.id===g.id);
   if(nextAction(state,view,abilities('operator'))==='call'&&g.status==='waiting'){
    await step('service',{action:'guest.status',id:g.id,status:'called'});v.called=m;
    assert.equal(estimatedWait(state,g.id,clock),null,'No numeric estimate while keys/return are outstanding');
    break;
   }
   if(!canStartVisit(state,g.id))break;
   await step('operator',{action:'guest.start',id:g.id});v.started=m;
   assert.ok(state.guests.find(x=>x.id===g.id).ticketId);
  }
  const active=state.tickets.filter(t=>t.status==='preparing'&&t.employeeId);
  assert.equal(new Set(active.map(t=>t.employeeId)).size,active.length,'No double-booked workers');
  for(const e of state.employees)if(employeeAssignment(state,e.id)?.kind==='ticket')assert.ok(active.some(t=>t.employeeId===e.id));
  const d=dashboard(state,clock);samples.push({minute:m,waiting:d.waiting,called:d.called,inService:d.inService,ready:d.ready});
 }
 assert.equal(state.members.length,1);assert.equal(state.members[0].stamps,1,'Repeat same-day account visits earn once');
 assert.ok(checks.includes('long-service alert'));assert.ok(checks.includes('overdue-pickup alert'));
 assert.equal(state.guests.filter(g=>g.status==='no_show').length,2);
 assert.equal(state.guests.filter(g=>g.status==='cancelled').length,1);
 const final=dashboard(state,clock);assert.equal(final.waiting+final.called+final.inService+final.ready,0,'Day closes with no stranded active visits');
 const projection=customerWorkspace(state,claims(state.guests[0].id));assert.ok(projection.guests.length<=1);assert.equal(projection.members.length,0);
 const bad=async(actor,action)=>assert.rejects(db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[users.owner,version,JSON.stringify(state),crypto.randomUUID(),actor,action]));
 await bad(users.service,'employee.assign');await bad('customer:'+crypto.randomUUID(),'member.enroll');
 for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await assert.rejects(db.query('select * from public.ranna_guest_profiles'),/permission denied/);await db.exec('reset role');}
 const waits=[...visits.values()].filter(v=>v.started!==undefined).map(v=>v.started-v.at).sort((a,b)=>a-b);
 const report={day:'2026-11-02 08:00–16:00 Africa/Cairo',mode:'chronological synthetic domain + all PostgreSQL migrations, service_role',migrations:migrations.length,workers:workerCount,checkIns:arrivals.length+1,completed:final.completed,noShows:final.noShows,cancelled:1,commands:version,roles:actions,maxQueue:Math.max(...samples.map(s=>s.waiting+s.called)),medianWaitMinutes:waits[Math.floor(waits.length/2)],maxWaitMinutes:Math.max(...waits),sameDayLoyaltyStamps:state.members[0].stamps,remainingActive:final.waiting+final.called+final.inService+final.ready,checks:[...new Set(checks)],limitations:'Virtual eight-hour day, not an eight-hour live load test. Browser flows use separate synthetic fixtures. No real SMTP, physical scanning or device push delivery.'};
 writeFileSync(output+'/simulation.json',JSON.stringify(report,null,2));writeFileSync(output+'/timeline.json',JSON.stringify({events,samples},null,2));
 writeFileSync(output+'/report.md',`# Center day simulation\n\n${JSON.stringify(report,null,2)}\n`);
 console.log(JSON.stringify(report,null,2));
}finally{await db.close();}
