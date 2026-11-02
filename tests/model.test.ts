import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyCommand, seed } from '../lib/model.ts';
const id=()=>crypto.randomUUID();
test('ticket retries are idempotent and numbering is unique',()=>{let s=seed();const key=id();s=applyCommand(s,{action:'ticket.create',reference:'TEST'},key);assert.equal(s.nextTicket,106);assert.equal(applyCommand(s,{action:'ticket.create',reference:'TEST'},key).tickets.length,5);assert.throws(()=>applyCommand(s,{action:'ticket.create',reference:'TEST'},id()));s=applyCommand(s,{action:'ticket.create',reference:'NEXT'},id());assert.equal(s.tickets.at(-1)?.number,106);});
test('collected tickets are terminal and loyalty earns only once',()=>{let s=seed();s.business.loyalty=true;const customerId=id();s.members[0].customerId=customerId;s=applyCommand(s,{action:'ticket.create'},id());const ticket=s.tickets.at(-1)!;s=applyCommand(s,{action:'member.enroll',customerId,name:'Salma',kind:'ticket',id:ticket.id},id());assert.throws(()=>applyCommand(s,{action:'ticket.status',id:ticket.id,status:'collected'},id()));s=applyCommand(s,{action:'ticket.status',id:ticket.id,status:'ready'},id());s=applyCommand(s,{action:'ticket.status',id:ticket.id,status:'collected'},id());assert.equal(s.members[0].stamps,7);assert.throws(()=>applyCommand(s,{action:'ticket.status',id:ticket.id,status:'collected'},id()));});
test('disabled waiting list blocks joins but drains existing parties',()=>{let s=seed();s=applyCommand(s,{action:'module.toggle',module:'waitlist',enabled:false},id());assert.throws(()=>applyCommand(s,{action:'guest.create',name:'Test',size:2},id()));s=applyCommand(s,{action:'guest.status',id:'guest-11',status:'seated'},id());assert.equal(s.guests[0].status,'seated');});
test('reward redemption happens once inside the account owner visit',()=>{let s=seed();s.members[1].customerId=id();s.tickets[1].memberId='member-2';assert.throws(()=>applyCommand(s,{action:'visit.redeem',id:'sample-102'},id()));s.business.loyalty=true;assert.throws(()=>applyCommand(s,{action:'visit.redeem',id:'sample-103'},id()),/enough/);s=applyCommand(s,{action:'visit.redeem',id:'sample-102'},id());assert.equal(s.members[1].stamps,0);assert.equal(s.members[1].redeemed,2);assert.equal(s.tickets[1].loyaltyRedeem?.memberId,'member-2');s.members[1].stamps=8;assert.throws(()=>applyCommand(s,{action:'visit.redeem',id:'sample-102'},id()),/active visit/);});
test('invalid input is rejected and ready correction preserves audit history',()=>{let s=seed();assert.throws(()=>applyCommand(s,{action:'guest.create',name:'',size:0},id()));s=applyCommand(s,{action:'ticket.status',id:'sample-102',status:'preparing'},id());assert.equal(s.tickets[1].readyAt,undefined);assert.equal(s.activities[0].text,'A-102 returned to preparing');});
test('noted is idempotent and separate from collection and loyalty',()=>{
  let s=seed(1000000); s.business.loyalty=true; s.members[0].customerId=id(); s.tickets[1].memberId='member-1';
  const action={action:'alert.acknowledge' as const,kind:'ticket' as const,id:'sample-102',readyAt:s.tickets[1].readyAt!};
  s=applyCommand(s,action,id(),1000010);
  assert.equal(s.tickets[1].acknowledgedAt,1000010); assert.equal(s.tickets[1].status,'ready'); assert.equal(s.members[0].stamps,6);
  const count=s.activities.length; s=applyCommand(s,action,id(),1000020);
  assert.equal(s.tickets[1].acknowledgedAt,1000010); assert.equal(s.activities.length,count);
  s=applyCommand(s,{action:'ticket.status',id:'sample-102',status:'collected'},id(),1000030);
  assert.equal(s.members[0].stamps,7); assert.throws(()=>applyCommand(s,action,id()));
});
test('a new ready cycle clears noted and rejects stale acknowledgement',()=>{
  let s=seed(1000000); const old=s.tickets[1].readyAt!;
  s=applyCommand(s,{action:'alert.acknowledge',kind:'ticket',id:'sample-102',readyAt:old},id());
  s=applyCommand(s,{action:'ticket.status',id:'sample-102',status:'preparing'},id());
  assert.equal(s.tickets[1].acknowledgedAt,undefined);
  assert.throws(()=>applyCommand(s,{action:'alert.acknowledge',kind:'ticket',id:'sample-102',readyAt:old},id()));
  s=applyCommand(s,{action:'ticket.status',id:'sample-102',status:'ready'},id(),2000000);
  assert.throws(()=>applyCommand(s,{action:'alert.acknowledge',kind:'ticket',id:'sample-102',readyAt:old},id()));
  s=applyCommand(s,{action:'alert.acknowledge',kind:'ticket',id:'sample-102',readyAt:2000000},id());
  assert.ok(s.tickets[1].acknowledgedAt);
});
test('waiting-list acknowledgement leaves the party called until seated',()=>{
  let s=seed(1000000);
  assert.throws(()=>applyCommand(s,{action:'alert.acknowledge',kind:'guest',id:'guest-12',readyAt:5},id()));
  s=applyCommand(s,{action:'alert.acknowledge',kind:'guest',id:'guest-11',readyAt:s.guests[0].calledAt!},id());
  assert.equal(s.guests[0].status,'called'); assert.ok(s.guests[0].acknowledgedAt);
  s=applyCommand(s,{action:'guest.status',id:'guest-11',status:'waiting'},id());
  assert.equal(s.guests[0].acknowledgedAt,undefined); assert.equal(s.guests[0].calledAt,undefined);
});
test('old staff-made cards without an account no longer earn',()=>{let s=seed();s.business.loyalty=true;s.tickets[1].memberId='member-1';s=applyCommand(s,{action:'ticket.status',id:'sample-102',status:'collected'},id());assert.equal(s.members[0].stamps,6);assert.equal(s.tickets[1].loyaltyAward,undefined);});
