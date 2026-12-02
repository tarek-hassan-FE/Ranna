import {test} from "node:test";
import assert from "node:assert/strict";
import {applyCommand,type Workspace} from "../lib/model.ts";
import {emptyWorkspace,canCommand} from "../lib/access.ts";
import {lastVisit,popularBundles} from "../lib/quick-register.ts";

const wash="00000000-0000-4000-8000-0000000000a1",inside="00000000-0000-4000-8000-0000000000a2",wax="00000000-0000-4000-8000-0000000000a3";
const item=(id:string)=>({id,title:id,price:100,icon:"wash" as const});
const services=(...ids:string[])=>({items:ids.map(item),total:ids.length*100,currency:"EGP" as const,note:""});
function center():Workspace{
  const s=emptyWorkspace("car_wash");s.business.configured=true;
  const now=Date.now();
  s.guests=[
    {id:"g1",number:1,size:1,name:"Mona",status:"completed",createdAt:now-5*86_400_000,phone:"+201012345678",carModel:"Kia Cerato",plate:"ABC1",services:services(wash,inside),sectionId:"vip"},
    {id:"g2",number:2,size:1,name:"Customer",status:"completed",createdAt:now-4*86_400_000,phone:"+201099999999",carModel:"",plate:"XYZ9",services:services(inside,wash)},
    {id:"g3",number:3,size:1,name:"Ali",status:"completed",createdAt:now-3*86_400_000,phone:"+201088888888",carModel:"BMW",plate:"B1",services:services(wash)},
    {id:"g4",number:4,size:1,name:"Old",status:"completed",createdAt:now-60*86_400_000,phone:"+201077777777",plate:"O1",services:services(wax)},
    {id:"g5",number:5,size:1,name:"Old2",status:"completed",createdAt:now-50*86_400_000,phone:"+201066666666",plate:"O2",services:services(wax)},
  ];
  return s;
}

test("the last visit for a number gives reception its name, car, services and section",()=>{
  const s=center();
  assert.deepEqual(lastVisit(s,"+201012345678"),{name:"Mona",carModel:"Kia Cerato",plate:"ABC1",serviceIds:[wash,inside],sectionId:"vip",at:s.guests[0].createdAt});
  assert.equal(lastVisit(s,"+201099999999")?.name,"","the placeholder name is not offered back");
  assert.equal(lastVisit(s,"+201000000000"),undefined);
  assert.equal(lastVisit(s,""),undefined);
});

test("one-tap bundles are recent combinations used twice, still on the menu",()=>{
  const s=center();
  assert.deepEqual(popularBundles(s,[wash,inside,wax]),[[wash,inside].sort()],"order of services does not matter; old visits are ignored");
  assert.deepEqual(popularBundles(s,[wash]),[],"a combination with a removed service is not offered");
});

test("reception can set a configured section while checking a car in",()=>{
  let s=center();s.guests=[];
  s.business.stations={enabled:true,sections:[{id:"normal",ar:"عادي",en:"Normal"},{id:"trucks",ar:"نقل",en:"Trucks"}],stations:[{id:"interior",ar:"الداخلي",en:"Interior"}],routes:{}};
  const create={action:"guest.create" as const,name:"",size:1,phone:"+201012345678",carModel:"",plate:"ABC1",note:"",reference:""};
  assert.throws(()=>applyCommand(s,{...create,sectionId:"gold"},"r0"),/Section not found/);
  s=applyCommand(s,{...create,sectionId:"trucks"},"r1");
  assert.equal(s.guests[0].sectionId,"trucks");
  assert.equal(canCommand("cashier",{...create,sectionId:"trucks"}),true);
});
