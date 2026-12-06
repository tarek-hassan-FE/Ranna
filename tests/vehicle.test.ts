import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { emptyWorkspace, customerWorkspace, staffWorkspace, signJoin, verifyJoin, signTicket, verifyTicket, canCommand } from "../lib/access.ts";
import { applyCommand, type Command, type Workspace } from "../lib/model.ts";
import { canStartVisit, serviceQueue, joinSchema, employeeAssignment, employeeQueue, cardExpired, activePromotions, telHref } from "../lib/vehicle.ts";
import { cairoBoundary, cairoDate } from "../lib/cairo-time.ts";
import { readyEvent, statusChanges } from "../lib/push.ts";
const now=1_800_000_000_000;
const details={name:"Customer",phone:"01012345678",carModel:"Corolla",plate:"ABC123"};
const run=(s:Workspace,command:Command,time=now)=>applyCommand(s,command,crypto.randomUUID(),time);
const customerId="7d3b8f0e-5b8a-4a1f-9e3c-2f6f2d9a1c11";
const enroll=(s:Workspace,kind:"guest"|"ticket",id:string,time=now)=>run(s,{action:"member.enroll",customerId,name:"Customer",phone:details.phone,kind,id},time);
function workspace(){const s=emptyWorkspace("car_wash");s.business.configured=true;s.business.joinEnabled=true;s.business.loyalty=true;return s;}
// Staff-created visits wait for a manual start (entrance-QR joins can start immediately).
function joined(){return run(workspace(),{action:"guest.create",size:1,note:"",reference:"",...details});}

