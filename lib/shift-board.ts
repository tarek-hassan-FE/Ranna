import type {Guest,Ticket,Workspace} from "./model.ts";
import {code,waitCode} from "./model.ts";
import {ticketAttention,serviceSince} from "./operations.ts";
import {activeEmployees,canStartVisit,digits,employeeAssignment,employeeOnShift,employeeQueue,serviceQueue,type Employee} from "./vehicle.ts";
import {stationsOn} from "./stations.ts";

import {plateKey} from "./plate.ts";
import {canHandOverVehicles} from "./role-presets.ts";

// One active vehicle visit as the combined operator sees it. Linked guest/ticket
// rows are one visit; legacy direct tickets have no guest.
export type Stage="waiting"|"called"|"in_service"|"ready";
export type Visit={id:string;stage:Stage;guest?:Guest;ticket?:Ticket;number:string;phone?:string;plate?:string;carModel?:string;name?:string;since:number;employeeId?:string};
export type Attention="arrival_expired"|"missing_details"|"long_service"|"overdue_pickup";
export type NextAction="call"|"start"|"ready"|"handover"|"await_assignment"|"await_return"|"await_turn"|"await_details"|"none";
export const stages:Stage[]=["waiting","called","in_service","ready"];

export function shiftVisits(s:Workspace):Visit[]{
 const queue=serviceQueue(s),order=new Map(queue.map((g,i)=>[g.id,i]));
 const visits:Visit[]=[];
 for(const g of s.guests){
  const ticket=g.ticketId?s.tickets.find(t=>t.id===g.ticketId):undefined;
  const stage:Stage|undefined=g.status==="waiting"||g.status==="called"?g.status:g.status==="in_service"&&ticket?.status==="preparing"?"in_service":g.status==="ready"&&ticket?.status==="ready"?"ready":undefined;
  if(!stage)continue;
  visits.push({id:g.id,stage,guest:g,ticket,number:waitCode(g.number),phone:g.phone,plate:g.plate,carModel:g.carModel,name:g.name,since:stage==="ready"?ticket?.readyAt??g.createdAt:stage==="in_service"?ticket?.createdAt??g.createdAt:stage==="called"?g.calledAt??g.createdAt:g.createdAt,employeeId:ticket?.employeeId??g.employeeId});
 }
 for(const t of s.tickets)if(!t.guestId&&(t.status==="preparing"||t.status==="ready"))
  visits.push({id:t.id,stage:t.status==="ready"?"ready":"in_service",ticket:t,number:code(t.number),phone:t.phone,plate:t.plate,carModel:t.carModel,name:t.guestName||t.name,since:t.status==="ready"?t.readyAt??t.createdAt:serviceSince(t),employeeId:t.employeeId});
 // Waiting and called visits follow the editable queue so priority changes show.
 // In service and ready keep registration order (check-in timestamp, then sequence
 // number per kind on same-millisecond ties), so the first car checked in stays
 // at the top even if another car starts or finishes first, or if queues diverge.
 const registrationAt=(v:Visit)=>v.guest?.createdAt??v.ticket?.createdAt??v.since;
 const registrationKey=(v:Visit)=>v.guest?v.guest.number:v.ticket?.number??0;
 return visits.sort((a,b)=>{
  const stageDiff=stages.indexOf(a.stage)-stages.indexOf(b.stage);
  if(stageDiff)return stageDiff;
  if(a.stage==="waiting"||a.stage==="called"){
   const rank=(v:Visit)=>v.guest&&order.has(v.guest.id)?order.get(v.guest.id)!:v.since;
   return rank(a)-rank(b)||a.id.localeCompare(b.id);
  }
  return registrationAt(a)-registrationAt(b)||Number(!a.guest)-Number(!b.guest)||registrationKey(a)-registrationKey(b)||a.id.localeCompare(b.id);
 });
}

// Ticket numbers match with or without the W-/A- prefix and padding; phone and
// plate match on normalized digits/characters so "٠١٠" and "ABC 123" work.
const fold=(value:string)=>digits(value).toLowerCase().replace(/[\s\-_.()+]/g,"");
export function searchVisits(visits:Visit[],query:string){
 const q=fold(query);if(!q)return visits;
 const n=/^[a-z]?0*(\d+)$/.exec(q);
 return visits.filter(v=>{
  if(n&&Number(v.number.replace(/\D/g,""))===Number(n[1])&&(!/^[a-z]/.test(q)||fold(v.number).startsWith(q[0])))return true;
  if(n&&v.ticket&&v.guest&&v.ticket.number===Number(n[1])&&(!/^[a-z]/.test(q)||q[0]==="a"))return true;
  const phone=fold(v.phone??"");
  if(q.length>=3&&/^\d+$/.test(q)&&(phone.includes(q)||phone.includes(q.replace(/^0/,""))))return true;
  const plate=plateKey(query);
  if(plate.length>=2&&plateKey(v.plate).includes(plate))return true;
  return q.length>=2&&[v.plate,v.carModel,v.name].some(x=>x&&fold(x).includes(q));
 });
}

