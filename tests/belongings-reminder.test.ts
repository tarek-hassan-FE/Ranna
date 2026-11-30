import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCommand,commandSchema,type Command,type Workspace} from "../lib/model.ts";
import {emptyWorkspace,canCommand,customerWorkspace} from "../lib/access.ts";
import {defaultReminder} from "../lib/belongings-reminder.ts";

const configure:Command={action:"reminder.configure",reminder:{enabled:true,ar:"خد الموبايل والمحفظة.",en:"Take your phone and wallet."}};
const claims={workspace:"00000000-0000-4000-8000-000000000001",id:"guest-1",kind:"guest" as const,exp:Date.now()+60_000};
function center(type:"car_wash"|"generic"="car_wash"):Workspace{
  const s=emptyWorkspace(type);s.business.configured=true;
  s.guests=[{id:"guest-1",number:1,size:1,name:"",status:"waiting",createdAt:Date.now(),phone:"+201012345678",plate:"123"}];
  return s;
}

test("the belongings reminder needs Arabic text only while it is shown",()=>{
  assert.equal(commandSchema.safeParse(configure).success,true);
  assert.equal(commandSchema.safeParse({action:"reminder.configure",reminder:{enabled:true,ar:" ",en:"x"}}).success,false);
  assert.equal(commandSchema.safeParse({action:"reminder.configure",reminder:{enabled:false,ar:"",en:""}}).success,true);
  assert.equal(commandSchema.safeParse({action:"reminder.configure",reminder:{enabled:true,ar:"x".repeat(401),en:""}}).success,false);
});

test("only owners and managers set the belongings reminder",()=>{
  assert.equal(canCommand("owner",configure),true);assert.equal(canCommand("admin",configure),true);
  for(const role of ["cashier","counter","operator","display","handover"] as const)assert.equal(canCommand(role,configure),false);
});

test("guests see the default reminder until a manager edits or turns it off",()=>{
  let s=center();
  assert.deepEqual(customerWorkspace(s,claims).business.belongingsReminder,{enabled:true,ar:defaultReminder.ar,en:defaultReminder.en});
  s=applyCommand(s,configure,"r1");
  assert.deepEqual(customerWorkspace(s,claims).business.belongingsReminder,{enabled:true,ar:"خد الموبايل والمحفظة.",en:"Take your phone and wallet."});
  s=applyCommand(s,{action:"reminder.configure",reminder:{enabled:false,ar:"",en:""}},"r2");
  assert.equal(customerWorkspace(s,claims).business.belongingsReminder,undefined);
  assert.equal(customerWorkspace(center("generic"),claims).business.belongingsReminder,undefined);
});
