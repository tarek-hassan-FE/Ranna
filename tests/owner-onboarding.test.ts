import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCommand,commandSchema,type Command} from "../lib/model.ts";
import {emptyWorkspace,canCommand} from "../lib/access.ts";
const initial=emptyWorkspace("car_wash");
const details={action:"business.details" as const,type:"car_wash" as const,name:"Shine",nameAr:"شاين",branch:"Maadi",pickup:"Collect at reception"};
const run=(state=initial,command:Command={...details,onboarding:{step:2,waitlist:false,completed:false}},id=crypto.randomUUID())=>applyCommand(state,command,id);
test("owner setup checkpoints survive serialization without completing or changing the live waiting list",()=>{
  const saved=JSON.parse(JSON.stringify(run()));
  assert.equal(saved.business.name,"Shine");assert.equal(saved.business.configured,false);
  assert.deepEqual(saved.business.onboarding,{step:2,waitlist:false,completed:false});
  assert.equal(saved.business.waitlist,true);
  const resumed=run(saved,{...details,onboarding:{step:3,waitlist:false,completed:false}});
  assert.equal(resumed.business.onboarding?.step,3);assert.equal(resumed.business.configured,false);
});
test("final setup atomically saves settings and completion; repeated request is idempotent and stale drafts cannot reopen it",()=>{
  const id=crypto.randomUUID();const command={...details,onboarding:{step:3,waitlist:false,completed:true}};
  const completed=run(run(),command,id);
  assert.equal(completed.business.configured,true);assert.equal(completed.business.waitlist,true);
  assert.deepEqual(run(completed,command,id),completed);
  assert.throws(()=>run(completed),/already complete/);
  const edited=run(completed,{...details,name:"New name"});
  assert.equal(edited.business.configured,true);assert.equal(edited.business.name,"New name");
  const legacyUpdate={action:"business.update" as const,...completed.business,onboarding:{step:0,waitlist:true,completed:false}};
  assert.deepEqual(run(completed,legacyUpdate).business.onboarding,completed.business.onboarding);
});
test("setup checkpoints are owner only and reject invalid steps; existing business details stay compatible",()=>{
  const command:Command={...details,onboarding:{step:1,waitlist:true,completed:false}};
  assert.equal(canCommand("owner",command),true);
  for(const role of ["admin","cashier","counter","operator","display"] as const)assert.equal(canCommand(role,command),false);
  assert.equal(commandSchema.safeParse({...command,onboarding:{step:10,waitlist:true,completed:false}}).success,false);
  assert.equal(run(initial,details).business.configured,true);
});
test("expanded setup saves draft QR, arrival and timing preferences, then applies them together on completion",()=>{
 const preferences={step:5,waitlist:true,completed:false,joinEnabled:true,waitPolicy:{mode:"auto" as const,graceMinutes:8},operations:{serviceMinutes:30,stalledMinutes:60,pickupMinutes:20}};
 const checkpoint=run(initial,{...details,onboarding:preferences});
 assert.equal(checkpoint.business.joinEnabled,undefined);assert.equal(checkpoint.business.operations,undefined);assert.equal(checkpoint.business.waitPolicy,undefined);
 const resumed=JSON.parse(JSON.stringify(checkpoint));
 assert.deepEqual(resumed.business.onboarding.operations,preferences.operations);
 const done=run(resumed,{...details,onboarding:{...preferences,step:6,completed:true}});
 assert.equal(done.business.configured,true);assert.equal(done.business.joinEnabled,true);
 assert.deepEqual(done.business.operations,preferences.operations);assert.deepEqual(done.business.waitPolicy,preferences.waitPolicy);
 assert.equal(done.business.loyalty,initial.business.loyalty);assert.equal(done.business.target,initial.business.target);
});
test("vehicle setup keeps the internal queue available",()=>{
 const done=run(initial,{...details,onboarding:{step:6,waitlist:false,joinEnabled:true,completed:true}});
 assert.equal(done.business.waitlist,true);assert.equal(done.business.joinEnabled,true);
 // Vehicle check-in is the waiting list: with it off, new vehicle check-ins pause.
 assert.doesNotThrow(()=>run(done,{action:"ticket.create"}));
 assert.doesNotThrow(()=>run(done,{action:"guest.create",name:"",size:1,phone:"01012345678",carModel:"Corolla",plate:"A1"}));
 for(const fields of [{waitPolicy:{mode:"auto",graceMinutes:0}},{operations:{serviceMinutes:20,stalledMinutes:1,pickupMinutes:15}}]){
  assert.equal(commandSchema.safeParse({...details,onboarding:{step:6,waitlist:true,completed:true,...fields}}).success,false);
 }
});

