import {test} from "node:test";
import assert from "node:assert/strict";
import {permittedSettings} from "../lib/settings-pages.ts";
import {emptyWorkspace,canCommand} from "../lib/access.ts";
import {applyCommand,commandSchema} from "../lib/model.ts";
test("settings navigation reserves team/package pages for owners",()=>{
 assert.equal(permittedSettings('owner').length,10);assert.equal(permittedSettings('admin').length,7);
 for(const role of ['cashier','counter','operator','display',undefined])assert.deepEqual(permittedSettings(role),[]);
 assert.equal(permittedSettings('admin').some(p=>p.view==='settings-team'||p.view==='settings-plan'||p.view==='settings-roles'),false);
});
test("saving basic details cannot overwrite live module/program/rotation settings",()=>{
 const s=emptyWorkspace('car_wash');s.business.loyalty=true;s.business.waitlist=false;s.business.joinEnabled=true;
 s.business.rotation={mode:'manual',shiftId:null};s.business.program={target:4,version:1,milestones:[],startAt:null,endAt:null,validityDays:30};
 const cmd={action:'business.details' as const,name:'New centre',nameAr:'مركز جديد',branch:'Cairo',pickup:'At reception'};
 const next=applyCommand(s,cmd,crypto.randomUUID());assert.equal(next.business.configured,true);assert.equal(next.business.name,'New centre');
 for(const field of ['loyalty','waitlist','joinEnabled','rotation','program'] as const)assert.deepEqual(next.business[field],s.business[field]);
 assert.equal(commandSchema.safeParse({...cmd,loyalty:false}).success,false);
 assert.equal(canCommand('admin',cmd),true);assert.equal(canCommand('cashier',cmd),false);
});
test("waiting configuration changes enabled state and policy atomically; old clients preserve enabled state",()=>{
 const s=emptyWorkspace('car_wash');s.business.configured=true;s.business.waitlist=true;s.business.joinEnabled=true;
 const cmd={action:'waiting.configure' as const,policy:{graceMinutes:8,mode:'manual' as const},joinEnabled:true};
 assert.equal(applyCommand(s,cmd,crypto.randomUUID()).business.waitlist,true);
 const next=applyCommand(s,{...cmd,enabled:false},crypto.randomUUID());assert.equal(next.business.waitlist,false);assert.equal(next.business.waitPolicy?.graceMinutes,8);
 assert.throws(()=>applyCommand(next,{action:'guest.join',id:crypto.randomUUID(),name:'Guest',phone:'+12025550100',carModel:'Corolla',plate:'ABC123'},crypto.randomUUID()),/disabled/);
});
