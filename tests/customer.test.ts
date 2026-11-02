import {test} from "node:test";
import assert from "node:assert/strict";
import {emptyWorkspace,canCommand,customerWorkspace} from "../lib/access.ts";
import {applyCommand} from "../lib/model.ts";
import {recalledGuest,rememberGuest,forgetGuests} from "../lib/guest-memory.ts";
const run=(s:ReturnType<typeof emptyWorkspace>,c:Parameters<typeof applyCommand>[1])=>applyCommand(s,c,crypto.randomUUID());
test("customer loyalty enrollment links a registered identity and never claims another phone card",()=>{
 let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true,loyalty:true});s=run(s,{action:"guest.join",keysHandedOver:true,id:crypto.randomUUID(),name:"Customer",phone:"01012345678",carModel:"Car",plate:"ABC123"});const id=s.guests[0].id;const customerId=crypto.randomUUID();
 const enroll={action:"member.enroll" as const,customerId,name:"Registered",phone:"01012345678",kind:"guest" as const,id};
 for(const role of ["owner","cashier","counter","operator","display"] as const)assert.equal(canCommand(role,enroll),false);
 s=run(s,enroll);assert.equal(s.members.length,1);assert.equal(s.members[0].customerId,customerId);assert.equal(s.guests[0].memberId,s.members[0].id);assert.equal(run(s,enroll).members.length,1);
 assert.throws(()=>run(s,{...enroll,customerId:crypto.randomUUID()}),/حساب ولاء تاني/);
 s=run(s,{action:"guest.status",id,status:"cancelled"});assert.throws(()=>run(s,{...enroll,customerId:crypto.randomUUID()}),/خلصت/);
 const projection=customerWorkspace(s,{workspace:crypto.randomUUID(),id,kind:"guest",exp:Date.now()+10000});assert.equal(projection.business.loyaltyEnrollmentEnabled,true);assert.equal(JSON.stringify(projection).includes(customerId),false);
 s.business.loyalty=false;assert.throws(()=>run(s,enroll),/متوقف/);
});
test("remembered guests are normalized, scoped to browser storage and can be forgotten",()=>{
 const data=new Map<string,string>();Object.defineProperty(globalThis,"localStorage",{value:{getItem:(k:string)=>data.get(k)||null,setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k)},configurable:true});
 rememberGuest({name:"Guest",phone:"01012345678",carModel:"Corolla",plate:"TEST"});assert.equal(recalledGuest()?.phone,"+201012345678");assert.equal(recalledGuest("٠١٠١٢٣٤٥٦٧٨")?.carModel,"Corolla");assert.equal(recalledGuest("01012345679"),undefined);forgetGuests();assert.equal(recalledGuest(),undefined);
});

test("repeat visits link only an authenticated enrolled customer with the matching phone",()=>{
 let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true,loyalty:true});const customerId=crypto.randomUUID();s.members=[{id:crypto.randomUUID(),customerId,phone:"+201012345678",name:"Registered",stamps:0,redeemed:0}];
 const command={action:"guest.join" as const,keysHandedOver:true,id:crypto.randomUUID(),name:"Customer",phone:"01012345678",carModel:"Car",plate:"ABC123"};
 assert.equal(applyCommand(s,command,command.id).guests[0].memberId,undefined);
 assert.equal(applyCommand(s,command,command.id,Date.now(),crypto.randomUUID()).guests[0].memberId,undefined);
 assert.equal(applyCommand(s,command,command.id,Date.now(),customerId).guests[0].memberId,s.members[0].id);
});
