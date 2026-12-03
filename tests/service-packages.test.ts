import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { applyCommand, commandSchema, type Command, type Workspace } from "../lib/model.ts";
import { emptyWorkspace, canCommand, customerWorkspace, staffWorkspace } from "../lib/access.ts";
import { workspaceForPlan, preservePlanData, commandFeature } from "../lib/entitlements.ts";
import { hasPlanFeature } from "../lib/plans.ts";
import { phoneWorkspace } from "../lib/station-phone.ts";
import { serviceRequestSchema, selectServices } from "../lib/service-packages.ts";
const wash={id:crypto.randomUUID(),title:"Exterior wash",icon:"wash" as const,price:15025,active:true};
const polish={id:crypto.randomUUID(),title:"Polish",icon:"polish" as const,price:20000,active:true};
const run=(s:Workspace,c:Command)=>applyCommand(s,c,crypto.randomUUID());
function setup(){let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true,assignmentEnabled:false});s=run(s,{action:"services.configure",items:[wash,polish]});return run(s,{action:"feature.toggle",feature:"services",enabled:true});}
const request={revision:1,ids:[wash.id,polish.id],note:"Please check the rear seat"};
const join=(id=crypto.randomUUID()):Command=>({action:"guest.join",id,keysHandedOver:true,name:"Guest",phone:"01012345678",carModel:"Toyota",plate:"",services:request});
test("catalog permissions, validation and Growth/Business entitlements",()=>{
 const configure:Command={action:"services.configure",items:[wash]};
 for(const role of ["admin","cashier","counter","operator","display"] as const)assert.equal(canCommand(role,configure),false);
 assert.equal(canCommand("owner",configure),true);
 assert.equal(commandFeature(configure),"services");assert.equal(hasPlanFeature("starter","services"),false);assert.equal(hasPlanFeature("growth","services"),true);assert.equal(hasPlanFeature("business","services"),true);
 for(const patch of [{price:-1},{price:1.5},{icon:"<svg/>"},{title:""}])assert.equal(commandSchema.safeParse({...configure,items:[{...wash,...patch}]}).success,false);
 assert.equal(serviceRequestSchema.safeParse({...request,ids:[wash.id,wash.id]}).success,false);
 assert.equal(serviceRequestSchema.safeParse({...request,note:"x".repeat(501)}).success,false);
 assert.equal(serviceRequestSchema.safeParse({...request,total:1}).success,false);
 assert.throws(()=>selectServices(setup().business,{...request,revision:0}),/changed/);
 assert.throws(()=>selectServices(setup().business,{...request,ids:[crypto.randomUUID()]}),/unavailable/);
 const s=setup();s.business.services!.items[0].active=false;assert.throws(()=>selectServices(s.business,request),/unavailable/);
});
test("guest choices are snapshotted, linked to service tickets and safely projected",()=>{
 let s=run(setup(),join());const g=s.guests[0];assert.equal(g.services?.total,35025);assert.equal(g.services?.note,request.note);
 const claims={workspace:crypto.randomUUID(),id:g.id,kind:"guest" as const,exp:Date.now()+10000};
 assert.deepEqual(customerWorkspace(s,claims).guests[0].services,g.services);assert.equal(staffWorkspace(s,"display").guests.length,0);
 s=run(s,{action:"services.configure",items:[{...wash,title:"New title",price:90000}]});assert.equal(s.guests[0].services!.items[0].price,15025);
 s=run(s,{action:"feature.toggle",feature:"services",enabled:false});s=run(s,{action:"guest.start",id:g.id});assert.deepEqual(s.tickets[0].services,g.services);
 const source=workspaceForPlan(s,"starter");assert.equal(source.business.servicesEnabled,false);assert.equal(source.business.services,undefined);
 const cmd:Command={action:"ticket.status",id:s.tickets[0].id,status:"ready"};const next=preservePlanData(run(source,cmd),s,"starter",cmd);assert.deepEqual(next.business.services,s.business.services);assert.deepEqual(next.tickets[0].services,g.services);
 assert.throws(()=>run(source,{...join(),id:crypto.randomUUID(),phone:"01012345679"} as Command),/unavailable/);
});
test("reception snapshots the branch quote and can still register an unquoted vehicle", () => {
 const create:Command={action:"guest.create",name:"Guest",size:1,phone:"01012345678",carModel:"Toyota",plate:"ABC123",note:"Staff only",reference:"",services:{...request,note:""}};
 assert.equal(canCommand("cashier",create),true);
 assert.equal(canCommand("counter",create),false);
 assert.equal(commandFeature(create),"services");
 const original=setup();
 assert.throws(()=>run(original,{...create,services:{...request,revision:0}}),/changed/);
 const branch=run(original,{action:"services.availability",hiddenIds:[polish.id]});
 assert.throws(()=>run(branch,{...create,services:{...request,revision:2}}),/unavailable/);
 let s=run(original,create);
 const guest=s.guests[0];
 assert.equal(guest.services?.total,35025);
 s=run(s,{action:"services.configure",items:[{...wash,price:17000},polish]});
 s=run(s,{action:"guest.start",id:guest.id});
 assert.deepEqual(s.tickets[0].services,guest.services);
 const claims={workspace:crypto.randomUUID(),id:guest.id,kind:"guest" as const,exp:Date.now()+10000};
 const publicVisit=customerWorkspace(s,claims).guests[0];
 assert.equal(publicVisit.note,undefined);
 assert.deepEqual(publicVisit.services,guest.services);
 const manual=run(workspaceForPlan(original,"starter"),{...create,services:undefined});
 assert.equal(manual.guests[0].services,undefined);
 const id=manual.guests[0].id;
 assert.throws(()=>run(manual,{action:"guest.start",id,washPassId:crypto.randomUUID()}),/priced wash/);
 assert.doesNotThrow(()=>run(manual,{action:"guest.start",id}));
});

