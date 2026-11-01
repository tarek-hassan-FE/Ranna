import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCommand,type Command,type Workspace} from "../lib/model.ts";
import {emptyWorkspace,customerWorkspace,canCommand,canCustomerCommand} from "../lib/access.ts";
import {dashboard} from "../lib/dashboard.ts";

// Vehicle check-in is unified; legacy direct tickets are seeded as they existed before.
const legacy=(s:Workspace,command:Command={action:"ticket.create"},now=Date.now())=>{const x=applyCommand({...s,business:{...s.business,type:"generic"}},command,crypto.randomUUID(),now);x.business.type=s.business.type;return x;};
const run=(s:ReturnType<typeof emptyWorkspace>,command:Parameters<typeof applyCommand>[1],now=Date.now())=>applyCommand(s,command,crypto.randomUUID(),now);
test("pickup QR reserves a ticket; its customer submits details once without changing staff notes",()=>{
 let s=legacy(emptyWorkspace("car_wash"),{action:"ticket.create",name:"Staff name",note:"Staff note"});const id=s.tickets[0].id;
 const claims={workspace:crypto.randomUUID(),kind:"ticket" as const,id,exp:Date.now()+10000};
 assert.equal(customerWorkspace(s,claims).tickets[0].intakePending,true);
 assert.throws(()=>run(s,{action:"ticket.status",id,status:"ready"}),/customer must scan/);
 const command={action:"ticket.details" as const,id,details:{name:"Customer",phone:"01012345678",carModel:"Corolla",plate:"ABC123"}};
 assert.equal(canCustomerCommand(claims,command),true);assert.equal(canCustomerCommand({...claims,id:crypto.randomUUID()},command),false);
 for(const role of ["owner","cashier","counter","operator","display"] as const)assert.equal(canCommand(role,command),false);
 s=run(s,command);assert.equal(s.tickets[0].phone,"+201012345678");assert.equal(s.tickets[0].name,"Staff name");assert.equal(s.tickets[0].guestName,"Customer");assert.equal(s.tickets[0].note,"Staff note");
 assert.equal(customerWorkspace(s,claims).tickets[0].intakePending,false);assert.equal(customerWorkspace(s,claims).tickets[0].phone,undefined);
 assert.throws(()=>run(s,command),/already submitted/);
 assert.throws(()=>run(s,{action:"ticket.create"}),/unified check-in/);const second=legacy(s).tickets.at(-1)!;
 s=legacy(s);assert.throws(()=>run(s,{...command,id:s.tickets.at(-1)!.id}),/active visit/);
 assert.ok(second.id);
});
test("operator combines reception and service actions without owner controls or private reports",()=>{
 assert.equal(canCommand("operator",{action:"ticket.create"}),true);
 assert.equal(canCommand("operator",{action:"ticket.status",id:"test",status:"ready"}),true);
 assert.equal(canCommand("operator",{action:"guest.start",id:"test"}),true);
 assert.equal(canCommand("operator",{action:"waiting.configure",policy:{mode:"auto",graceMinutes:5},joinEnabled:true}),false);
 assert.equal(canCommand("operator",{action:"employee.create",name:"Test"}),false);
});
test("owner statistics deduplicate linked arrivals, exclude unfinished intake and use Cairo day boundaries",()=>{
 const now=Date.parse("2026-10-30T10:00:00Z");let s=emptyWorkspace("car_wash");s.business.configured=true;s.business.joinEnabled=true;
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"Customer",phone:"01012345678",carModel:"Corolla",plate:"ABC123"},now-3600000);
 const id=s.guests[0].id;s=run(s,{action:"guest.status",id,status:"called"},now-1800000);s=run(s,{action:"guest.start",id},now-1200000);
 const tid=s.tickets[0].id;s=run(s,{action:"ticket.status",id:tid,status:"ready"},now-600000);s=run(s,{action:"ticket.status",id:tid,status:"collected"},now);
 s=legacy(s,{action:"ticket.create"},now);
 const stats=dashboard(s,now);assert.equal(stats.arrivals,1);assert.equal(stats.completed,1);assert.equal(stats.pending,1);assert.equal(stats.inService,0);assert.equal(stats.median,10);assert.equal(stats.buckets.reduce((n,b)=>n+b.arrivals,0),1);
 s.tickets[0].collectedAt=Date.parse("2026-10-29T20:00:00Z");assert.equal(dashboard(s,now).completed,0);
});
