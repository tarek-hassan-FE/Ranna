import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand, type Workspace, type Command } from "../lib/model.ts";
import { serviceQueue } from "../lib/vehicle.ts";

test("vehicle SQL transactions protect join limits, rotation races, expiry and linked notifications",async t=>{
 const db=new PGlite();
 await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
 for(const migration of (await readdir("supabase/migrations")).filter(f=>f.endsWith(".sql")).sort())await db.exec(await readFile("supabase/migrations/"+migration,"utf8"));
 const owner=crypto.randomUUID();await db.query("insert into auth.users values ($1)",[owner]);
 let current=emptyWorkspace("car_wash");current.business.configured=true;current.business.joinEnabled=true;let version=0;
 await db.query("select public.ranna_provision_owner($1,$2,$3)",[owner,"owner@example.test",JSON.stringify(current)]);
 const commit=(data:Workspace,actor:string,action:string,rid=crypto.randomUUID(),event:unknown=null,v=version)=>db.query<{ranna_commit:boolean}>("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)",[owner,v,JSON.stringify(data),rid,actor,action,event?JSON.stringify(event):null]);
 const save=async(command:Command,actor=owner,time=Date.now())=>{const rid=crypto.randomUUID();const next=applyCommand(current,command,rid,time);assert.equal((await commit(next,actor,command.action,rid)).rows[0].ranna_commit,true);current=next;version++;};
 const joinActor="join:"+owner+":0";
 await t.test("join actors cannot cross businesses, write staff actions or revive a closed QR",async()=>{
  await assert.rejects(commit(current,"join:"+crypto.randomUUID()+":0","guest.join"),/unavailable/);
  await assert.rejects(commit(current,joinActor,"employee.assign"),/unavailable/);
  await save({action:"feature.toggle",feature:"join",enabled:false});
  const forged=structuredClone(current);forged.business.joinEnabled=true;
  await assert.rejects(commit(forged,joinActor,"guest.join"),/unavailable/);
  await save({action:"feature.toggle",feature:"join",enabled:true});
 });
 await t.test("public joins commit once and a rotated QR is rejected under the row lock",async()=>{
  // A car is already waiting, so this QR visit waits too.
  await save({action:"guest.create",name:"Desk",size:1,phone:"01012345600",carModel:"Accent",plate:"",note:"",reference:""});
  const rid=crypto.randomUUID();const next=applyCommand(current,{action:"guest.join",keysHandedOver:false,id:rid,name:"Customer",phone:"01012345678",carModel:"Corolla",plate:"ABC123"},rid);
  assert.equal(next.guests[1].status,"waiting");
  assert.equal((await commit(next,joinActor,"guest.join",rid)).rows[0].ranna_commit,true);current=next;version++;
  assert.equal((await commit(next,joinActor,"guest.join",rid)).rows[0].ranna_commit,false);
  await save({action:"join.rotate"});await assert.rejects(commit(current,joinActor,"guest.join"),/unavailable/);
 });
 await t.test("competing assignments cannot consume the same employee turn",async()=>{
  await save({action:"employee.create",name:"Employee"});await save({action:"guest.create",name:"Second",size:1,phone:"01012345679",carModel:"Civic"});
  const employeeId=current.employees![0].id;const first=current.guests[0].id,second=current.guests[1].id;
  const r1=crypto.randomUUID(),r2=crypto.randomUUID();const one=applyCommand(current,{action:"employee.assign",kind:"guest",id:first,employeeId},r1),two=applyCommand(current,{action:"employee.assign",kind:"guest",id:second,employeeId},r2);
  const results=await Promise.all([commit(one,owner,"employee.assign",r1),commit(two,owner,"employee.assign",r2)]);assert.deepEqual(results.map(r=>r.rows[0].ranna_commit),[true,false]);current=one;version++;
  assert.throws(()=>applyCommand(current,{action:"employee.assign",kind:"guest",id:second,employeeId},r2),/reason/);
 });
 await t.test("expiry discovery is private and terminal transition archives the skipped entry",async()=>{
  await save({action:"waiting.configure",policy:{mode:"auto",graceMinutes:1},joinEnabled:true});const id=current.guests[1].id;
  // Calling ahead requires an explicit, reasoned priority change first.
  await save({action:"guest.reorder",id,position:1,reason:"Arrived early",expectedOrder:serviceQueue(current).filter(g=>g.status==="waiting").map(g=>g.id)});
  await save({action:"guest.status",id,status:"called"},owner,Date.now()-120000);
  assert.equal((await db.query<{id:string}>("select * from public.ranna_due_queues()")).rows[0].id,owner);
  await save({action:"queue.expire"},"system:queue");
  const missed=()=>current.guests.find(g=>g.id===id)!;
  // The first miss is saved as a move to the end of the line; the second drops the visit.
  assert.equal(missed().status,"waiting");assert.equal(serviceQueue(current).at(-1)!.id,id);
  assert.equal((await db.query("select 1 from public.ranna_due_queues()")).rows.length,0);
  assert.equal((await db.query("select 1 from public.ranna_ticket_archive where id=$1",[id])).rows.length,0);
  const recall=async()=>{await save({action:"guest.reorder",id,position:1,reason:"Came back",expectedOrder:serviceQueue(current).filter(g=>g.status==="waiting").map(g=>g.id)});await save({action:"guest.status",id,status:"called"},owner,Date.now()-120000);};
  await recall();await save({action:"queue.expire"},"system:queue");assert.equal(missed().status,"no_show");
  // Staff bring the guest back, and their manual miss follows the same two steps.
  await save({action:"guest.status",id,status:"waiting"});await save({action:"waiting.configure",policy:{mode:"manual",graceMinutes:1},joinEnabled:true});
  await recall();await save({action:"guest.status",id,status:"no_show"});assert.equal(missed().status,"waiting");
  await recall();await save({action:"guest.status",id,status:"no_show"});assert.equal(missed().status,"no_show");
  const archived=await db.query<{data:{status:string}}>("select data from public.ranna_ticket_archive where id=$1",[id]);assert.equal(archived.rows[0].data.status,"no_show");
  await db.exec("set role anon");await assert.rejects(db.query("select * from public.ranna_due_queues()"),/permission denied/);await db.exec("reset role");
 });
 await t.test("both guest and order ready events are enqueued atomically; completion cleans both subscriptions",async()=>{
  const id=serviceQueue(current)[0].id;await save({action:"guest.status",id,status:"called"});await save({action:"guest.start",id});const ticket=current.tickets[0].id;
  for(const [kind,target] of [["guest",id],["ticket",ticket]])await db.query("select public.ranna_subscribe($1,$2,$3,$4,$5,$6,$7)",[kind,owner,kind,target,"{}","en","test-only"]);
  const rid=crypto.randomUUID();const next=applyCommand(current,{action:"ticket.status",id:ticket,status:"ready"},rid);const readyAt=next.tickets[0].readyAt;
  const events=[{kind:"ticket",id:ticket,readyAt},{kind:"guest",id,readyAt}];assert.equal((await commit(next,owner,"ticket.status",rid,events)).rows[0].ranna_commit,true);current=next;version++;
  assert.equal((await db.query("select * from public.ranna_push_jobs")).rows.length,2);
  await save({action:"ticket.status",id:ticket,status:"collected"});assert.equal((await db.query("select * from public.ranna_subscriptions")).rows.length,0);
  const late=await db.query<{ranna_subscribe:boolean}>("select public.ranna_subscribe($1,$2,$3,$4,$5,$6,$7)",["late",owner,"guest",id,"{}","en","test-only"]);assert.equal(late.rows[0].ranna_subscribe,false);
  const archived=await db.query<{data:{status:string}}>("select data from public.ranna_ticket_archive where id=$1",[id]);assert.equal(archived.rows[0].data.status,"completed");
 });
 await t.test("workspace join admission is durably bounded across instances",async()=>{
  for(let i=0;i<10;i++)await db.query("insert into public.ranna_commands(workspace_id,request_id,actor,action) values($1,$2,'test','guest.join')",[owner,crypto.randomUUID()]);
  await assert.rejects(commit(current,"join:"+owner+":1","guest.join"),/rate limit/);
  await assert.rejects(commit(current,"system:queue","employee.assign"),/Invalid system/);
 });
 await t.test("combined operator and customer intake commit with current membership checks",async()=>{
  const operator=crypto.randomUUID();await db.query("insert into auth.users values($1)",[operator]);
  await db.query("insert into public.ranna_members(workspace_id,email,user_id,role) values($1,'operator@example.test',$2,'operator')",[owner,operator]);
  await save({action:"guest.create",name:"Customer",size:1,phone:"01012345670",carModel:"Corolla",plate:"ABC123",note:"Staff note"},operator);const id=current.guests.at(-1)!.id;
  await save({action:"guest.status",id,status:"cancelled"},"ticket:"+id);
  await assert.rejects(commit(current,operator,"loyalty.configure"),/Membership revoked/);
  await db.query("update public.ranna_members set revoked_at=now() where user_id=$1",[operator]);
  await assert.rejects(commit(current,operator,"ticket.status"),/Membership revoked/);
 });
 await t.test("entrance-QR visits wait for a staff start and unstarted ones can be bulk-cancelled",async()=>{
  await db.query("delete from public.ranna_commands where actor='test'");
  const clean=structuredClone(current);clean.employees=[];for(const g of clean.guests)if(["waiting","called"].includes(g.status))g.status="cancelled";
  assert.equal((await commit(clean,owner,"guest.status")).rows[0].ranna_commit,true);current=clean;version++;
  const join="join:"+owner+":"+(current.business.joinVersion??0);
  await save({action:"guest.join",keysHandedOver:true,id:crypto.randomUUID(),name:"QR",phone:"01012345690",carModel:"Rio",plate:""},join);
  assert.equal(current.guests.at(-1)!.status,"waiting");
  await save({action:"guest.start",id:current.guests.at(-1)!.id});assert.equal(current.guests.at(-1)!.status,"in_service");
  await save({action:"guest.create",name:"Desk",size:1,phone:"01012345691",carModel:"Rio",plate:"",note:"",reference:""});
  await save({action:"guest.join",keysHandedOver:true,id:crypto.randomUUID(),name:"Spam",phone:"01012345692",carModel:"X",plate:""},join);const spam=current.guests.at(-1)!.id;
  const cashier=crypto.randomUUID();await db.query("insert into auth.users values($1)",[cashier]);
  await db.query("insert into public.ranna_members(workspace_id,email,user_id,role) values($1,'cashier@example.test',$2,'cashier')",[owner,cashier]);
  const cancel=applyCommand(current,{action:"guest.cancelQr",ids:[spam]},crypto.randomUUID());
  await assert.rejects(commit(cancel,cashier,"guest.cancelQr"),/Membership revoked/);
  assert.equal(current.guests.find(g=>g.id===spam)!.status,"waiting");
  await save({action:"guest.cancelQr",ids:[spam]});assert.equal(current.guests.find(g=>g.id===spam)!.status,"cancelled");
  // Reception may start any waiting car, but calling still follows queue order.
  await save({action:"guest.create",name:"Later",size:1,phone:"01012345694",carModel:"Rio",plate:"",note:"",reference:""});const later=current.guests.at(-1)!.id;
  assert.notEqual(serviceQueue(current)[0].id,later);
  const skipCall=structuredClone(current);skipCall.guests.find(g=>g.id===later)!.status="called";
  await assert.rejects(commit(skipCall,owner,"guest.status"),/Follow queue order/);
  await save({action:"guest.start",id:later});assert.equal(current.guests.find(g=>g.id===later)!.status,"in_service");
  // The database refuses a join that skips cars already waiting.
  const empty=structuredClone(current);for(const g of empty.guests)if(["waiting","called"].includes(g.status))g.status="cancelled";
  const jump=applyCommand(empty,{action:"guest.join",keysHandedOver:true,id:crypto.randomUUID(),name:"Jump",phone:"01012345693",carModel:"X",plate:""},crypto.randomUUID());
  jump.guests=[...current.guests,jump.guests.at(-1)!];assert.equal(jump.guests.at(-1)!.status,"waiting");jump.guests.at(-1)!.status="in_service";
  await assert.rejects(commit(jump,join,"guest.join"),/registration|Follow queue order/);
 });
 await db.close();
});