test('role preset checkpoint resumes at the final review and validates preset identifiers',()=>{
 const onboarding={step:7,waitlist:true,completed:false,rolePresets:['reception','operator']};
 const command=commandSchema.parse({...details,onboarding});
 const saved=run(initial,command);
 assert.deepEqual(saved.business.onboarding?.rolePresets,['reception','operator']);
 assert.equal(saved.business.onboarding?.step,7);
 assert.equal(saved.business.configured,false);
 assert.equal(commandSchema.safeParse({...details,onboarding:{...onboarding,rolePresets:['owner']}}).success,false);
});

test("two-question vehicle setup keeps a private draft and applies branch defaults atomically", () => {
  const name = "بلو باي";
  const draft = run(initial, {action:"business.setup", name});
  assert.equal(draft.business.name, "Your business");
  assert.equal(draft.business.configured, false);
  assert.equal(draft.business.joinEnabled, undefined);
  assert.deepEqual(draft.business.setupDraft, {version:1, name, branch:undefined});
  assert.throws(() => run(draft, {action:"business.setup", name:"Stale", branch:"Maadi"}), /saved center name has changed/);

  const complete = {action:"business.setup", name, branch:"Maadi"} as const;
  const done = run(draft, complete);
  assert.equal(done.business.name, name);
  assert.equal(done.business.nameAr, "");
  assert.equal(done.business.branch, "Maadi");
  assert.equal(done.business.configured, true);
  assert.equal(done.business.joinEnabled, true);
  assert.equal(done.business.returnEnabled, false);
  assert.equal(done.business.setupDraft, undefined);
  assert.equal(canCommand("admin", complete), false);
  assert.throws(() => run(done, complete), /already complete/);

  const customer = {id:crypto.randomUUID(), name:"Guest", phone:"01012345678", carModel:"", plate:"ABC123"};
  assert.throws(() => run(done, {action:"guest.join", ...customer, keysHandedOver:false}), /Hand over your keys/);
  for (const role of ["admin", "cashier"] as const) {
    const walkIn = {action:"guest.create", ...customer, size:1} as const;
    const {id: _id, ...command} = walkIn;
    assert.equal(canCommand(role, command), true);
    assert.doesNotThrow(() => run(done, command));
  }
  const optedIn = run(done, {action:"feature.toggle", feature:"return", enabled:true});
  const joined = run(optedIn, {action:"guest.join", ...customer, keysHandedOver:false});
  assert.equal(joined.guests[0].keysHandedOver, false);
  assert.equal(joined.guests[0].status, "waiting");
});

test("new setup can resume a legacy draft without discarding configured preferences", () => {
  const legacy = run(initial, {...details, onboarding:{
    step:8, waitlist:true, completed:false, waitPolicy:{mode:"manual",graceMinutes:8},
    payment:{enabled:true,instructions:"Cash",url:""},
  }});
  legacy.business.returnEnabled = true;
  legacy.business.joinEnabled = false;
  const done = run(legacy, {action:"business.setup", name:legacy.business.name, branch:legacy.business.branch});
  assert.equal(done.business.nameAr, details.nameAr);
  assert.equal(done.business.pickup, details.pickup);
  assert.equal(done.business.returnEnabled, true);
  assert.equal(done.business.joinEnabled, false);
  assert.equal(done.business.waitPolicy?.graceMinutes, 8);
  assert.equal(done.business.payment?.instructions, "Cash");
});