export function visitAttention(s:Workspace,v:Visit,now=Date.now()):Attention[]{
 const out:Attention[]=[];
 if(v.stage==="called"&&v.guest?.deadlineAt!==undefined&&now>=v.guest.deadlineAt)out.push("arrival_expired");
 if(v.ticket&&!v.ticket.phone&&!v.ticket.guestId&&v.ticket.status==="preparing")out.push("missing_details");
 const flag=v.ticket?ticketAttention(s,v.ticket,now):null;
 if(flag==="service")out.push("long_service");
 if(flag==="pickup")out.push("overdue_pickup");
 return out;
}

export type Abilities={manage:boolean;assign:boolean;handover?:boolean};
export function abilities(role?:string,permissions?:readonly string[]):Abilities{
 const manager=role==="owner"||role==="admin";
 return {manage:manager||role==="counter"||role==="operator",handover:canHandOverVehicles(role,permissions),assign:manager||(permissions?permissions.includes("employee_assign"):role==="operator")};
}
// The single action a compact card emphasizes. Everything else lives under Details.
export function nextAction(s:Workspace,v:Visit,can:Abilities):NextAction{
 if(v.stage==="ready")return (can.handover ?? can.manage) ? "handover" : "none";
 if(!can.manage)return "none";
 if(v.stage==="in_service")return v.ticket?.phone||v.ticket?.guestId?"ready":"await_details";
 const g=v.guest!;
 // Cars already handed over can start directly. Guests keeping their keys are called back.
 if(g.keysHandedOver===true)return canStartVisit(s,g.id)?"start":stationsOn(s)&&serviceQueue(s)[0]?.id!==g.id?"await_turn":"await_assignment";
 if(v.stage==="called"&&g.keysHandedOver===false)return "await_return";
 if(v.stage==="waiting")return serviceQueue(s).find(x=>x.status==="waiting")?.id===g.id?"call":"await_turn";
 if(canStartVisit(s,g.id))return "start";
 // Workers are assigned at start, so the only blocker left is no free worker on shift.
 return "await_assignment";
}
export function assignmentLabel(s:Workspace,v:Visit){
 if(s.business.assignmentEnabled===false||!s.employees?.length||v.stage==="ready")return null;
 const employee=s.employees.find(e=>e.id===v.employeeId);
 return employee?{assigned:true as const,name:employee.name}:{assigned:false as const};
}

// Today's team strip: workers on the active shift in rotation order, with what they are doing now.
export type TeamStatus="free"|"busy"|"break"|"off"|"other_shift";
export function teamMemberStatus(s: Workspace, employee: Employee, job = employeeAssignment(s, employee.id)): TeamStatus {
 if (job) return "busy";
 if (employee.archivedAt) return "off";
 if (!employeeOnShift(s, employee)) return "other_shift";
 if (employee.availability === "off_duty") return "off";
 return employee.availability === "break" ? "break" : "free";
}
export function teamToday(s:Workspace){
 return employeeQueue(s).filter(e=>employeeOnShift(s,e)).map(employee=>{
  const job=employeeAssignment(s,employee.id);
  const status=teamMemberStatus(s,employee,job);
  return {employee,status,number:job?(job.kind==="ticket"?code(job.number):waitCode(job.number)):undefined};
 });
}
// Who arrives and who leaves if the manager starts this shift. Floaters stay; leavers finish their current car.
export function handoverPlan(s:Workspace,shiftId:string){
 const next=(e:Employee)=>!e.shiftIds?.length||e.shiftIds.includes(shiftId);
 const team=activeEmployees(s);
 const job=(e:Employee)=>{const a=employeeAssignment(s,e.id);return a?(a.kind==="ticket"?code(a.number):waitCode(a.number)):undefined;};
 return {
  arriving:team.filter(e=>next(e)&&!employeeOnShift(s,e)),
  leaving:team.filter(e=>!next(e)&&employeeOnShift(s,e)).map(employee=>({employee,number:job(employee)})),
 };
}
