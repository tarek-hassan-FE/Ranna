import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyWorkspace,canCommand,canCustomerCommand,customerWorkspace} from '../lib/access.ts';
import {applyCommand,type Command} from '../lib/model.ts';
import {canStartVisit,serviceQueue} from '../lib/vehicle.ts';
const run=(s:ReturnType<typeof emptyWorkspace>,command:Command)=>applyCommand(s,command,crypto.randomUUID());
function visit(){
 let s=emptyWorkspace('car_wash');Object.assign(s.business,{configured:true,joinEnabled:true});
 return run(s,{action:'guest.join',id:crypto.randomUUID(),keysHandedOver:false,name:'Guest',phone:'01012345678',carModel:'Car',plate:'TEST'});
}
test('staff receipt unblocks a returned car, clears its deadline and preserves its queue reservation',()=>{
 let s=visit();const id=s.guests[0].id;
 s=run(s,{action:'guest.status',id,status:'called'});
 const position=s.guests[0].queueOrder,order=serviceQueue(s).map(g=>g.id);
 assert.equal(canStartVisit(s,id),false);
 s=run(s,{action:'guest.keysReceived',id});
 assert.equal(s.guests[0].keysHandedOver,true);assert.equal(s.guests[0].queueOrder,position);
 assert.deepEqual(serviceQueue(s).map(g=>g.id),order);
 for(const field of ['deadlineAt','calledAt','skipMode','acknowledgedAt'] as const)assert.equal(s.guests[0][field],undefined);
 assert.match(s.activities[0].text,/Staff confirmed/);assert.equal(canStartVisit(s,id),true);
 assert.throws(()=>run(s,{action:'guest.keysReceived',id}),/already recorded/);
 s=run(s,{action:'guest.start',id});assert.throws(()=>run(s,{action:'guest.keysReceived',id}),/no longer/);
});
test('keys receipt permissions exclude display and customer capabilities; customer updates stay separate',()=>{
 const id=crypto.randomUUID(),command={action:'guest.keysReceived' as const,id};
 for(const role of ['owner','admin','cashier','counter','operator'] as const)assert.equal(canCommand(role,command),true);
 assert.equal(canCommand('display',command),false);
 assert.equal(canCustomerCommand({workspace:crypto.randomUUID(),id,kind:'guest',exp:Date.now()+60000},command),false);
 assert.equal(canCommand('owner',{action:'guest.keys',id,handedOver:true}),false);
 let s=visit();s=run(s,{action:'guest.status',id:s.guests[0].id,status:'cancelled'});
 assert.throws(()=>run(s,{action:'guest.keysReceived',id:s.guests[0].id}),/no longer/);
 const generic=emptyWorkspace('generic');generic.guests=[{...visit().guests[0]}];
 assert.throws(()=>run(generic,{action:'guest.keysReceived',id:generic.guests[0].id}),/no longer/);
});
test('staff receipt identity stays private in the customer projection',()=>{
 let s=visit();s=run(s,{action:'guest.keysReceived',id:s.guests[0].id});s.guests[0].keysReceivedBy=crypto.randomUUID();
 const publicState=customerWorkspace(s,{workspace:crypto.randomUUID(),id:s.guests[0].id,kind:'guest',exp:Date.now()+60000});
 assert.equal(publicState.guests[0].keysReceivedBy,undefined);assert.equal(publicState.guests[0].keysHandedOver,true);
});
