import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
import {weekWindow,weeklyInsights,weeklyHeadlines,maskPhone,type InsightVisit} from '../lib/insights.ts';
import type {Visit} from '../lib/reports.ts';

// Thursday 26 Nov 2026, 14:00 Cairo (UTC+2). The week started Saturday 21 Nov.
const now=Date.parse('2026-11-26T12:00Z');
const at=(iso:string)=>Date.parse(iso);
const visit=(o:Partial<InsightVisit>={}):InsightVisit=>({visitId:randomUUID(),kind:'guest',number:1,createdAt:at('2026-11-23T08:00Z'),phone:'+201001234567',name:'Mona',status:'completed',
 serviceStartedAt:at('2026-11-23T08:10Z'),readyAt:at('2026-11-23T08:40Z'),completedAt:at('2026-11-23T09:00Z'),employeeId:'e1',employeeName:'Ahmed',...o});
const t=(en:string,ar:string)=>(void ar,en);

test('Saturday-to-Friday Cairo week, compared with the same elapsed days of the week before',()=>{
 const w=weekWindow('current',now);
 assert.equal(w.start,'2026-11-21');assert.equal(w.end,'2026-11-27');assert.equal(w.days.length,7);
 assert.equal(w.from,at('2026-11-20T22:00Z'));assert.equal(w.to,now);
 assert.equal(w.compareFrom,at('2026-11-13T22:00Z'));assert.equal(w.compareTo,now-7*86400000);
 const p=weekWindow('previous',now);assert.equal(p.start,'2026-11-14');assert.equal(p.to,at('2026-11-20T22:00Z')-1);assert.equal(p.complete,true);
 // Saturday itself starts a new week; a Friday is the last day.
 assert.equal(weekWindow('current',at('2026-11-27T21:59Z')).start,'2026-11-21');
 assert.equal(weekWindow('current',at('2026-11-27T22:00Z')).start,'2026-11-28');
 assert.deepEqual(weekWindow('current',at('2026-12-01T10:00Z')).months,['2026-11','2026-12']);
});