test("vehicle intake normalizes local and Arabic phones and requires a vehicle identifier",()=>{
 assert.equal(joinSchema.parse({...details,phone:"٠١٠ ١٢٣٤ ٥٦٧٨",plate:"أ ب ١٢٣"}).phone,"+201012345678");
 assert.equal(joinSchema.parse({...details,phone:"00201012345678",plate:"أ ب ١٢٣"}).plate,"أ ب 123");
 for(const phone of ["abc","+00123","12345",""])assert.equal(joinSchema.safeParse({...details,phone}).success,false);
 assert.equal(joinSchema.safeParse({...details,carModel:"",plate:""}).success,false);
 assert.doesNotThrow(()=>run(workspace(),{action:"ticket.create"}));
});
test("QR joins enforce closed lists, duplicate active phones, caps and retry idempotency",()=>{
 let s=workspace();const request=crypto.randomUUID();const cmd={action:"guest.join" as const,keysHandedOver:true,id:request,...details};
 s=applyCommand(s,cmd,request,now);assert.equal(applyCommand(s,cmd,request,now+1).guests.length,1);
 assert.throws(()=>run(s,{...cmd,id:crypto.randomUUID()}),/Unable to add/);
 const closed=workspace();closed.business.joinEnabled=false;assert.throws(()=>run(closed,cmd),/unavailable/);
 const full=workspace();full.guests=Array.from({length:100},(_,i)=>({id:crypto.randomUUID(),number:i+1,name:"",size:1,status:"in_service" as const,createdAt:now}));assert.throws(()=>run(full,cmd),/full/);
});
test("call deadlines are frozen; acknowledgement is not arrival; manual skips require expiry",()=>{
 let s=joined();const id=s.guests[0].id;
 s=run(s,{action:"waiting.configure",policy:{graceMinutes:3,mode:"manual"},joinEnabled:true});
 s=run(s,{action:"guest.status",id,status:"called"});
 const deadline=s.guests[0].deadlineAt!;assert.equal(deadline,now+180000);
 s=run(s,{action:"waiting.configure",policy:{graceMinutes:1,mode:"auto"},joinEnabled:true});assert.equal(s.guests[0].deadlineAt,deadline);
 s=run(s,{action:"alert.acknowledge",kind:"guest",id,readyAt:now},now+1000);assert.equal(s.guests[0].status,"called");
 assert.throws(()=>run(s,{action:"guest.status",id,status:"no_show"},deadline-1),/allowance/);
 s=run(s,{action:"guest.status",id,status:"no_show"},deadline);assert.equal(s.guests[0].status,"waiting");
 s=run(s,{action:"guest.status",id,status:"called"},deadline);s=run(s,{action:"queue.expire"},deadline+60000);assert.equal(s.guests[0].status,"no_show");
 const previous=s.guests[0].queueOrder!;s=run(s,{action:"guest.status",id,status:"waiting"},deadline+60001);assert.ok(s.guests[0].queueOrder!>previous);assert.equal(s.guests[0].missedCount,undefined);assert.equal(s.guests[0].acknowledgedAt,undefined);
});
test("a missed call moves the guest to the end of the line once, then drops them",()=>{
 let s=joined();const id=s.guests[0].id;s=run(s,{action:"guest.create",size:1,note:"",reference:"",...details,phone:"01012345679"});const other=s.guests[1].id;
 s=run(s,{action:"waiting.configure",policy:{graceMinutes:5,mode:"auto"},joinEnabled:true});s=run(s,{action:"guest.status",id,status:"called"});
 // Key handover and reordering may not touch another visit, so the overdue turn waits for the next update.
 const keys=run(s,{action:"guest.keysReceived",id:other},now+300000);assert.equal(keys.guests[0].status,"called");
 assert.equal(run(s,{action:"queue.expire"},now+299999).guests[0].status,"called");
 const claims={workspace:crypto.randomUUID(),id,kind:"guest" as const,exp:now};
 const before=s;s=run(s,{action:"queue.expire"},now+300000);
 const me=()=>s.guests.find(g=>g.id===id)!;
 assert.equal(me().status,"waiting");assert.equal(me().missedCount,1);assert.equal(me().calledAt,undefined);
 assert.deepEqual(serviceQueue(s).map(g=>g.id),[other,id]);assert.equal(canStartVisit(s,id),true,"reception may start a car out of queue order");
 assert.ok(s.activities[0].text.includes("end of the line"));assert.ok(s.activities[0].textAr.includes("لآخر الدور"));
 assert.equal(customerWorkspace(s,claims).guests[0].missedAt,now+300000);
 assert.deepEqual(statusChanges(before,structuredClone(s),"system:queue",now+300000).events.filter(e=>e.id===id).map(e=>e.type),["missed"]);
 s=run(s,{action:"guest.start",id:other});s=run(s,{action:"guest.status",id,status:"called"},now+400000);assert.equal(customerWorkspace(s,claims).guests[0].missedAt,undefined);
 s=run(s,{action:"queue.expire"},now+700000);assert.equal(me().status,"no_show");assert.ok(s.activities[0].text.includes("second missed call"));
});
test("an overdue turn cannot be saved by handing over keys late, and other saves never move it",()=>{
 let s=joined();const id=s.guests[0].id;s=run(s,{action:"waiting.configure",policy:{graceMinutes:5,mode:"auto"},joinEnabled:true});s=run(s,{action:"guest.status",id,status:"called"});
 assert.throws(()=>run(s,{action:"guest.keys",id,handedOver:true},now+310000),/allowance ended/);
 assert.doesNotThrow(()=>run(s,{action:"guest.keys",id,handedOver:true},now+200000));
 // A policy or settings save must leave the overdue visit alone: the database allows only its own change.
 assert.equal(run(s,{action:"employee.create",name:"Ali"},now+310000).guests[0].status,"called");
 // Nobody else is waiting, so the guest is next again, but the news is the miss.
 const after=run(s,{action:"queue.expire"},now+310000);
 assert.deepEqual(statusChanges(s,after,"system:queue",now+310000).events.map(e=>e.type),["missed"]);
});
test("automatic expiry returns a late car to the line without calling another customer",()=>{
 let s=joined();const id=s.guests[0].id;s=run(s,{action:"waiting.configure",policy:{graceMinutes:1,mode:"auto"},joinEnabled:true});s=run(s,{action:"guest.status",id,status:"called"});
 s=run(s,{action:"guest.create",size:1,note:"",reference:"",...details,phone:"01012345679"});
 s=run(s,{action:"queue.expire"},now+60000);assert.deepEqual(s.guests.map(g=>g.status),["waiting","waiting"]);assert.equal(s.tickets.length,0);
 // Reception still decides: the late car can be started even though it is now behind another.
 assert.equal(run(s,{action:"guest.start",id},now+61000).guests.find(g=>g.id===id)!.status,"in_service");
});
test("reception starts any waiting car out of queue order",()=>{
 let s=joined();const first=s.guests[0].id;
 s=run(s,{action:"guest.create",size:1,note:"",reference:"",...details,phone:"01012345679"});
 const second=s.guests[1].id;
 assert.equal(canStartVisit(s,second),true);
 s=run(s,{action:"guest.start",id:second});
 assert.deepEqual(s.guests.map(g=>g.status),["waiting","in_service"]);
 assert.equal(canStartVisit(s,first),true);
});
test("manager rotation maps employee to vehicle, rejects busy/out-of-order assignments and releases at ready",()=>{
 let s=joined();s=run(s,{action:"employee.create",name:"Ali"});s=run(s,{action:"employee.create",name:"Mona"});
 const [ali,mona]=employeeQueue(s);const id=s.guests[0].id;
 assert.throws(()=>run(s,{action:"employee.assign",kind:"guest",id,employeeId:mona.id}),/reason/);
 s=run(s,{action:"employee.assign",kind:"guest",id,employeeId:ali.id});assert.equal(employeeQueue(s)[1].id,ali.id);
 s=run(s,{action:"guest.create",...details,phone:"01012345679",size:1});
 assert.throws(()=>run(s,{action:"employee.assign",kind:"guest",id:s.guests[1].id,employeeId:ali.id}),/reason/);
 s=run(s,{action:"guest.status",id,status:"called"});s=run(s,{action:"guest.start",id});const ticket=s.tickets[0];
 assert.equal(ticket.employeeId,ali.id);assert.equal(employeeAssignment(s,ali.id)?.kind,"ticket");
 s=run(s,{action:"ticket.status",id:ticket.id,status:"ready"});assert.equal(employeeAssignment(s,ali.id),undefined);assert.equal(s.guests[0].employeeId,ali.id);
 assert.equal(s.guests[0].status,"ready");assert.ok(readyEvent(s,"guest",id));
});
test("returning a ready vehicle to service cannot reclaim an employee working on another car",()=>{
 let s=joined();s=run(s,{action:"employee.create",name:"Ali"});const employeeId=s.employees![0].id;const id=s.guests[0].id;
 s=run(s,{action:"employee.assign",kind:"guest",id,employeeId});s=run(s,{action:"guest.status",id,status:"called"});s=run(s,{action:"guest.start",id});const original=s.tickets[0].id;
 s=run(s,{action:"ticket.status",id:original,status:"ready"});s=run(s,{action:"guest.create",...details,phone:"01012345679",size:1});
 s=run(s,{action:"employee.assign",kind:"guest",id:s.guests[1].id,employeeId});s=run(s,{action:"ticket.status",id:original,status:"preparing"});
 assert.equal(s.tickets[0].employeeId,undefined);assert.equal(s.guests[0].employeeId,undefined);assert.equal(employeeAssignment(s,employeeId)?.id,s.guests[1].id);
});
test("service lifecycle earns once at completion and retains the original private guest link",()=>{
 let s=joined();const guest=s.guests[0].id;s=enroll(s,"guest",guest);s=run(s,{action:"guest.status",id:guest,status:"called"});s=run(s,{action:"guest.start",id:guest});
 const ticket=s.tickets[0].id;s=run(s,{action:"ticket.status",id:ticket,status:"ready"});s=run(s,{action:"alert.acknowledge",kind:"guest",id:guest,readyAt:now});assert.equal(s.members[0].stamps,0);
 s=run(s,{action:"ticket.status",id:ticket,status:"collected"});assert.equal(s.guests[0].status,"completed");assert.equal(s.members[0].stamps,1);assert.equal(s.tickets[0].loyaltyAward?.visit,1);
 assert.throws(()=>run(s,{action:"ticket.status",id:ticket,status:"collected"}));
 const projection=customerWorkspace(s,{workspace:crypto.randomUUID(),id:guest,kind:"guest",exp:now+1000});assert.equal(projection.guests[0].status,"completed");assert.equal(projection.customerCard?.stamps,1);
});
test("loyalty changes preserve earned cycles; expired cycles retain history and can be renewed",()=>{
 let s=workspace();const program={target:2,milestones:[{visit:1,note:"Offer interior clean"}],startAt:null,endAt:null,validityDays:1};
 const day=86400000;s=run(s,{action:"loyalty.configure",program:{...program,validityDays:3}});
 const complete=(state:Workspace,time:number)=>{let x=applyCommand({...state,business:{...state.business,type:"generic"}},{action:"ticket.create",...details},crypto.randomUUID(),time);x.business.type=state.business.type;const tid=x.tickets.at(-1)!.id;x=enroll(x,"ticket",tid,time);x=run(x,{action:"ticket.status",id:tid,status:"ready"},time);return run(x,{action:"ticket.status",id:tid,status:"collected"},time);};
 const redeem=(state:Workspace,time:number)=>{let x=applyCommand({...state,business:{...state.business,type:"generic"}},{action:"ticket.create",...details},crypto.randomUUID(),time);x.business.type=state.business.type;const tid=x.tickets.at(-1)!.id;x=enroll(x,"ticket",tid,time);x=run(x,{action:"visit.redeem",id:tid},time);x=run(x,{action:"ticket.status",id:tid,status:"ready"},time);return run(x,{action:"ticket.status",id:tid,status:"collected"},time);};
 s=complete(s,now);const id=s.members[0].id;assert.equal(s.tickets[0].loyaltyAward?.note,"Offer interior clean");assert.equal(s.members[0].expiresAt,now+3*day);
 s=run(s,{action:"loyalty.configure",program:{...program,target:5,validityDays:90}},now+1);assert.equal(s.members[0].program?.target,2);
 s=complete(s,now+2);assert.equal(s.members[0].stamps,1,"one visit per Cairo day");
 s=complete(s,now+day);s=redeem(s,now+day+1);assert.equal(s.members[0].stamps,0);
 s=complete(s,now+2*day);assert.equal(s.members[0].program?.target,5);
 const expiry=s.members[0].expiresAt!;assert.equal(cardExpired(s.members[0],expiry),true);assert.throws(()=>redeem(s,expiry));
 s=complete(s,expiry);assert.equal(s.members[0].stamps,1);
 s=run(s,{action:"member.renew",id},expiry+1);assert.equal(s.members[0].history?.[0].stamps,1);assert.equal(s.members[0].stamps,0);
});
test("public projections omit phones, employee records, internal notes and full loyalty histories",()=>{
 const s=joined();s.employees=[{id:"EMPLOYEE_SECRET",name:"WORKER_SECRET",availability:"available",order:1}];s.business.program={version:1,target:2,milestones:[{visit:1,note:"INTERNAL_SECRET"}],startAt:null,endAt:null,validityDays:null};
 s.business.joinVersion=42;s.guests[0].employeeId="EMPLOYEE_SECRET";s.guests[0].assignments=[{employeeId:"EMPLOYEE_SECRET",at:now,reason:"ASSIGNMENT_SECRET"}];
 const claims={workspace:crypto.randomUUID(),id:s.guests[0].id,kind:"guest" as const,exp:now+1};
 for(const out of [customerWorkspace(s,claims),staffWorkspace(s,"display")]){const serialized=JSON.stringify(out);for(const secret of ["SECRET","+201012345678","joinVersion"])assert.ok(!serialized.includes(secret));}
 assert.equal(customerWorkspace(s,claims).guests[0].carModel,"Corolla");
});
test("entrance capabilities cannot impersonate private ticket capabilities",()=>{
 const key="test-only-capability-secret-at-least-32-characters";const wid=crypto.randomUUID();const join=signJoin(wid,3,key);
 assert.equal(verifyJoin(join,key)?.version,3);assert.equal(verifyJoin(join+"x",key),null);assert.equal(verifyTicket(join,key),null);
 const ticket=signTicket({workspace:wid,id:crypto.randomUUID(),kind:"guest",exp:now+1},key);assert.equal(verifyJoin(ticket,key),null);
 for(const action of [{action:"guest.join",keysHandedOver:true,id:crypto.randomUUID(),...details},{action:"queue.expire"}] as Command[])for(const role of ["owner","cashier","counter","display"] as const)assert.equal(canCommand(role,action),false);
});
test("entrance tokens stay short and old printed tokens still verify",()=>{
 const key="test-only-capability-secret-at-least-32-characters";const wid=crypto.randomUUID();const join=signJoin(wid,4294967295,key);
 assert.equal(join.length,50);assert.deepEqual(verifyJoin(join,key),{scope:"join",workspace:wid,version:4294967295});
 assert.equal(verifyJoin(join,key+"!"),null);assert.equal(verifyJoin(signJoin(crypto.randomUUID(),0,key).split(".")[0]+"."+join.split(".")[1],key),null);
 // Pre-compact JSON format, as already printed at entrances.
 const payload=Buffer.from(JSON.stringify({scope:"join",workspace:wid,version:2})).toString("base64url");
 const legacy=payload+"."+createHmac("sha256",key).update("join:"+payload).digest("base64url");
 assert.equal(verifyJoin(legacy,key)?.version,2);assert.equal(verifyJoin(legacy.slice(0,-2),key),null);
});
test("offer dates hide inactive offers and Cairo dates respect seasonal offsets",()=>{
 let s=workspace();const offer={id:"offer-1",title:"Detailing",description:"Ask reception",url:"https://example.com/services",startAt:now,endAt:now+1000};
 s=run(s,{action:"promotions.configure",promotions:[offer]});
 s=run(s,{action:"feature.toggle",feature:"promotions",enabled:true});
 assert.deepEqual(activePromotions(s,now),[offer]);assert.deepEqual(activePromotions(s,now-1),[]);assert.deepEqual(activePromotions(s,now+1000),[]);
 assert.throws(()=>run(s,{action:"promotions.configure",promotions:[{...offer,url:"javascript:alert(1)"}]}));
 for(const date of ["2026-01-15","2026-07-15","2026-10-30"]){const start=cairoBoundary(date);const end=cairoBoundary(date,true);assert.equal(cairoDate(start),date);assert.notEqual(cairoDate(start-1),date);assert.equal(cairoDate(end),date);assert.notEqual(cairoDate(end+1),date);}
});

test("an expired automatic call cannot emit an alert while waiting for scheduler cleanup",()=>{
 const s=joined();s.guests[0].status="called";s.guests[0].calledAt=Date.now()-120000;s.guests[0].deadlineAt=Date.now()-60000;s.guests[0].skipMode="auto";
 assert.equal(readyEvent(s,"guest",s.guests[0].id),null);
});

test("the staff call link only exists for a dialable number",()=>{
 assert.equal(telHref("01012345678"),"tel:+201012345678");
 assert.equal(telHref("٠١٠١٢٣٤٥٦٧٨"),"tel:+201012345678");
 for(const phone of [undefined,null,"","•••678","—"])assert.equal(telHref(phone),undefined);
});
