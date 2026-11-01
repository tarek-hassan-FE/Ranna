import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCommand,commandSchema,type Command,type Workspace} from "../lib/model.ts";
import {emptyWorkspace,canCommand,customerWorkspace,staffWorkspace} from "../lib/access.ts";
import {isInstapayLink} from "../lib/payment.ts";
const payment={enabled:true,instructions:"InstaPay to shine@instapay\nor cash at reception",url:"https://ipn.eg/S/shine/instapay/abc123"};
const configure:Command={action:"payment.configure",payment};
const claims=(id:string,kind:"ticket"|"guest"="ticket")=>({workspace:"00000000-0000-4000-8000-000000000001",id,kind,exp:Date.now()+60_000});
function withEntries(state:Workspace){
  const s=structuredClone(state);
  s.tickets=(["preparing","ready","collected","cancelled"] as const).map((status,i)=>({id:"ticket-"+status,number:i+1,name:"",reference:"",note:"",status,createdAt:Date.now()}));
  s.guests=(["waiting","called","in_service","ready","completed"] as const).map((status,i)=>({id:"guest-"+status,number:i+1,size:1,name:"",status,createdAt:Date.now()}));
  return s;
}
test("payment instructions validate HTTPS links and require content before they are shown",()=>{
  assert.equal(commandSchema.safeParse(configure).success,true);
  assert.equal(commandSchema.safeParse({...configure,payment:{...payment,url:"http://ipn.eg/S/shine"}}).success,false);
  assert.equal(commandSchema.safeParse({...configure,payment:{...payment,url:"https://user:pass@ipn.eg/S/shine"}}).success,false);
  assert.equal(commandSchema.safeParse({...configure,payment:{enabled:true,instructions:" ",url:""}}).success,false);
  assert.equal(commandSchema.safeParse({...configure,payment:{enabled:false,instructions:"",url:""}}).success,true);
  assert.equal(commandSchema.safeParse({...configure,payment:{...payment,amount:120}}).success,false);
  assert.equal(commandSchema.safeParse({...configure,payment:{enabled:true,instructions:"",url:"https://ipn.eg/S/shine"}}).success,true);
  assert.equal(isInstapayLink(payment.url),true);assert.equal(isInstapayLink("https://example.com/pay"),false);
});
test("only owners and admins configure payment instructions",()=>{
  assert.equal(canCommand("owner",configure),true);assert.equal(canCommand("admin",configure),true);
  for(const role of ["cashier","counter","operator","display"] as const)assert.equal(canCommand(role,configure),false);
  assert.equal(canCommand("operator",configure,["cashier","counter","queue_manage","employee_assign"]),false);
});
test("guests see payment instructions only on finished tickets and only while enabled",()=>{
  const configured=withEntries(applyCommand(emptyWorkspace("car_wash"),configure,crypto.randomUUID()));
  assert.deepEqual(configured.business.payment,payment);
  for(const id of ["ticket-preparing","ticket-cancelled","guest-waiting","guest-called","guest-in_service"])assert.equal(customerWorkspace(configured,claims(id,id.startsWith("guest")?"guest":"ticket")).business.payment,undefined,id);
  for(const id of ["ticket-ready","ticket-collected","guest-ready","guest-completed"])assert.deepEqual(customerWorkspace(configured,claims(id,id.startsWith("guest")?"guest":"ticket")).business.payment,payment,id);
  const disabled=applyCommand(configured,{action:"payment.configure",payment:{...payment,enabled:false}},crypto.randomUUID());
  assert.equal(customerWorkspace(disabled,claims("ticket-ready")).business.payment,undefined);
  assert.equal(staffWorkspace(configured,"display").business.payment,undefined);
});
test("onboarding keeps the optional payment step as a draft and applies it on completion",()=>{
  const details={action:"business.details" as const,type:"car_wash" as const,name:"Shine",nameAr:"شاين",branch:"Maadi",pickup:"Reception"};
  const checkpoint=applyCommand(emptyWorkspace("car_wash"),{...details,onboarding:{step:8,waitlist:true,completed:false,payment}},crypto.randomUUID());
  assert.equal(checkpoint.business.payment,undefined);assert.deepEqual(checkpoint.business.onboarding?.payment,payment);
  const done=applyCommand(checkpoint,{...details,onboarding:{step:8,waitlist:true,completed:true,payment}},crypto.randomUUID());
  assert.deepEqual(done.business.payment,payment);assert.equal(done.business.configured,true);
  const skipped=applyCommand(emptyWorkspace("car_wash"),{...details,onboarding:{step:8,waitlist:true,completed:true}},crypto.randomUUID());
  assert.equal(skipped.business.payment,undefined);
  assert.equal(commandSchema.safeParse({...details,onboarding:{step:7,waitlist:true,completed:false,payment:{enabled:true,instructions:"",url:""}}}).success,false);
});
