import { code,waitCode,type Workspace } from "./model.ts";
import { hasVehicleIntake, employeeAssignment, employeeOnShift } from "./vehicle.ts";
import { teamMemberStatus } from "./shift-board.ts";
import { serviceSince } from "./operations.ts";
import { cairoDate } from "./cairo-time.ts";

export function dashboard(s:Workspace,now=Date.now()) {
  const today=cairoDate(now);
  const isToday=(n?:number)=>n!==undefined && cairoDate(n)===today;
  const vehicle=s.business.type==="car_wash"||s.business.type==="car_detailing";
  const confirmed=s.tickets.filter(t=>!vehicle||hasVehicleIntake(t));
  const completed=confirmed.filter(t=>t.status==="collected"&&isToday(t.collectedAt));
  const durations=confirmed.filter(t=>isToday(t.readyAt)).map(t=>(t.readyAt!-serviceSince(t))/60000).sort((a,b)=>a-b);
  const median=durations.length ? Math.round((durations[Math.floor((durations.length-1)/2)]+durations[Math.floor(durations.length/2)])/2) : null;
  const arrivals=[...s.guests.filter(g=>isToday(g.createdAt)),...confirmed.filter(t=>!t.guestId&&isToday(t.createdAt))];
  const hourFormat=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Cairo",hour:"2-digit",hourCycle:"h23"});
  const hour=(n:number)=>Number(hourFormat.format(n));
  return {
    waiting:s.guests.filter(g=>g.status==="waiting").length,
    called:s.guests.filter(g=>g.status==="called").length,
    inService:confirmed.filter(t=>t.status==="preparing").length,
    ready:confirmed.filter(t=>t.status==="ready").length,
    pending:vehicle?s.tickets.filter(t=>t.status==="preparing"&&!hasVehicleIntake(t)).length:0,
    overdue:s.guests.filter(g=>g.status==="called"&&g.deadlineAt!==undefined&&g.deadlineAt<=now).length,
    completed:completed.length,arrivals:arrivals.length,median,
    longestWait:Math.max(0,...s.guests.filter(g=>g.status==="waiting").map(g=>Math.floor((now-g.createdAt)/60000))),
    noShows:s.guests.filter(g=>g.status==="no_show"&&isToday(g.calledAt)).length,
    buckets:Array.from({length:6},(_,i)=>({hour:i*4,arrivals:arrivals.filter(e=>Math.floor(hour(e.createdAt)/4)===i).length,completed:completed.filter(e=>Math.floor(hour(e.collectedAt!)/4)===i).length})),
    employees:(s.employees??[]).map(employee => {
      const job = employeeAssignment(s,employee.id);
      return {...employee,status:teamMemberStatus(s,employee,job),finishing:Boolean(job?.kind==="ticket" && !employeeOnShift(s,employee)),
        assignment:job && (job.kind==="ticket" ? code(job.number) : waitCode(job.number)),
        completed:completed.filter(t=>t.employeeId===employee.id).length};
    }),
  };
}
