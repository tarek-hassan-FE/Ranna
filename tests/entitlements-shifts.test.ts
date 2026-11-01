import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {emptyWorkspace,canCommand} from "../lib/access.ts";
import {applyCommand,commandSchema} from "../lib/model.ts";
import {employeeQueue,employeeOnShift,joinSchema} from "../lib/vehicle.ts";
import {usageWarning,type PlanAccess} from "../lib/entitlements.ts";

test("required guest details, admin boundaries and exact 80% warning",()=>{
 const details={name:"Guest",phone:"01012345678",carModel:"Corolla",plate:"ABC123"};
 assert.equal(joinSchema.safeParse({...details,phone:""}).success,false);assert.equal(joinSchema.safeParse({...details,carModel:"",plate:""}).success,false);
 for(const key of ["name","carModel","plate"])assert.equal(joinSchema.safeParse({...details,[key]:""}).success,true,key);
 assert.equal(canCommand("admin",{action:"employee.create",name:"Worker"}),true);
 assert.equal(canCommand("admin",{action:"business.update",...emptyWorkspace().business}),true);
 assert.equal(canCommand("admin",{action:"demo.reset"}),false);
 assert.equal(canCommand("cashier",{action:"rotation.configure",mode:"manual",shiftId:null}),false);
 const p:PlanAccess={selected_plan:"starter",used:599,limit:750,staffLimit:3,premium:false,period:"2026-10",resetsAt:"2026-11-01"};
 assert.equal(usageWarning(p),null);assert.equal(usageWarning({...p,used:600}),"near");assert.equal(usageWarning({...p,used:750}),"limit");
});
test("shift rosters guide defaults and explicit busy overrides preserve audit/history",()=>{
 let s=emptyWorkspace("car_wash");const run=(c:Parameters<typeof applyCommand>[1])=>{s=applyCommand(s,c,crypto.randomUUID());};
 const legacy=()=>{s=applyCommand({...s,business:{...s.business,type:"generic"}},{action:"ticket.create"},crypto.randomUUID());s.business.type="car_wash";};
 run({action:"shift.create",name:"Night",start:"20:00",end:"04:00"});const shift=s.shifts![0].id;
 run({action:"shift.create",name:"Day",start:"08:00",end:"16:00"});run({action:"employee.create",name:"Night worker",shiftIds:[shift]});run({action:"employee.create",name:"Other worker",shiftIds:[s.shifts![1].id]});
 run({action:"rotation.configure",mode:"round_robin",shiftId:shift});const worker=s.employees![0];assert.equal(employeeOnShift(s,worker),true);assert.equal(employeeOnShift(s,s.employees![1]),false);
 legacy();legacy();const [a,b]=s.tickets;
 run({action:"employee.assign",kind:"ticket",id:a.id,employeeId:worker.id});
 // A reason no longer overrides capacity: a busy employee cannot take a second vehicle.
 for(const reason of [undefined,"Manager approved parallel work"])assert.throws(()=>run({action:"employee.assign",kind:"ticket",id:b.id,employeeId:worker.id,reason}),/busy or unavailable/);
 assert.equal(s.tickets[1].employeeId,undefined);
 run({action:"rotation.configure",mode:"manual",shiftId:null});assert.doesNotThrow(()=>commandSchema.parse({action:"business.update",...s.business}));const order=employeeQueue(s).map(e=>e.id);run({action:"employee.assign",kind:"ticket",id:b.id,employeeId:s.employees![1].id,reason:"Handover"});assert.deepEqual(employeeQueue(s).map(e=>e.id),order);assert.equal(s.tickets[1].assignments?.[0].reason,"Handover");
 assert.throws(()=>run({action:"employee.create",name:"Bad roster",shiftIds:[crypto.randomUUID()]}),/Shift not found/);
 assert.equal(commandSchema.safeParse({action:"shift.create",name:"Bad",start:"25:00",end:"04:00"}).success,false);
});

