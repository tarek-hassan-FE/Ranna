"use client";
import { useDialogs } from "./confirm-dialog";
import MoreInfo from "./more-info";
import { WashPassChoice } from "./wash-passes";
import {useState} from "react";
import {ArrowLeftRight,Coffee,Loader2,UserCheck,Users} from "lucide-react";
import type {Command,Guest,Workspace} from "../../lib/model";
import {activeEmployees,activeShifts,employeeQueue,employeeUsable,suggestedEmployee} from "../../lib/vehicle";
import {handoverPlan,teamToday,type Abilities} from "../../lib/shift-board";
import {cairoDate,dueShift} from "../../lib/cairo-time";

type T=(en:string,ar:string)=>string;
type Act=(command:Command,message:string)=>Promise<boolean>;
const read=(key:string)=>{try{return sessionStorage.getItem(key);}catch{return null;}};
const write=(key:string,value:string)=>{try{sessionStorage.setItem(key,value);}catch{}};

// Start a car and assign its worker in one step. Without assignment rights the
// rotation suggestion is used; managers may pick someone else with a reason.
export function StartService({state:s,t,guest:g,can,busy,working,act}:{state:Workspace;t:T;guest:Guest;can:Abilities;busy:boolean;working:boolean;act:Act}){
 const [chosen,setChosen]=useState("");
 const [pass,setPass]=useState("");
 const roster=s.business.assignmentEnabled!==false&&activeEmployees(s).length>0;
 const suggested=roster?suggestedEmployee(s,g.id):undefined;
 const reserved=roster&&employeeUsable(s,g.employeeId,g.id)?g.employeeId:undefined;
 const fallback=reserved??suggested?.id;
 const employeeId=chosen||fallback;
 const employee=s.employees?.find(e=>e.id===employeeId);
 const outOfTurn=Boolean(chosen&&chosen!==fallback&&((s.business.rotation?.mode!=="manual"&&chosen!==suggested?.id)||(g.employeeId&&chosen!==g.employeeId)));
 const canUsePass = Boolean(s.business.servicesEnabled && g.phone && g.plate && g.services?.items.some(item => item.price > 0));
 const washPassId = canUsePass ? pass || undefined : undefined;
 const label=washPassId?t("Start with pass","ابدأ بالاشتراك"):roster&&employee?t(`Start → ${employee.name}`,`ابدأ ← ${employee.name}`):t("Start","ابدأ");
 return <form className="start-service" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const reason=String(new FormData(form).get("reason")??"").trim();
   const command:Command={action:"guest.start",id:g.id,washPassId,...chosen&&chosen!==fallback?{employeeId:chosen,reason}:{reason:""}};
   if(await act(command,employee?t(`Service started with ${employee.name}`,`بدأت الخدمة مع ${employee.name}`):t("Service started","بدأت الخدمة")))setChosen("");}}>
  {canUsePass && <WashPassChoice visit={g.id} selected={pass} choose={setPass} disabled={busy} t={t}/>}
  <button type="submit" className="btn primary shift-primary" disabled={busy||(roster&&!employee)||(g.policyRequired&&!g.policyReceipt)}>{working?<><Loader2 className="spin" size={17} aria-hidden/>{t("Saving…","بنحفظ…")}</>:label}</button>
  {roster&&can.assign&&<details className="start-change"><summary><ArrowLeftRight size={15} aria-hidden/>{t("Change employee","غيّر الموظف")}</summary>
   <label>{t("Employee in rotation order","الموظف حسب ترتيب الدور")}<select value={employeeId??""} onChange={e=>setChosen(e.target.value)}>{employeeQueue(s).map((e,i)=>{const usable=employeeUsable(s,e.id,g.id);return <option key={e.id} value={e.id} disabled={!usable}>{i+1}. {e.name}{e.id===suggested?.id?t(" · next"," · عليه الدور"):usable?"":t(" · not free"," · مش فاضي")}</option>;})}</select></label>
   {outOfTurn&&<label>{t("Reason for out-of-turn choice","سبب الاختيار خارج الدور")}<input name="reason" required maxLength={160}/></label>}
  </details>}
 </form>;
}

