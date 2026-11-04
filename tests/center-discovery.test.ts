import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyWorkspace} from '../lib/access.ts';
import {centerWait,publicCenter} from '../lib/center-discovery.ts';
import {guestReturn} from '../lib/guest-return.ts';
const now=Date.parse('2026-11-04T12:00:00Z');
const center=()=>{const s=emptyWorkspace('car_wash');Object.assign(s.business,{configured:true,joinEnabled:true,operations:{serviceMinutes:20,stalledMinutes:45,pickupMinutes:15}});s.employees=[{id:'worker',name:'Private worker',order:1,availability:'available'}];return s;};
test('discovery uses recent average, active workload, parallel staff, and configured fallback',()=>{
 const s=center();assert.equal(centerWait(s,now).minutes,0);assert.equal(centerWait(s,now).basis,'configured');
 s.tickets=[10,20,30].map((minutes,i)=>({id:'old-'+i,number:i,status:'collected' as const,phone:'+201012345678',name:'Private',reference:'Private receipt',note:'Private note',createdAt:now-(minutes+5)*60000,detailsConfirmedAt:now-(minutes+5)*60000,readyAt:now-5*60000,collectedAt:now-4*60000}));
 s.tickets.push({id:'current',number:4,status:'preparing',phone:'+201012345678',employeeId:'worker',name:'Private',reference:'',note:'',createdAt:now-5*60000});
 s.guests=[{id:'ahead',number:1,status:'waiting',name:'Private guest',size:1,createdAt:now-60000,keysHandedOver:false}];
 assert.equal(centerWait(s,now).averageMinutes,20);assert.equal(centerWait(s,now).minutes,35);assert.equal(centerWait(s,now).conditional,true);
 s.employees!.push({id:'second',name:'Another private worker',order:2,availability:'available'});assert.equal(centerWait(s,now).minutes,15);
 s.employees=[];assert.equal(centerWait(s,now).minutes,null);s.business.assignmentEnabled=false;assert.equal(centerWait(s,now).minutes,35);
 s.tickets[0].readyAt=now+60000;assert.equal(centerWait(s,now).samples,2);
});
test('public center projection never includes guest, staff, capabilities, receipt or account data',()=>{
 const s=center();s.activities=[{id:'secret',text:'Private activity',textAr:'Private activity',time:now}];s.members=[{id:'secret',name:'Private member',stamps:1,redeemed:0}];s.business.pickup='Private instructions';s.business.phone='+2021234567890';s.business.mapUrl='https://maps.example.test/branch';
 const result=publicCenter({id:crypto.randomUUID(),data:s,selected_plan:'starter',access_mode:'pilot',trial_ends_at:null,rating:null,review_count:0},now);
 // Domain rules would allow booking, but the global flag keeps it closed until an online payment gateway exists.
 assert.equal(result.bookable,false);assert.equal(result.rating,null);assert.equal(result.reviewCount,0);
 assert.doesNotMatch(JSON.stringify(result),/Private|employee|member|tickets|requests|capability|pickup/);
 assert.deepEqual(result.promotions,[]);
 s.business.returnEnabled=false;assert.equal(publicCenter({id:'id',data:s,selected_plan:'growth',access_mode:'pilot',trial_ends_at:null,rating:4,review_count:1},now).bookable,false);
});
test('customer auth returns accept only the guest home and bounded intent',()=>{
 const id=crypto.randomUUID();assert.equal(guestReturn('/guest?center='+id+'&action=book'),'/guest?center='+id+'&action=book');
 for(const value of ['//evil.test/guest','https://evil.test/guest','/creator','/guest?next=/creator','/guest?center=bad','/guest?action=book','/guest?tab=visits&tab=centers','/guest?reset=0'])assert.equal(guestReturn(value),undefined,value);
});
