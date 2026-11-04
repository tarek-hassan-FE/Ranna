import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {plans,planFeatures,hasPlanFeature} from '../lib/plans.ts';
import {commandFeature,planAllows,workspaceForPlan,preservePlanData} from '../lib/entitlements.ts';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand,type Command,type Workspace} from '../lib/model.ts';
import {canReadReports} from '../lib/reports.ts';
import {canStartVisit} from '../lib/vehicle.ts';

test('every package has explicit capabilities; missing/forged packages fail closed',()=>{
 for(const feature of Object.keys(planFeatures) as (keyof typeof planFeatures)[]){
  assert.equal(hasPlanFeature('starter',feature),false);
  assert.equal(hasPlanFeature('growth',feature),feature!=='reports');
  assert.equal(hasPlanFeature('business',feature),true);
  for(const invalid of [undefined,null,'premium','admin','',{}])assert.equal(hasPlanFeature(invalid,feature),false);
 }
 assert.equal(planAllows(undefined,'loyalty'),false);
 assert.equal(planAllows({selected_plan:'starter',premium:true} as never,'loyalty'),false);
 assert.equal(canReadReports('owner','growth'),false);
 assert.equal(canReadReports('admin','business'),false);
 assert.equal(canReadReports('owner','business'),true);
 const commands:[Command,string|undefined][]=[
  [{action:'guest.start',id:'visit',employeeId:'worker'},'assignment'],
  [{action:'guest.start',id:'visit'},undefined],
  [{action:'visit.redeem',id:'visit'},'loyalty'],
  [{action:'loyalty.void',id:'visit',reason:'Test'},'loyalty'],
  [{action:'feature.toggle',feature:'promotions',enabled:true},'promotions'],
  [{action:'feature.toggle',feature:'assignment',enabled:true},'assignment'],
  [{action:'feature.toggle',feature:'loyalty',enabled:false},undefined],
  [{action:'feature.toggle',feature:'promotions',enabled:false},undefined],
  [{action:'feature.toggle',feature:'pickup',enabled:true},undefined],
 ];
 for(const [command,expected] of commands)assert.equal(commandFeature(command),expected);
 assert.deepEqual(plans.map(p=>[p.price,p.staff,p.tickets]),[[799,3,750],[1499,10,2500],[2499,25,5000]]);
});

test('downgrade masks premium runtime features but core saves preserve balances and settings',()=>{
 const saved=emptyWorkspace('car_wash');Object.assign(saved.business,{loyalty:true,assignmentEnabled:true,loyaltyEnrollmentEnabled:true,promotions:[{id:'offer-1',title:'Offer',description:'Saved',url:'',startAt:null,endAt:null}],promotionsEnabled:true});
 saved.employees=[{id:'worker',name:'Worker',availability:'break',order:1}];saved.shifts=[];
 saved.members=[{id:'card',customerId:'account',name:'Guest',stamps:2,redeemed:0}];
 const source=workspaceForPlan(saved,'starter');
 assert.equal(source.business.loyalty,false);assert.equal(source.business.assignmentEnabled,false);assert.equal(source.business.promotionsEnabled,false);assert.deepEqual(source.employees,[]);
 assert.equal(saved.business.loyalty,true);assert.equal(saved.employees.length,1);
 const command:Command={action:'business.update',name:'Updated',nameAr:saved.business.nameAr,branch:saved.business.branch,pickup:saved.business.pickup,waitlist:saved.business.waitlist,loyalty:false,target:saved.business.target};
 const next=preservePlanData(applyCommand(source,command,crypto.randomUUID()),saved,'starter',command);
 assert.equal(next.business.name,'Updated');assert.equal(next.business.loyalty,true);assert.deepEqual(next.members,saved.members);assert.deepEqual(next.employees,saved.employees);assert.deepEqual(next.business.promotions,saved.business.promotions);assert.equal(next.business.promotionsEnabled,true);
 for(const feature of ['loyalty','assignment','promotions'] as const){const pause:Command={action:'feature.toggle',feature,enabled:false};const updated=preservePlanData(applyCommand(source,pause,crypto.randomUUID()),saved,'starter',pause);assert.equal(feature==='loyalty'?updated.business.loyalty:feature==='assignment'?updated.business.assignmentEnabled:updated.business.promotionsEnabled,false);}
});