test("legacy QR intake keeps guest instructions separate from staff notes; old clients and skipped services work",()=>{
 let s=setup();s.tickets=[{id:crypto.randomUUID(),number:1,name:"",reference:"",note:"Staff only",status:"preparing",createdAt:Date.now()}];
 s=run(s,{action:"ticket.details",id:s.tickets[0].id,details:{name:"Guest",phone:"01012345678",carModel:"Toyota",plate:""},services:request});assert.equal(s.tickets[0].note,"Staff only");assert.equal(s.tickets[0].services?.total,35025);
 let skipped=setup();const cmd=join();if(cmd.action!=="guest.join")throw Error();skipped=run(skipped,{...cmd,services:{revision:1,ids:[],note:""}});assert.equal(skipped.guests[0].services?.total,0);
 assert.doesNotThrow(()=>run(setup(),{...cmd,services:undefined}));
});
test("SQL locks owner catalog access, validates prices and freezes accepted services across downgrade",async()=>{
 const db=new PGlite();try{
 await db.exec("create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
 for(const file of readdirSync("supabase/migrations").filter(f=>f.endsWith(".sql")).sort())await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
 const owner=crypto.randomUUID();await db.query("insert into auth.users values ($1)",[owner]);let s=emptyWorkspace("car_wash");Object.assign(s.business,{configured:true,joinEnabled:true,assignmentEnabled:false});
 await db.query("select public.ranna_provision_owner($1,$2,$3)",[owner,"services@example.test",JSON.stringify(s)]);let version=0;
 const commit=async(next:Workspace,action:string,actor=owner,rid=crypto.randomUUID())=>db.query("select public.ranna_commit($1,$2,$3,$4,$5,$6,null)",[owner,version,JSON.stringify(next),rid,actor,action]);
 const save=async(c:Command,actor=owner,rid=crypto.randomUUID())=>{const next=applyCommand(s,c,rid);await commit(next,c.action,actor,rid);s=next;version++;};
 // A saved cost stays in the owner's menu: choosing the service still passes the database checks.
 await save({action:"services.configure",items:[{...wash,cost:4000},polish]});await save({action:"feature.toggle",feature:"services",enabled:true});
 const manager=crypto.randomUUID();await db.query("insert into auth.users values ($1)",[manager]);await db.query("insert into public.ranna_members(workspace_id,user_id,email,role) values ($1,$2,'manager@example.test','admin')",[owner,manager]);
 const edited=run(s,{action:"services.configure",items:[wash]});await assert.rejects(commit(edited,"services.configure",manager),/owner/i);
 const id=crypto.randomUUID();await save(join(id),`join:${owner}:0`,id);
 const forged=structuredClone(s);forged.guests[0].services!.total=1;await assert.rejects(commit(forged,"guest.keysReceived"),/service/i);
 const nextJoin=crypto.randomUUID();const bad=applyCommand(s,{...join(nextJoin),phone:"01012345679"} as Command,nextJoin);bad.guests[1].services!.items[0].price=1;bad.guests[1].services!.total=20001;await assert.rejects(commit(bad,"guest.join",`join:${owner}:0`,nextJoin),/service/i);
 await db.query("update public.ranna_business_plans set selected_plan='starter' where workspace_id=$1",[owner]);await assert.rejects(commit(edited,"services.configure"),/Plan feature/);
 const source=workspaceForPlan(s,"starter");const cmd:Command={action:"guest.start",id};const next=preservePlanData(run(source,cmd),s,"starter",cmd);await commit(next,cmd.action);s=next;version++;
 assert.equal(s.tickets[0].services!.total,35025);
 }finally{await db.close();}
});

test("a service cost is optional, whole piastres, and only the owner sees it",()=>{
 const configure=(cost:unknown)=>commandSchema.safeParse({action:"services.configure",items:[{...wash,cost}]}).success;
 assert.ok(configure(4000)&&configure(undefined));assert.ok(!configure(-1)&&!configure(1.5));
 let s=run(setup(),{action:"services.configure",items:[{...wash,cost:43210},polish]});
 s=run(s,{...join(),services:{...request,revision:2}} as Command);
 assert.equal(staffWorkspace(s,"owner").business.services!.items[0].cost,43210);
 for(const role of ["admin","cashier","counter","operator","handover","display"] as const)assert.ok(!JSON.stringify(staffWorkspace(s,role)).includes("43210"),role);
 const claims={workspace:crypto.randomUUID(),id:s.guests[0].id,kind:"guest" as const,exp:Date.now()+10000};
 assert.ok(!JSON.stringify(customerWorkspace(s,claims)).includes("43210"));
 assert.ok(!JSON.stringify(s.guests).includes("43210"));
 const device={id:crypto.randomUUID(),station:"reception",label:"Reception",kind:"phone" as const,createdAt:0,expiresAt:Date.now()+1000};
 assert.ok(!JSON.stringify(phoneWorkspace(s,device)).includes("43210"));
});
