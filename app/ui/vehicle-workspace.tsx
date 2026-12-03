"use client";
import { useDialogs } from "./confirm-dialog";
import AdvancedSettings from "./advanced-settings";
import { withBranch } from "./branch-navigation";
import { use, useState, type FormEvent } from "react";
import { ShieldAlert } from "lucide-react";
import {operationDefaults} from "../../lib/operations";
import {SettingsTitle} from "./settings-help";
import ShiftRoster from "./shift-roster";
import {FeatureGate,PlanOwnerContext} from "./plan-access";
import {LoyaltyActivity,LoyaltyMembers} from "./loyalty-visit";
import {PaymentSettings} from "./payment-instructions";
import PromotionSettings from "./promotion-settings";
import BrandedQR from "./branded-qr";
import PositiveInput from "./positive-input";
import {VehicleFields} from "./guest-fields";
import {CallCustomer, CarName, carRef} from "./car-identity";
import {ServiceChoices, ServiceSummary} from "./service-packages";
import {publicCatalog, type ServiceRequest} from "../../lib/service-packages";
import type { Command, Guest, Member, Workspace } from "../../lib/model";
import { cairoBoundary, cairoDate } from "../../lib/cairo-time";
import { code, waitCode } from "../../lib/model";
import { waitingDefaults, serviceQueue, queueInfo, activeGuest, cardExpired, currentProgram, employeeAssignment, employeeQueue, employeeBusy, employeeOnShift, joinSchema, guestPosition, programOpen, type Program } from "../../lib/vehicle";

