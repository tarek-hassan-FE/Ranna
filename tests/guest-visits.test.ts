import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestVisits,saveGuestVisit,removeGuestVisit,latestGuestVisit,closedVisit,VISITS_KEY} from '../lib/guest-visits.ts';
import {emptyWorkspace} from '../lib/access.ts';
const now=1793808000000;
const store=()=>{const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};};
const workspace=()=>{const w=emptyWorkspace('car_wash');w.business.name='Centre';w.business.payment={enabled:true,instructions:'Ask reception',url:'https://ipn.eg/example'};w.tickets=[{id:'ticket-one',number:1,createdAt:now-10000,collectedAt:now,status:'collected',name:'Private name',note:'Private note',reference:'Secret',plate:'ABC123'}];return w;};
test('latest visit follows arrival time rather than active-first history or refresh time',()=>{
 const s=store(),w=workspace();const visit=saveGuestVisit(w,'ticket','ticket-one','token',s,now)!;
 const olderActive={...visit,id:'older',status:'preparing' as const,visitAt:now-60000,updatedAt:now+60000};
 assert.equal(latestGuestVisit([olderActive,visit])?.id,visit.id);
 assert.equal(latestGuestVisit([]),undefined);
 // Next launch goes home when the newest visit is closed, even if older history is active.
 assert.equal(closedVisit(latestGuestVisit([olderActive,visit])!.status),true);
 assert.equal(closedVisit(latestGuestVisit([{...olderActive,visitAt:visit.visitAt,updatedAt:now},{...visit,updatedAt:now-1}])!.status),false);
 assert.equal(s.getItem(VISITS_KEY)?.includes('Private'),false);assert.equal(s.getItem(VISITS_KEY)?.includes('Secret'),false);
});
test('legacy completion fallback persists across repeated observations',()=>{
 const s=store(),w=workspace();delete w.tickets[0].collectedAt;
 saveGuestVisit(w,'ticket','ticket-one','token',s,now);
 const v=saveGuestVisit(w,'ticket','ticket-one','token',s,now+60000)!;assert.equal(v.completedAt,now);
 w.tickets[0].status='preparing';assert.equal(saveGuestVisit(w,'ticket','ticket-one','token',s,now+60001)!.completedAt,undefined);
});
test('expiry removes capabilities while saved payment guidance survives until visit day 90',()=>{
 const s=store(),w=workspace();const token=btoa(JSON.stringify({exp:now+1000}))+'.mac';
 saveGuestVisit(w,'ticket','ticket-one',token,s,now);
 let v=guestVisits(s,now+1001)[0];assert.equal(v.link,undefined);assert.equal(v.payment?.instructions,'Ask reception');
 saveGuestVisit(w,'ticket','ticket-one',token,s,now+2000);
 v=guestVisits(s,now+3000)[0];assert.equal(v.visitAt,now-10000);assert.equal(v.link,undefined);
 assert.equal(guestVisits(s,now+90*86400000).length,0);assert.equal(s.getItem(VISITS_KEY)?.includes(token),false);
});
test('migration preserves known link information without inventing details',()=>{
 const s=store();s.setItem('ranna-guest-tickets-v1',JSON.stringify([{kind:'guest',id:'old',number:'W-001',access:'old-token',closed:true,savedAt:now}]));
 const list=guestVisits(s,now);assert.equal(list.length,1);assert.equal(list[0].business,undefined);assert.equal(list[0].status,'unknown');assert.equal(s.getItem('ranna-guest-tickets-v1'),null);
 assert.equal(guestVisits(s,now).length,1);
 removeGuestVisit(undefined,s);assert.equal(guestVisits(s).length,0);
});
test('invalid storage is safe, valid records survive write failures, clearing cannot resurrect old links',()=>{
 const s=store();s.setItem(VISITS_KEY,'{broken');assert.deepEqual(guestVisits(s,now),[]);
 const w=workspace();saveGuestVisit(w,'ticket','ticket-one','token',s,now);
 const readonly={...s,setItem:()=>{throw new Error('full');}};
 assert.equal(guestVisits(readonly,now).length,1);assert.ok(saveGuestVisit(w,'ticket','ticket-one','token',readonly,now));
 assert.deepEqual(guestVisits({...s,getItem:()=>{throw new Error('disabled');}},now),[]);
 removeGuestVisit('ticket:ticket-one',s);assert.equal(guestVisits(s).length,0);
});
test('history is bounded to 100 visits and lists active visits before finished ones',()=>{
 const s=store(),w=workspace();for(let i=0;i<105;i++){w.tickets[0].id='id-'+i;w.tickets[0].createdAt=now+i;saveGuestVisit(w,'ticket','id-'+i,'token',s,now+i);}
 assert.equal(guestVisits(s,now+105).length,100);
 w.tickets[0].id='active';w.tickets[0].status='preparing';w.tickets[0].createdAt=now+106;saveGuestVisit(w,'ticket','active','token',s,now+106);
 assert.equal(guestVisits(s,now+107)[0].id,'active');
});