test('SQL blocks premium commands and forged snapshots after downgrade; existing visits finish without stamps',async()=>{
 const db=new PGlite();try{
 await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 const owner=crypto.randomUUID(),customer=crypto.randomUUID();await db.query('insert into auth.users values($1),($2)',[owner,customer]);
 let state=emptyWorkspace('car_wash');Object.assign(state.business,{configured:true,loyalty:true,assignmentEnabled:true,joinEnabled:true,promotions:[{id:'offer-1',title:'Offer',description:'Saved',url:'',startAt:null,endAt:null}],promotionsEnabled:true});
 state.members=[{id:crypto.randomUUID(),customerId:customer,name:'Guest',stamps:2,redeemed:0}];
 state.employees=[{id:crypto.randomUUID(),name:'Worker',availability:'break',order:1}];
 state.guests=[{id:crypto.randomUUID(),number:1,name:'Guest',size:1,phone:'01012345678',carModel:'Test',keysHandedOver:true,status:'waiting',createdAt:Date.now(),memberId:state.members[0].id,employeeId:state.employees[0].id}];
 await db.query("select public.ranna_provision_owner($1,'owner@example.test',$2)",[owner,JSON.stringify(state)]);
 await db.query("update public.ranna_business_plans set selected_plan='starter' where workspace_id=$1",[owner]);
 await db.exec('set role service_role');let version=0;
 // The database allowance matrix must match the public price catalog exactly.
 for(const plan of plans){
  await db.query('update public.ranna_business_plans set selected_plan=$2 where workspace_id=$1',[owner,plan.id]);
  const usage=(await db.query<any>('select public.ranna_plan_usage($1) value',[owner])).rows[0].value;
  assert.equal(usage.limit,plan.tickets);assert.equal(usage.staffLimit,plan.staff);
 }
 await db.query("update public.ranna_business_plans set selected_plan='starter' where workspace_id=$1",[owner]);
 const commit=(next:Workspace,action:string,rid=crypto.randomUUID(),expected=version)=>db.query<{ranna_commit:boolean}>('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[owner,expected,JSON.stringify(next),rid,owner,action]);
 for(const action of ['visit.redeem','loyalty.void','member.renew','employee.status','shift.activate','rotation.mode','promotion.configure','promotions.configure','loyalty.configure'])await assert.rejects(commit(state,action),/Plan feature unavailable/,action);
 const edits:((s:Workspace)=>void)[]=[
  s=>{s.employees![0].order++;},s=>{s.business.promotions![0].title='Changed';},
  s=>{s.business.program={version:1,target:3,milestones:[],startAt:null,endAt:null,validityDays:null};},
  s=>{s.guests[0].memberId=crypto.randomUUID();},
 ];
 for(const edit of edits){const forged=structuredClone(state);edit(forged);await assert.rejects(db.query('update public.ranna_workspaces set data=$2 where id=$1',[owner,JSON.stringify(forged)]),/Plan feature unavailable/);}
 assert.equal((await db.query<any>('select version from public.ranna_workspaces where id=$1',[owner])).rows[0].version,0);
 // Core transitions use the masked runtime view and persist the original configuration.
 const run=async(command:Command)=>{const next=preservePlanData(applyCommand(workspaceForPlan(state,'starter'),command,crypto.randomUUID()),state,'starter',command);assert.equal((await commit(next,command.action)).rows[0].ranna_commit,true);state=next;version++;};
 assert.equal(canStartVisit(workspaceForPlan(state,'starter'),state.guests[0].id),true);
 await run({action:'guest.start',id:state.guests[0].id});
 await run({action:'ticket.status',id:state.tickets[0].id,status:'ready'});
 const before=structuredClone(state);const earned=applyCommand(before,{action:'ticket.status',id:state.tickets[0].id,status:'collected'},crypto.randomUUID());earned.tickets[0].loyaltyAward!.by=owner;
 await assert.rejects(commit(earned,'ticket.status'),/Plan feature unavailable/,'passive stamps are also guarded');
 await run({action:'ticket.status',id:state.tickets[0].id,status:'collected'});
 assert.equal(state.members[0].stamps,2);assert.equal(state.business.loyalty,true);assert.equal(state.business.promotionsEnabled,true);assert.equal(state.employees![0].availability,'break');
 // An implicit legacy assignment flag cannot be used to bypass activation checks.
 state.business.assignmentEnabled=undefined;
 await db.query('update public.ranna_workspaces set data=$2 where id=$1',[owner,JSON.stringify(state)]);
 const enabled=structuredClone(state);enabled.business.assignmentEnabled=true;await assert.rejects(commit(enabled,'feature.toggle'),/Plan feature unavailable/);
 // Upgrading takes effect immediately and does not require recreating saved data.
 await db.query("update public.ranna_business_plans set selected_plan='growth' where workspace_id=$1",[owner]);
 assert.equal((await commit(state,'promotions.configure')).rows[0].ranna_commit,true);
 version++;
 await db.query("update public.ranna_business_plans set trial_started_at=now()-interval '8 days',trial_ends_at=now()-interval '1 day' where workspace_id=$1",[owner]);
 await assert.rejects(commit(state,'guest.create'),/Business trial expired/);
 assert.equal((await db.query<any>('select version from public.ranna_workspaces where id=$1',[owner])).rows[0].version,version);

 await db.exec('reset role');
 const security=await db.query<{prosecdef:boolean}>("select prosecdef from pg_proc where proname='ranna_guard_plan_snapshot'");assert.equal(security.rows[0].prosecdef,false);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select public.ranna_guard_plan_snapshot()'),/permission denied/);await db.exec('reset role');}
 }finally{await db.close();}
});
