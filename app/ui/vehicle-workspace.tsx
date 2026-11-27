"use client";
import { branchFetch, withBranch } from "./branch-navigation";
import { use, useEffect, useState, type FormEvent } from "react";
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
import Pagination,{usePage} from "./pagination";
import {VehicleFields} from "./guest-fields";
import {ServiceChoices, ServiceSummary} from "./service-packages";
import {publicCatalog, type ServiceRequest, type ServiceSelection} from "../../lib/service-packages";
import type { Command, Guest, Member, Workspace } from "../../lib/model";
import { cairoBoundary, cairoDate } from "../../lib/cairo-time";
import { code, waitCode } from "../../lib/model";
import { waitingDefaults, canStartVisit, serviceQueue, queueInfo, activeGuest, cardExpired, currentProgram, employeeAssignment, employeeQueue, employeeBusy, employeeOnShift, joinSchema, guestPosition, programOpen, promotionsEnabled, type Program } from "../../lib/vehicle";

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
export function VehicleHistory({ state, t, run, busy, role, link, filter }: Props & {
  role?: string; filter?:string; link: (id: string, kind?: string) => string;
}) {
  const [search, setSearch] = useState("");
  const [selectedVisit,setSelectedVisit] = useState(()=>filter?.startsWith("visit:") ? filter.slice(6) : undefined);
  const rows = [
    ...state.guests.filter(guest => ["completed", "cancelled", "no_show", "seated"].includes(guest.status))
      .map(guest => ({ ...guest, kind: "guest", label: waitCode(guest.number) })),
    ...state.tickets.filter(ticket => !ticket.guestId && ["collected", "cancelled"].includes(ticket.status))
      .map(ticket => ({ ...ticket, kind: "ticket", label: code(ticket.number) })),
  ].filter(visit => (!selectedVisit || visit.id===selectedVisit) && [visit.label, visit.name, visit.phone, visit.plate, visit.carModel]
    .some(value => value?.toLowerCase().includes(search.trim().toLowerCase())))
    .sort((a, b) => b.createdAt - a.createdAt);
  const page = usePage(rows, search);
  const [archive,setArchive] = useState<{kind:string;number:number;plate?:string;status:string;services?:ServiceSelection}>();
  const [archiveStatus,setArchiveStatus] = useState<"loading"|"missing">();
  const resolveArchive = Boolean(selectedVisit && !rows.length && (role==="owner" || role==="admin") && !search.trim());
  useEffect(()=>{
    if(!resolveArchive || !selectedVisit)return;
    const controller = new AbortController();
    setArchiveStatus("loading");
    branchFetch("/api/daily-close?visit="+encodeURIComponent(selectedVisit),{signal:controller.signal,cache:"no-store"})
      .then(async response=>{
        if(!response.ok)throw new Error();
        const result = await response.json();
        if(!controller.signal.aborted){setArchive(result);setArchiveStatus(undefined);}
      }).catch(()=>{if(!controller.signal.aborted)setArchiveStatus("missing");});
    return ()=>controller.abort();
  },[resolveArchive,selectedVisit]);
  const canRestore = ["owner", "admin", "counter", "operator"].includes(role ?? "");
  return <>
    <h1>{t("Visit history", "سجل الزيارات")}</h1>
    <section className="panel form-panel">
      {selectedVisit && <button type="button" className="btn secondary" onClick={()=>setSelectedVisit(undefined)}>{t("Show all recent visits","اعرض كل الزيارات الأخيرة")}</button>}
      <label>{t("Search recent visits", "دوّر في الزيارات الأخيرة")}
        <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      <ul className="staff-list">{page.items.map(visit => <li key={visit.id}>
        <div><bdi>{visit.label}</bdi> · <bdi>{visit.plate || visit.carModel || visit.name}</bdi>
          <small>{visit.status === "cancelled" ? t("Cancelled", "ملغية")
            : visit.status === "no_show" ? t("Skipped", "الدور اتخطى") : t("Handed over", "اتسلّمت")}</small>
        </div>
        <a className="btn secondary" href={link(visit.id, visit.kind)} target="_blank" rel="noreferrer">{t("Customer ticket", "تذكرة العميل")}</a>
        {canRestore && visit.status === "no_show" && <button type="button" className="btn secondary" disabled={busy}
          onClick={() => void run({ action: "guest.status", id: visit.id, status: "waiting" }, t("Visit rejoined at the end", "الزيارة رجعت لآخر الدور"))}>
          {t("Rejoin at end", "رجّع لآخر الطابور")}
        </button>}
      </li>)}</ul>
      {!rows.length && <p>{t("No matching recent visits.", "مفيش زيارات أخيرة مطابقة.")}</p>}
      <Pagination page={page.page} total={page.total} onChange={page.setPage} t={t}/>
    </section>
  </>;
}
export function StaffVehicleIntake({state:s,t,run,busy,link,onQueued}:Props&{link?:(id:string,kind?:string)=>string;onQueued?:(id:string)=>void}){
 const [direct,setDirect]=useState("");
 const [error,setError]=useState("");const [revision,setRevision]=useState(0);
 const [selection, setSelection] = useState<ServiceRequest>();
 const catalog = s.business.servicesEnabled ? s.business.services : undefined;
 const menu = publicCatalog(catalog);
 const hasServices = menu.items.length > 0;
 const hasSelection = Boolean(selection?.ids.length);
 const needsReview = Boolean(hasSelection && (!hasServices || selection?.revision !== menu.revision));

 function reviewMenu() {
  const ids = selection?.ids.filter(id => menu.items.some(item => item.id === id)) ?? [];
  setSelection({revision:menu.revision, ids, note:""});
 }

 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if (needsReview) return;
  const form = e.currentTarget;
  const details=joinSchema.safeParse({name:value(form,"name"),phone:value(form,"phone"),carModel:value(form,"carModel"),plate:value(form,"plate")});
  if(!details.success){setError(t("Enter a valid phone and a car model or plate.","اكتب موبايل صحيح وموديل العربية أو اللوحة."));return;}
  setError("");
  const next = await run({
   action:"guest.create", ...details.data, size:1, note:value(form,"note"), reference:value(form,"reference"),
   services:hasSelection ? selection : undefined,
  }, t("Guest checked in","اتسجّل العميل"));
  if (!next) return;
  const visit = next.guests.find(guest => guest.phone === details.data.phone && activeGuest(guest.status));
  if (visit) onQueued?.(visit.id);
  setSelection(undefined);
  setRevision(n=>n+1);
 }
 return <section className="panel form-panel"><h2>{t("Register a guest","سجّل عميل")}</h2><p>{t("Use the same queue when helping a guest at reception.","نفس الطابور لو بتساعد العميل في الاستقبال.")}</p><form key={revision} onSubmit={submit}><VehicleFields t={t} includeName remember={false}/>
  {needsReview && <div className="reception-quote-review">
   <p role="status">{hasServices
    ? t("Services or prices changed. Review the updated quote before saving.", "الخدمات أو الأسعار اتغيّرت. راجع السعر الجديد قبل الحفظ.")
    : t("The service menu is unavailable. You can still check in without a quote.", "قائمة الخدمات مش متاحة. تقدر تسجّل العميل من غير سعر.")}</p>
   <button type="button" className="btn secondary" disabled={busy} onClick={reviewMenu}>{hasServices
    ? t("Review updated quote", "راجع السعر الجديد")
    : t("Clear quote", "امسح السعر")}</button>
  </div>}
  {hasServices && <ServiceChoices catalog={catalog} receptionBranch={s.business.branch} t={t}
   selection={hasSelection && selection ? selection : {revision:menu.revision,ids:[],note:""}}
   onChange={setSelection} disabled={busy || needsReview}/>}
  <label>{t("Staff notes","ملاحظات الفريق")}<input name="note" maxLength={160}/></label><label>{t("Reference (optional)","مرجع (اختياري)")}<input name="reference" maxLength={40}/></label>{error&&<p role="alert">{error}</p>}<button className="btn primary full" disabled={busy || needsReview}>{t("Check in guest","سجّل العميل")}</button></form>{s.business.pickupEnabled!==false&&link&&<details><summary>{t("Create a direct pickup ticket","إنشاء تذكرة استلام مباشرة")}</summary><form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const next=await run({action:"ticket.create",name:value(form,"name"),note:value(form,"note"),reference:value(form,"reference")});if(next){setDirect(next.tickets.at(-1)!.id);form.reset();}}}><p>{t("Creates a direct ticket outside the waiting queue. The guest scans it to enter their details.","تذكرة مباشرة خارج طابور الانتظار. العميل يمسحها علشان يدخل بياناته.")}</p><label>{t("Name (optional)","الاسم (اختياري)")}<input name="name" maxLength={50}/></label><label>{t("Staff notes","ملاحظات الفريق")}<input name="note" maxLength={160}/></label><label>{t("Reference (optional)","مرجع (اختياري)")}<input name="reference" maxLength={40}/></label><button className="btn primary" disabled={busy}>{t("Create ticket","إنشاء التذكرة")}</button></form>{direct&&<><BrandedQR value={link(direct)} caption="CHECK IN" label={t("Scan to enter vehicle details","امسح الكود لتسجيل بيانات العربية")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("Use the ticket link","استخدم رابط التذكرة")}/><a href={link(direct)} target="_blank" rel="noopener noreferrer">{t("Open customer ticket","افتح تذكرة العميل")}</a></>}</details>}</section>;
}
export function QueuePriority({guest:g,state:s,t,run,busy}:Props&{guest:Guest}){
 const [open,setOpen]=useState(false);const queue=serviceQueue(s).filter(g=>g.status==="waiting");
 return <div className="queue-priority"><button className="btn secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{t("Change position","غيّر الترتيب")}</button>{open&&<form onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;if(await run({action:"guest.reorder",id:g.id,position:Number(value(form,"position")),reason:value(form,"reason"),expectedOrder:queue.map(g=>g.id)}))setOpen(false);}}><label>{t("Waiting position","المركز في الانتظار")}<select name="position" defaultValue={queue.findIndex(x=>x.id===g.id)+1}>{queue.map((_,i)=><option key={i} value={i+1}>{i===0?t("Move to front","أول الطابور"):i+1}</option>)}</select></label><label>{t("Reason for priority change","سبب تغيير الترتيب")}<input name="reason" required minLength={3} maxLength={160}/></label><button className="btn primary" disabled={busy}>{t("Save position","احفظ الترتيب")}</button></form>}</div>;
}
export const canManageQueue=(role?:string,permissions?:readonly string[])=>role==="owner"||role==="admin"||(permissions?permissions.includes("queue_manage"):role==="operator");
// Entrance-QR visits from the last hour that never started service, for clearing spam.
export function QrCheckinReview({state:s,t,run,busy,role}:Props&{role?:string}){
 const [picked,setPicked]=useState<string[]>([]);
 const recent=s.guests.filter(g=>g.source==="qr"&&["waiting","called"].includes(g.status)&&Date.now()-g.createdAt<3600000).sort((a,b)=>b.createdAt-a.createdAt);
 const selected=picked.filter(id=>recent.some(g=>g.id===id));
 if(!recent.length)return null;
 async function cancel(){if(!selected.length||!confirm(t(`Cancel ${selected.length} QR check-ins? Guests will see their visit as cancelled.`,`إلغاء ${selected.length} تسجيل من الكود؟ العميل هيشوف إن زيارته اتلغت.`)))return;if(await run({action:"guest.cancelQr",ids:selected},t("QR check-ins cancelled","اتلغت تسجيلات الكود")))setPicked([]);}
 return <details className="panel qr-review"><summary><ShieldAlert size={18} aria-hidden="true"/><span>{t("Recent QR check-ins not started","تسجيلات الكود اللي لسه ما بدأتش")} <b>{recent.length}</b></span></summary>
  <p>{t("Seeing check-ins that look like spam? Select and cancel them. Visits from the QR count toward your package only when service starts.","فيه تسجيلات شكلها مش حقيقية؟ اختارها والغيها. تسجيلات الكود بتتحسب على باقتك بس لما الخدمة تبدأ.")}</p>
  <button type="button" className="text-link small" onClick={()=>setPicked(selected.length===recent.length?[]:recent.map(g=>g.id))}>{selected.length===recent.length?t("Clear selection","الغي الاختيار"):t("Select all","اختار الكل")}</button>
  <ul>{recent.map(g=><li key={g.id}><label><input type="checkbox" checked={selected.includes(g.id)} onChange={e=>setPicked(e.target.checked?[...selected,g.id]:selected.filter(id=>id!==g.id))}/><b dir="ltr">{waitCode(g.number)}</b><span>{new Date(g.createdAt).toLocaleTimeString(t("en-GB","ar-EG-u-nu-latn"),{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"})}</span><span dir="auto">{[g.name,g.carModel,g.plate].filter(Boolean).join(" · ")||"—"}</span>{g.phone&&<bdi dir="ltr">…{g.phone.slice(-4)}</bdi>}</label></li>)}</ul>
  <button type="button" className="btn secondary full" disabled={busy||!selected.length} onClick={()=>void cancel()}>{t(`Cancel selected (${selected.length})`,`الغي المختار (${selected.length})`)}</button>
  {["owner","admin"].includes(role||"")&&<small>{t("Still getting spam? Replace the entrance QR in ","لسه فيه سبام؟ غيّر كود المدخل من ")}<a href={withBranch("/?view=settings-waiting")}>{t("waiting list settings","إعدادات الانتظار")}</a>{t(". Printed copies of the old code stop working.",". النسخ المطبوعة من الكود القديم هتبطل تشتغل.")}</small>}
 </details>;
}
export function JoinQR({access,enabled,t,branch}:{access:string;enabled:boolean;t:T;branch:string}){
  const url=typeof location!=="undefined"?location.origin+"/join?access="+encodeURIComponent(access):"";
  return <section className="panel form-panel vehicle-join-qr"><h2>{t("Entrance check-in QR","كود التسجيل عند المدخل")}</h2><p className="qr-print-branch">{branch}</p><p>{enabled?t("Customers scan to enter phone and vehicle details.","العميل يمسح الكود ويسجّل الموبايل والعربية."):t("Enable online check-in in Settings before displaying this QR.","فعّل التسجيل الذاتي من الإعدادات قبل عرض الكود.")}</p>{enabled&&<BrandedQR value={url} caption="CHECK IN" label={t("Scan to check in","امسح الكود للتسجيل")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("QR unavailable. Use the check-in link below.","الكود مش متاح. استخدم رابط التسجيل بالأسفل.")}/>}{enabled&&<><a className="btn secondary" href={url} target="_blank" rel="noreferrer">{t("Open check-in page","افتح صفحة التسجيل")}</a><button className="btn secondary" onClick={()=>window.print()}>{t("Print QR","اطبع الكود")}</button></>}<small>{t("This is a public entrance link. Customer tracking links remain private.","ده رابط التسجيل العام. روابط متابعة العملاء بتفضل خاصة.")}</small></section>;
}
const dateValue=(n:number|null|undefined)=>n?cairoDate(n):"";
const dateInput=(form:HTMLFormElement,name:string,end=false)=>{const d=value(form,name);return d?cairoBoundary(d,end):null;};
export function VehicleSettings({state:s,t,run,busy,section="waiting"}:Props & {section?:"waiting"|"loyalty"|"promotions"|"payments"|"timing"|"shifts"}){
  const owner=use(PlanOwnerContext);
  const ops=s.business.operations??operationDefaults;
  const policy=s.business.waitPolicy??waitingDefaults;const p=currentProgram(s);
  const [target,setTarget]=useState(p.target);const [notes,setNotes]=useState<Record<number,string>>(()=>Object.fromEntries(p.milestones.map(n=>[n.visit,n.note])));
  async function waiting(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;await run({action:"waiting.configure",policy:{graceMinutes:Number(value(form,"minutes")),mode:value(form,"mode")==="auto"?"auto":"manual"},joinEnabled:Boolean(s.business.joinEnabled)},t("Waiting policy saved","اتحفظ قواعد الانتظار"));}
  async function loyalty(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;await run({action:"loyalty.configure",program:{target,milestones:Object.entries(notes).filter(([n,note])=>Number(n)<=target&&note.trim()).map(([n,note])=>({visit:Number(n),note})),startAt:dateInput(form,"start"),endAt:dateInput(form,"end",true),validityDays:value(form,"validity")?Number(value(form,"validity")):null}},t("Program saved; existing cycles keep their rules","اتحفظ؛ الكروت الحالية بتحتفظ بقواعدها"));}
  return <div className="vehicle-settings">{section==="waiting"&&<p role="status">{t("QR check-in: ","التسجيل من الكود: ")}{s.business.joinEnabled?t("On","مفعّل"):t("Off","متوقف")} · {t("Join while keeping keys: ","حجز دور مع الاحتفاظ بالمفتاح: ")}{s.business.returnEnabled!==false?t("On","مفعّل"):t("Off","متوقف")}</p>}{section==="promotions"&&<p role="status">{promotionsEnabled(s)?t("Customer promotions are enabled","عروض العملاء مفعّلة"):t("Customer promotions are disabled","عروض العملاء متوقفة")}</p>}{section==="shifts"&&<p role="status">{s.business.assignmentEnabled!==false?t("Employee assignment is enabled","تعيين الموظفين مفعّل"):t("Employee assignment is disabled","تعيين الموظفين متوقف")}</p>}{section==="waiting"&&<section className="panel form-panel"><SettingsTitle title={t("Waiting and online check-in","الانتظار وتسجيل العملاء")} topic="waiting" t={t}/><form onSubmit={waiting}><label>{t("Arrival allowance after call (minutes)","مهلة الوصول بعد النداء (دقائق)")}<PositiveInput name="minutes"  required min={1} max={60} defaultValue={policy.graceMinutes}/></label><label>{t("When allowance expires","عند انتهاء المهلة")}<select name="mode" defaultValue={policy.mode}><option value="manual">{t("Flag for staff to confirm skip","تنبيه الفريق لتأكيد التخطي")}</option><option value="auto">{t("Automatically skip the turn","الدور يتخطّى لوحده")}</option></select></label><p>{t("Called turns keep their original deadline. Automatic skips run on live requests and the configured scheduler.","العملاء اللي اتنادى عليهم بيكملوا بالمهلة اللي كانت محددة لهم. التخطي التلقائي بيشتغل مع تحديثات الصفحة والمجدول اللي متظبّط للمركز.")}</p><button className="btn primary" disabled={busy}>{t("Save waiting rules","احفظ قواعد الانتظار")}</button></form><button className="btn secondary" disabled={busy} onClick={()=>{if(confirm(t(`Replace the entrance QR for ${s.business.branch}? Printed codes for this branch will stop working.`,`تغيّر كود المدخل لفرع ${s.business.branch}؟ الأكواد المطبوعة للفرع ده هتتوقف.`)))void run({action:"join.rotate"},t("Entrance QR replaced for this branch","كود المدخل اتغيّر للفرع ده"));}}>{t("Replace entrance QR","غيّر كود المدخل")}</button></section>}
    {section==="loyalty"&&<FeatureGate t={t} feature="loyalty"><section className="panel form-panel"><div className="loyalty-toggle-heading"><div><SettingsTitle title={t("Loyalty program","برنامج الولاء")} topic="loyalty" t={t}/><p>{s.business.loyalty?t("Enrollment is available to registered customers","الاشتراك متاح للعملاء المسجلين"):t("Loyalty is currently disabled","برنامج الولاء متوقف دلوقتي")}</p></div></div><form onSubmit={loyalty}><label>{t("Completed visits per cycle","عدد الزيارات في كل دورة")}<PositiveInput required min={1} max={30} value={target} onChange={e=>setTarget(Number(e.target.value))}/></label><div className="form-row"><label>{t("Program start (optional)","بداية البرنامج (اختياري)")}<input lang="en-GB" dir="ltr" type="date" name="start" defaultValue={dateValue(p.startAt)}/></label><label>{t("Program end (optional)","نهاية البرنامج (اختياري)")}<input lang="en-GB" dir="ltr" type="date" name="end" defaultValue={dateValue(p.endAt)}/></label></div><label>{t("Card validity in days from first earned visit","صلاحية الكارت بالأيام من أول زيارة خلصت")}<PositiveInput name="validity"  min={1} max={730} defaultValue={p.validityDays??""} placeholder={t("Blank = no card expiry","فارغ = بدون انتهاء للكارت")}/></label><p>{t("Staff instructions per visit (optional). These do not automatically change prices.","تعليمات للفريق لكل زيارة (اختياري). دي مش بتغيّر الأسعار لوحدها.")}</p>{Array.from({length:Math.min(30,Math.max(0,target))},(_,i)=><label key={i}>{t(`Visit ${i+1} note`,`ملاحظة الزيارة ${i+1}`)}<input maxLength={160} value={notes[i+1]??""} onChange={e=>setNotes({...notes,[i+1]:e.target.value})}/></label>)}<p>{t("New rules apply to new cycles. Existing earned cards keep their saved rules. Dates use Cairo time.","القواعد الجديدة للدورات الجديدة. الكروت اللي جمعت زيارات بتحتفظ بقواعدها. التواريخ بتوقيت القاهرة.")}</p><button className="btn primary" disabled={busy}>{t("Save loyalty program","احفظ برنامج الولاء")}</button></form></section><LoyaltyActivity state={s} t={t} run={run} busy={busy} owner={owner}/><LoyaltyMembers state={s} t={t} run={run} busy={busy}/></FeatureGate>}
    {section==="promotions"&&<FeatureGate t={t} feature="promotions"><PromotionSettings state={s} run={run} busy={busy} t={t}/></FeatureGate>
}{section==="payments"&&<PaymentSettings state={s} t={t} run={run} busy={busy}/>}{section==="timing"&&<section className="panel form-panel"><SettingsTitle title={t("Timing and follow-up","المدد والمتابعة")} topic="timing" t={t}/><form onSubmit={e=>{e.preventDefault();const f=e.currentTarget;void run({action:"operations.configure",policy:{serviceMinutes:Number(value(f,"serviceMinutes")),stalledMinutes:Number(value(f,"stalledMinutes")),pickupMinutes:Number(value(f,"pickupMinutes"))}});}}><label>{t("Typical service minutes (until enough history)","مدة الخدمة المعتادة بالدقائق (لحد توفّر سجل كافي)")}<PositiveInput name="serviceMinutes" min={1} max={240} required defaultValue={ops.serviceMinutes}/></label><label>{t("Flag service after minutes","نبّه على الخدمة بعد كام دقيقة")}<PositiveInput name="stalledMinutes" min={5} max={480} required defaultValue={ops.stalledMinutes}/></label><label>{t("Flag uncollected vehicles after minutes","نبّه على العربية الجاهزة بعد كام دقيقة")}<PositiveInput name="pickupMinutes" min={5} max={240} required defaultValue={ops.pickupMinutes}/></label><p>{t("Estimates use recent service times and available staff. Follow-up flags appear on the owner and service screens; they do not change an order or send extra guest reminders.","التقدير بيعتمد على مدد الخدمة الأخيرة والموظفين المتاحين. المتابعات بتظهر للمدير وفريق الخدمة، من غير تغيير حالة الطلب أو إرسال رسائل زيادة للعميل.")}</p><button className="btn primary" disabled={busy}>{t("Save timing settings","احفظ إعدادات المدد")}</button></form></section>}{section==="shifts"&&<FeatureGate t={t} feature="assignment"><ShiftRoster state={s} t={t} run={run} busy={busy}/></FeatureGate>}</div>;
}
