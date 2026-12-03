import type {Workspace,Ticket} from "./model.ts";
import {serviceQueue,employeeOnShift} from "./vehicle.ts";
export const operationDefaults={serviceMinutes:20,stalledMinutes:45,pickupMinutes:15};
// A reserved pickup ticket is not being serviced until the guest submits its details.
export const serviceSince=(t:Ticket)=>t.detailsConfirmedAt??t.createdAt;
export function elapsedLabel(since:number,ar:boolean,now=Date.now()){
 const m=Math.max(0,Math.floor((now-since)/60000));
 if(!m)return ar?"لسه بادئة":"Just started";
 const h=Math.floor(m/60),rest=m%60;
 if(!ar)return `Started ${[h&&`${h} h`,rest&&`${rest} min`].filter(Boolean).join(" ")} ago`;
 const count=(n:number,one:string,two:string,few:string)=>n===1?one:n===2?two:n<=10?`${n} ${few}`:`${n} ${one}`;
 return "بقالها "+[h&&count(h,"ساعة","ساعتين","ساعات"),rest&&count(rest,"دقيقة","دقيقتين","دقايق")].filter(Boolean).join(" و");
}
export function ticketAttention(s:Workspace,t:Ticket,now=Date.now()){
 const p=s.business.operations??operationDefaults;
 if(t.status==="preparing"&&t.phone&&now-serviceSince(t)>=p.stalledMinutes*60000)return "service";
 if(t.status==="ready"&&t.readyAt&&now-t.readyAt>=p.pickupMinutes*60000)return "pickup";
 return null;
}
export function estimatedWait(s:Workspace,id:string,now=Date.now()):{min:number;max:number}|null{
 const guest=s.guests.find(g=>g.id===id);if(!guest||!["waiting","called"].includes(guest.status))return null;
 if(s.business.assignmentEnabled===false)return null;
 const workers=(s.employees??[]).filter(e=>e.availability==="available"&&employeeOnShift(s,e));if(!workers.length)return null;
 const queue=serviceQueue(s),target=queue.findIndex(g=>g.id===id);
 // A return/keys handoff has no predictable duration. Do not show a numeric
 // promise to that guest or to visits whose start depends on their return.
 if(target<0||queue.slice(0,target+1).some(g=>g.keysHandedOver===false))return null;
 const samples=s.tickets.filter(t=>["ready","collected"].includes(t.status)&&t.readyAt&&t.readyAt>=serviceSince(t)).slice(-20).map(t=>(t.readyAt!-serviceSince(t))/60000).filter(n=>n>=1&&n<=240).sort((a,b)=>a-b);
 const duration=samples.length>=3?samples[Math.floor(samples.length/2)]:(s.business.operations??operationDefaults).serviceMinutes;
 const lanes=workers.map(e=>({id:e.id,free:0,reserved:queue.find(g=>g.employeeId===e.id)?.id}));
 const add=(n:number,employeeId?:string,guestId?:string,notBefore=0)=>{
  const assigned=lanes.find(l=>l.id===employeeId);
  const available=assigned?[assigned]:lanes.filter(l=>!l.reserved||l.reserved===guestId);
  if(!available.length)return null;
  const lane=available.reduce((a,b)=>a.free<=b.free?a:b),start=Math.max(lane.free,notBefore);
  lane.free=start+n;if(lane.reserved===guestId)lane.reserved=undefined;
  return start;
 };
 for(const t of s.tickets.filter(t=>t.status==="preparing"&&t.phone)){
  // A departing/break worker finishes their own car; it does not occupy a
  // different, available worker's lane after a shift change.
  if(t.employeeId&&!workers.some(e=>e.id===t.employeeId))continue;
  if(add(Math.max(3,duration-(now-serviceSince(t))/60000),t.employeeId)===null)return null;
 }
 let precedingStart=0;
 for(const g of queue){
  const start=add(duration,g.employeeId,g.id,precedingStart);if(start===null)return null;
  precedingStart=start;
  if(g.id===id){const min=Math.floor(start/5)*5;return {min,max:Math.ceil((start+Math.max(5,duration*.25))/5)*5};}
 }
 return null;
}
