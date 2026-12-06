import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand, type Workspace } from "../lib/model.ts";

test("four branches share a plan and keep queue data and staff permissions isolated", async () => {
  const db = new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role");
    const [owner, staff, other, east, west, north] = Array.from({length:6}, () => crypto.randomUUID());
    const original = emptyWorkspace("car_wash");
    Object.assign(original.business, { name:"Pilot Wash", branch:"Primary", configured:true, joinEnabled:true });
    const migrations = (await readdir("supabase/migrations")).filter(name => name.endsWith(".sql")).sort();
    async function provision(id: string, email: string) {
      await db.query("insert into auth.users values ($1)", [id]);
      await db.query("select public.ranna_provision_owner($1,$2,$3)", [id,email,JSON.stringify(original)]);
    }
    for (const name of migrations) {
      if (name.includes("_business_branches")) {
        await provision(owner,"owner@example.test");
        await provision(other,"other@example.test");
      }
      await db.exec(await readFile("supabase/migrations/"+name,"utf8"));
    }
    const create = (id: string, name: string, actor=owner) =>
      db.query("select public.ranna_create_branch($1,$2,$3,$4,$5)", [owner,id,actor,name,""]);
    await assert.rejects(create(east,"East",other), /Owner access required/);
    await create(east,"East");
    await create(west,"West");
    await create(north,"North");
    await create(north,"North");
    assert.equal((await db.query("select 1 from public.ranna_business_plans")).rows.length,2);
    assert.equal((await db.query("select 1 from public.ranna_workspaces where id=$1 or business_workspace_id=$1",[owner])).rows.length,4);

    const roles=(await db.query<{id:string}>("select id from public.ranna_roles where workspace_id=$1 and permissions @> array['cashier'] limit 1",[owner])).rows.map(row=>row.id);
    await db.query("insert into auth.users values ($1)",[staff]);
    const assign=(branches:string[])=>db.query("select public.ranna_save_branch_staff($1,$2,$3,$4,$5)",[owner,owner,"staff@example.test",roles,branches]);
    await assert.rejects(assign([other]), /Choose valid branches/);
    await assign([east,west]);
    await db.query("select public.ranna_update_branch_membership($1,(select id from public.ranna_members where email='staff@example.test'),$2,'staff@example.test')",[owner,staff]);
    assert.equal((await db.query("select 1 from public.ranna_members where workspace_id=$1 and role<>'owner'",[owner])).rows.length,1);

    async function join(wid: string, actor: string) {
      const {data,version}=(await db.query<{data:Workspace;version:number}>("select data,version from public.ranna_workspaces where id=$1",[wid])).rows[0];
      const rid=crypto.randomUUID();
      const command=actor.startsWith("join:") ? {action:"guest.join",id:rid,keysHandedOver:true,name:"Guest",phone:"01012345555",carModel:"Sedan"} as const :
        {action:"guest.create",name:"Guest",size:1,phone:"010"+String(10000000+Number.parseInt(rid.slice(0,6),16)).slice(-8),carModel:"Sedan"} as const;
      const next=applyCommand(data,command,rid);
      return db.query("select public.ranna_commit($1,$2,$3,$4,$5,$6,null)", [wid,version,JSON.stringify(next),rid,actor,command.action]);
    }
    await join(east,staff);
    await join(west,staff);
    await assert.rejects(join(north,staff), /Membership revoked/);
    await assert.rejects(join(other,owner), /Membership revoked/);
    await assert.rejects(join(north,"join:"+east+":0"), /Online check-in unavailable/);
    await join(north,"join:"+north+":0");
    await join(owner,"join:"+owner+":0");
    await assign([east]);
    await assert.rejects(join(west,staff),/Membership revoked/);
    const directory=(await db.query<{ranna_discover_centers:{total:number}}>("select public.ranna_discover_centers('Pilot Wash')")).rows[0];
    assert.equal(directory.ranna_discover_centers.total,5);
    await db.query("update public.ranna_business_plans set access_enabled=false where workspace_id=$1",[owner]);
    await assert.rejects(join(north,owner), /Business access disabled/);
    await db.exec("set role anon");
    await assert.rejects(db.query("select public.ranna_business_workspace($1)",[east]), /permission denied/);
    await db.exec("reset role");
  } finally { await db.close(); }
});

