import type {Workspace,Ticket} from "./model.ts";
import {guestPosition,employeeOnShift} from "./vehicle.ts";
export const operationDefaults={serviceMinutes:20,stalledMinutes:45,pickupMinutes:15};
export function ticketAttention(s:Workspace,t:Ticket,now=Date.now()){
 const p=s.business.operations??operationDefaults;
 if(t.status==="preparing"&&t.phone&&now-t.createdAt>=p.stalledMinutes*60000)return "service";
 if(t.status==="ready"&&t.readyAt&&now-t.readyAt>=p.pickupMinutes*60000)return "pickup";
 return null;
}
export function estimatedWait(s:Workspace,id:string,now=Date.now()):{min:number;max:number}|null{
 const guest=s.guests.find(g=>g.id===id);if(!guest||!["waiting","called"].includes(guest.status))return null;
 const workers=(s.employees??[]).filter(e=>e.availability==="available"&&employeeOnShift(s,e));if(s.employees?.length&&!workers.length)return null;
 const samples=s.tickets.filter(t=>["ready","collected"].includes(t.status)&&t.readyAt&&t.readyAt>=t.createdAt).slice(-20).map(t=>(t.readyAt!-t.createdAt)/60000).filter(n=>n>=1&&n<=240).sort((a,b)=>a-b);
 const duration=samples.length>=3?samples[Math.floor(samples.length/2)]:(s.business.operations??operationDefaults).serviceMinutes;
 const lanes=Array.from({length:Math.max(1,workers.length)},()=>0);
 const add=(n:number)=>{const i=lanes.indexOf(Math.min(...lanes));const start=lanes[i];lanes[i]+=n;return start;};
 for(const t of s.tickets.filter(t=>t.status==="preparing"&&t.phone))add(Math.max(3,duration-(now-t.createdAt)/60000));
 const queue=s.guests.filter(g=>["waiting","called"].includes(g.status)).sort((a,b)=>(a.status==="called"?0:1)-(b.status==="called"?0:1)||guestPosition(a)-guestPosition(b));
 for(const g of queue){const start=add(duration);if(g.id===id){const min=Math.floor(start/5)*5;return {min,max:Math.ceil((start+Math.max(5,duration*.25))/5)*5};}}
 return null;
}
