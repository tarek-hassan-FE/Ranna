import { publicCatalog } from './service-packages.ts';
import type { Workspace } from './model.ts';
import { activePromotions, employeeOnShift, serviceQueue } from './vehicle.ts';
import { operationDefaults, serviceSince } from './operations.ts';
import { workspaceForPlan } from './entitlements.ts';
import { guestBookingEnabled } from './guest-booking.ts';
import type { PlanId } from './plans.ts';

// Only aggregate timing leaves the server. Returning guests and staff decisions
// can change the order, so this is an indicative workload estimate, not a slot.
export function centerWait(s:Workspace, now=Date.now(),targetId?:string) {
  const samples=s.tickets.filter(t=>t.phone && ['ready','collected'].includes(t.status) && t.readyAt!==undefined && t.readyAt<=now && t.readyAt>=now-30*86400000)
    .sort((a,b)=>b.readyAt!-a.readyAt!).map(t=>(t.readyAt!-serviceSince(t))/60000).filter(n=>n>=1&&n<=240).slice(0,20);
  const averageMinutes=Math.round(samples.length ? samples.reduce((a,b)=>a+b,0)/samples.length : (s.business.operations??operationDefaults).serviceMinutes);
  const queue=serviceQueue(s);
  const workers=(s.employees??[]).filter(e=>e.availability==='available'&&employeeOnShift(s,e));
  const base={ahead:targetId?Math.max(0,queue.findIndex(g=>g.id===targetId)):queue.length,averageMinutes,samples:samples.length,basis:samples.length?'recent' as const:'configured' as const,conditional:queue.some(g=>g.keysHandedOver===false),updatedAt:now};
  if(s.business.assignmentEnabled!==false&&!workers.length)return {...base,minutes:null,min:null,max:null};
  const lanes=s.business.assignmentEnabled===false?[{id:'manual',free:0,reserved:undefined as string|undefined}]:workers.map(e=>({id:e.id,free:0,reserved:queue.find(g=>g.employeeId===e.id)?.id}));
  const add=(duration:number,employee?:string,guest?:string,notBefore=0)=>{
    const assigned=s.business.assignmentEnabled===false?undefined:lanes.find(l=>l.id===employee);
    if(employee&&s.business.assignmentEnabled!==false&&!assigned)return null;
    const choices=assigned?[assigned]:lanes.filter(l=>!l.reserved||l.reserved===guest);
    if(!choices.length)return null;
    const lane=choices.reduce((a,b)=>a.free<=b.free?a:b);const start=Math.max(lane.free,notBefore);
    lane.free=start+duration;if(lane.reserved===guest)lane.reserved=undefined;return start;
  };
  for(const ticket of s.tickets.filter(t=>t.status==='preparing'&&t.phone)){
    // A worker leaving their shift finishes their current car independently.
    if(ticket.employeeId&&s.business.assignmentEnabled!==false&&!workers.some(e=>e.id===ticket.employeeId))continue;
    if(add(Math.max(3,averageMinutes-(now-serviceSince(ticket))/60000),ticket.employeeId)===null)return {...base,minutes:null,min:null,max:null};
  }
  const result=(start:number|null)=>start===null?{...base,minutes:null,min:null,max:null}:{...base,minutes:Math.ceil(start),min:Math.floor(start/5)*5,max:Math.ceil((start+Math.max(5,averageMinutes*.25))/5)*5};
  let previous=0;
  for(const guest of queue){const start=add(averageMinutes,guest.employeeId,guest.id,previous);if(start===null)return result(null);if(guest.id===targetId)return result(start);previous=start;}
  if(targetId)return result(null);
  const start=add(averageMinutes,undefined,undefined,previous);
  if(start===null)return {...base,minutes:null,min:null,max:null};
  return {...base,minutes:Math.ceil(start),min:Math.floor(start/5)*5,max:Math.ceil((start+Math.max(5,averageMinutes*.25))/5)*5};
}
export type CenterRow={id:string;data:Workspace;selected_plan:PlanId;access_mode:string;trial_ends_at:string|null;paid_until?:string|null;rating:number|null;review_count:number;reviews?:{rating:number;comment:string;createdAt:string}[]};
export function publicCenter(row:CenterRow,now=Date.now()) {
  const view=workspaceForPlan(row.data,row.selected_plan);
  const b=view.business;
  return {id:row.id,name:b.name,nameAr:b.nameAr,branch:b.branch,
    // Booking stays driven by the shipped domain flags; the global flag pauses it
    // everywhere while the payment gateway is missing.
    bookable:guestBookingEnabled&&Boolean(b.joinEnabled&&b.returnEnabled!==false&&(row.access_mode==='pilot'||Date.parse(row.trial_ends_at||'')>now||Date.parse(row.paid_until||'')>now)),
    phone:b.phone,mapUrl:b.mapUrl,
    promotions:b.promotionsEnabled?activePromotions(view,now).map(({id,title,description,url})=>({id,title,description,url})):[],
    placePolicy:b.placePolicy?{ar:b.placePolicy.ar,en:b.placePolicy.en}:undefined,
    services:b.servicesEnabled?publicCatalog(b.services):undefined,
    rating:row.rating,reviewCount:row.review_count,reviews:row.reviews??[],wait:centerWait(view,now)};
}
export type PublicCenter=ReturnType<typeof publicCenter> & {photoUrl?:string};