test("branches share the menu, policy revisions, and a transactional prepaid balance", async () => {
  const db=new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role");
    for(const name of (await readdir("supabase/migrations")).filter(name=>name.endsWith(".sql")).sort())
      await db.exec(await readFile("supabase/migrations/"+name,"utf8"));
    const [owner,branch,wash,extra,category,pass,correction]=Array.from({length:7},()=>crypto.randomUUID());
    const original=emptyWorkspace("car_wash");
    Object.assign(original.business,{name:"Pilot",branch:"First",configured:true,joinEnabled:true});
    await db.query("insert into auth.users values ($1)",[owner]);
    await db.query("select public.ranna_provision_owner($1,$2,$3)",[owner,"pilot@example.test",JSON.stringify(original)]);
    const receptionist=crypto.randomUUID();
    await db.query("insert into auth.users values ($1)",[receptionist]);
    await db.query("insert into public.ranna_members(workspace_id,user_id,email,role,branch_ids) values ($1,$2,'reception@example.test','cashier',array[$3]::uuid[])",
      [owner,receptionist,branch]);
    await db.exec("set role service_role");
    await db.query("select public.ranna_create_branch($1,$2,$3,$4,$5)",[owner,branch,owner,"Second",""]);
    const get=async(wid:string)=>(await db.query<{data:Workspace;version:number}>("select data,version from public.ranna_workspaces where id=$1",[wid])).rows[0];
    async function commit(wid:string,command:import("../lib/model.ts").Command,rid=crypto.randomUUID(),actor=owner) {
      const previous=await get(wid);
      const next=applyCommand(previous.data,command,rid);
      if(command.action==="policy.acknowledge"&&command.source==="staff")next.guests.find(g=>g.id===command.id)!.policyReceipt!.by=actor;
      const result=await db.query<{saved:boolean}>("select public.ranna_commit($1,$2,$3,$4,$5,$6,null) saved",[wid,previous.version,JSON.stringify(next),rid,actor,command.action]);
      assert.equal(result.rows[0].saved,true);
      return next;
    }
    const items=[{id:wash,title:"Exterior Wash",icon:"wash" as const,price:15000,active:true,passEligible:true,categoryId:category},
                 {id:extra,title:"Interior Add-on",icon:"interior" as const,price:5000,active:true,categoryId:category}];
    await commit(owner,{action:"services.configure",categories:[{id:category,ar:"غسيل",en:"Washes"}],items});
    await commit(owner,{action:"feature.toggle",feature:"services",enabled:true});
    await commit(branch,{action:"services.availability",hiddenIds:[extra]});
    const publish=async(ar:string)=>(await db.query<{ranna_publish_policy:{version:string}}>(
      "select public.ranna_publish_policy($1,$1,$2,'Center policy',true)",[owner,ar])).rows[0].ranna_publish_policy;
    const first=await publish("السياسة الأولى");
    const mobile="+201012345678",plate="أ ب ١٢٣";
    function enter(id:string,version:string,revision:number,ids=[wash]) {
      return {action:"guest.join",id,name:"Guest",phone:mobile,carModel:"Sedan",plate,keysHandedOver:true,
        acceptance:{version,language:"ar"},services:{revision,ids,note:""}} satisfies import("../lib/model.ts").Command;
    }
    const a=crypto.randomUUID(),b=crypto.randomUUID();
    await commit(owner,enter(a,first.version,(await get(owner)).data.business.services!.revision,[wash,extra]),a,"join:"+owner+":0");
    const second=await publish("السياسة الثانية");
    await assert.rejects(commit(branch,enter(b,first.version,(await get(branch)).data.business.services!.revision),b,"join:"+branch+":0"),/current center policy/);
    await assert.rejects(commit(branch,enter(b,second.version,(await get(branch)).data.business.services!.revision,[extra]),b,"join:"+branch+":0"),/unavailable/);
    const sale="select public.ranna_sell_wash_pass($1,$2,$3,$4,$5,$6,1,45000,now()-interval '1 day',now()+interval '30 days',null)";
    await db.query(sale,[owner,owner,pass,mobile,plate,wash]);
    const manual={action:"guest.create",name:"Guest",size:1,phone:mobile,carModel:"Sedan",plate} as const;
    const unquoted=await commit(branch,manual);
    const unquotedId=unquoted.guests.at(-1)!.id;
    const lookup="select public.ranna_read_wash_passes($1,$2,null,$3) passes";
    assert.deepEqual((await db.query(lookup,[branch,owner,unquotedId])).rows[0],{passes:[]});
    await commit(branch,{action:"policy.acknowledge",kind:"guest",id:unquotedId,acceptance:{version:second.version,language:"ar"},source:"staff"});
    const snapshot=await get(branch);
    const forgedId=crypto.randomUUID();
    const forged=applyCommand(snapshot.data,{action:"guest.start",id:unquotedId},forgedId);
    forged.guests.at(-1)!.washPassId=pass;
    forged.tickets.at(-1)!.washPassId=pass;
    await assert.rejects(db.query("select public.ranna_commit($1,$2,$3,$4,$5,'guest.start',null)",
      [branch,snapshot.version,JSON.stringify(forged),forgedId,owner]),/quoted service/);
    await commit(branch,{action:"guest.status",id:unquotedId,status:"cancelled"});
    // The center policy never blocks staff: a guest without an acknowledgement can still start.
    const unread=(await commit(branch,{action:"guest.create",name:"Guest",size:1,phone:"01000000077",carModel:"Hatchback"})).guests.at(-1)!.id;
    const started=await commit(branch,{action:"guest.start",id:unread});
    const unreadGuest=started.guests.find(g=>g.id===unread)!;
    assert.equal(unreadGuest.status,"in_service");
    assert.equal(unreadGuest.policyReceipt,undefined);
    await commit(branch,{action:"ticket.status",id:unreadGuest.ticketId!,status:"cancelled"});

    const catalogRevision=(await get(branch)).data.business.services!.revision;
    const staffed=await commit(branch,{...manual,services:{revision:catalogRevision,ids:[wash],note:""}},crypto.randomUUID(),receptionist);
    const staffedId=staffed.guests.at(-1)!.id;
    await commit(branch,{action:"policy.acknowledge",kind:"guest",id:staffedId,acceptance:{version:second.version,language:"ar"},source:"staff"});
    assert.equal((await get(owner)).data.guests[0].policyReceipt?.version,first.version);
    assert.equal((await get(branch)).data.guests.find(g=>g.id===staffedId)?.policyReceipt?.by,owner);
    assert.equal((await db.query("select 1 from public.ranna_place_policies where business_id=$1",[owner])).rows.length,2);

    const eligible=(await db.query<{passes:{id:string}[]}>(lookup,[branch,owner,staffedId])).rows[0].passes;
    assert.equal(eligible[0]?.id,pass);
    const start=(wid:string,id:string,rid?:string)=>commit(wid,{action:"guest.start",id,washPassId:pass},rid);
    const expected=(await db.query<{available:number}>("select public.ranna_pass_balance($1) available",[pass])).rows[0];
    assert.equal(expected.available,1);
    const results=await Promise.allSettled([start(owner,a),start(branch,staffedId)]);
    assert.equal(results.filter(result=>result.status==="fulfilled").length,1);
    assert.match(String(results.find(result=>result.status==="rejected")?.reason),/Wash pass unavailable/);
    const inService=(await get(owner)).data.tickets.find(ticket=>ticket.washPassId);
    const winner=inService?owner:branch, loser=winner===owner?branch:owner, waiting=loser===owner?a:staffedId;
    const firstTicket=(await get(winner)).data.tickets.find(ticket=>ticket.washPassId)!;
    await commit(winner,{action:"ticket.status",id:firstTicket.id,status:"cancelled"});
    const service=await start(loser,waiting);
    const ticket=service.tickets.find(ticket=>ticket.washPassId)!;
    const ready=await commit(loser,{action:"ticket.status",id:ticket.id,status:"ready"});
    const handover={action:"ticket.status",id:ticket.id,status:"collected"} as const;
    const rid=crypto.randomUUID();
    await commit(loser,handover,rid);
    const duplicate=await db.query<{saved:boolean}>("select public.ranna_commit($1,$2,$3,$4,$5,$6,null) saved",
      [loser,(await get(loser)).version,JSON.stringify(ready),rid,owner,handover.action]);
    assert.equal(duplicate.rows[0].saved,false);
    const applied=(await db.query<{summary:{remaining:number;state:string;coveredPrice:number}}>(
      "select public.ranna_visit_wash_pass($1,'guest',$2) summary",[loser,waiting])).rows[0].summary;
    assert.deepEqual({remaining:applied.remaining,state:applied.state,coveredPrice:applied.coveredPrice},
      {remaining:0,state:"redeemed",coveredPrice:15000});

    const adjust="select public.ranna_adjust_wash_pass($1,$2,$3,$4,1,'Manual correction')";
    await db.query(adjust,[owner,owner,correction,pass]);
    await db.query(adjust,[owner,owner,correction,pass]);
    const audit=await db.query<{passes:{remaining:number;uses:unknown[];adjustments:unknown[]}[]}>(
      "select public.ranna_read_wash_passes($1,$1,$2,null) passes",[owner,mobile]);
    assert.equal(audit.rows[0].passes[0].remaining,1);
    assert.equal(audit.rows[0].passes[0].uses.length,2);
    assert.equal(audit.rows[0].passes[0].adjustments.length,1);
    await db.exec("reset role");
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from public.ranna_wash_periods"),/permission denied/);
    await assert.rejects(db.query("select public.ranna_visit_wash_pass($1,'guest',$2)",[loser,waiting]),/permission denied/);
    await db.exec("reset role");
  } finally { await db.close(); }
});
