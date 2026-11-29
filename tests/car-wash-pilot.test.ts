import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {canCommand,emptyWorkspace,staffWorkspace} from "../lib/access.ts";
import {cairoDate} from "../lib/cairo-time.ts";
import {dashboard} from "../lib/dashboard.ts";
import type {DailyClose} from "../lib/daily-close.ts";
import {applyCommand,type Command,type Workspace} from "../lib/model.ts";
import {operationDefaults} from "../lib/operations.ts";
import {passSaleServices,publicCatalog} from "../lib/service-packages.ts";
import {abilities,nextAction,shiftVisits} from "../lib/shift-board.ts";
import {waitingDefaults} from "../lib/vehicle.ts";

test("Overview uses the active shift and keeps completed handovers for the outgoing worker",()=>{
  const state=emptyWorkspace("car_wash");
  const now=Date.parse("2026-11-27T12:30:00Z");
  state.shifts=[{id:"morning",name:"Morning",start:"08:00",end:"14:00"},{id:"evening",name:"Evening",start:"14:00",end:"21:00"}];
  state.employees=[
    {id:"a",name:"Mina",order:1,availability:"available",shiftIds:["morning"]},
    {id:"b",name:"Nour",order:2,availability:"break",shiftIds:["evening"]},
    {id:"c",name:"All shifts",order:3,availability:"available"},
    {id:"d",name:"Off",order:4,availability:"off_duty",shiftIds:["evening"]},
  ];
  state.tickets=[{id:"done",number:1,name:"",reference:"",note:"",phone:"01012345555",status:"collected",createdAt:now,collectedAt:now,employeeId:"a"}];
  state.business.rotation={mode:"round_robin",shiftId:"evening"};
  let staff=dashboard(state,now).employees;
  assert.deepEqual(staff.map(worker=>worker.status),["other_shift","break","free","off"]);
  assert.equal(staff[0].completed,1);
  state.tickets.push({...state.tickets[0],id:"current",number:2,status:"preparing",collectedAt:undefined});
  staff=dashboard(state,now).employees;
  assert.deepEqual([staff[0].status,staff[0].finishing],["busy",true]);
  state.business.rotation.shiftId=null;
  assert.equal(dashboard(state,now).employees[0].finishing,false);
  state.tickets.pop();
  assert.equal(dashboard(state,now).employees[0].status,"free");
});

