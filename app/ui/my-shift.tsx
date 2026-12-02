"use client";
import { vehicleName } from "../../lib/vehicle-catalog";
import MoreInfo from "./more-info";
import { DropdownMenu } from "radix-ui";
import { withBranch } from "./branch-navigation";
import type { VisitCoverage } from "../../lib/wash-passes";
import { StaffPolicy } from "./place-policy";
import { planAllows } from "../../lib/entitlements";
import { passSaleServices } from "../../lib/service-packages";
import {useContext,useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from "react";
import {CarFront,CheckCircle2,Columns3,ChevronDown,Clock3,Copy,Hourglass,Loader2,MoreHorizontal,Phone,Plus,QrCode,Search,TriangleAlert,UserCheck,WalletCards,Warehouse,X} from "lucide-react";
import type {Command,Workspace} from "../../lib/model";
import {code} from "../../lib/model";
import {activeEmployees,queueInfo,serviceQueue,suggestedEmployee} from "../../lib/vehicle";
import {abilities,assignmentLabel,nextAction,searchVisits,shiftVisits,stages,visitAttention,type Abilities,type Attention,type Stage,type Visit} from "../../lib/shift-board";
import {AssignmentControl,LoyaltyInstruction,QueuePriority,StaffVehicleIntake,canManageQueue} from "./vehicle-workspace";
import {FeatureGate,PlanContext} from "./plan-access";
import {HandoverBanner,StartService,TeamStrip} from "./shift-team";
import {ServiceSummary} from "./service-packages";
import {RewardRedeem} from "./loyalty-visit";
import BrandedQR from "./branded-qr";
import { ShiftYard } from "./shift-yard";
import "./my-shift.css";

type T=(en:string,ar:string)=>string;
type Run=(command:Command,message?:string)=>Promise<Workspace|null>;
type Props={state:Workspace;filter?:string;coverage:Record<string,VisitCoverage>;t:T;run:Run;busy:boolean;role?:string;permissions?:string[];selfEmployeeId?:string;link:(id:string,kind?:string)=>string};
type Act=(visit:Visit,command:Command,message:string)=>Promise<boolean>;
const tabKey="ranna-shift-tab",scrollKey="ranna-shift-scroll",mineKey="ranna-shift-mine",viewKey="ranna-shift-view";
type Layout="board"|"yard";
const readView=():Layout=>{try{return localStorage.getItem(viewKey)==="yard"?"yard":"board";}catch{return "board";}};
const writeView=(value:Layout)=>{try{localStorage.setItem(viewKey,value);}catch{}};
// Per-viewer conveniences only: storage can be unavailable, the board still works.
const read=(key:string)=>{try{return sessionStorage.getItem(key);}catch{return null;}};
const write=(key:string,value:string)=>{try{sessionStorage.setItem(key,value);}catch{}};
const minutes=(since:number)=>Math.max(0,Math.floor((Date.now()-since)/60000));
const clock=(t:T,at:number)=>new Date(at).toLocaleTimeString(t("en-GB","ar-EG-u-nu-latn"),{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"});

// Tablets and wider show every stage side by side; phones keep one stage at a time behind tabs.
const wideQuery="(min-width: 768px)";
function useWide(){
 return useSyncExternalStore(change=>{const media=matchMedia(wideQuery);media.addEventListener("change",change);return()=>media.removeEventListener("change",change);},()=>matchMedia(wideQuery).matches,()=>false);
}
type Column={id:"waiting"|"in_service"|"ready";stages:Stage[]};
// Called visits are the front of the waiting line, so they lead the Waiting column.
const columns:Column[]=[{id:"waiting",stages:["called","waiting"]},{id:"in_service",stages:["in_service"]},{id:"ready",stages:["ready"]}];

export default function MyShift({state:s,t,run,busy,role,permissions,selfEmployeeId,link,filter,coverage}:Props){
 const [selectedVisit,setSelectedVisit] = useState(()=>filter?.startsWith("visit:") ? filter.slice(6) : undefined);
 const [attentionFilter,setAttentionFilter]=useState<Attention | undefined>(filter === "arrival_expired" || filter === "missing_details" ? filter : undefined);
 const [tab,setTab]=useState<Stage>(()=>{if(filter==="ready" || role==="handover")return "ready";if(filter==="waiting")return "waiting";if(filter==="in_service")return "in_service";const saved=read(tabKey) as Stage|null;return saved&&stages.includes(saved)?saved:"waiting";});
 const [query,setQuery]=useState("");const [intake,setIntake]=useState(filter === "check-in");
 const [mine,setMine]=useState(()=>read(mineKey)==="1");const onlyMine=Boolean(s.business.assignmentEnabled!==false&&selfEmployeeId&&mine&&!filter);
 const [issued,setIssued]=useState<string>();
 // Board or yard: a per-device preference. Links to a stage or visit always open the board.
 const [layout,setLayout]=useState<Layout>(()=>filter?"board":readView());
 const yard=layout==="yard";
 function show(next:Layout){setLayout(next);writeView(next);}
 const [working,setWorking]=useState<string>();const [result,setResult]=useState<{id:string;ok:boolean}>();
 const scrolls=useRef<Partial<Record<Stage,number>>>((()=>{try{return JSON.parse(read(scrollKey)||"{}");}catch{return {};}})());
 const focusAfter=useRef<string|null>(null);const restored=useRef(false);
 const can=abilities(role,permissions);const create=["owner","admin","cashier","operator"].includes(role||"");
 const plan = useContext(PlanContext);
 const canSell = s.business.servicesEnabled && planAllows(plan, "services") && passSaleServices(s.business.services).length > 0;
 const visits=shiftVisits(s).filter(v=>!onlyMine||v.employeeId===selfEmployeeId),now=Date.now();
 const canStatus=["owner","admin","counter","operator"].includes(role||"")||Boolean(permissions?.includes("employee_assign"));
 const attention=visits.flatMap(v=>visitAttention(s,v,now).map(kind=>({visit:v,kind})));
 const matches=query.trim()?searchVisits(visits,query):null;
 const shown=matches??(attentionFilter?visits.filter(v=>visitAttention(s,v,now).includes(attentionFilter)):selectedVisit ? visits.filter(v=>v.id===selectedVisit) : visits.filter(v=>v.stage===tab));
 const wide=useWide();
 const columnsView=wide&&!query.trim()&&!attentionFilter&&!selectedVisit;
 const labels:Record<Stage,string>={waiting:t("Waiting","مستني"),called:t("Called","اتنادى"),in_service:t("In service","في الخدمة"),ready:t("Ready","جاهزة")};
 const tabRef=useRef(tab);tabRef.current=tab;
 const remember=()=>{scrolls.current[tabRef.current]=window.scrollY;write(scrollKey,JSON.stringify(scrolls.current));};
 function choose(next:Stage){setAttentionFilter(undefined);if(next===tab)return;remember();setTab(next);write(tabKey,next);}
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
 function jump(v:Visit){setLayout("board");setSelectedVisit(undefined);setAttentionFilter(undefined);remember();focusAfter.current=v.id;setQuery("");setTab(v.stage);write(tabKey,v.stage);}
 const card=(v:Visit)=><ShiftCard key={v.id} visit={v} state={s} coverage={v.ticket ? coverage[v.ticket.id] : undefined} t={t} run={run} act={act} busy={busy} can={can} role={role} permissions={permissions} link={link} label={labels[v.stage]} working={working===v.id} result={result?.id===v.id?result.ok:undefined}/>;
 const act:Act=async(v,command,message)=>{setWorking(v.id);setResult(undefined);const done=await run(command,message);setWorking(undefined);setResult({id:v.id,ok:Boolean(done)});return Boolean(done);};
 return <div className="my-shift">
  <div className="vehicle-heading my-shift-heading">
   <h1>{t("My shift","ورديتي")}</h1>
   {create&&<div className="shift-check-in-actions">
    {/* Reception registers the guest by default; the entrance QR stays as an option for self check-in. */}
    <button type="button" className="btn primary" aria-expanded={intake} aria-controls="shift-intake" onClick={()=>setIntake(!intake)}>
     {intake?<X size={17} aria-hidden/>:<Plus size={17} aria-hidden/>}{intake?t("Close check-in","اقفل التسجيل"):t("Check in a guest","سجّل عميل")}
    </button>
    <DropdownMenu.Root dir={t("en","ar")==="en"?"ltr":"rtl"}>
     <DropdownMenu.Trigger className="btn secondary icon-button" aria-label={t("More check-in options","طرق تسجيل تانية")}><MoreHorizontal size={18} aria-hidden/></DropdownMenu.Trigger>
     <DropdownMenu.Content className="shift-check-in-menu" align="end" sideOffset={6} collisionPadding={12}>
      <DropdownMenu.Item asChild><a href={withBranch("/?view=reception")}><QrCode size={17} aria-hidden/>{t("Entrance QR (guest self check-in)","كود المدخل (العميل يسجّل بنفسه)")}</a></DropdownMenu.Item>
      {canSell&&<DropdownMenu.Item asChild><a href={withBranch("/?view=reception&id=sell-pass")}><WalletCards size={17} aria-hidden/>{t("Sell a wash pass","بيع اشتراك غسيل")}</a></DropdownMenu.Item>}
      {s.business.servicesEnabled&&<DropdownMenu.Item asChild><a href={withBranch("/?view=reception&id=passes")}><Search size={17} aria-hidden/>{t("Find a pass","دوّر على اشتراك")}</a></DropdownMenu.Item>}
     </DropdownMenu.Content>
    </DropdownMenu.Root>
   </div>}
  </div>
  {intake&&<div id="shift-intake" className="my-shift-intake"><StaffVehicleIntake onQueued={id=>{setIssued(id);setQuery("");setSelectedVisit(undefined);setAttentionFilter(undefined);setMine(false);setTab("waiting");write(tabKey,"waiting");setIntake(false);}} link={link} state={s} t={t} run={run} busy={busy}/></div>}
  {issued&&(()=>{const visit=visits.find(v=>v.guest?.id===issued);return visit?<TrackingCard visit={visit} url={link(issued,"guest")} t={t} done={()=>{setIssued(undefined);focusAfter.current=issued;setTab(visit.stage);write(tabKey,visit.stage);}}/>:null;})()}
  {["owner","admin"].includes(role||"")&&<HandoverBanner state={s} t={t} run={run} busy={busy}/>}
  {s.business.assignmentEnabled!==false&&selfEmployeeId&&!filter&&<label className="my-cars-toggle"><input type="checkbox" checked={mine} onChange={e=>{setMine(e.target.checked);try{sessionStorage.setItem(mineKey,e.target.checked?"1":"0");}catch{}}}/>{t("Only my cars","عربياتي بس")}</label>}

  <div className="my-shift-find">
   <div className="shift-view-switch" role="group" aria-label={t("Show as","اعرض")}>
    <button type="button" aria-pressed={!yard} onClick={()=>show("board")}><Columns3 size={17} aria-hidden/>{t("Board","اللوحة")}</button>
    <button type="button" aria-pressed={yard} onClick={()=>show("yard")}><Warehouse size={17} aria-hidden/>{t("Yard","الساحة")}</button>
   </div>
   <label className="my-shift-search"><span className="sr-only">{t("Find a visit","دوّر على زيارة")}</span><Search size={18} aria-hidden/><input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Ticket number, phone or plate","رقم التذكرة أو الموبايل أو اللوحة")} aria-label={t("Find a visit","دوّر على زيارة")}/>{query&&<button type="button" className="icon-button" aria-label={t("Clear search","امسح البحث")} onClick={()=>setQuery("")}><X size={16}/></button>}</label>
  </div>
  {attention.length>0&&<details className="attention-strip" role="region" aria-label={t("Needs attention","محتاج متابعة")}><summary><TriangleAlert size={17} aria-hidden/>{t("Needs attention","محتاج متابعة")} <span>{attention.length}</span></summary><ul>{attention.map(({visit:v,kind})=><li key={v.id+kind}><button type="button" className={`attention-chip ${kind}`} onClick={()=>jump(v)}><b dir="ltr">{v.number}</b><span>{attentionText(t,kind)}</span></button></li>)}</ul></details>}
  {yard?<>
   {query.trim()&&<p className="my-shift-results" role="status">{t(`${shown.length} matching active visit${shown.length===1?"":"s"}`,`${shown.length} زيارة حالية مطابقة`)}</p>}
   <ShiftYard visits={visits} matches={matches&&new Set(matches.map(v=>v.id))} state={s} can={can} busy={busy} t={t} labels={labels} act={act} openTicket={jump}/>
  </>:<>
  {selectedVisit&&!query.trim()?<div className="shift-filter"><b>{t("Selected visit","الزيارة المختارة")}</b><button type="button" className="btn secondary" onClick={()=>setSelectedVisit(undefined)}>{t("Show all stages","اعرض كل المراحل")}</button></div>
   :attentionFilter&&!query.trim()?<div className="shift-filter"><b>{attentionText(t,attentionFilter)}</b><button type="button" className="btn secondary" onClick={()=>setAttentionFilter(undefined)}>{t("Show all stages","اعرض كل المراحل")}</button></div>:query.trim()?<p className="my-shift-results" role="status">{t(`${shown.length} matching active visit${shown.length===1?"":"s"}`,`${shown.length} زيارة حالية مطابقة`)}</p>:columnsView?null:
   <div className="shift-tabs" role="tablist" aria-label={t("Visit status","حالة الزيارة")} onKeyDown={event=>{
     const rtl = document.documentElement.dir === "rtl";
     const direction = event.key === (rtl ? "ArrowLeft" : "ArrowRight") ? 1 : event.key === (rtl ? "ArrowRight" : "ArrowLeft") ? -1 : 0;
     const next = event.key === "Home" ? stages[0] : event.key === "End" ? stages.at(-1) : direction ? stages[(stages.indexOf(tab)+direction+stages.length)%stages.length] : undefined;
     if (!next) return;
     event.preventDefault();
     choose(next);
     document.getElementById("shift-tab-"+next)?.focus();
   }}>{stages.map(stage=>{const count=visits.filter(v=>v.stage===stage).length;return <button key={stage} type="button" role="tab" id={"shift-tab-"+stage} aria-selected={tab===stage} tabIndex={tab===stage?0:-1} aria-controls="shift-panel" className={`stage-${stage}`} onClick={()=>choose(stage)}><span>{labels[stage]}</span><b>{count}</b></button>;})}</div>}
  {columnsView?<div className="shift-columns">{columns.map(column=>{
   const items=column.stages.flatMap(stage=>visits.filter(v=>v.stage===stage));
   return <section key={column.id} className={`shift-column stage-${column.id}`} aria-labelledby={"shift-column-"+column.id}>
    <h2 id={"shift-column-"+column.id}><span>{labels[column.id]}</span><b>{items.length}</b></h2>
    <div className="shift-column-list">{items.map(card)}{!items.length&&<p className="shift-column-empty">{t("No vehicles in this stage","مفيش عربيات في المرحلة دي")}</p>}</div>
   </section>;})}</div>:
  <section id="shift-panel" className="shift-list" role={query.trim()||attentionFilter||selectedVisit?undefined:"tabpanel"} aria-labelledby={query.trim()||attentionFilter||selectedVisit?undefined:"shift-tab-"+tab}>
   {shown.map(card)}
   {!shown.length&&<div className="shift-empty"><h2>{query.trim()?t("No active visit matches","مفيش زيارة حالية مطابقة"):selectedVisit?t("Visit left the queue","الزيارة خرجت من الطابور"):attentionFilter?t("Nothing to follow up","مفيش حاجة للمتابعة"):t("No vehicles in this stage","مفيش عربيات في المرحلة دي")}</h2>{query.trim() && <p>{t("Try phone or plate","جرّب الموبايل أو اللوحة")}</p>}{!query.trim()&&!attentionFilter&&!selectedVisit&&stages.filter(stage=>stage!==tab&&visits.some(v=>v.stage===stage)).map(stage=><button type="button" className="btn secondary" key={stage} onClick={()=>choose(stage)}>{labels[stage]} · {visits.filter(v=>v.stage===stage).length}</button>)}</div>}
  </section>}
  </>}
  {role!=="handover" && s.business.assignmentEnabled!==false && activeEmployees(s).length>0 && <details className="panel shift-team-tools" open={selfEmployeeId ? true : undefined}>
    <summary>{t("Team availability","حالة الفريق")}</summary>
    <TeamStrip state={s} t={t} run={run} busy={busy} canStatus={canStatus} selfEmployeeId={selfEmployeeId}/>
  </details>}
 </div>;
}
/** Shown after a manual check-in so the guest can scan and follow their car like a QR check-in. */
export function TrackingCard({visit:v,url,t,done}:{visit:Visit;url:string;t:T;done:()=>void}){
 const heading=useRef<HTMLHeadingElement>(null);const [copied,setCopied]=useState(false);
 useEffect(()=>{heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});},[v.id]);
 return <section className="panel shift-tracking" aria-labelledby="shift-tracking-title">
  <h2 id="shift-tracking-title" ref={heading} tabIndex={-1}>{t("Checked in · ticket ","اتسجّل · تذكرة ")}<bdi dir="ltr">{v.number}</bdi></h2>
  <p>{t("Guest scans to follow live","العميل يمسح ويتابع لايف")}<MoreInfo t={t} detail={t("Ask the guest to scan this with their phone camera. They first see the belongings reminder and center policy, then follow their car live and get alerts. The link is private to this visit.","خلّي العميل يمسح الكود بكاميرا موبايله. هيشوف الأول تذكير المتعلقات وسياسة المركز، وبعدها يتابع عربيته لايف وتوصله التنبيهات. الرابط خاص بالزيارة دي بس.")}/></p>
  <TrackingQR url={url} t={t}/>
  <div className="shift-tracking-actions">
   <button type="button" className="btn secondary" onClick={async()=>{try{await navigator.clipboard.writeText(url);setCopied(true);}catch{setCopied(false);}}}><Copy size={16} aria-hidden/>{copied?t("Link copied","الرابط اتنسخ"):t("Copy link","انسخ الرابط")}</button>
   <button type="button" className="btn primary" onClick={done}>{t("Done","تمام")}</button>
  </div>
 </section>;
}
function TrackingQR({url,t}:{url:string;t:T}){
 return <BrandedQR value={url} caption="TRACK" label={t("Scan to follow your car","امسح الكود وتابع عربيتك")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("QR unavailable. Copy the link instead.","الكود مش متاح. انسخ الرابط بدله.")}/>;
}

export function attentionText(t:T,kind:Attention){
 return kind==="arrival_expired"?t("Arrival allowance expired","مهلة الوصول خلصت"):kind==="missing_details"?t("Customer details missing","بيانات العميل ناقصة"):kind==="long_service"?t("Service running long","الخدمة طوّلت"):t("Collection overdue","الاستلام متأخر");
}

function ShiftCard({visit:v,state:s,t,run,act,busy,can,role,permissions,link,label,working,result,coverage}:{visit:Visit;state:Workspace;t:T;run:Run;act:Act;busy:boolean;can:Abilities;role?:string;permissions?:string[];link:(id:string,kind?:string)=>string;label:string;working:boolean;result?:boolean;coverage?:VisitCoverage}){
 const g=v.guest,ticket=v.ticket,flags=visitAttention(s,v);
 const action=nextAction(s,v,can),assignment=assignmentLabel(s,v);
 const priority=canManageQueue(role,permissions);
 const expired=flags.includes("arrival_expired");
 const pendingPolicy = Boolean((g ?? ticket)?.policyRequired && !(g ?? ticket)?.policyReceipt);
 const position=g&&(v.stage==="waiting"||v.stage==="called")?queueInfo(s,g.id).position:0;
 const linkId=g?g.id:v.id,linkKind=g?"guest":"ticket";
 const nextFree=g&&!assignment?.assigned&&activeEmployees(s).length?suggestedEmployee(s,g.id)?.name:undefined;
 const cancel=()=>{if(confirm(t("Cancel this vehicle?","إلغاء العربية دي؟")))void act(v,ticket?{action:"ticket.status",id:ticket.id,status:"cancelled"}:{action:"guest.status",id:g!.id,status:"cancelled"},t("Visit cancelled","اتلغت الزيارة"));};
 const primary=(text:string,command:Command,message:string)=><button type="button" className="btn primary shift-primary" disabled={busy||(command.action==="ticket.status"&&command.status==="ready"&&ticket?.policyRequired&&!ticket.policyReceipt)} onClick={()=>void act(v,command,message)}>{working?<><Loader2 className="spin" size={17} aria-hidden/>{t("Saving…","بنحفظ…")}</>:text}</button>;
 const policyBlocks=pendingPolicy&&["start","ready"].includes(action);
 return <article id={"shift-visit-"+v.id} tabIndex={-1} className={`shift-card stage-${v.stage}${flags.length?" has-attention":""}`} aria-labelledby={"shift-number-"+v.id}>
  {/* Status band: colour plus one word, readable at a distance. The stage name is the label, never colour alone. */}
  <header className="shift-band"><span className="shift-status">{flags.length?<TriangleAlert size={18} aria-hidden/>:null}{label}</span><span className="shift-time"><Clock3 size={16} aria-hidden/>{v.stage==="waiting"?t(`#${position} · ${minutes(v.since)} min`,`#${position} · ${minutes(v.since)} د`):t(`${minutes(v.since)} min`,`${minutes(v.since)} د`)}</span></header>
  <h3 className="shift-id" id={"shift-number-"+v.id} dir="ltr">{v.number}{g&&ticket&&<small> · {code(ticket.number)}</small>}</h3>
  <p className="shift-vehicle"><CarFront size={20} aria-hidden/>{v.carModel&&<b dir="auto">{vehicleName(v.carModel,t("en","ar")==="ar")}</b>}<span className="shift-plate" dir="auto">{v.plate||t("No plate","بدون لوحة")}</span></p>
  <ServiceSummary services={g?.services??ticket?.services} t={t} collect={v.stage==="ready"} showUnquoted
    coveredPrice={coverage?.state === "released" ? undefined : coverage?.coveredPrice}
    coveragePending={Boolean(ticket?.washPassId && !coverage)}/>
  {coverage?.state==="released"&&<p className="shift-hint">{t("Pass reservation released","اتلغى حجز غسلة الاشتراك")}</p>}
  {g&&(g.keysHandedOver!==true||g.keysReceivedBy)&&<p className="shift-hint">{g.keysHandedOver===true?t("Keys with team","المفتاح مع الفريق"):g.keysHandedOver===false?t("Keys with guest · must return","المفتاح مع العميل · لازم يرجع"):t("Keys: guest hasn’t confirmed","المفتاح: العميل لسه ماأكّدش")}</p>}
  {assignment&&<p className={`shift-assignment ${assignment.assigned?"is-assigned":"is-awaiting"}`}>{assignment.assigned?<><UserCheck size={16} aria-hidden/>{t("Assigned: ","الموظف: ")}<b>{assignment.name}</b></>:<><Hourglass size={16} aria-hidden/>{nextFree?<>{t(`Next free: ${nextFree}`,`عليه الدور: ${nextFree}`)}<MoreInfo t={t} detail={t("The worker is assigned when service starts.","الموظف بيتحدد مع بداية الخدمة.")}/></>:t("No free worker on shift","مفيش موظف فاضي في الوردية")}</>}</p>}
  {g&&["waiting","called"].includes(v.stage)&&g.keysHandedOver!==true&&["owner","admin","cashier","counter","operator"].includes(role||"")&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{if(confirm(t("Confirm you physically received this vehicle’s keys?","تأكّد إنك استلمت مفتاح العربية دي فعليًا؟")))void act(v,{action:"guest.keysReceived",id:g.id},t("Keys received","الفريق استلم المفتاح"));}}>{t("Keys received","استلمنا المفتاح")}</button>}
  {flags.length>0&&<ul className="shift-flags">{flags.map(f=><li key={f} className={f}><TriangleAlert size={14} aria-hidden/>{attentionText(t,f)}</li>)}</ul>}
  {v.stage==="called"&&g?.deadlineAt&&!expired&&<p className="shift-hint">{t("Arrive before ","الوصول قبل ")}<bdi dir="ltr">{clock(t,g.deadlineAt)}</bdi></p>}
  {((v.stage==="called"&&g?.keysHandedOver!==true)||v.stage==="ready")&&<p className="shift-hint">{(g?.acknowledgedAt??ticket?.acknowledgedAt)?t("Guest saw alert · arrival not confirmed","العميل شاف التنبيه · الوصول مش مؤكد"):t("Guest hasn’t acknowledged alert","العميل لسه ماأكّدش التنبيه")}</p>}
  {v.stage==="ready"&&ticket&&!ticket.washPassId&&role!=="handover"&&<RewardRedeem state={s} ticket={ticket} t={t} run={run} busy={busy}/>}
  {policyBlocks&&(g||ticket)&&<StaffPolicy entry={(g||ticket)!} kind={linkKind} policy={s.business.placePolicy} link={link(linkId,linkKind)} run={run} busy={busy} t={t}/>}
  <div className="shift-actions">
   {pendingPolicy && ["start","ready"].includes(action) && <p className="shift-waiting-note">{t("Guest must acknowledge policy first","العميل لازم يأكّد قراءة السياسة الأول")}</p>}
   {action==="call"&&primary(t("Call","نادي"),{action:"guest.status",id:g!.id,status:"called"},t("Customer called","اتنادى العميل"))}
   {action==="start"&&g&&<StartService state={s} t={t} guest={g} can={can} busy={busy} working={working} act={(command,message)=>act(v,command,message)}/>}
   {action==="ready"&&primary(t("Mark ready","جاهزة"),{action:"ticket.status",id:ticket!.id,status:"ready"},t("Marked ready","العربية جاهزة"))}
   {v.stage==="ready"&&action!=="handover"&&<p className="shift-waiting-note">{t("Ask a colleague to hand over","اطلب من زميل يسلّمها")}<MoreInfo t={t} detail={t("Tell the guest their car is ready. Ask your service team or a staff member with handover access to release it.","بلّغ العميل إن العربية جاهزة. اطلب من فريق الخدمة أو من موظف عنده صلاحية التسليم يسلّمها.")}/></p>}
   {action==="handover"&&ticket&&primary(t("Hand over","سلّم"),{action:"ticket.status",id:ticket.id,status:"collected"},t("Handed over","العربية اتسلّمت"))}
   {action==="await_turn"&&<p className="shift-waiting-note">{t("Earlier cars first","العربيات اللي قبله الأول")}</p>}
   {action==="await_return"&&<p className="shift-waiting-note">{t("Waiting for guest’s keys","مستني العميل يسلّم المفتاح")}</p>}
   {action==="await_assignment"&&<p className="shift-waiting-note">{t("Waiting for a free worker","مستني موظف يفضى")}</p>}
   {action==="await_details"&&<p className="shift-waiting-note">{t("Awaiting customer details","مستنيين بيانات العميل")}</p>}
   {expired&&can.manage&&g&&<><button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"guest.extend",id:g.id,minutes:5},t("Extended 5 min","المهلة اتمدّت 5 د"))}>{t("Extend 5 min","مدّد 5 د")}</button><button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"guest.status",id:g.id,status:"no_show"},t("Turn skipped","الدور اتخطى"))}>{t("Skip turn","تخطّى الدور")}</button></>}
  </div>
  {result===true&&!working&&<p className="shift-saved" role="status"><CheckCircle2 size={15} aria-hidden/>{t("Saved","اتحفظ")}</p>}
  {result===false&&!working&&<p className="shift-failed" role="alert">{t("Not saved · check and retry","ماتحفظش · راجع وجرّب تاني")}</p>}
  <details className="shift-details"><summary><span><MoreHorizontal size={18} aria-hidden/>{t("More","المزيد")}</span><ChevronDown size={16} aria-hidden/></summary><div>
   {v.phone&&<p className="shift-phone"><Phone size={15} aria-hidden/><bdi dir="ltr">{v.phone}</bdi></p>}
   {!policyBlocks&&(g||ticket)&&<StaffPolicy entry={(g||ticket)!} kind={linkKind} policy={s.business.placePolicy} link={link(linkId,linkKind)} run={run} busy={busy} t={t}/>}
   {v.name&&v.name!=="Customer"&&<p>{t("Name: ","الاسم: ")}{v.name}</p>}
   {(g?.note||ticket?.note)&&<p>{t("Staff notes: ","ملاحظات الفريق: ")}{g?.note||ticket?.note}</p>}
   {(g?.reference||(!g&&ticket?.reference))&&<p>{t("Reference: ","المرجع: ")}{g?.reference||ticket?.reference}</p>}
   {ticket?.loyaltyAward?.note?<p className="vehicle-note">{ticket.loyaltyAward.note}</p>:<LoyaltyInstruction state={s} memberId={g?.memberId??ticket?.memberId} t={t}/>}
   {can.manage&&g&&v.stage==="called"&&g.keysHandedOver!==true&&!expired&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"guest.extend",id:g.id,minutes:5},t("Extended 5 min","المهلة اتمدّت 5 د"))}>{t("Extend 5 min","مدّد 5 د")}</button>}
   {priority&&g&&v.stage==="waiting"&&serviceQueue(s).filter(x=>x.status==="waiting").length>1&&<QueuePriority guest={g} state={s} t={t} run={run} busy={busy}/>}
   {can.assign&&ticket&&v.stage==="in_service"&&<FeatureGate t={t} feature="assignment"><AssignmentControl state={s} t={t} run={run} busy={busy} kind="ticket" id={ticket.id}/></FeatureGate>}
   {g&&<details className="shift-track-qr"><summary><QrCode size={16} aria-hidden/>{t("Tracking QR","كود المتابعة")}</summary><TrackingQR url={link(g.id,"guest")} t={t}/></details>}
   {flags.includes("missing_details")&&ticket&&<BrandedQR value={link(ticket.id)} caption="CHECK IN" label={t("Customer scans to add details","العميل يمسح الكود ويكمّل بياناته")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("Use the customer link","استخدم رابط العميل")}/>}
   {(g?.assignments??ticket?.assignments)?.length?<div className="shift-history"><b>{t("Assignment history","سجل التعيين")}</b>{(g?.assignments??ticket?.assignments)!.map((a,i)=><p key={i}>{s.employees?.find(e=>e.id===a.employeeId)?.name||a.employeeId} · {new Date(a.at).toLocaleString(t("en-GB","ar-EG-u-nu-latn"),{timeZone:"Africa/Cairo"})}{a.reason?" · "+a.reason:""}</p>)}</div>:null}
   {<div className="shift-actions secondary">
    {can.manage&&v.stage==="ready"&&ticket&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>void act(v,{action:"ticket.status",id:ticket.id,status:"preparing"},t("Returned to service","رجعت للخدمة"))}>{t("Return to service","رجّع للخدمة")}</button>}
    {<a className="btn secondary" href={link(linkId,linkKind)} target="_blank" rel="noreferrer">{t("Customer ticket","تذكرة العميل")}</a>}
    {can.manage&&<button type="button" className="btn secondary shift-cancel" disabled={busy} onClick={cancel}>{t("Cancel visit","إلغاء الزيارة")}</button>}
   </div>}
  </div></details>
 </article>;
}
