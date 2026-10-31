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
