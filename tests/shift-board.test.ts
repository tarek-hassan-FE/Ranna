import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, canCommand } from "../lib/access.ts";
import { applyCommand, type Command, type Workspace } from "../lib/model.ts";
import { abilities, assignmentLabel, nextAction, searchVisits, shiftVisits, visitAttention } from "../lib/shift-board.ts";
const now=1_800_000_000_000;
const run=(s:Workspace,command:Command,time=now)=>applyCommand(s,command,crypto.randomUUID(),time);
// Staff-created visits wait for a manual start (entrance-QR joins can start immediately).
const join=(s:Workspace,phone:string,plate:string,time=now)=>run(s,{action:"guest.create",name:"",size:1,phone,carModel:"Corolla",plate,note:"",reference:""},time);
function workspace(){const s=emptyWorkspace("car_wash");s.business.configured=true;s.business.joinEnabled=true;return s;}
const operator=abilities("operator");

test("visits are grouped by stage in queue order, linked rows count once",()=>{
 let s=join(join(workspace(),"01012345678","ABC 123"),"01198765432","XYZ9");
 const [first,second]=s.guests;
 s=run(s,{action:"guest.status",id:first.id,status:"called"});
 s=run(s,{action:"guest.start",id:first.id});
 const visits=shiftVisits(s);
 assert.deepEqual(visits.map(v=>[v.id,v.stage]),[[second.id,"waiting"],[first.id,"in_service"]]);
 assert.equal(visits.length,2,"linked guest/ticket is one visit");
});

test("ready and in-service cards keep registration order, not completion order",()=>{
 let s=join(join(workspace(),"01012345678","AAA1"),"01198765432","BBB2");
 const [first,second]=s.guests;
 s=run(s,{action:"guest.status",id:first.id,status:"called"});
 s=run(s,{action:"guest.start",id:first.id});
 s=run(s,{action:"guest.status",id:second.id,status:"called"});
 s=run(s,{action:"guest.start",id:second.id});
 // The second car registered finishes first; the first stays at the top.
 s=run(s,{action:"ticket.status",id:s.guests.find(g=>g.id===second.id)!.ticketId!,status:"ready"});
 s=run(s,{action:"ticket.status",id:s.guests.find(g=>g.id===first.id)!.ticketId!,status:"ready"});
 const ready=shiftVisits(s).filter(v=>v.stage==="ready");
 assert.deepEqual(ready.map(v=>v.id),[first.id,second.id]);
});

test("search finds active visits by ticket number, phone and plate across stages",()=>{
 let s=join(join(workspace(),"01012345678","ABC 123"),"01198765432","XYZ9");
 s=run(s,{action:"guest.status",id:s.guests[0].id,status:"called"});
 const visits=shiftVisits(s);
 assert.equal(searchVisits(visits,"W-02")[0].plate,"XYZ9");
 assert.equal(searchVisits(visits,"w2")[0].plate,"XYZ9");
 assert.equal(searchVisits(visits,"٠١٠١٢٣")[0].plate,"ABC 123","Arabic digits and local phone prefix");
 assert.equal(searchVisits(visits,"abc123")[0].phone,"+201012345678","plate ignores spaces and case");
 assert.equal(searchVisits(visits,"nothing").length,0);
});

test("next action follows queue order and roster assignment",()=>{
 let s=join(join(workspace(),"01012345678","AAA1"),"01198765432","BBB2");
 let [a,b]=shiftVisits(s);
 assert.equal(nextAction(s,a,operator),"call");
 assert.equal(nextAction(s,b,operator),"await_turn");
 assert.equal(nextAction(s,a,abilities("cashier")),"none");
 s=run(s,{action:"guest.status",id:a.id,status:"called"});
 a=shiftVisits(s).find(v=>v.id===a.id)!;
 assert.equal(nextAction(s,a,operator),"start","no roster: staff confirms start");
 s.employees=[{id:"e1",name:"Ahmed",order:1,availability:"available"}];
 // Just-in-time: a free worker is picked at start, so service access alone can start.
 assert.equal(nextAction(s,a,abilities("counter")),"start");
 assert.deepEqual(assignmentLabel(s,a),{assigned:false});
 s.employees[0].availability="break";
 assert.equal(nextAction(s,a,operator),"await_assignment","no free worker on shift");
 s.employees[0].availability="available";
 s=run(s,{action:"guest.start",id:a.id});
 a=shiftVisits(s).find(v=>v.id===a.id)!;
 assert.deepEqual(assignmentLabel(s,a),{assigned:true,name:"Ahmed"});
 assert.equal(nextAction(s,a,operator),"ready");
 s=run(s,{action:"ticket.status",id:a.ticket!.id,status:"ready"});
 assert.equal(nextAction(s,shiftVisits(s).find(v=>v.id===a.id)!,operator),"handover");
});

test("attention reuses arrival, intake and follow-up rules",()=>{
 let s=join(workspace(),"01012345678","AAA1");
 s=run(s,{action:"guest.status",id:s.guests[0].id,status:"called"});
 const later=now+10*60000;
 assert.deepEqual(visitAttention(s,shiftVisits(s)[0],later),["arrival_expired"]);
 s=run(s,{action:"guest.start",id:s.guests[0].id},now);
 const stalled=now+(s.business.operations?.stalledMinutes??45)*60000;
 assert.deepEqual(visitAttention(s,shiftVisits(s)[0],stalled),["long_service"]);
 s.tickets.push({id:"legacy",number:99,name:"",reference:"",note:"",status:"preparing",createdAt:now});
 assert.ok(visitAttention(s,shiftVisits(s).find(v=>v.id==="legacy")!,now).includes("missing_details"));
});

test("queue and assignment powers need explicit role groups",()=>{
 const reorder:Command={action:"guest.reorder",id:"x",position:1,reason:"VIP",expectedOrder:[]};
 const assign:Command={action:"employee.assign",kind:"guest",id:"x",employeeId:"e",reason:""};
 assert.equal(canCommand("counter",reorder,["counter"]),false);
 assert.equal(canCommand("operator",assign,["cashier","counter"]),false);
 assert.equal(canCommand("operator",assign,["cashier","counter","employee_assign"]),true);
 assert.equal(canCommand("counter",reorder,["counter","queue_manage"]),true);
 assert.equal(canCommand("admin",reorder,["admin"]),true);
 assert.equal(abilities("operator",["cashier","counter"]).assign,false);
});
