import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {canCommand,emptyWorkspace,signTicket,verifyTicket,customerWorkspace,staffWorkspace} from '../lib/access.ts';
const secret='test-only-secret-not-for-deployment-12345';
test('ticket capabilities reject tampering, expiry, wrong keys and malformed inputs',()=>{
 const claims={workspace:randomUUID(),id:randomUUID(),kind:'ticket' as const,exp:5000};const token=signTicket(claims,secret);
 assert.deepEqual(verifyTicket(token,secret,4999),claims);
 assert.equal(verifyTicket(token,secret,5000),null);
 assert.equal(verifyTicket(token,secret+'wrong',0),null);
 assert.equal(verifyTicket(token+'x',secret,0),null);
 const changed=Buffer.from(JSON.stringify({...claims,workspace:randomUUID()})).toString('base64url')+'.'+token.split('.')[1];
 assert.equal(verifyTicket(changed,secret,0),null);
 for(const value of ['', '.', 'a.b.c', 'x'.repeat(1025)])assert.equal(verifyTicket(value,secret,0),null);
});
test('public projection contains only its own ticket and no private fields',()=>{
 const s=emptyWorkspace();const id=randomUUID();s.business.name='First business';
 s.tickets=[{id,number:1,status:'ready',name:'PRIVATE NAME',note:'PRIVATE NOTE',reference:'PRIVATE REF',memberId:'PRIVATE MEMBER',createdAt:1,readyAt:2},{id:randomUUID(),number:2,status:'preparing',name:'OTHER PERSON',note:'SECRET',reference:'OTHER REF',createdAt:1}];
 s.members=[{id:'member',name:'LOYALTY PERSON',stamps:1,redeemed:0}];s.activities=[{id:'a',time:1,text:'INTERNAL ACTIVITY',textAr:'private'}];
 const result=customerWorkspace(s,{workspace:randomUUID(),id,kind:'ticket',exp:100});const text=JSON.stringify(result);
 for(const value of ['PRIVATE','OTHER','SECRET','LOYALTY','INTERNAL'])assert.ok(!text.includes(value));
 assert.equal(result.tickets.length,1);assert.equal(result.tickets[0].number,1);assert.equal(result.tickets[0].readyAt,2);
});
test('guest projection flags a redeemed reward or linked pass as yes/no only, so no amount is guessed',()=>{
 const s=emptyWorkspace();const id=randomUUID();
 s.tickets=[{id,number:1,status:'ready',name:'',note:'',reference:'',createdAt:1,readyAt:2}];
 const claims={workspace:randomUUID(),id,kind:'ticket' as const,exp:100};
 let result=customerWorkspace(s,claims);assert.equal(result.rewardRedeemed,undefined);assert.equal(result.passLinked,undefined);
 s.tickets[0].loyaltyRedeem={memberId:'PRIVATE MEMBER',programVersion:1,at:3};s.tickets[0].washPassId='PRIVATE-PASS';
 result=customerWorkspace(s,claims);assert.equal(result.rewardRedeemed,true);assert.equal(result.passLinked,true);
 const text=JSON.stringify(result);assert.ok(!text.includes('PRIVATE'));
});
test('waiting customers receive a count, not other customer records',()=>{
 const s=emptyWorkspace();const id=randomUUID();s.guests=[{id:randomUUID(),number:1,name:'Other person',size:2,status:'waiting',createdAt:1},{id,number:2,name:'Self',size:3,status:'waiting',createdAt:2}];
 const result=customerWorkspace(s,{workspace:randomUUID(),id,kind:'guest',exp:100});assert.equal(result.ahead,1);assert.equal(result.guests.length,1);assert.equal(result.guests[0].name,'');
});
test('role permissions deny administration, destructive reset and impersonated acknowledgement',()=>{
 assert.equal(canCommand('cashier',{action:'ticket.create'}),true);
 assert.equal(canCommand('cashier',{action:'ticket.status',id:'a',status:'ready'}),false);
 assert.equal(canCommand('counter',{action:'ticket.status',id:'a',status:'ready'}),true);
 assert.equal(canCommand('counter',{action:'module.toggle',module:'loyalty',enabled:true}),false);
 for(const role of ['owner','cashier','counter','display'] as const){assert.equal(canCommand(role,{action:'demo.reset'}),false);assert.equal(canCommand(role,{action:'alert.acknowledge',kind:'ticket',id:'a',readyAt:1}),false);}
 assert.equal(canCommand('display',{action:'ticket.create'}),false);
});
test('display data contains no customer identity, notes, receipts or customer capabilities',()=>{
 const s=emptyWorkspace();s.tickets=[{id:randomUUID(),number:1,status:'preparing',createdAt:1,name:'SECRET',note:'SECRET',reference:'SECRET'}];s.members=[{id:'secret',name:'SECRET',stamps:2,redeemed:0}];
 const out=staffWorkspace(s,'display');assert.ok(!JSON.stringify(out).includes('SECRET'));assert.equal(out.tickets[0].number,1);
});
test('production workspace starts without example customers',()=>{
 const s=emptyWorkspace();assert.equal(s.tickets.length+s.guests.length+s.members.length+s.activities.length,0);assert.equal(s.business.configured,false);assert.equal(s.nextTicket,1);
});
test('loyalty milestone messages stay scoped to the verified member linked to this visit',()=>{
 const s=emptyWorkspace('car_wash');s.business.loyalty=true;
 s.business.program={version:2,target:3,milestones:[{visit:3,note:'20% discount'}],startAt:null,endAt:null,validityDays:null};
 const id=randomUUID();s.tickets=[{id,number:1,status:'preparing',createdAt:1,name:'',note:'PRIVATE',reference:'',phone:'+201012345678'}];
 s.members=[{id:'member',name:'PRIVATE',customerId:'verified',phone:'+201012345678',stamps:2,redeemed:0}];
 const claims={workspace:randomUUID(),id,kind:'ticket' as const,exp:100};
 assert.equal(customerWorkspace(s,claims).customerCard,undefined,'phone alone cannot reveal a loyalty card');
 s.tickets[0].memberId='member';const card=customerWorkspace(s,claims).customerCard!;
 assert.equal(card.benefitNote,'20% discount');assert.equal(card.rewardReady,false);assert.equal(card.benefitOnThisVisit,true);assert.equal(card.earnedAt,undefined);
 s.tickets[0].status='collected';s.tickets[0].loyaltyAward={memberId:'member',programVersion:2,visit:3,note:'20% discount',at:123};s.members[0].stamps=3;
 assert.equal(customerWorkspace(s,claims).customerCard!.earnedAt,123);assert.equal(customerWorkspace(s,claims).customerCard!.rewardReady,true);
 s.tickets[0].loyaltyAward.voidedAt=124;s.members[0].stamps=2;
 assert.equal(customerWorkspace(s,claims).customerCard!.earnedAt,undefined);assert.equal(customerWorkspace(s,claims).customerCard!.benefitNote,undefined);
});