test("branch readiness defaults, pass sale receipts, handover and daily close work on the same real migrations",async()=>{
  const db=new PGlite();
  try{
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role");
    for(const file of readdirSync("supabase/migrations").filter(name=>name.endsWith(".sql")).sort())
      await db.exec(readFileSync("supabase/migrations/"+file,"utf8"));
    const [owner,manager,reception,handOnly,second,third,fourth,wash,addon,period]=Array.from({length:10},()=>crypto.randomUUID());
    await db.query("insert into auth.users values($1),($2),($3),($4)",[owner,manager,reception,handOnly]);
    const root=emptyWorkspace("car_wash");
    Object.assign(root.business,{
      configured:true,name:"Blue Bay",branch:"Maadi",pickup:"Collect keys at reception",
      joinEnabled:true,returnEnabled:false,pickupEnabled:false,waitPolicy:{graceMinutes:12,mode:"auto"},
      operations:{serviceMinutes:30,stalledMinutes:60,pickupMinutes:22},payment:{enabled:true,instructions:"Cash",url:""},
    });
    await db.query("select public.ranna_provision_owner($1,'owner@example.test',$2)",[owner,JSON.stringify(root)]);
    for(const [id,name] of [[second,"New Cairo"],[third,"Sheikh Zayed"],[fourth,"Heliopolis"]]){
      await db.query("select public.ranna_create_branch($1,$2,$1,$3,'')",[owner,id,name]);
    }
    const get=async(wid:string)=>(await db.query<{data:Workspace;version:number}>(
      "select data,version from public.ranna_workspaces where id=$1",[wid])).rows[0];
    for(const id of [second,third,fourth]){
      const branch=(await get(id)).data.business;
      assert.equal(branch.pickup,"Please collect your vehicle at reception · استلم عربيتك من الاستقبال");
      assert.deepEqual(branch.waitPolicy??waitingDefaults,waitingDefaults);
      assert.deepEqual(branch.operations??operationDefaults,operationDefaults);
      assert.equal(branch.joinEnabled,true);
      assert.equal(branch.returnEnabled,false);
      assert.notEqual(branch.pickupEnabled,false);
      assert.equal(branch.payment,undefined);
    }
    const role=(await db.query<{id:string}>(
      "insert into public.ranna_roles(workspace_id,name,permissions) values($1,'Vehicle handover',array['vehicle_handover']) returning id",[owner])).rows[0].id;
    const managerRole=(await db.query<{id:string}>(
      "select id from public.ranna_roles where workspace_id=$1 and permissions=array['admin']",[owner])).rows[0].id;
    const cashierRole=(await db.query<{id:string}>(
      "select id from public.ranna_roles where workspace_id=$1 and permissions=array['cashier']",[owner])).rows[0].id;
    async function assign(actor:string,email:string,roleIds:string[],branchIds:string[]){
      await db.query("select public.ranna_save_branch_staff($1,$1,$2,$3,$4)",[owner,email,roleIds,branchIds]);
      await db.query("update public.ranna_members set user_id=$1 where email=$2",[actor,email]);
    }
    await assign(manager,"manager@example.test",[managerRole],[owner,second]);
    await assign(reception,"reception@example.test",[cashierRole,role],[owner]);
    await assign(handOnly,"handover@example.test",[role],[owner]);
    assert.deepEqual((await db.query("select role from public.ranna_members where user_id=$1",[handOnly])).rows,[{role:"handover"}]);
    assert.equal(canCommand("handover",{action:"guest.start",id:owner,reason:""},["vehicle_handover"],true),false);

    const save="select public.ranna_commit($1,$2,$3,$4,$5,$6,null) saved";
    async function commit(wid:string,command:Command,actor=owner,rid=crypto.randomUUID()){
      const snapshot=await get(wid);
      const next=applyCommand(snapshot.data,command,rid);
      const {rows}=await db.query<{saved:boolean}>(save,[wid,snapshot.version,JSON.stringify(next),rid,actor,command.action]);
      assert.equal(rows[0].saved,true);
      return next;
    }
    const items=[
      {id:wash,title:"Exterior wash",price:15000,active:true,icon:"wash" as const,passEligible:true},
      {id:addon,title:"Wax add-on",price:5000,active:true,icon:"polish" as const},
    ];
    await commit(owner,{action:"services.configure",items});
    await commit(owner,{action:"feature.toggle",feature:"services",enabled:true});
    assert.deepEqual(passSaleServices((await get(second)).data.business.services).map(item=>item.id),[wash]);
    assert.deepEqual(publicCatalog((await get(second)).data.business.services).items.map(item=>item.id),[wash,addon]);
    const sale="select public.ranna_sell_wash_pass_receipt($1,$2,$3,$4,$5,$6,4,45000,now()-interval '1 day',now()+interval '30 days',$7) receipt";
    const phone="01012345678",normalized="+201012345678",plate="AB123";
    await assert.rejects(db.query(sale,[second,manager,crypto.randomUUID(),normalized,plate,addon,null]),/available service/);
    const {rows:[{receipt}]}=await db.query<{receipt:{id:string;price_piasters:number;quantity:number;plate:string;service_title:string}}>(sale,
      [second,manager,period,normalized,plate,wash,null]);
    assert.deepEqual([receipt.id,receipt.price_piasters,receipt.quantity,receipt.plate,receipt.service_title],[period,45000,4,plate,"Exterior wash"]);
    await commit(owner,{action:"services.configure",items:items.map(item=>({...item,passEligible:false}))});
    await assert.rejects(db.query(sale,[second,manager,crypto.randomUUID(),normalized,plate,wash,period]),/available service/);

    const revision=(await get(owner)).data.business.services!.revision;
    const checked=await commit(owner,{action:"guest.create",name:"Prepaid guest",size:1,phone,plate,carModel:"",
      services:{revision,ids:[wash,addon],note:""}},reception);
    const guest=checked.guests[0];
    const eligible=(await db.query<{passes:{id:string}[]}>("select public.ranna_read_wash_passes($1,$2,null,$3) passes",[owner,manager,guest.id])).rows[0].passes;
    assert.equal(eligible[0]?.id,period);
    await commit(owner,{action:"guest.start",id:guest.id,washPassId:period,reason:""},manager);
    const ticket=(await get(owner)).data.tickets[0];
    await assert.rejects(commit(owner,{action:"ticket.status",id:ticket.id,status:"ready"},handOnly),/insufficient role/);
    const ready=await commit(owner,{action:"ticket.status",id:ticket.id,status:"ready"},manager);
    const collection={action:"ticket.status",id:ticket.id,status:"collected"} as const;
    assert.equal(canCommand("cashier",collection,["cashier","vehicle_handover"],true),true);
    assert.equal(canCommand("cashier",collection,["cashier"],true),false);
    assert.equal(canCommand("handover",collection,["vehicle_handover"],false),false);
    assert.equal(nextAction(ready,shiftVisits(ready)[0],abilities("handover",["vehicle_handover"])),"handover");
    assert.equal(staffWorkspace(ready,"handover").tickets[0].id,ticket.id);
    await assign(handOnly,"handover@example.test",[role],[second]);
    await assert.rejects(commit(owner,collection,handOnly),/insufficient role/);
    await assign(handOnly,"handover@example.test",[role],[owner]);
    const rid=crypto.randomUUID();
    const completed=await commit(owner,collection,handOnly,rid);
    const {version}=await get(owner);
    assert.equal((await db.query<{saved:boolean}>(save,[owner,version,JSON.stringify(completed),rid,handOnly,"ticket.status"])).rows[0].saved,false);
    assert.equal((await db.query<{remaining:number}>("select public.ranna_pass_balance($1) remaining",[period])).rows[0].remaining,3);

    await commit(owner,{action:"waiting.configure",joinEnabled:true,policy:{graceMinutes:12,mode:"manual"}});
    await commit(owner,{action:"guest.create",name:"No show",size:1,phone:"01012345680",plate:"LATE345",carModel:""});
    const current=await commit(owner,{action:"guest.create",name:"Waiting",size:1,phone:"01012345679",plate:"WAIT234",carModel:""});
    const waiting=current.guests.find(item=>item.plate==="WAIT234")!, missed=current.guests.find(item=>item.plate==="LATE345")!;
    await commit(owner,{action:"guest.status",id:missed.id,status:"called"});
    const snapshot=await get(owner);
    const missedRequest=crypto.randomUUID();
    const noShow=applyCommand(snapshot.data,{action:"guest.status",id:missed.id,status:"no_show"},missedRequest,Date.now()+13*60000);
    await db.query(save,[owner,snapshot.version,JSON.stringify(noShow),missedRequest,manager,"guest.status"]);
    const another=await commit(owner,{action:"guest.create",name:"Cancelled",size:1,phone:"01012345681",plate:"CAN345",carModel:""});
    await commit(owner,{action:"guest.status",id:another.guests.find(item=>item.plate==="CAN345")!.id,status:"cancelled"});
    const today=cairoDate(Date.now());
    const close="select public.ranna_daily_close($1,$2,$3,$4,1) summary";
    async function report(branch:string,actor:string,lane="all"){
      return (await db.query<{summary:DailyClose}>(close,[branch,actor,today,lane])).rows[0].summary;
    }
    const selling=await report(second,manager);
    assert.deepEqual(selling.passes,{sold:1,received:45000,redeemed:0,coverage:0,released:0});
    const servicing=await report(owner,manager);
    assert.deepEqual(servicing.passes,{sold:0,received:0,redeemed:1,coverage:15000,released:0});
    assert.equal(servicing.totals.completedDue,5000);
    assert.equal(servicing.totals.completed,1);
    assert.equal(servicing.totals.skipped,1);
    assert.equal(servicing.totals.cancelled,1);
    assert.equal(servicing.totals.outstanding,1);
    assert.equal((await report(owner,manager,"outstanding")).visits[0].id,waiting.id);
    assert.equal((await report(owner,manager,"completed")).visits[0].due,5000);
    assert.ok(servicing.visits.every(visit=>!("phone" in visit)));
    await assert.rejects(report(third,manager),/close access/);
    await assert.rejects(report(owner,reception),/close access/);
    assert.equal((await report(fourth,owner)).branch,"Heliopolis");
    // A phone-free QR visit must support collection by the restricted handover role.
    await commit(owner,{action:"guest.status",id:waiting.id,status:"cancelled"});
    const checkIns=async()=>Number((await db.query<{total:string}>(
      "select public.ranna_creator_overview()#>>'{summary,checkIns}' total")).rows[0].total);
    const visitsBefore=await checkIns();
    const entranceId=crypto.randomUUID();
    const joinVersion=(await get(owner)).data.business.joinVersion ?? 0;
    await commit(owner,{action:"guest.join",id:entranceId,name:"",plate:"QR123",keysHandedOver:true},
      `join:${owner}:${joinVersion}`,entranceId);
    const started=await commit(owner,{action:"guest.start",id:entranceId,reason:""},manager);
    const phoneFreeTicket=started.tickets.find(item=>item.guestId===entranceId)!;
    assert.equal(phoneFreeTicket.phone,undefined);
    await commit(owner,{action:"ticket.status",id:phoneFreeTicket.id,status:"ready"},manager);
    await commit(owner,{action:"ticket.status",id:phoneFreeTicket.id,status:"collected"},handOnly);
    assert.equal(await checkIns(),visitsBefore+1);
    await db.exec("set role authenticated");
    await assert.rejects(report(owner,manager),/permission denied/);
  } finally { await db.close(); }
});