test("database enforces monthly intake, premium features, admin commits and staff caps atomically",async()=>{
 const db=new PGlite();try{
 await db.exec("create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
 for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
 const owner=crypto.randomUUID(),administrator=crypto.randomUUID();await db.query("insert into auth.users values($1),($2)",[owner,administrator]);let s=emptyWorkspace("car_wash");
 await db.query("select public.ranna_provision_owner($1,'owner@example.test',$2)",[owner,JSON.stringify({...s,registrationPlan:"starter"})]);
 await db.query("insert into public.ranna_members(workspace_id,user_id,email,role) values($1,$2,'admin@example.test','admin')",[owner,administrator]);
 let version=0;const commit=async(next:typeof s,action:string,rid=crypto.randomUUID(),actor=owner)=>{const result=await db.query<{ranna_commit:boolean}>("select public.ranna_commit($1,$2,$3,$4,$5,$6,null)",[owner,version,JSON.stringify(next),rid,actor,action]);if(result.rows[0].ranna_commit){version++;s=next;}return result;};
 const usage=async()=> (await db.query<{usage:PlanAccess}>("select public.ranna_plan_usage($1) usage",[owner])).rows[0].usage;
 const visit=(phone:string,name="")=>({action:"guest.create" as const,name,size:1,phone,carModel:"Corolla",plate:"ABC123"});
 const rid=crypto.randomUUID();await commit(applyCommand(s,visit("01012345678","Guest supplied name"),rid),"guest.create",rid,administrator);assert.equal((await usage()).used,1);
 await commit(s,"guest.create",rid,administrator);assert.equal((await usage()).used,1);
 await commit(s,"guest.start");assert.equal((await usage()).used,1);
  assert.equal((await db.query<{name:string}>("select name from public.ranna_guest_profiles where workspace_id=$1",[owner])).rows[0].name,"Guest supplied name"); // linked service start is not another intake
 await assert.rejects(commit(applyCommand(s,{action:"employee.create",name:"Denied"},crypto.randomUUID()),"employee.create"),/Plan feature/);
 await assert.rejects(commit({...s,business:{...s.business,loyalty:true}},"module.toggle"),/Plan feature/);
 const stored=await db.query<{version:number}>("select version from public.ranna_workspaces where id=$1",[owner]);assert.equal(stored.rows[0].version,version);
 await db.query("insert into public.ranna_commands(workspace_id,request_id,actor,action,billed) select $1,gen_random_uuid(),'fixture','guest.create',true from generate_series(1,749)",[owner]);assert.equal((await usage()).used,750);
 await assert.rejects(commit(applyCommand(s,visit("01012345671"),crypto.randomUUID()),"guest.create"),/Monthly ticket limit/);
 await commit(applyCommand(s,{action:"guest.status",id:s.guests[0].id,status:"cancelled"},crypto.randomUUID()),"guest.status");assert.equal((await usage()).used,750);
 await db.query("update public.ranna_business_plans set selected_plan='growth' where workspace_id=$1",[owner]);await commit(applyCommand(s,visit("01012345672"),crypto.randomUUID()),"guest.create");assert.equal((await usage()).used,751);
 await commit(applyCommand(s,{action:"employee.create",name:"Allowed"},crypto.randomUUID()),"employee.create",crypto.randomUUID(),administrator);
 await db.query("update public.ranna_business_plans set selected_plan='starter' where workspace_id=$1",[owner]);assert.equal((await usage()).used,751);
 for(let i=0;i<2;i++)await db.query("insert into public.ranna_members(workspace_id,email,role) values($1,$2,'cashier')",[owner,`staff${i}@example.test`]);
 await assert.rejects(db.query("insert into public.ranna_members(workspace_id,email,role) values($1,'overflow@example.test','counter')",[owner]),/staff limit/);
 await db.query("update public.ranna_members set revoked_at=now() where email='staff0@example.test'");await db.query("insert into public.ranna_members(workspace_id,email,role) values($1,'replacement@example.test','operator')",[owner]);
 await assert.rejects(db.query("insert into public.ranna_members(workspace_id,email,role) values($1,'display@example.test','display')",[owner]),/retired/);
 await db.query("update public.ranna_commands set created_at=date_trunc('month',now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo'-interval '1 second' where workspace_id=$1 and action in ('guest.create','ticket.create')",[owner]);assert.equal((await usage()).used,0);
 await db.exec("set role anon");await assert.rejects(db.query("select public.ranna_plan_usage($1)",[owner]),/permission denied/);await db.exec("reset role");
 }finally{await db.close();}
});