test('weekly counts, stages, services, team and repeat customers',()=>{
 const wash={id:'s1',title:'Outside wash'},vac={id:'s2',title:'Vacuum'};
 const visits:InsightVisit[]=[
  visit({services:{items:[wash,vac]},returning:true}),
  visit({phone:'+201001234567',createdAt:at('2026-11-25T08:30Z'),serviceStartedAt:at('2026-11-25T09:30Z'),readyAt:at('2026-11-25T10:00Z'),completedAt:at('2026-11-25T10:05Z'),services:{items:[wash]}}),
  visit({phone:'+201112223334',name:'Sara',createdAt:at('2026-11-25T08:45Z'),employeeId:'e2',employeeName:'Omar',status:'no_show',serviceStartedAt:undefined,readyAt:undefined,completedAt:undefined}),
  visit({phone:undefined,createdAt:at('2026-11-25T09:00Z')}), // details not confirmed: not counted
  visit({kind:'ticket',phone:'+201555000111',createdAt:at('2026-11-24T08:00Z'),employeeId:undefined,serviceStartedAt:at('2026-11-24T08:00Z'),readyAt:at('2026-11-25T08:00Z')}), // 24h: unclosed, excluded from timings
  visit({createdAt:at('2026-11-17T08:00Z')}), // last week, same elapsed span
 ];
 const i=weeklyInsights(visits,weekWindow('current',now));
 assert.equal(i.totals.cars,4);assert.equal(i.totals.handedOver,3);assert.equal(i.totals.noShows,1);assert.equal(i.totals.previousCars,1);assert.equal(i.totals.change,300);
 assert.deepEqual(i.days.map(d=>d.cars),[0,0,1,1,2,0,0]);
 assert.equal(i.busiestDay?.date,'2026-11-25');assert.equal(i.peakHour?.hour,10);
 const stage=(id:string)=>i.stages.items.find(s=>s.id===id)!;
 assert.deepEqual(i.stages.items.map(s=>s.id),['waiting','in_service','ready']);
 assert.equal(stage('waiting').median,35);assert.equal(stage('waiting').samples,2);assert.equal(stage('waiting').longest?.minutes,60);
 assert.equal(stage('in_service').samples,2);assert.equal(stage('ready').median,13);
 assert.equal(i.stages.slowest,'waiting');
 assert.deepEqual(i.sections,[]);assert.deepEqual(i.services.map(s=>[s.name,s.cars,s.days[2],s.days[4]]),[['Outside wash',2,1,1],['Vacuum',1,1,0]]);
 assert.deepEqual(i.team.map(e=>[e.name,e.cars,e.handedOver]),[['Ahmed',2,2],['Omar',1,0]]);assert.equal(i.unassigned,1);
 assert.equal(i.customers.unique,3);assert.equal(i.customers.returning,1);assert.equal(i.customers.new,2);
 assert.deepEqual(i.customers.regulars,[{name:'Mona',phone:'+201•••567',visits:2}]);
 const text=weeklyHeadlines(i,t,id=>id).join('\n');
 assert.match(text,/4 cars, 3 handed over \(\+300%/);assert.match(text,/Outside wash \(2\)/);
 for(const v of visits)if(v.phone)assert.equal(text.includes(v.phone),false);
 assert.equal(text.includes('Mona'),false);
});

test('station mode: stations replace the in-service stage, cars group by section, station workers count',()=>{
 const sections=[{id:'normal',ar:'عادي',en:'Normal'},{id:'vip',ar:'VIP',en:'VIP'}];
 const stays=[{id:'pre',name:'الغسيل',startedAt:at('2026-11-23T08:10Z'),endedAt:at('2026-11-23T08:20Z'),by:'e3'},{id:'dry',name:'التنشيف',startedAt:at('2026-11-23T08:20Z'),endedAt:at('2026-11-23T08:35Z'),by:'e1'}];
 const visits=[visit({stations:stays,sectionId:'vip'}),visit({createdAt:at('2026-11-24T08:00Z'),sectionId:'gone'}),visit({createdAt:at('2026-11-24T09:00Z'),employeeId:undefined})];
 const i=weeklyInsights(visits,weekWindow('current',now),{sections,employees:[{id:'e3',name:'Karim'}]});
 assert.equal(i.stages.source,'stations');assert.deepEqual(i.stages.items.map(s=>s.id),['waiting','pre','dry','ready']);
 assert.equal(i.stages.slowest,'ready');
 // A removed section falls back to the first one, like station mode does; no section counts there too.
 assert.deepEqual(i.sections.map(s=>[s.id,s.en,s.cars,s.days[2],s.days[3]]),[['normal','Normal',2,0,2],['vip','VIP',1,1,0]]);
 assert.deepEqual(i.team.map(e=>[e.name,e.cars,e.stations]),[['Ahmed',2,1],['Karim',1,1]]);assert.equal(i.unassigned,1);
 assert.match(weeklyHeadlines(i,t,id=>id).join('\n'),/By section: Normal 2, VIP 1\./);
});

test('empty week and phone masking',()=>{
 const i=weeklyInsights([],weekWindow('previous',now));assert.equal(i.totals.change,null);assert.equal(i.stages.slowest,null);
 assert.deepEqual(weeklyHeadlines(i,t,id=>id),['No confirmed visits yet this week.']);
 assert.equal(maskPhone('0100'),'•••');
});

test('reporting ledger keeps requested services, and only on the visit',async()=>{
 const db=new PGlite();await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 const wid=randomUUID();await db.query('insert into auth.users values($1)',[wid]);await db.query('select public.ranna_provision_owner($1,$2,$3)',[wid,wid+'@example.test',JSON.stringify(emptyWorkspace('car_wash'))]);
 const guestId=randomUUID(),ticketId=randomUUID(),services={items:[{id:randomUUID(),title:'Outside wash',icon:'wash',price:15000}],total:15000,currency:'EGP',note:'PRIVATE'};
 const state=emptyWorkspace('car_wash');
 state.guests=[{id:guestId,number:1,name:'Guest',phone:'+201001234567',size:1,status:'in_service',createdAt:at('2026-11-23T08:00Z'),ticketId}];
 state.tickets=[{id:ticketId,number:1,name:'Guest',reference:'',note:'PRIVATE NOTE',status:'preparing',guestId,phone:'+201001234567',services,sectionId:'vip',stations:[{id:'pre',name:'الغسيل',startedAt:at('2026-11-23T08:10Z'),endedAt:at('2026-11-23T08:20Z'),by:'e1'}],createdAt:at('2026-11-23T08:10Z')} as never];
 await db.query('update public.ranna_workspaces set data=$2 where id=$1',[wid,JSON.stringify(state)]);
 const rows=(await db.query<{data:InsightVisit&Visit}>('select * from public.ranna_report_visits($1,$2)',[wid,'2026-11'])).rows;
 assert.equal(rows.length,1);assert.equal(rows[0].data.services?.items?.[0].title,'Outside wash');assert.equal('note' in rows[0].data,false);assert.deepEqual(Object.keys(rows[0].data.services!),['items']);assert.equal(rows[0].data.sectionId,'vip');assert.equal(rows[0].data.stations?.[0].by,'e1');assert.deepEqual(Object.keys(rows[0].data.services!.items![0]).sort(),['id','title']);
});
