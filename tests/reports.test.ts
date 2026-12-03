import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
import {serviceMedians,serviceMinutes,periodOf,periodRange,periodTotals,previousPeriod,validPeriod,canReadReports,summarize,csv,performanceCsv,visitsCsv,previousMonth,reportMonth,type Visit} from '../lib/reports.ts';
test('service medians use only handed-over visits with exactly one service',()=>{
 const start=Date.parse('2026-12-01T08:00Z'),v=(min:number,ids:string[],extra:Partial<Visit>={})=>fixture({serviceStartedAt:start,readyAt:start+min*60000,services:{items:ids.map(id=>({id,title:id}))},...extra});
 const medians=serviceMedians([v(10,['wash']),v(20,['wash']),v(40,['wash']),v(90,['wash','wax']),v(500,['wash'],{status:'cancelled'}),v(15,['wax'],{readyAt:undefined}),fixture()]);
 assert.deepEqual([...medians],[['wash',{minutes:20,visits:3}]]);
});
const fixture=(overrides:Partial<Visit>={}):Visit=>({visitId:'v1',kind:'guest',number:1,createdAt:Date.parse('2026-10-01T06:00Z'),phone:'+12025550100',status:'collected',serviceStartedAt:Date.parse('2026-10-01T06:10Z'),readyAt:Date.parse('2026-10-01T06:30Z'),employeeId:'e1',employeeName:'أحمد',...overrides});
test('monthly metrics distinguish pending registrations, sample sizes and unique/returning guests',()=>{const s=summarize([fixture(),fixture({visitId:'v2',status:'no_show',returning:true,serviceStartedAt:undefined,readyAt:undefined}),fixture({visitId:'pending',phone:undefined})],'2026-10');assert.equal(s.visits,2);assert.equal(s.pending,1);assert.equal(s.completed,1);assert.equal(s.uniqueGuests,1);assert.equal(s.returningVisits,1);assert.equal(s.noShows,1);assert.equal(s.medianWait,10);assert.equal(s.medianService,20);assert.equal(s.serviceSamples,1);assert.equal(s.employees[0].completed,1);assert.equal(s.daily[0].visits,2);});
test('Cairo month boundaries, year rollover and CSV formula/quote safety',()=>{assert.equal(reportMonth(Date.parse('2026-09-30T22:30Z')),'2026-10');assert.equal(previousMonth('2026-01'),'2025-12');assert.equal(csv([['=HYPERLINK("bad")','\t+cmd','normal,comma','line\nbreak']]),'\uFEFF"\'=HYPERLINK(""bad"")","\'\t+cmd","normal,comma","line\nbreak"\r\n');assert.ok(visitsCsv([fixture()]).startsWith('\uFEFF'));assert.ok(performanceCsv(summarize([],'2026-02')).includes('2026-02-28'));assert.equal(canReadReports('owner','business'),true);for(const role of ['admin','cashier','operator','counter'])assert.equal(canReadReports(role,'business'),false);assert.equal(canReadReports('owner','growth'),false);});
test('report periods are Cairo days, months and quarters',()=>{
 assert.deepEqual(periodRange('2026-12-31'),{first:'2026-12-31',until:'2027-01-01'});
 assert.deepEqual(periodRange('2026-12'),{first:'2026-12-01',until:'2027-01-01'});
 assert.deepEqual(periodRange('2026-Q4'),{first:'2026-10-01',until:'2027-01-01'});
 assert.equal(previousPeriod('2026-Q1'),'2025-Q4');assert.equal(previousPeriod('2026-03-01'),'2026-02-28');assert.equal(previousPeriod('2026-01'),'2025-12');
 assert.equal(periodOf('quarter','2026-12-03'),'2026-Q4');
 for(const good of ['2026-12-03','2026-12','2026-Q4'])assert.ok(validPeriod(good),good);
 for(const bad of ['2026-02-31','2026-13','2026-Q5','2026','2026-12-03x'])assert.ok(!validPeriod(bad),bad);
});
test('period totals: only handed-over cars are charged; cost and margin compare the same cars',()=>{
 const a={id:'a',title:'Wash',price:10000,cost:3000},b={id:'b',title:'Wax',price:20000};
 const t=periodTotals([
  fixture({phone:undefined,charged:10000,services:{total:10000,items:[a]}}),
  fixture({visitId:'v2',charged:30000,services:{total:30000,items:[a,b]}}),
  fixture({visitId:'v3',charged:undefined,services:{total:10000,items:[a]},washPassId:'p'}),
  fixture({visitId:'v4',status:'preparing',charged:10000,services:{total:10000,items:[a]}}),
 ],'2026-10');
 assert.equal(t.registered,4);assert.equal(t.cars,3);assert.equal(t.revenue,40000);assert.equal(t.unpriced,1);
 assert.deepEqual(t.services.map(x=>[x.id,x.cars]),[['a',3],['b',1]]);
 assert.deepEqual([t.costed,t.cost,t.margin],[1,3000,7000]);
 assert.equal(t.trend.length,31);assert.equal(t.trend[0].cars,3);
 assert.deepEqual(periodTotals([],'2026-Q4').trend.map(x=>x.label),['2026-10','2026-11','2026-12']);
 assert.equal(periodTotals([],'2026-10-01').margin,null);
});
test('reporting SQL: deduplication, retention, privacy, tenant isolation and delivery leases',async t=>{
 const db=new PGlite();await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 const wid=randomUUID(),other=randomUUID();for(const id of [wid,other]){await db.query('insert into auth.users values($1)',[id]);await db.query('select public.ranna_provision_owner($1,$2,$3)',[id,id+'@example.test',JSON.stringify(emptyWorkspace('car_wash'))]);}
 const guestId=randomUUID(),ticketId=randomUUID();const state=emptyWorkspace('car_wash');state.guests=[{id:guestId,number:1,name:'Guest',phone:'+12025550100',carModel:'Test',plate:'ABC',size:1,status:'completed',createdAt:Date.parse('2026-09-30T21:30Z'),ticketId}];state.tickets=[{id:ticketId,number:1,name:'Guest',reference:'',note:'PRIVATE NOTE',status:'collected',guestId,phone:'+12025550100',guestName:'Confirmed Guest',detailsConfirmedAt:Date.parse('2026-10-01T01:05Z'),createdAt:Date.parse('2026-10-01T01:00Z'),readyAt:Date.parse('2026-10-01T01:20Z')}];
 await db.query('update public.ranna_workspaces set data=$2 where id=$1',[wid,JSON.stringify(state)]);
 const visits=()=>db.query<{data:Visit}>('select * from public.ranna_report_visits($1,$2)',[wid,'2026-10']);
 await t.test('linked queue/service is one Cairo-month visit, without staff notes',async()=>{const rows=(await visits()).rows;assert.equal(rows.length,1);assert.equal(rows[0].data.visitId,guestId);assert.equal(rows[0].data.serviceStartedAt,state.tickets[0].createdAt);assert.equal(rows[0].data.createdAt,state.guests[0].createdAt);assert.equal(rows[0].data.name,'Confirmed Guest');assert.equal('note' in rows[0].data,false);assert.equal(rows[0].data.returning,false);});
 await t.test('pruning operational history preserves reporting and other tenants remain isolated',async()=>{await db.query('update public.ranna_workspaces set data=$2 where id=$1',[wid,JSON.stringify(emptyWorkspace())]);assert.equal((await visits()).rows.length,1);assert.equal((await db.query('select * from public.ranna_report_visits($1,$2)',[other,'2026-10'])).rows.length,0);});
 await t.test('prior visit detection and cross-month linkage do not create a second visit',async()=>{const later={...fixture(),id:randomUUID(),createdAt:Date.parse('2026-11-01T06:00Z'),guestId:undefined};await db.query('select public.ranna_capture_report_item($1,$2,$3)',[wid,'ticket',JSON.stringify(later)]);const result=await db.query<{data:Visit}>('select * from public.ranna_report_visits($1,$2)',[wid,'2026-11']);assert.equal(result.rows.length,1);assert.equal(result.rows[0].data.returning,true);assert.equal(result.rows[0].data.serviceStartedAt,null);});
 await t.test('browser roles cannot read/export the ledger or claim report mail',async()=>{for(const role of ['anon','authenticated']){await db.exec('set role '+role);for(const table of ['ranna_report_sources','ranna_report_settings','ranna_monthly_reports','ranna_report_mail'])await assert.rejects(db.query('select * from public.'+table),/permission denied/);await assert.rejects(visits(),/permission denied/);await assert.rejects(db.query('select public.ranna_claim_report_mail($1,$2)',[wid,'2026-10']),/permission denied/);await db.exec('reset role');}});
 await t.test('monthly snapshots are unique and one worker leases each delivery',async()=>{await db.query("insert into public.ranna_monthly_reports(workspace_id,month,summary) values($1,'2026-10','{}')",[wid]);await assert.rejects(db.query("insert into public.ranna_monthly_reports(workspace_id,month,summary) values($1,'2026-10','{}')",[wid]),/duplicate/);await db.query("insert into public.ranna_report_mail(workspace_id,month) values($1,'2026-10')",[wid]);const claim=()=>db.query<{claimed:boolean}>("select public.ranna_claim_report_mail($1,'2026-10') as claimed",[wid]);assert.equal((await claim()).rows[0].claimed,true);assert.equal((await claim()).rows[0].claimed,false);await db.query("update public.ranna_report_mail set first_attempt_at=now()-interval '24 hours',lease_until=now()-interval '1 hour' where workspace_id=$1",[wid]);assert.equal((await claim()).rows[0].claimed,false);const status=await db.query<{status:string}>('select status from public.ranna_report_mail where workspace_id=$1',[wid]);assert.equal(status.rows[0].status,'uncertain');});
 await t.test('services, totals and the cost at the time stay with each visit; a pass lowers what was charged',async()=>{
  const menu=[{id:randomUUID(),title:'Wash',icon:'wash',price:15000,cost:4000,active:true},{id:randomUUID(),title:'Wax',icon:'polish',price:20000,active:true}];
  const line=({id,title,icon,price}:typeof menu[number])=>({id,title,icon,price});
  const s=emptyWorkspace('car_wash') as any;s.business.services={revision:1,items:menu};
  const visit=(day:string,extra={})=>{const g=randomUUID(),k=randomUUID(),at=Date.parse(day+'T10:00Z'),services={items:menu.map(line),total:35000,currency:'EGP',note:'SECRET'};
   s.guests.push({id:g,number:7,name:'',size:1,status:'completed',createdAt:at,ticketId:k,services,...extra});
   s.tickets.push({id:k,number:3,name:'',reference:'',note:'',status:'collected',guestId:g,createdAt:at+60000,readyAt:at+1860000,services,...extra});return {g,k};};
  visit('2026-12-03');const pass=visit('2026-12-04',{washPassId:'x'});
  await db.query('update public.ranna_workspaces set data=$2 where id=$1',[other,JSON.stringify(s)]);
  const range=async(a:string,b:string)=>(await db.query<{data:Visit}>('select * from public.ranna_report_range($1,$2,$3)',[other,a,b])).rows.map(r=>r.data);
  const [first]=await range('2026-12-03','2026-12-04');
  assert.equal(first.charged,35000);assert.equal(first.queueNumber,7);assert.deepEqual(first.services,{total:35000,items:[{id:menu[0].id,title:'Wash',price:15000,cost:4000},{id:menu[1].id,title:'Wax',price:20000}]});
  // Each finished visit keeps its service duration next to the services it was for.
  assert.equal(serviceMinutes(first),30);
  // A pass with unknown coverage is never counted at full price.
  assert.equal((await range('2026-12-04','2026-12-05'))[0].charged,null);
  const period=randomUUID();
  await db.exec('set session_replication_role=replica');
  await db.query('insert into public.ranna_wash_uses(workspace_id,ticket_id,guest_id,visit_number,period_id,covered_piasters,state,staff_actor) values($1,$2,$3,1,$4,15000,$5,$1)',[other,pass.k,pass.g,period,'redeemed']);
  await db.exec('set session_replication_role=origin');
  assert.equal((await range('2026-12-04','2026-12-05'))[0].charged,20000);
  // A redeemed loyalty reward has no known amount, the same as on the Pickup card.
  const reward=visit('2026-12-08');s.tickets.find((x:any)=>x.id===reward.k).loyaltyRedeem={memberId:'m',programVersion:1,at:1};
  await db.query('update public.ranna_workspaces set data=$2 where id=$1',[other,JSON.stringify(s)]);
  assert.equal((await range('2026-12-08','2026-12-09'))[0].charged,null);
  s.guests.pop();s.tickets.pop();
  // Changing the menu later never rewrites the cost of past visits.
  s.business.services.items[0].cost=9999;s.tickets[0].handedOverBy='w';
  await db.query('update public.ranna_workspaces set data=$2 where id=$1',[other,JSON.stringify(s)]);
  const [again]=await range('2026-12-03','2026-12-04');
  assert.equal(again.services!.items![0].cost,4000);
  assert.equal((await range('2026-10-01','2027-01-01')).length,3);assert.equal((await range('2026-12-05','2026-12-06')).length,0);
  assert.ok(!JSON.stringify(again).includes('SECRET'));
  // The cost is the one saved at check-in, even if the menu changes before service starts.
  const early={id:randomUUID(),number:9,name:'',size:1,status:'waiting',createdAt:Date.parse('2026-12-06T10:00Z'),services:{items:menu.map(line).slice(0,1),total:15000,currency:'EGP',note:''}};
  s.business.services.items[0].cost=4000;s.guests.push(early);await db.query('update public.ranna_workspaces set data=$2 where id=$1',[other,JSON.stringify(s)]);
  s.business.services.items[0].cost=9900;early.status='completed';(early as any).ticketId='late';s.tickets.push({id:'late',number:8,name:'',reference:'',note:'',status:'collected',guestId:early.id,createdAt:early.createdAt+60000,readyAt:early.createdAt+900000,services:early.services});
  await db.query('update public.ranna_workspaces set data=$2 where id=$1',[other,JSON.stringify(s)]);
  assert.equal((await range('2026-12-06','2026-12-07'))[0].services!.items![0].cost,4000);
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(range('2026-12-01','2026-12-02'),/permission denied/);await db.exec('reset role');}
 });
 await db.close();
});
