"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {CarFront,CheckCircle2,ChevronDown,Clock3,Hourglass,Loader2,Phone,Plus,Search,TriangleAlert,UserCheck,X} from "lucide-react";
import type {Command,Workspace} from "../../lib/model";
import {code} from "../../lib/model";
import {activeEmployees,canStartVisit,queueInfo,serviceQueue,suggestedEmployee} from "../../lib/vehicle";
import {abilities,assignmentLabel,nextAction,searchVisits,shiftVisits,stages,visitAttention,type Abilities,type Attention,type Stage,type Visit} from "../../lib/shift-board";
import {AssignmentControl,LoyaltyInstruction,QueuePriority,QrCheckinReview,StaffVehicleIntake,canManageQueue} from "./vehicle-workspace";
import {FeatureGate} from "./plan-access";
import {HandoverBanner,StartService,TeamStrip} from "./shift-team";
import {ServiceSummary} from "./service-packages";
import {RewardRedeem} from "./loyalty-visit";
import BrandedQR from "./branded-qr";
import LoyaltyLinkReview from "./loyalty-link-review";
import "./my-shift.css";

type T=(en:string,ar:string)=>string;
type Run=(command:Command,message?:string)=>Promise<Workspace|null>;
type Props={state:Workspace;t:T;run:Run;busy:boolean;role?:string;permissions?:string[];selfEmployeeId?:string;link:(id:string,kind?:string)=>string};
type Act=(visit:Visit,command:Command,message:string)=>Promise<boolean>;
const tabKey="ranna-shift-tab",scrollKey="ranna-shift-scroll",mineKey="ranna-shift-mine";
// Per-viewer conveniences only: storage can be unavailable, the board still works.
const read=(key:string)=>{try{return sessionStorage.getItem(key);}catch{return null;}};
const write=(key:string,value:string)=>{try{sessionStorage.setItem(key,value);}catch{}};
const minutes=(since:number)=>Math.max(0,Math.floor((Date.now()-since)/60000));
const clock=(t:T,at:number)=>new Date(at).toLocaleTimeString(t("en-GB","ar-EG-u-nu-latn"),{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"});

export default function MyShift({state:s,t,run,busy,role,permissions,selfEmployeeId,link}:Props){
 const [tab,setTab]=useState<Stage>(()=>{const saved=read(tabKey) as Stage|null;return saved&&stages.includes(saved)?saved:"waiting";});
 const [query,setQuery]=useState("");const [intake,setIntake]=useState(false);
 const [mine,setMine]=useState(()=>read(mineKey)==="1");const onlyMine=Boolean(s.business.assignmentEnabled!==false&&selfEmployeeId&&mine);
 const [working,setWorking]=useState<string>();const [result,setResult]=useState<{id:string;ok:boolean}>();
 const scrolls=useRef<Partial<Record<Stage,number>>>((()=>{try{return JSON.parse(read(scrollKey)||"{}");}catch{return {};}})());
 const focusAfter=useRef<string|null>(null);const restored=useRef(false);
 const can=abilities(role,permissions);const create=["owner","admin","cashier","operator"].includes(role||"");
 const visits=shiftVisits(s).filter(v=>!onlyMine||v.employeeId===selfEmployeeId),now=Date.now();
 const canStatus=["owner","admin","counter","operator"].includes(role||"")||Boolean(permissions?.includes("employee_assign"));
 const attention=visits.flatMap(v=>visitAttention(s,v,now).map(kind=>({visit:v,kind})));
 const shown=query.trim()?searchVisits(visits,query):visits.filter(v=>v.stage===tab);
 const labels:Record<Stage,string>={waiting:t("Waiting","مستني"),called:t("Called","اتنادى"),in_service:t("In service","في الخدمة"),ready:t("Ready","جاهزة")};
 const tabRef=useRef(tab);tabRef.current=tab;
 const remember=()=>{scrolls.current[tabRef.current]=window.scrollY;write(scrollKey,JSON.stringify(scrolls.current));};
 function choose(next:Stage){if(next===tab)return;remember();setTab(next);write(tabKey,next);}
 useLayoutEffect(()=>{
  // Restore the remembered position for this tab once on mount and on every tab switch.
  if(focusAfter.current)return;
  const saved=scrolls.current[tab];
  if(saved!==undefined&&(restored.current||saved>0))window.scrollTo({top:saved,behavior:"instant"});
  restored.current=true;
 },[tab]);
 // eslint-disable-next-line react-hooks/exhaustive-deps -- remember reads refs only.
 useEffect(()=>{window.addEventListener("pagehide",remember);return()=>{window.removeEventListener("pagehide",remember);remember();};},[]);
 useEffect(()=>{
  const id=focusAfter.current;if(!id)return;focusAfter.current=null;
  const card=document.getElementById("shift-visit-"+id);if(!card)return;
  card.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});card.focus({preventScroll:true});
 });
 function jump(v:Visit){remember();focusAfter.current=v.id;setQuery("");setTab(v.stage);write(tabKey,v.stage);}
 const act:Act=async(v,command,message)=>{setWorking(v.id);setResult(undefined);const done=await run(command,message);setWorking(undefined);setResult({id:v.id,ok:Boolean(done)});return Boolean(done);};
 return <div className="my-shift">
  <div className="vehicle-heading my-shift-heading"><div><span className="eyebrow">{t("MY SHIFT","ورديتي")}</span><h1>{t("Every vehicle, one screen.","كل العربيات في شاشة واحدة.")}</h1><p>{t("Find a vehicle, check its status and do the next step.","دوّر على العربية، شوف حالتها واعمل الخطوة اللي بعدها.")}</p></div>{create&&<button type="button" className="btn secondary" aria-expanded={intake} aria-controls="shift-intake" onClick={()=>setIntake(!intake)}>{intake?<X size={17}/>:<Plus size={17}/>}{intake?t("Close check-in","اقفل التسجيل"):t("Check in a guest","سجّل عميل")}</button>}</div>
  {intake&&<div id="shift-intake" className="my-shift-intake"><StaffVehicleIntake link={link} state={s} t={t} run={run} busy={busy}/></div>}
  {canManageQueue(role,permissions)&&<QrCheckinReview state={s} t={t} run={run} busy={busy} role={role}/>}
  {["owner","admin"].includes(role||"")&&<HandoverBanner state={s} t={t} run={run} busy={busy}/>}
  <TeamStrip state={s} t={t} run={run} busy={busy} canStatus={canStatus} selfEmployeeId={selfEmployeeId}/>
  {s.business.assignmentEnabled!==false&&selfEmployeeId&&<label className="my-cars-toggle"><input type="checkbox" checked={mine} onChange={e=>{setMine(e.target.checked);try{sessionStorage.setItem(mineKey,e.target.checked?"1":"0");}catch{}}}/>{t("Only my cars","عربياتي بس")}</label>}

  <label className="my-shift-search"><span className="sr-only">{t("Find a visit","دوّر على زيارة")}</span><Search size={18} aria-hidden/><input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Ticket number, phone or plate","رقم التذكرة أو الموبايل أو اللوحة")} aria-label={t("Find a visit","دوّر على زيارة")}/>{query&&<button type="button" className="icon-button" aria-label={t("Clear search","امسح البحث")} onClick={()=>setQuery("")}><X size={16}/></button>}</label>
  {attention.length>0&&<section className="attention-strip" aria-label={t("Needs attention","محتاج متابعة")}><h2><TriangleAlert size={17} aria-hidden/>{t("Needs attention","محتاج متابعة")} <span>{attention.length}</span></h2><ul>{attention.map(({visit:v,kind})=><li key={v.id+kind}><button type="button" className={`attention-chip ${kind}`} onClick={()=>jump(v)}><b dir="ltr">{v.number}</b><span>{attentionText(t,kind)}</span></button></li>)}</ul></section>}
  {query.trim()?<p className="my-shift-results" role="status">{t(`${shown.length} matching active visit${shown.length===1?"":"s"}`,`${shown.length} زيارة حالية مطابقة`)}</p>:
   <div className="shift-tabs" role="tablist" aria-label={t("Visit status","حالة الزيارة")}>{stages.map(stage=>{const count=visits.filter(v=>v.stage===stage).length;return <button key={stage} type="button" role="tab" id={"shift-tab-"+stage} aria-selected={tab===stage} aria-controls="shift-panel" className={`stage-${stage}`} onClick={()=>choose(stage)}><span>{labels[stage]}</span><b>{count}</b></button>;})}</div>}
  <section id="shift-panel" className="shift-list" role={query.trim()?undefined:"tabpanel"} aria-labelledby={query.trim()?undefined:"shift-tab-"+tab}>
   {shown.map(v=><ShiftCard key={v.id} visit={v} state={s} t={t} run={run} act={act} busy={busy} can={can} role={role} permissions={permissions} link={link} label={labels[v.stage]} showStage={Boolean(query.trim())} working={working===v.id} result={result?.id===v.id?result.ok:undefined}/>)}
   {!shown.length&&<div className="shift-empty"><CheckCircle2 size={28} aria-hidden/><h2>{query.trim()?t("No active visit matches","مفيش زيارة حالية مطابقة"):t("Nothing here right now","مفيش حاجة هنا دلوقتي")}</h2><p>{query.trim()?t("Check the number, or search by phone or plate.","راجع الرقم، أو دوّر بالموبايل أو اللوحة."):t("New visits appear automatically.","الزيارات الجديدة بتظهر لوحدها.")}</p></div>}
  </section>
  {create&&<FeatureGate t={t} feature="loyalty"><LoyaltyLinkReview t={t}/></FeatureGate>}
 </div>;
}
function attentionText(t:T,kind:Attention){
 return kind==="arrival_expired"?t("Arrival allowance expired","مهلة الوصول خلصت"):kind==="missing_details"?t("Customer details missing","بيانات العميل ناقصة"):kind==="long_service"?t("Service running long","الخدمة طوّلت"):t("Collection overdue","الاستلام متأخر");
}

