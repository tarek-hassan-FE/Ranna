import { cairoDate } from './cairo-time.ts';
import { hasPlanFeature } from './plans.ts';
import { code, waitCode } from './model.ts';
export const canReadReports=(role:string,plan:string)=>role==='owner'&&hasPlanFeature(plan,'reports');
export type Visit = {visitId:string;kind:'ticket'|'guest';number:number;createdAt:number;phone?:string;name?:string;carModel?:string;plate?:string;status:string;calledAt?:number;serviceStartedAt?:number;readyAt?:number;collectedAt?:number;completedAt?:number;employeeId?:string;employeeName?:string;returning?:boolean;queueNumber?:number;washPassId?:string;charged?:number|null;services?:{total?:number;items?:{id:string;title:string;price?:number;cost?:number}[]}|null};
export const reportMonth=(now=Date.now())=>cairoDate(now).slice(0,7);
export function previousMonth(month:string){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7);}
// A report covers one Cairo day (2026-12-03), month (2026-12) or quarter (2026-Q4).
export type PeriodKind='day'|'month'|'quarter';
export const periodPattern=/^20\d{2}-(?:(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?|Q[1-4])$/;
export const periodKind=(period:string):PeriodKind=>period.length===10?'day':period.includes('Q')?'quarter':'month';
const isoDay=(y:number,m:number,d=1)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
/** First day of the period and the first day after it. */
export function periodRange(period:string){
 const y=Number(period.slice(0,4)),kind=periodKind(period);
 if(kind==='quarter'){const m=(Number(period.slice(6))-1)*3;return {first:isoDay(y,m),until:isoDay(y,m+3)};}
 const m=Number(period.slice(5,7))-1;
 if(kind==='month')return {first:isoDay(y,m),until:isoDay(y,m+1)};
 const d=Number(period.slice(8));return {first:isoDay(y,m,d),until:isoDay(y,m,d+1)};
}
export const validPeriod=(period:string)=>periodPattern.test(period)&&(periodKind(period)!=='day'||periodRange(period).first===period);
/** The period of this kind that contains a Cairo date. */
export const periodOf=(kind:PeriodKind,date=cairoDate(Date.now()))=>kind==='day'?date:kind==='month'?date.slice(0,7):date.slice(0,4)+'-Q'+Math.ceil(Number(date.slice(5,7))/3);
export const previousPeriod=(period:string)=>periodOf(periodKind(period),new Date(Date.parse(periodRange(period).first)-86400000).toISOString().slice(0,10));
export function periodDays(period:string){const {first,until}=periodRange(period),days:string[]=[];for(let t=Date.parse(first);t<Date.parse(until);t+=86400000)days.push(new Date(t).toISOString().slice(0,10));return days;}
export const visitDone=(v:Visit)=>['completed','collected','seated'].includes(v.status);
/** Charged to the customer, only once the car was handed over. Ranna does not process the payment. */
export const visitCharged=(v:Visit)=>visitDone(v)?v.charged??null:null;
/** What the visit's services cost the center; null unless every service had a saved cost. */
export const visitCost=(v:Visit)=>{const items=v.services?.items??[];return items.length&&items.every(i=>typeof i.cost==='number')?items.reduce((sum,i)=>sum+i.cost!,0):null;};
const hourOf=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',hour:'2-digit',hourCycle:'h23'});
function peakHour(visits:Visit[]){const n=new Map<string,number>();for(const v of visits){const h=hourOf.format(v.createdAt);n.set(h,(n.get(h)??0)+1);}return [...n].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0]??null;}
export function periodTotals(visits:Visit[],period:string){
 const done=visits.filter(visitDone),services=new Map<string,{id:string;title:string;cars:number}>();
 for(const v of done)for(const i of v.services?.items??[]){const row=services.get(i.id)??{id:i.id,title:i.title,cars:0};row.cars++;row.title=i.title;services.set(i.id,row);}
 // Margin compares the same cars on both sides. A wash paid with a pass was paid when the pass was sold, so it is left out.
 const costed=done.flatMap(v=>{const charged=visitCharged(v),cost=visitCost(v);return charged!==null&&cost!==null&&!v.washPassId?[{charged,cost}]:[];});
 const cost=costed.reduce((sum,v)=>sum+v.cost,0);
 const kind=periodKind(period),slot=(v:Visit)=>kind==='day'?hourOf.format(v.createdAt):kind==='month'?cairoDate(v.createdAt):cairoDate(v.createdAt).slice(0,7);
 const slots=kind==='day'?Array.from({length:24},(_,h)=>String(h).padStart(2,'0')):kind==='month'?periodDays(period):[...new Set(periodDays(period).map(d=>d.slice(0,7)))];
 const counts=new Map<string,number>();for(const v of done)counts.set(slot(v),(counts.get(slot(v))??0)+1);
 return {period,registered:visits.length,cars:done.length,revenue:done.reduce((sum,v)=>sum+(visitCharged(v)??0),0),unpriced:done.filter(v=>visitCharged(v)===null).length,
  services:[...services.values()].sort((a,b)=>b.cars-a.cars||a.title.localeCompare(b.title)),
  // Only a missing menu cost can be fixed in the service menu; a wash paid with a pass cannot.
  missingCost:done.filter(v=>visitCharged(v)!==null&&!v.washPassId&&visitCost(v)===null).length,
  peakHour:peakHour(visits),
  costed:costed.length,cost:costed.length?cost:null,margin:costed.length?costed.reduce((sum,v)=>sum+v.charged,0)-cost:null,
  trend:slots.map(label=>({label,cars:counts.get(label)??0}))};
}
export type PeriodTotals=ReturnType<typeof periodTotals>;
const minutes=(a?:number,b?:number)=>typeof a==='number'&&typeof b==='number'&&b>=a?Math.round((b-a)/60000):null;
export const waitMinutes=(v:Visit)=>v.kind==='guest'?minutes(v.createdAt,v.serviceStartedAt):null;
export const serviceMinutes=(v:Visit)=>minutes(v.serviceStartedAt,v.readyAt);
const median=(values:(number|null)[])=>{const a=values.filter((n):n is number=>n!==null).sort((a,b)=>a-b);return a.length?Math.round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2):null;};
/** Median service minutes per service, from handed-over visits with exactly that one service. For future estimates. */
export function serviceMedians(visits:Visit[]){
 const times=new Map<string,number[]>();
 for(const v of visits){const items=v.services?.items??[],m=serviceMinutes(v);if(visitDone(v)&&items.length===1&&m!==null)times.set(items[0].id,[...(times.get(items[0].id)??[]),m]);}
 return new Map([...times].map(([id,list])=>[id,{minutes:median(list)!,visits:list.length}]));
}
export function summarize(visits:Visit[],month:string){
 const confirmed=visits.filter(v=>v.phone);const done=visitDone;
 const employees=new Map<string,{id:string;name:string;assigned:number;completed:number;durations:(number|null)[]}>();
 for(const v of confirmed){if(!v.employeeId)continue;const e=employees.get(v.employeeId)||{id:v.employeeId,name:v.employeeName||v.employeeId,assigned:0,completed:0,durations:[]};e.assigned++;if(done(v))e.completed++;e.durations.push(serviceMinutes(v));employees.set(e.id,e);}
 return {month,visits:confirmed.length,pending:visits.length-confirmed.length,completed:confirmed.filter(done).length,cancelled:confirmed.filter(v=>v.status==='cancelled').length,noShows:confirmed.filter(v=>v.status==='no_show').length,uniqueGuests:new Set(confirmed.map(v=>v.phone)).size,returningVisits:confirmed.filter(v=>v.returning).length,medianWait:median(confirmed.map(waitMinutes)),medianService:median(confirmed.map(serviceMinutes)),waitSamples:confirmed.filter(v=>waitMinutes(v)!==null).length,serviceSamples:confirmed.filter(v=>serviceMinutes(v)!==null).length,
 daily:periodDays(month).map(date=>{const list=confirmed.filter(v=>cairoDate(v.createdAt)===date);return {date,visits:list.length,completed:list.filter(done).length,noShows:list.filter(v=>v.status==='no_show').length,cancelled:list.filter(v=>v.status==='cancelled').length};}),
 hours:Array.from({length:24},(_,h)=>({hour:h,visits:confirmed.filter(v=>Number(hourOf.format(v.createdAt))===h).length})),
 employees:[...employees.values()].map(({durations,...e})=>({...e,medianService:median(durations)})).sort((a,b)=>b.completed-a.completed)};
}
export type ReportSummary=ReturnType<typeof summarize>;
// Quote every field, escape quotes, and neutralize spreadsheet formula prefixes.
export function csv(rows:unknown[][]){return '\uFEFF'+rows.map(row=>row.map(value=>{let s=value==null?'':String(value);if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}).join(',')).join('\r\n')+'\r\n';}
export function performanceCsv(s:ReportSummary){return csv([['Date (Africa/Cairo)','Confirmed visits','Completed visits','No shows','Cancelled'],...s.daily.map(d=>[d.date,d.visits,d.completed,d.noShows,d.cancelled]),[],['Period','Confirmed visits','Completed','Unique guests','Returning visits','Median wait (min)','Wait samples','Median service (min)','Service samples','Pending guest details'],[s.month,s.visits,s.completed,s.uniqueGuests,s.returningVisits,s.medianWait,s.waitSamples,s.medianService,s.serviceSamples,s.pending]]);}
export function employeesCsv(s:ReportSummary){return csv([['Employee','Employee ID','Assigned visits','Completed visits','Median service (min)'],...s.employees.map(e=>[e.name,e.id,e.assigned,e.completed,e.medianService])]);}
const localTime=(n?:number)=>typeof n==='number'?new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short',hour12:false}).format(n):'';
const egp=(piastres:number|null)=>piastres===null?'':(piastres/100).toFixed(2);
export function visitsCsv(visits:Visit[]){return csv([['Visit ID','Created (Africa/Cairo)','Ticket number','Guest name','Phone','Car model','Plate','Status','Employee','Service started (Africa/Cairo)','Ready (Africa/Cairo)','Completed (Africa/Cairo)','Wait (min)','Service (min)','Returning visit','Services','Charged (EGP)','Cost (EGP)'],...visits.map(v=>[v.visitId,localTime(v.createdAt),v.kind==='guest'?waitCode(v.queueNumber??v.number):code(v.number),v.name,v.phone,v.carModel,v.plate,v.status,v.employeeName,localTime(v.serviceStartedAt),localTime(v.readyAt),localTime(v.collectedAt??v.completedAt),waitMinutes(v),serviceMinutes(v),v.returning?'yes':'no',v.services?.items?.map(i=>i.title).join(' + '),egp(visitCharged(v)),egp(visitCost(v))])]);}