type T = (en:string,ar:string)=>string;
type Run = (command:Command,message?:string)=>Promise<Workspace|null>;
type Props = {state:Workspace;t:T;run:Run;busy:boolean};
const value = (form:HTMLFormElement,name:string)=>String(new FormData(form).get(name)||"");
export {VehicleFields} from "./guest-fields";
export function AssignmentControl({state:s,t,run,busy,kind,id}:{kind:"guest"|"ticket";id:string}&Props) {
  const [choice,setChoice]=useState("");
  const queue=employeeQueue(s);
  const entry=kind==="guest"?s.guests.find(g=>g.id===id):s.tickets.find(o=>o.id===id);
  const assigned=queue.find(e=>e.id===entry?.employeeId);
  const first=queue.find(e=>employeeOnShift(s,e)&&e.availability==="available"&&!employeeBusy(s,e.id,id));
  const employeeId=choice||assigned?.id||first?.id||queue[0]?.id||"";
  const selected=queue.find(e=>e.id===employeeId);
  const occupied=Boolean(selected&&(employeeBusy(s,selected.id,id)||selected.availability!=="available"||!employeeOnShift(s,selected)));
  const needsReason=!occupied&&Boolean(assigned&&assigned.id!==employeeId || s.business.rotation?.mode!=="manual"&&employeeId!==first?.id);
  if(s.business.assignmentEnabled===false)return null;
  if(!queue.length)return <p className="subtle-note">{t("No roster: staff confirms service manually. Capacity is unknown.","بدون قائمة موظفين: الفريق بيأكد بداية الخدمة يدويًا. الطاقة المتاحة مش محددة.")}</p>;
  return <div className="vehicle-assignment"><p><b>{t("Assigned employee","الموظف اللي ماسك العربية")}: </b>{assigned?.name||t("Not assigned yet","لسه متعيّنش")}</p>{!assigned&&first&&<p className="subtle-note">{t("Suggested next: ","المقترح حسب الدور: ")}{first.name}{t(". Confirm below to assign.",". أكّد التعيين من الزر تحت.")}</p>}<form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;if(await run({action:"employee.assign",kind,id,employeeId,reason:value(form,"reason")},t("Employee assigned","اتعيّن الموظف"))){setChoice("");form.reset();}}}><label>{t("Employee in rotation order","الموظف حسب ترتيب الدور")}<select aria-label={t("Employee in rotation order","الموظف حسب ترتيب الدور")} required value={employeeId} onChange={e=>setChoice(e.target.value)}>{queue.map((employee,i)=><option key={employee.id} value={employee.id} disabled={employee.availability!=="available"||!employeeOnShift(s,employee)||employeeBusy(s,employee.id,id)}>{i+1}. {employee.name} · {!employeeOnShift(s,employee)?t("Other shift","وردية أخرى"):employeeBusy(s,employee.id,id)?t("Busy","مشغول"):employee.availability==="break"?t("On break","استراحة"):employee.availability==="off_duty"?t("Off duty","خارج العمل"):t("Available","متاح")}</option>)}</select></label>{occupied&&<p className="assignment-warning" role="status">{t("This employee is busy, unavailable or outside the active shift.","الموظف ده مشغول أو مش متاح أو خارج الوردية النشطة.")} {first&&first.id!==employeeId?t(`${first.name} is free; you can choose them instead.`,`${first.name} متاح؛ تقدر تختاره بدلًا منه.`):t("Wait for an available employee.","استنى موظف متاح.")}</p>}<label>{needsReason?t("Reason for out-of-turn choice / reassignment","سبب الاختيار خارج الدور أو إعادة التعيين"):t("Assignment note (optional)","ملاحظة التعيين (اختياري)")}<input name="reason" maxLength={160} required={needsReason}/></label><button className="btn secondary" disabled={busy||!employeeId||occupied}>{t("Assign to this car/order","عيّن للعربية / الطلب")}</button></form></div>;
}
export function LoyaltyInstruction({state:s,memberId,t}:{state:Workspace;memberId?:string;t:T}){
  const m=s.members.find(m=>m.id===memberId);if(!m)return null;
  const p=m.program??currentProgram(s);const note=p.milestones.find(n=>n.visit===m.stamps+1)?.note;
  return <aside className="vehicle-note"><b>{t("Loyalty","الولاء")}: {m.stamps}/{p.target}</b>{(cardExpired(m,Date.now())||!programOpen(p,Date.now()))?<p>{t("Card expired. Renew it before earning another visit.","الكارت انتهى. جدده قبل إضافة زيارة جديدة.")}</p>:note?<p>{t(`Next completed visit (${m.stamps+1}): `,`الزيارة اللي جاية بعد ما تخلص (${m.stamps+1}): `)}{note}</p>:null}</aside>;
}
// Reception registration lives in quick-register.tsx; the old name stays for existing imports.
export {default as StaffVehicleIntake} from "./quick-register";
export function QueuePriority({guest:g,state:s,t,run,busy}:Props&{guest:Guest}){
 const [open,setOpen]=useState(false);const queue=serviceQueue(s).filter(g=>g.status==="waiting");
 return <div className="queue-priority"><button className="btn secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{t("Change position","غيّر الترتيب")}</button>{open&&<form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;if(await run({action:"guest.reorder",id:g.id,position:Number(value(form,"position")),reason:value(form,"reason"),expectedOrder:queue.map(g=>g.id)}))setOpen(false);}}><label>{t("Waiting position","المركز في الانتظار")}<select name="position" defaultValue={queue.findIndex(x=>x.id===g.id)+1}>{queue.map((_,i)=><option key={i} value={i+1}>{i===0?t("Move to front","أول الطابور"):i+1}</option>)}</select></label><label>{t("Reason for priority change","سبب تغيير الترتيب")}<input name="reason" required minLength={3} maxLength={160}/></label><button className="btn primary" disabled={busy}>{t("Save position","احفظ الترتيب")}</button></form>}</div>;
}
export const canManageQueue=(role?:string,permissions?:readonly string[])=>role==="owner"||role==="admin"||(permissions?permissions.includes("queue_manage"):role==="operator");
// Entrance-QR visits from the last hour that never started service, for clearing spam.
export function QrCheckinReview({state:s,t,run,busy,role}:Props&{role?:string}){
 const { ask } = useDialogs();
 const [picked,setPicked]=useState<string[]>([]);
 const recent=s.guests.filter(g=>g.source==="qr"&&["waiting","called"].includes(g.status)&&Date.now()-g.createdAt<3600000).sort((a,b)=>b.createdAt-a.createdAt);
 const selected=picked.filter(id=>recent.some(g=>g.id===id));
 if(!recent.length)return null;
 async function cancel(){if(!selected.length||!await ask({ t, title: t(`Cancel ${selected.length} QR check-ins?`,`إلغاء ${selected.length} تسجيل من الكود؟`), text: t("Guests will see their visit as cancelled.","العميل هيشوف إن زيارته اتلغت."), action: t("Cancel check-ins","إلغاء التسجيلات"), danger: true }))return;if(await run({action:"guest.cancelQr",ids:selected},t("QR check-ins cancelled","اتلغت تسجيلات الكود")))setPicked([]);}
 return <details className="panel qr-review"><summary><ShieldAlert size={18} aria-hidden="true"/><span>{t("Recent QR check-ins not started","تسجيلات الكود اللي لسه ما بدأتش")} <b>{recent.length}</b></span></summary>
  <p>{t("Select suspicious check-ins to cancel. Only visits that haven’t started appear here.","اختار التسجيلات اللي شكلها مش حقيقي والغيها. هنا بتظهر بس الزيارات اللي لسه ما بدأتش.")}</p>
  <button type="button" className="text-link small" onClick={()=>setPicked(selected.length===recent.length?[]:recent.map(g=>g.id))}>{selected.length===recent.length?t("Clear selection","الغي الاختيار"):t("Select all","اختار الكل")}</button>
  <ul>{recent.map(g=><li key={g.id}><label><input type="checkbox" checked={selected.includes(g.id)} onChange={e=>setPicked(e.target.checked?[...selected,g.id]:selected.filter(id=>id!==g.id))}/><b><CarName t={t} carModel={g.carModel} plate={g.plate}/></b>{g.phone&&<bdi dir="ltr">{g.phone}</bdi>}{g.name&&<span dir="auto">{g.name}</span>}<span>{new Date(g.createdAt).toLocaleTimeString(t("en-GB","ar-EG-u-nu-latn"),{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"})}</span><small><bdi dir="ltr">{waitCode(g.number)}</bdi></small></label><CallCustomer t={t} phone={g.phone} car={carRef(t,{...g,number:waitCode(g.number)})}/></li>)}</ul>
  <button type="button" className="btn secondary full" disabled={busy||!selected.length} onClick={()=>void cancel()}>{t(`Cancel selected (${selected.length})`,`الغي المختار (${selected.length})`)}</button>
  {["owner","admin"].includes(role||"")&&<small>{t("Still getting spam? Replace the entrance QR in ","لسه فيه سبام؟ غيّر كود المدخل من ")}<a href={withBranch("/?view=settings-waiting")}>{t("waiting list settings","إعدادات الانتظار")}</a>{t(". Printed copies of the old code stop working.",". النسخ المطبوعة من الكود القديم هتبطل تشتغل.")}</small>}
 </details>;
}
export function JoinQR({access,enabled,t,branch}:{access:string;enabled:boolean;t:T;branch:string}){
  const url=typeof location!=="undefined"?location.origin+"/join?access="+encodeURIComponent(access):"";
  return <section className="panel form-panel vehicle-join-qr">
    <h2>{t("Entrance check-in QR","كود التسجيل عند المدخل")}</h2>
    <p className="qr-print-branch"><bdi>{branch}</bdi></p>
    {enabled ? <>
      <BrandedQR value={url} caption="CHECK IN" label={t("Scan to check in","امسح الكود للتسجيل")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("QR unavailable. Refresh this page to try again.","الكود مش متاح. حدّث الصفحة وحاول تاني.")}/>
      <button type="button" className="btn primary full" onClick={()=>window.print()}>{t("Print QR","اطبع الكود")}</button>
    </> : <p>{t("Enable online check-in in Settings to print this QR.","فعّل التسجيل الذاتي من الإعدادات علشان تطبع الكود.")}</p>}
  </section>;
}
const dateValue=(n:number|null|undefined)=>n?cairoDate(n):"";
const dateInput=(form:HTMLFormElement,name:string,end=false)=>{const d=value(form,name);return d?cairoBoundary(d,end):null;};
export function VehicleSettings({state:s,t,run,busy,section="waiting"}:Props & {section?:"waiting"|"loyalty"|"promotions"|"payments"|"timing"|"shifts"}){
 const { ask } = useDialogs();
  const owner=use(PlanOwnerContext);
  const ops=s.business.operations??operationDefaults;
  const policy=s.business.waitPolicy??waitingDefaults;const p=currentProgram(s);
  const [target,setTarget]=useState(p.target);const [notes,setNotes]=useState<Record<number,string>>(()=>Object.fromEntries(p.milestones.map(n=>[n.visit,n.note])));
  async function waiting(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;await run({action:"waiting.configure",policy:{graceMinutes:Number(value(form,"minutes")),mode:value(form,"mode")==="auto"?"auto":"manual"},joinEnabled:Boolean(s.business.joinEnabled)},t("Waiting policy saved","اتحفظ قواعد الانتظار"));}
  async function loyalty(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;await run({action:"loyalty.configure",program:{target,milestones:Object.entries(notes).filter(([n,note])=>Number(n)<=target&&note.trim()).map(([n,note])=>({visit:Number(n),note})),startAt:dateInput(form,"start"),endAt:dateInput(form,"end",true),validityDays:value(form,"validity")?Number(value(form,"validity")):null}},t("Program saved; existing cycles keep their rules","اتحفظ؛ الكروت الحالية بتحتفظ بقواعدها"));}
  return <div className="vehicle-settings">{section==="waiting"&&<section className="panel form-panel"><SettingsTitle title={t("Arrival rules","قواعد الوصول")} topic="waiting" t={t}/><form onSubmit={waiting}><AdvancedSettings t={t} changed={policy.graceMinutes!==waitingDefaults.graceMinutes||policy.mode!==waitingDefaults.mode}><label>{t("Arrival allowance after call (minutes)","مهلة الوصول بعد النداء (دقائق)")}<PositiveInput name="minutes"  required min={1} max={60} defaultValue={policy.graceMinutes}/></label><label>{t("When allowance expires","عند انتهاء المهلة")}<select name="mode" defaultValue={policy.mode}><option value="manual">{t("Flag for staff to confirm the miss","تنبيه الفريق يأكّد إن الدور فات")}</option><option value="auto">{t("Move the guest automatically","العميل يتنقل لوحده")}</option></select></label><p>{t("Called turns keep their original deadline. The first miss moves the guest to the end of the line; the second removes them.","العملاء اللي اتنادى عليهم بيكملوا بالمهلة اللي كانت محددة لهم. أول مرة يفوته النداء بيرجع لآخر الدور، وتاني مرة بيخرج منه.")}</p></AdvancedSettings><button className="btn primary" disabled={busy}>{t("Save waiting rules","احفظ قواعد الانتظار")}</button></form><button className="btn secondary" disabled={busy} onClick={async()=>{if(await ask({ t, title: t(`Replace the entrance QR for ${s.business.branch}?`,`تغيّر كود المدخل لفرع ${s.business.branch}؟`), text: t("Printed codes for this branch will stop working.","الأكواد المطبوعة للفرع ده هتتوقف."), action: t("Replace QR","غيّر الكود"), danger: true }))void run({action:"join.rotate"},t("Entrance QR replaced for this branch","كود المدخل اتغيّر للفرع ده"));}}>{t("Replace entrance QR","غيّر كود المدخل")}</button></section>}
    {section==="loyalty"&&<FeatureGate t={t} feature="loyalty"><section className="panel form-panel"><div className="loyalty-toggle-heading"><div><SettingsTitle title={t("Visits and rewards","الزيارات والمكافآت")} topic="loyalty" t={t}/><p>{s.business.loyalty?t("Enrollment is available to registered customers","الاشتراك متاح للعملاء المسجلين"):t("Loyalty is currently disabled","برنامج الولاء متوقف دلوقتي")}</p></div></div><form onSubmit={loyalty}><label>{t("Completed visits per cycle","عدد الزيارات في كل دورة")}<PositiveInput required min={1} max={30} value={target} onChange={e=>setTarget(Number(e.target.value))}/></label><AdvancedSettings t={t} changed={p.startAt!==null||p.endAt!==null||p.validityDays!==null}><div className="form-row"><label>{t("Program start (optional)","بداية البرنامج (اختياري)")}<input lang="en-GB" dir="ltr" type="date" name="start" defaultValue={dateValue(p.startAt)}/></label><label>{t("Program end (optional)","نهاية البرنامج (اختياري)")}<input lang="en-GB" dir="ltr" type="date" name="end" defaultValue={dateValue(p.endAt)}/></label></div><label>{t("Card validity in days from first earned visit","صلاحية الكارت بالأيام من أول زيارة خلصت")}<PositiveInput name="validity"  min={1} max={730} defaultValue={p.validityDays??""} placeholder={t("Blank = no card expiry","فارغ = بدون انتهاء للكارت")}/></label></AdvancedSettings><p>{t("Staff instructions per visit (optional). These do not automatically change prices.","تعليمات للفريق لكل زيارة (اختياري). دي مش بتغيّر الأسعار لوحدها.")}</p>{Array.from({length:Math.min(30,Math.max(0,target))},(_,i)=><label key={i}>{t(`Visit ${i+1} note`,`ملاحظة الزيارة ${i+1}`)}<input maxLength={160} value={notes[i+1]??""} onChange={e=>setNotes({...notes,[i+1]:e.target.value})}/></label>)}<p>{t("New rules apply to new cycles. Existing earned cards keep their saved rules. Dates use Cairo time.","القواعد الجديدة للدورات الجديدة. الكروت اللي جمعت زيارات بتحتفظ بقواعدها. التواريخ بتوقيت القاهرة.")}</p><button className="btn primary" disabled={busy}>{t("Save loyalty program","احفظ برنامج الولاء")}</button></form></section><LoyaltyActivity state={s} t={t} run={run} busy={busy} owner={owner}/><LoyaltyMembers state={s} t={t} run={run} busy={busy}/></FeatureGate>}
    {section==="promotions"&&<FeatureGate t={t} feature="promotions"><PromotionSettings state={s} run={run} busy={busy} t={t}/></FeatureGate>
}{section==="payments"&&<PaymentSettings state={s} t={t} run={run} busy={busy}/>}{section==="timing"&&<section className="panel form-panel"><SettingsTitle title={t("Service and pickup times","وقت الخدمة والاستلام")} topic="timing" t={t}/><form onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void run({action:"operations.configure",policy:{serviceMinutes:Number(value(f,"serviceMinutes")),stalledMinutes:Number(value(f,"stalledMinutes")),pickupMinutes:Number(value(f,"pickupMinutes"))}});}}><label>{t("Typical service minutes (until enough history)","مدة الخدمة المعتادة بالدقائق (لحد توفّر سجل كافي)")}<PositiveInput name="serviceMinutes" min={1} max={240} required defaultValue={ops.serviceMinutes}/></label><label>{t("Flag service after minutes","نبّه على الخدمة بعد كام دقيقة")}<PositiveInput name="stalledMinutes" min={5} max={480} required defaultValue={ops.stalledMinutes}/></label><label>{t("Flag uncollected vehicles after minutes","نبّه على العربية الجاهزة بعد كام دقيقة")}<PositiveInput name="pickupMinutes" min={5} max={240} required defaultValue={ops.pickupMinutes}/></label><p>{t("Estimates use recent service times and available staff. Follow-up flags appear on the owner and service screens; they do not change an order or send extra guest reminders.","التقدير بيعتمد على مدد الخدمة الأخيرة والموظفين المتاحين. المتابعات بتظهر للمدير وفريق الخدمة، من غير تغيير حالة الطلب أو إرسال رسائل زيادة للعميل.")}</p><button className="btn primary" disabled={busy}>{t("Save timing settings","احفظ إعدادات المدد")}</button></form></section>}{section==="shifts"&&<FeatureGate t={t} feature="assignment"><ShiftRoster state={s} t={t} run={run} busy={busy}/></FeatureGate>}</div>;
}