function ShiftCard({visit:v,state:s,t,run,act,busy,can,role,permissions,link,label,showStage,working,result}:{visit:Visit;state:Workspace;t:T;run:Run;act:Act;busy:boolean;can:Abilities;role?:string;permissions?:string[];link:(id:string,kind?:string)=>string;label:string;showStage:boolean;working:boolean;result?:boolean}){
 const [handover,setHandover]=useState(false);
 const g=v.guest,ticket=v.ticket,flags=visitAttention(s,v);
 const action=nextAction(s,v,can),assignment=assignmentLabel(s,v);
 const priority=canManageQueue(role,permissions);
 const expired=flags.includes("arrival_expired");
 const position=g&&(v.stage==="waiting"||v.stage==="called")?queueInfo(s,g.id).position:0;
 const linkId=g?g.id:v.id,linkKind=g?"guest":"ticket";
 const nextFree=g&&!assignment?.assigned&&activeEmployees(s).length?suggestedEmployee(s,g.id)?.name:undefined;
 const start=(secondary?:boolean)=>g&&<StartService state={s} t={t} guest={g} can={can} busy={busy} working={working} secondary={secondary} act={(command,message)=>act(v,command,message)}/>;
 const cancel=()=>{if(confirm(t("Cancel this vehicle?","إلغاء العربية دي؟")))void act(v,ticket?{action:"ticket.status",id:ticket.id,status:"cancelled"}:{action:"guest.status",id:g!.id,status:"cancelled"},t("Visit cancelled","اتلغت الزيارة"));};
 const primary=(text:string,command:Command,message:string)=><button type="button" className="btn primary shift-primary" disabled={busy} onClick={()=>void act(v,command,message)}>{working?<><Loader2 className="spin" size={17} aria-hidden/>{t("Saving…","بنحفظ…")}</>:text}</button>;
 return <article id={"shift-visit-"+v.id} tabIndex={-1} className={`shift-card stage-${v.stage}${flags.length?" has-attention":""}`} aria-labelledby={"shift-number-"+v.id}>
  <header><h3 id={"shift-number-"+v.id} dir="ltr">{v.number}{g&&ticket&&<small> · {code(ticket.number)}</small>}</h3><span className={`status ${v.stage==="in_service"?"in_service":v.stage}`}>{label}</span></header>
  <p className="shift-vehicle"><CarFront size={18} aria-hidden/><b dir="auto">{v.plate||t("No plate","بدون لوحة")}</b>{v.carModel&&<span dir="auto">{v.carModel}</span>}</p>
  <p className="shift-meta">{v.phone&&<span><Phone size={15} aria-hidden/><bdi dir="ltr">{v.phone}</bdi></span>}<span><Clock3 size={15} aria-hidden/>{v.stage==="waiting"?t(`Position ${position} · ${minutes(v.since)} min`,`المركز ${position} · ${minutes(v.since)} د`):v.stage==="called"?t(`Called ${minutes(v.since)} min ago`,`اتنادى من ${minutes(v.since)} د`):v.stage==="in_service"?t(`In service ${minutes(v.since)} min`,`في الخدمة من ${minutes(v.since)} د`):t(`Ready ${minutes(v.since)} min`,`جاهزة من ${minutes(v.since)} د`)}</span></p>
  {g&&<p className="shift-hint">{g.keysHandedOver===true?(g.keysReceivedBy?t("Team confirmed: keys received","الفريق أكّد استلام المفتاح"):t("Guest confirmed: keys handed over","العميل أكّد: المفتاح متسلّم")):g.keysHandedOver===false?t("Keys with guest · return required","المفتاح مع العميل · لازم يرجع"):t("Guest has not confirmed keys status yet","العميل لسه مأكّدش حالة المفتاح")}</p>}
  {assignment&&<p className={`shift-assignment ${assignment.assigned?"is-assigned":"is-awaiting"}`}>{assignment.assigned?<><UserCheck size={16} aria-hidden/>{t("Assigned: ","الموظف: ")}<b>{assignment.name}</b></>:<><Hourglass size={16} aria-hidden/>{nextFree?t(`Assigned at start · next free: ${nextFree}`,`الموظف بيتحدد مع بداية الخدمة · عليه الدور: ${nextFree}`):t("No free employee on this shift","مفيش موظف فاضي في الوردية")}</>}</p>}
  {g&&["waiting","called"].includes(v.stage)&&g.keysHandedOver!==true&&["owner","admin","cashier","counter","operator"].includes(role||"")&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{if(confirm(t("Confirm you physically received this vehicle’s keys?","تأكّد إنك استلمت مفتاح العربية دي فعليًا؟")))void act(v,{action:"guest.keysReceived",id:g.id},t("Keys received by the team","الفريق استلم المفتاح"));}}>{t("Keys received","استلمنا المفتاح")}</button>}
  {flags.length>0&&<ul className="shift-flags">{flags.map(f=><li key={f} className={f}><TriangleAlert size={14} aria-hidden/>{attentionText(t,f)}</li>)}</ul>}
  {v.stage==="called"&&g?.deadlineAt&&!expired&&<p className="shift-hint">{t("Arrive before ","الوصول قبل ")}<bdi dir="ltr">{clock(t,g.deadlineAt)}</bdi></p>}
  {((v.stage==="called"&&g?.keysHandedOver!==true)||v.stage==="ready")&&<p className="shift-hint">{(g?.status==="called"?g.acknowledgedAt:ticket?.acknowledgedAt)?t("Customer saw the alert. Arrival is not confirmed.","العميل شاف التنبيه. الوصول لسه مش مؤكد."):t("Customer hasn’t acknowledged the alert yet.","العميل لسه ما أكدش إنه شاف التنبيه.")}</p>}
  <ServiceSummary services={g?.services??ticket?.services} t={t}/>
  {handover&&ticket?<div className="shift-handover" role="group" aria-label={t("Confirm handover","تأكيد التسليم")}>
   <p className="shift-handover-title">{t("Check before handing over","راجع قبل التسليم")}</p>
   <dl><div><dt>{t("Ticket","التذكرة")}</dt><dd dir="ltr">{v.number}{g?" · "+code(ticket.number):""}</dd></div><div><dt>{t("Plate","اللوحة")}</dt><dd dir="auto">{v.plate||"—"}</dd></div><div><dt>{t("Car","العربية")}</dt><dd dir="auto">{v.carModel||"—"}</dd></div>{v.phone&&<div><dt>{t("Phone ends","آخر الموبايل")}</dt><dd dir="ltr">…{v.phone.slice(-4)}</dd></div>}</dl>
   <p className="shift-hint">{t("Hand over only when the customer is here and matches this vehicle.","سلّم بس لما العميل يكون موجود ومطابق للعربية دي.")}</p>
   <RewardRedeem state={s} ticket={ticket} t={t} run={run} busy={busy}/>
   <div className="shift-actions"><button type="button" className="btn primary shift-primary" disabled={busy} onClick={async()=>{if(await act(v,{action:"ticket.status",id:ticket.id,status:"collected"},t("Vehicle handed over","العربية اتسلّمت")))setHandover(false);}}>{working?<><Loader2 className="spin" size={17} aria-hidden/>{t("Saving…","بنحفظ…")}</>:t("Confirm handover","أكّد التسليم")}</button><button type="button" className="btn secondary" onClick={()=>setHandover(false)}>{t("Not yet","لسه")}</button></div>
  </div>:<div className="shift-actions">
   {action==="call"&&primary(t("Call","نادي"),{action:"guest.status",id:g!.id,status:"called"},t("Customer called","اتنادى العميل"))}
   {action==="start"&&start()}
   {action==="ready"&&primary(t("Mark ready","جاهزة للاستلام"),{action:"ticket.status",id:ticket!.id,status:"ready"},t("Vehicle marked ready","العربية جاهزة"))}
   {action==="handover"&&<button type="button" className="btn primary shift-primary" disabled={busy} onClick={()=>setHandover(true)}>{t("Hand over","سلّم العربية")}</button>}
   {action==="await_turn"&&<p className="shift-waiting-note">{t("Waiting for earlier visits","مستني الزيارات اللي قبله")}</p>}
   {action==="await_return"&&<p className="shift-waiting-note">{t("Waiting for the guest to return and hand over their keys","مستني العميل يرجع ويسلّم المفتاح")}</p>}
   {action==="await_assignment"&&<p className="shift-waiting-note">{t("Waiting for a free employee on this shift","مستني موظف يفضى في الوردية")}</p>}
   {action==="await_details"&&<p className="shift-waiting-note">{t("Awaiting customer details","مستنيين بيانات العميل")}</p>}
   {expired&&can.manage&&g&&<><button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"guest.extend",id:g.id,minutes:5},t("Allowance extended","المهلة اتمدّت"))}>{t("Extend 5 min","مدّد 5 د")}</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"guest.status",id:g.id,status:"no_show"},t("Turn skipped","الدور اتخطى"))}>{t("Skip turn","تخطّى الدور")}</button></>}
  </div>}
  {result===true&&!working&&<p className="shift-saved" role="status"><CheckCircle2 size={15} aria-hidden/>{t("Saved","اتحفظ")}</p>}
  {result===false&&!working&&<p className="shift-failed" role="alert">{t("Not saved. Check the details and try again.","ماتحفظش. راجع البيانات وحاول تاني.")}</p>}
  <details className="shift-details"><summary>{t("Details","التفاصيل")}<ChevronDown size={16} aria-hidden/></summary><div>
   {showStage&&<p>{t("Stage: ","المرحلة: ")}{label}</p>}
   {v.name&&v.name!=="Customer"&&<p>{t("Name: ","الاسم: ")}{v.name}</p>}
   {(g?.note||ticket?.note)&&<p>{t("Staff notes: ","ملاحظات الفريق: ")}{g?.note||ticket?.note}</p>}
   {(g?.reference||(!g&&ticket?.reference))&&<p>{t("Reference: ","المرجع: ")}{g?.reference||ticket?.reference}</p>}
   {ticket?.loyaltyAward?.note?<p className="vehicle-note">{ticket.loyaltyAward.note}</p>:<LoyaltyInstruction state={s} memberId={g?.memberId??ticket?.memberId} t={t}/>}
   {can.manage&&g&&v.stage==="waiting"&&canStartVisit(s,g.id)&&start(true)}
   {can.manage&&g&&v.stage==="called"&&g.keysHandedOver!==true&&!expired&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"guest.extend",id:g.id,minutes:5},t("Allowance extended","المهلة اتمدّت"))}>{t("Extend 5 min","مدّد 5 د")}</button>}
   {priority&&g&&v.stage==="waiting"&&serviceQueue(s).filter(x=>x.status==="waiting").length>1&&<QueuePriority guest={g} state={s} t={t} run={run} busy={busy}/>}
   {can.assign&&ticket&&v.stage==="in_service"&&<FeatureGate t={t} feature="assignment"><AssignmentControl state={s} t={t} run={run} busy={busy} kind="ticket" id={ticket.id}/></FeatureGate>}
   {action==="await_details"&&ticket&&<BrandedQR value={link(ticket.id)} caption="CHECK IN" label={t("Customer scans to add details","العميل يمسح الكود ويكمّل بياناته")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("Use the customer link","استخدم رابط العميل")}/>}
   {(g?.assignments??ticket?.assignments)?.length?<div className="shift-history"><b>{t("Assignment history","سجل التعيين")}</b>{(g?.assignments??ticket?.assignments)!.map((a,i)=><p key={i}>{s.employees?.find(e=>e.id===a.employeeId)?.name||a.employeeId} · {new Date(a.at).toLocaleString(t("en-GB","ar-EG-u-nu-latn"),{timeZone:"Africa/Cairo"})}{a.reason?" · "+a.reason:""}</p>)}</div>:null}
   <div className="shift-actions secondary">
    {can.manage&&v.stage==="ready"&&ticket&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"ticket.status",id:ticket.id,status:"preparing"},t("Returned to service","رجعت للخدمة"))}>{t("Return to service","رجّع للخدمة")}</button>}
    <a className="btn secondary" href={link(linkId,linkKind)} target="_blank" rel="noreferrer">{t("Customer ticket","تذكرة العميل")}</a>
    {can.manage&&<button type="button" className="btn secondary shift-cancel" disabled={busy} onClick={cancel}>{t("Cancel visit","إلغاء الزيارة")}</button>}
   </div>
  </div></details>
 </article>;
}