test("generic setup checkpoints the branch before asking about the waiting list", () => {
  const first = run(emptyWorkspace(), {action:"business.setup", name:"Counter"});
  const second = run(first, {action:"business.setup", name:"Counter", branch:"Dokki"});
  assert.equal(second.business.configured, false);
  assert.equal(second.business.setupDraft?.branch, "Dokki");
  const done = run(second, {action:"business.setup", name:"Counter", branch:"Dokki", waitlist:true});
  assert.equal(done.business.configured, true);
  assert.equal(done.business.waitlist, true);
  assert.equal(done.business.returnEnabled, undefined);
  assert.equal(done.business.joinEnabled, undefined);
});

test("first-day setup resumes and a priced visit can go through check-in and handover", () => {
  const serviceId = crypto.randomUUID();
  const identity = {action:"business.setup", name:"Shine", branch:"Maadi"} as const;
  const launch = {pricing:"ranna", staffing:"team", staffEmail:"Desk@Example.com", policyRequired:true, policyText:"سلّم المفتاح للاستقبال.", serviceName:"Exterior wash", servicePrice:15050, serviceId} as const;
  const checkpoint = run(initial, {...identity, next:"review", launch});
  const resumed = JSON.parse(JSON.stringify(checkpoint));
  assert.equal(resumed.business.configured, false);
  assert.equal(resumed.business.setupDraft.next, "review");
  assert.equal(resumed.business.setupDraft.launch.staffEmail, "desk@example.com");
  assert.throws(() => run(resumed, identity), /Refresh to finish/);
  assert.throws(() => run(resumed, {...identity, launch}), /available wash/);
  const priced = run(resumed, {action:"services.configure", expectedRevision:0, items:[
    {id:serviceId,title:"Exterior wash",price:15050,icon:"wash",active:true},
  ]});
  assert.throws(() => run(priced, {action:"services.configure", expectedRevision:0, items:[]}), /menu changed/);
  const enabled = run(priced, {action:"feature.toggle", feature:"services", enabled:true});
  assert.throws(() => run(enabled, {...identity, launch}), /Publish the center policy/);
  const version = crypto.randomUUID();
  enabled.business.placePolicy = {ar:launch.policyText, en:"", assisted:false, version};
  const ready = run(enabled, {...identity, launch});
  assert.equal(ready.business.configured, true);
  assert.equal(ready.business.joinEnabled, true);
  assert.equal(ready.business.returnEnabled, false);
  assert.equal(ready.business.setupDraft, undefined);

  const id = crypto.randomUUID();
  const joined = run(ready, {action:"guest.join", id, name:"Guest", phone:"01012345678", plate:"ABC123", carModel:"Toyota Corolla", keysHandedOver:true, acceptance:{version,language:"ar"},services:{revision:1,ids:[serviceId],note:""}});
  const started = run(joined, {action:"guest.start", id, reason:""});
  const markedReady = run(started, {action:"ticket.status", id:started.tickets[0].id, status:"ready"});
  const collected = run(markedReady, {action:"ticket.status", id:started.tickets[0].id, status:"collected"});
  assert.equal(collected.tickets[0].status,"collected");
  assert.equal(collected.tickets[0].services?.total,15050);
});

test("the counter path opens reception without requiring a service, staff account, or policy", () => {
  const ready = run(initial, {action:"business.setup", name:"Shine", branch:"Maadi", launch:{
    pricing:"counter", staffing:"owner", policyRequired:false,
  }});
  assert.equal(ready.business.configured, true);
  assert.equal(ready.business.services, undefined);
  assert.equal(ready.business.placePolicy, undefined);
  assert.equal(ready.business.joinEnabled, true);
});
