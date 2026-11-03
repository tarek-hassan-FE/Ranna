import { cairoDate } from './cairo-time.ts';
import { hasPlanFeature } from './plans.ts';
export const canReadReports=(role:string,plan:string)=>role==='owner'&&hasPlanFeature(plan,'reports');
export type Visit = {visitId:string;kind:'ticket'|'guest';number:number;createdAt:number;phone?:string;name?:string;carModel?:string;plate?:string;status:string;calledAt?:number;serviceStartedAt?:number;readyAt?:number;collectedAt?:number;completedAt?:number;employeeId?:string;employeeName?:string;returning?:boolean};
export const reportMonth=(now=Date.now())=>cairoDate(now).slice(0,7);
export function previousMonth(month:string){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);}
const minutes=(a?:number,b?:number)=>typeof a==='number'&&typeof b==='number'&&b>=a?Math.round((b-a)/60000):null;
export const waitMinutes=(v:Visit)=>v.kind==='guest'?minutes(v.createdAt,v.serviceStartedAt):null;
export const serviceMinutes=(v:Visit)=>minutes(v.serviceStartedAt,v.readyAt);
const median=(values:(number|null)[])=>{const a=values.filter((n):n is number=>n!==null).sort((a,b)=>a-b);return a.length?Math.round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2):null;};
export function summarize(visits:Visit[],month:string){
 const confirmed=visits.filter(v=>v.phone);const done=(v:Visit)=>['completed','collected','seated'].includes(v.status);
 const employees=new Map<string,{id:string;name:string;assigned:number;completed:number;durations:(number|null)[]}>();
 for(const v of confirmed){if(!v.employeeId)continue;const e=employees.get(v.employeeId)||{id:v.employeeId,name:v.employeeName||v.employeeId,assigned:0,completed:0,durations:[]};e.assigned++;if(done(v))e.completed++;e.durations.push(serviceMinutes(v));employees.set(e.id,e);}
 const days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
 const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',hourCycle:'h23'});
 return {month,visits:confirmed.length,pending:visits.length-confirmed.length,completed:confirmed.filter(done).length,cancelled:confirmed.filter(v=>v.status==='cancelled').length,noShows:confirmed.filter(v=>v.status==='no_show').length,uniqueGuests:new Set(confirmed.map(v=>v.phone)).size,returningVisits:confirmed.filter(v=>v.returning).length,medianWait:median(confirmed.map(waitMinutes)),medianService:median(confirmed.map(serviceMinutes)),waitSamples:confirmed.filter(v=>waitMinutes(v)!==null).length,serviceSamples:confirmed.filter(v=>serviceMinutes(v)!==null).length,
 daily:Array.from({length:days},(_,i)=>{const date=month+'-'+String(i+1).padStart(2,'0');const list=confirmed.filter(v=>cairoDate(v.createdAt)===date);return {date,visits:list.length,completed:list.filter(done).length,noShows:list.filter(v=>v.status==='no_show').length,cancelled:list.filter(v=>v.status==='cancelled').length};}),
 hours:Array.from({length:24},(_,h)=>({hour:h,visits:confirmed.filter(v=>Number(hour.format(v.createdAt))===h).length})),
 employees:[...employees.values()].map(({durations,...e})=>({...e,medianService:median(durations)})).sort((a,b)=>b.completed-a.completed)};
}
export type ReportSummary=ReturnType<typeof summarize>;
// Quote every field, escape quotes, and neutralize spreadsheet formula prefixes.
export function csv(rows:unknown[][]){return '\uFEFF'+rows.map(row=>row.map(value=>{let s=value==null?'':String(value);if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n')+'\r\n';}
export function performanceCsv(s:ReportSummary){return csv([['Date (Africa/Cairo)','Confirmed visits','Completed visits','No shows','Cancelled'],...s.daily.map(d=>[d.date,d.visits,d.completed,d.noShows,d.cancelled]),[],['Month','Confirmed visits','Completed','Unique guests','Returning visits','Median wait (min)','Wait samples','Median service (min)','Service samples','Pending guest details'],[s.month,s.visits,s.completed,s.uniqueGuests,s.returningVisits,s.medianWait,s.waitSamples,s.medianService,s.serviceSamples,s.pending]]);}
export function employeesCsv(s:ReportSummary){return csv([['Employee','Employee ID','Assigned visits','Completed visits','Median service (min)'],...s.employees.map(e=>[e.name,e.id,e.assigned,e.completed,e.medianService])]);}
const localTime=(n?:number)=>typeof n==='number'?new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short',hour12:false}).format(n):'';
export function visitsCsv(visits:Visit[]){return csv([['Visit ID','Created (Africa/Cairo)','Ticket number','Guest name','Phone','Car model','Plate','Status','Employee','Service started (Africa/Cairo)','Ready (Africa/Cairo)','Completed (Africa/Cairo)','Wait (min)','Service (min)','Returning visit'],...visits.map(v=>[v.visitId,localTime(v.createdAt),v.number,v.name,v.phone,v.carModel,v.plate,v.status,v.employeeName,localTime(v.serviceStartedAt),localTime(v.readyAt),localTime(v.collectedAt??v.completedAt),waitMinutes(v),serviceMinutes(v),v.returning?'yes':'no'])]);}
