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
  assert.equal(completed.business.configured,true);assert.equal(completed.business.waitlist,false);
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
  assert.equal(commandSchema.safeParse({...command,onboarding:{step:9,waitlist:true,completed:false}}).success,false);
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
test("waiting list can be off without removing check-in and entrance intake is safely disabled",()=>{
 const done=run(initial,{...details,onboarding:{step:6,waitlist:false,joinEnabled:true,completed:true}});
 assert.equal(done.business.waitlist,false);assert.equal(done.business.joinEnabled,false);
 // Vehicle check-in is the waiting list: with it off, new vehicle check-ins pause.
 assert.throws(()=>run(done,{action:"ticket.create"}),/unified check-in/);
 assert.throws(()=>run(done,{action:"guest.create",name:"",size:1,phone:"01012345678",carModel:"Corolla",plate:"A1"}),/waiting list is disabled/);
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
