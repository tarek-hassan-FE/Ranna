import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyWorkspace} from '../lib/access.ts';
import {estimatedWait,ticketAttention} from '../lib/operations.ts';
import {dashboard} from '../lib/dashboard.ts';
import {shiftVisits} from '../lib/shift-board.ts';
const now=Date.parse('2026-11-02T10:00:00Z'),minute=60000;
const worker=(id:string)=>({id,name:id,order:Number(id),availability:'available' as const});
const guest=(id:string,number:number)=>({id,number,name:'Guest',size:1,status:'waiting' as const,createdAt:now,keysHandedOver:true});
const ticket=(id:string,employeeId?:string)=>({id,employeeId,number:1,name:'Guest',note:'',reference:'',status:'preparing' as const,phone:'+12025550100',createdAt:now});
test('a delayed pickup QR does not inflate service alerts, dashboard timing or the staff service clock',()=>{
 const s=emptyWorkspace('car_wash'),t={...ticket('pickup'),createdAt:now-90*minute,detailsConfirmedAt:now-2*minute};
 s.tickets=[t];assert.equal(ticketAttention(s,t,now),null);assert.equal(shiftVisits(s)[0].since,t.detailsConfirmedAt);
 s.tickets=[{...t,status:'ready',readyAt:now}];assert.equal(dashboard(s,now).median,2);
 // Older tickets without a confirmation timestamp retain their previous clock.
 assert.equal(ticketAttention(s,{...t,detailsConfirmedAt:undefined},now),'service');
});
test('wait estimate follows occupied employee lanes instead of placing cars onto already reserved workers',()=>{
 const s=emptyWorkspace('car_wash');s.employees=[worker('1'),worker('2')];s.tickets=[ticket('working','1')];
 s.guests=[guest('first',1),{...guest('reserved',2),employeeId:'2'},guest('next',3)];
 // Worker 2 is reserved; the first car waits for worker 1. The reservation
 // cannot jump ahead, nor can the same free worker serve two cars at once.
 assert.equal(estimatedWait(s,'first',now)?.min,20);
 assert.equal(estimatedWait(s,'reserved',now)?.min,20);
 assert.equal(estimatedWait(s,'next',now)?.min,40);
});
test('outstanding keys hide numeric estimates for dependent guests and resume after handover',()=>{
 const s=emptyWorkspace('car_wash');s.employees=[worker('1')];s.guests=[{...guest('away',1),keysHandedOver:false},guest('next',2)];
 assert.equal(estimatedWait(s,'away',now),null);assert.equal(estimatedWait(s,'next',now),null);
 s.guests[0].keysHandedOver=true;assert.equal(estimatedWait(s,'next',now)?.min,20);
});
test('a departing worker finishes their own car without occupying the incoming shift capacity',()=>{
 const s=emptyWorkspace('car_wash');s.employees=[{...worker('1'),availability:'off_duty'},worker('2')];
 s.tickets=[ticket('old-shift','1')];s.guests=[guest('next',1)];
 assert.equal(estimatedWait(s,'next',now)?.min,0);
 s.employees[1].availability='break';assert.equal(estimatedWait(s,'next',now),null);
});
test('wait samples exclude unscanned draft time and use the actual intake-to-ready duration',()=>{
 const s=emptyWorkspace('car_wash');s.employees=[worker('1')];
 s.tickets=Array.from({length:3},(_,i)=>({...ticket('done'+i),status:'collected',createdAt:now-100*minute,detailsConfirmedAt:now-15*minute,readyAt:now-5*minute}));
 s.guests=[guest('first',1),guest('next',2)];
 assert.equal(estimatedWait(s,'next',now)?.min,10);
});