// Today's team: who is free, busy or on break on the active shift. One tap toggles a break.
export function TeamStrip({state:s,t,run,busy,canStatus,selfEmployeeId}:{state:Workspace;t:T;run:(command:Command,message?:string)=>Promise<Workspace|null>;busy:boolean;canStatus:boolean;selfEmployeeId?:string}){
 const { ask } = useDialogs();
 const team=teamToday(s);
 if(s.business.assignmentEnabled===false||!activeEmployees(s).length)return null;
 const text={free:t("Free","فاضي"),busy:t("On ","ماسك "),break:t("Break","استراحة"),off:t("Off","خارج الشغل"),other_shift:t("Outside active shift","خارج الوردية النشطة")};
 async function toggle(id:string,name:string,availability:"available"|"break"|"off_duty",holding?:string){
  const next=availability==="available"?"break":"available";
  if(next==="break"&&holding&&!await ask({ t, title: t(`${name} is on ${holding}`,`${name} ماسك ${holding}`), text: t(`The car continues; ${name} just won't get new cars. Continue?`,"العربية هتكمل؛ بس مش هياخد عربيات جديدة. نكمّل؟"), action: t("Start break","ابدأ الاستراحة") }))return;
  await run({action:"employee.status",id,availability:next},next==="break"?t(`${name} is on break`,`${name} في استراحة`):t(`${name} is available`,`${name} متاح`));
 }
 return <section className="team-strip" aria-label={t("Today's team","فريق النهارده")}>
  <h2><Users size={17} aria-hidden/>{t("Today's team","فريق النهارده")} <span>{team.filter(x=>x.status==="free").length}/{team.length} {t("free","فاضي")}</span></h2>
  {team.length?<ul>{team.map(({employee:e,status,number})=>{const editable=canStatus||e.id===selfEmployeeId;
   const body=<><b>{e.name}{e.id===selfEmployeeId?t(" (you)"," (إنت)"):""}</b><span>{status==="busy"?<>{text.busy}<bdi dir="ltr">{number}</bdi></>:text[status]}</span></>;
   return <li key={e.id}>{editable?<button type="button" className={`team-chip ${status}`} disabled={busy} aria-label={t(`${e.name}: ${status}. Tap to ${e.availability==="available"?"start a break":"mark available"}`,`${e.name}: اضغط ${e.availability==="available"?"للاستراحة":"علشان يبقى متاح"}`)} onClick={()=>void toggle(e.id,e.name,e.availability,number)}>{body}{e.availability==="available"?<Coffee size={14} aria-hidden/>:<UserCheck size={14} aria-hidden/>}</button>:<span className={`team-chip ${status}`}>{body}</span>}</li>;})}</ul>
  :<p className="subtle-note">{t("No one on the active shift","مفيش حد في الوردية النشطة")}<MoreInfo t={t} detail={t("Nobody is on the active shift. Start the right shift or add workers to it.","مفيش حد في الوردية النشطة. ابدأ الوردية الصح أو ضيف موظفين ليها.")}/></p>}
 </section>;
}

// Suggests the shift whose reference hours started; the manager confirms. Nothing switches by itself.
export function HandoverBanner({state:s,t,run,busy}:{state:Workspace;t:T;run:(command:Command,message?:string)=>Promise<Workspace|null>;busy:boolean}){
 const due=dueShift(activeShifts(s),s.business.rotation?.shiftId,Date.now());
 const key=due?`ranna-shift-snooze:${due.id}:${cairoDate(Date.now())}`:"";
 const [snoozed,setSnoozed]=useState(()=>key?read(key)==="1":false);
 if(s.business.assignmentEnabled===false||!due||snoozed||(key&&read(key)==="1")||!activeEmployees(s).length)return null;
 const plan=handoverPlan(s,due.id);
 const names=(list:{name:string}[])=>list.map(e=>e.name).join("، ");
 return <section className="handover-banner" role="status" aria-label={t("Shift change","تغيير الوردية")}>
  <h2><ArrowLeftRight size={17} aria-hidden/>{t(`${due.name} shift starts (${due.start})`,`وردية ${due.name} بدأت (${due.start})`)}</h2>
  {plan.arriving.length>0&&<p>{t("Arriving: ","جايين: ")}{names(plan.arriving)}</p>}
  {plan.leaving.length>0&&<p>{t("Leaving: ","ماشيين: ")}{plan.leaving.map(({employee,number})=>employee.name+(number?t(` (finishing ${number})`,` (بيخلّص ${number})`):"")).join("، ")}</p>}
  <p className="subtle-note">{t("In-service cars keep their worker","عربيات الخدمة بتفضل مع موظفها")}<MoreInfo t={t} detail={t("Cars already in service keep their worker until they're ready.","العربيات اللي في الخدمة بتفضل مع الموظف بتاعها لحد ما تجهز.")}/></p>
  <div className="shift-actions"><button type="button" className="btn primary" disabled={busy} onClick={()=>void run({action:"shift.activate",shiftId:due.id},t(`${due.name} shift started`,`بدأت وردية ${due.name}`))}>{t(`Start ${due.name}`,`ابدأ ${due.name}`)}</button><button type="button" className="btn secondary" onClick={()=>{write(key,"1");setSnoozed(true);}}>{t("Not now","مش دلوقتي")}</button></div>
 </section>;
}
