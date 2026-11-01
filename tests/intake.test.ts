import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCommand,type Command,type Workspace} from "../lib/model.ts";
import {emptyWorkspace,customerWorkspace,canCommand,canCustomerCommand,signJoinDevice,verifyJoinDevice,signTicket,verifyTicket} from "../lib/access.ts";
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
 s=run(s,{action:"guest.create",name:"Customer",size:1,phone:"01012345678",carModel:"Corolla",plate:"ABC123",note:"",reference:""},now-3600000);
 const id=s.guests[0].id;s=run(s,{action:"guest.status",id,status:"called"},now-1800000);s=run(s,{action:"guest.start",id},now-1200000);
 const tid=s.tickets[0].id;s=run(s,{action:"ticket.status",id:tid,status:"ready"},now-600000);s=run(s,{action:"ticket.status",id:tid,status:"collected"},now);
 s=legacy(s,{action:"ticket.create"},now);
 const stats=dashboard(s,now);assert.equal(stats.arrivals,1);assert.equal(stats.completed,1);assert.equal(stats.pending,1);assert.equal(stats.inService,0);assert.equal(stats.median,10);assert.equal(stats.buckets.reduce((n,b)=>n+b.arrivals,0),1);
 s.tickets[0].collectedAt=Date.parse("2026-10-29T20:00:00Z");assert.equal(dashboard(s,now).completed,0);
});
test("bulk cancel only touches unstarted entrance-QR visits and needs queue management",()=>{
 let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true});
 s=run(s,{action:"guest.create",name:"",size:1,phone:"01012345602",carModel:"B",plate:"",note:"",reference:""});const desk=s.guests[0].id;
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345601",carModel:"A",plate:""});const qr=s.guests[1].id;
 assert.equal(s.guests[1].source,"qr");assert.equal(s.guests[1].status,"waiting");
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345603",carModel:"C",plate:""});const started=s.guests[2].id;
 s.guests[2].status="in_service";
 const command={action:"guest.cancelQr" as const,ids:[qr,desk,started]};
 assert.equal(canCommand("owner",command),true);assert.equal(canCommand("cashier",command),false);assert.equal(canCommand("counter",command),false);
 assert.equal(canCommand("operator",command,["cashier","counter"]),false);assert.equal(canCommand("operator",command,["cashier","counter","queue_manage"]),true);
 s=run(s,command);assert.deepEqual(s.guests.map(g=>g.status),["waiting","cancelled","in_service"]);
 assert.throws(()=>run(s,{action:"guest.cancelQr",ids:[desk]}),/already changed/);
});
test("entrance-QR visits are marked billable once, on first service start",()=>{
 let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true});
 s=run(s,{action:"guest.create",name:"",size:1,phone:"01012345612",carModel:"B",plate:"",note:"",reference:""});
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345611",carModel:"A",plate:""});
 assert.equal(s.guests[1].billedAt,undefined);s=run(s,{action:"guest.start",id:s.guests[0].id});assert.equal(s.guests[0].billedAt,undefined);
 s=run(s,{action:"guest.start",id:s.guests[1].id},1000);assert.equal(s.guests[1].billedAt,1000);
});
test("an entrance-QR visit with nobody ahead and a free worker starts service immediately",()=>{
 let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true});
 s=run(s,{action:"employee.create",name:"Ali",shiftIds:[]});s=run(s,{action:"employee.create",name:"Omar",shiftIds:[]});
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345621",carModel:"A",plate:""},500);
 const first=s.guests[0];assert.equal(first.status,"in_service");assert.equal(first.billedAt,500);
 const ticket=s.tickets.find(t=>t.guestId===first.id)!;assert.equal(ticket.status,"preparing");assert.equal(ticket.employeeId,s.employees![0].id);
 // Second car: one worker is still free, so it also starts straight away.
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345622",carModel:"B",plate:""});
 assert.equal(s.guests[1].status,"in_service");assert.equal(s.tickets.find(t=>t.guestId===s.guests[1].id)!.employeeId,s.employees![1].id);
 // Everyone busy: the next car waits for staff.
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345623",carModel:"C",plate:""});
 assert.equal(s.guests[2].status,"waiting");assert.equal(s.guests[2].billedAt,undefined);
 // Somebody already waiting: a new car never jumps the queue, even when a worker frees up.
 s=run(s,{action:"ticket.status",id:ticket.id,status:"ready"});
 s=run(s,{action:"guest.join",id:crypto.randomUUID(),name:"",phone:"01012345624",carModel:"D",plate:""});
 assert.equal(s.guests[3].status,"waiting");
 // Staff-created visits keep the manual start.
 const desk=run(emptyWorkspace("car_wash"),{action:"guest.create",name:"",size:1,phone:"01012345625",carModel:"E",plate:"",note:"",reference:""});
 assert.equal(desk.guests[0].status,"waiting");
});
test("the per-browser QR marker is signed, expires and is not interchangeable with ticket capabilities",()=>{
 const secret="x".repeat(40),claims={workspace:crypto.randomUUID(),id:crypto.randomUUID(),exp:Date.now()+60000};
 const marker=signJoinDevice(claims,secret);assert.deepEqual(verifyJoinDevice(marker,secret),claims);
 assert.equal(verifyJoinDevice(marker,"y".repeat(40)),null);assert.equal(verifyJoinDevice(marker,secret,claims.exp+1),null);assert.equal(verifyJoinDevice(undefined,secret),null);
 const ticket=signTicket({...claims,kind:"guest"},secret);assert.equal(verifyJoinDevice(ticket,secret),null);assert.equal(verifyTicket(marker,secret),null);
});
