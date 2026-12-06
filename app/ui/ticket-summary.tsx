"use client";
import { vehicleName } from "../../lib/vehicle-catalog";
import {Car,Check,Clock3,Bell,ShieldCheck,X,ReceiptText,MapPin,Users} from "lucide-react";
import type {Workspace,Ticket,Guest} from "../../lib/model";
import {code,waitCode} from "../../lib/model";
import {useEffect,useState} from "react";
import Elapsed from "./elapsed";
import {servicePrice} from "../../lib/service-packages";
import GuestCenterLogo from "./guest-center-logo";
type Queue={position:number;ahead:number;reason:"queue"|"confirmation"|"busy"|"unavailable"};
type T=(en:string,ar:string)=>string;

/** The center the guest is visiting, on its own card above the ticket: logo (when set), name and branch. */
export function GuestCenterCard({business,logoUrl,online,t}:{business:Workspace["business"];logoUrl?:string;online?:boolean;t:T}) {
 const name=t(business.name,business.nameAr||business.name);
 return <header className={`guest-center${logoUrl?" has-logo":""}`}>
  {logoUrl&&<GuestCenterLogo key={logoUrl} src={logoUrl}/>}
  <div className="guest-center-text"><b dir="auto">{name}</b>{business.branch&&<span dir="auto"><MapPin size={13} aria-hidden="true"/>{business.branch}</span>}</div>
  {online!==undefined&&<small className={`guest-center-status${online?" live":""}`} role="status"><i aria-hidden="true"/>{online?t("Live updates","متابعة مباشرة"):t("Reconnecting","بنرجّع الاتصال")}</small>}
 </header>;
}

export default function TicketSummary({business,entry,kind,ahead,t,estimate,queue,queueEstimate,stationMode,serviceSince,due}:{business:Workspace["business"];entry:Ticket|Guest;kind:"ticket"|"guest";ahead:number;due?:number;estimate?:{min:number;max:number}|null;queue?:Queue;queueEstimate?:{min:number|null;max:number|null;averageMinutes:number};stationMode?:boolean;serviceSince?:number;t:T}) {
 const vehicle=business.type==="car_wash"||business.type==="car_detailing";
 const ar=t("en","ar")==="ar";
 const n=(value:number)=>value.toLocaleString("en-US");
 const status=entry.status;const complete=["collected","completed","seated"].includes(status);const closed=["cancelled","no_show"].includes(status);const called=status==="called"&&(!vehicle||(entry as Guest).keysHandedOver!==true);const ready=status==="ready";const service=status==="in_service"||kind==="ticket"&&status==="preparing";
 const dropoff=vehicle&&kind==="guest"&&(entry as Guest).keysHandedOver===true;
 const genericQueue=!vehicle&&kind==="guest";
 const waiting=!closed&&!complete&&!ready&&!called&&!service;
 const step=genericQueue?(complete?2:called?1:0):kind==="ticket"||dropoff?(complete?3:ready?2:service?1:0):(complete?4:ready?3:service?2:called?1:0);
 const stages=genericQueue?[t("Checked in","تم التسجيل"),t("Your turn","الدور عليك"),t("Served","تمت الخدمة")]:kind==="ticket"||dropoff?[t("Checked in","تم التسجيل"),t("In service","في الخدمة"),t("Ready","جاهزة"),t("Handed over","اتسلّمت")]:[t("Checked in","تم التسجيل"),t("Your turn","الدور عليك"),t("In service","في الخدمة"),t("Ready","جاهزة"),t("Handed over","اتسلّمت")];
 // A missed call puts the guest at the end of the line once; the next miss drops them.
 const lastChance=waiting&&kind==="guest"&&Boolean((entry as Guest).missedAt)&&(entry as Guest).keysHandedOver!==true;
 const missed=lastChance&&(ahead>0||Boolean(stationMode));
 const title=missed?t("You missed your turn","فاتك الدور"):status==="no_show"?t("Your turn was skipped","فات دورك"):status==="cancelled"?t("Visit cancelled","الزيارة اتلغت"):complete?t("All done. See you next time!","خلصت زيارتك. نشوفك قريب!"):ready?(vehicle?t("Your vehicle is ready","عربيتك جاهزة للاستلام"):t("Your order is ready","طلبك جاهز للاستلام")):called?t("It’s your turn","الدور عليك دلوقتي"):service?(vehicle?t("We’re taking care of your vehicle","شغالين على عربيتك"):t("We’re preparing your order","بنجهّز طلبك")):t("Your place is saved","دورك محفوظ");
 // One short line: the next thing the guest should know or do. Counts and estimates live in the stats row.
 const description=missed?t("We moved you to the end of the line. If you miss the next call, you’ll lose your place.","رجّعناك لآخر الدور. لو فاتك النداء الجاي هتخرج من الدور."):lastChance?t("You’re next. If you miss this call, you’ll lose your place.","إنت التالي. لو فاتك النداء ده هتخرج من الدور."):closed?t("Check with reception for your next step.","راجع الاستقبال للخطوة الجاية."):complete?t("Thanks for visiting.","شكرًا لزيارتك."):ready?(business.pickup?t(`Collect at: ${business.pickup}`,`الاستلام: ${business.pickup}`):t("Head to reception to collect it.","اتجه للاستقبال علشان تستلم.")):called?(vehicle?t("Head to reception before your allowance ends.","اتوجّه للاستقبال قبل انتهاء المهلة."):t("Please go to the service desk.","اتوجّه لمكتب الخدمة.")):service?t("We’ll update this page when it’s ready.","هنحدّث الصفحة أول ما تجهز."):vehicle&&kind==="guest"&&(entry as Guest).keysHandedOver===false?t("We’ll call you back with your car when it’s your turn.","هنناديك ترجع بالعربية لما ييجي دورك."):dropoff?t("Your keys are with the team and your car is in line.","المفتاح مع الفريق وعربيتك في الدور."):queue&&queue.reason!=="queue"?(queue.reason==="confirmation"?t("You’re next. The team will confirm your start.","إنت التالي. الفريق هيأكد البداية."):queue.reason==="busy"?t("You’re next, as soon as someone is free.","إنت التالي أول ما حد يفضى."):t("You’re next. Reception will confirm your start.","إنت التالي. الاستقبال هيأكد البداية.")):t("Keep this page open to follow your turn.","خلّي الصفحة مفتوحة وتابع دورك.");
 // Station mode (Reception + Pickup): three plain states, no queue, line or progress steps.
 const plain=stationMode&&vehicle&&(service||ready||complete);
 const shownTitle=plain?(complete?t("Collected","اتسلّمت"):ready?t("Your car is ready","عربيتك جاهزة"):t("Your car is being washed","بنغسل عربيتك")):title;
 const shownDescription=plain?(complete?t("Thanks for visiting.","شكراً لزيارتك."):ready?t("Head to pickup to collect it.","اتجه للاستلام علشان تستلمها."):t("We’ll update this page when it’s ready.","هنحدّث الصفحة أول ما تجهز.")):description;
 const Icon=closed?X:complete?ShieldCheck:ready?Check:called?Bell:service?(vehicle?Car:ReceiptText):Clock3;
 const wait=queueEstimate?.min!==null&&queueEstimate?.min!==undefined?{min:queueEstimate.min,max:queueEstimate.max??queueEstimate.min}:estimate??undefined;
 const car=vehicle&&(entry.carModel||entry.plate)?[vehicleName(entry.carModel,ar),entry.plate].filter(Boolean).join(" · "):"";
 const tone=closed?"closed":complete?"done":ready?"ready":called?"called":service?"service":"waiting";
 if(vehicle){
  // Car wash tickets (G): one big title, one big figure, slim progress bars. Never an estimate.
  const plainCopy=Boolean(plain);
  const defaultWaiting=waiting&&!lastChance&&!(kind==="guest"&&(entry as Guest).keysHandedOver===false)&&!dropoff&&!(queue&&queue.reason!=="queue");
  const gTitle=plainCopy||closed||missed?shownTitle:complete?t("Thanks for your visit","شكراً لزيارتك"):ready?t("Your car is ready","عربيتك جاهزة"):called?title:service?t("Your car is being washed","عربيتك بتتغسل"):t("Your car is in line","عربيتك في الدور");
  const gDescription=plainCopy?shownDescription:complete?t("See you next time.","نشوفك المرة الجاية."):defaultWaiting?t("We’ll start on it as soon as it’s its turn.","هنبدأ فيها أول ما ييجي دورها."):description;
  const handover=ready;
  return <>
   <div className={`guest-status-hero g ${tone}`}>
    <div className="guest-hero-copy" aria-live="polite" aria-atomic="true"><h1>{gTitle}</h1><p>{gDescription}</p></div>
    {called&&kind==="guest"&&(entry as Guest).deadlineAt!==undefined&&<ArrivalCountdown until={(entry as Guest).deadlineAt!} t={t}/>}
    {handover&&due!==undefined&&<p className="guest-due"><span>{t("To pay at the center","هتدفع في المركز")}</span><bdi>{servicePrice(due)} <small>{t("EGP","ج.م")}</small></bdi></p>}
   </div>
   {waiting&&!stationMode&&ahead>0&&!missed&&<p className="guest-figure"><b>{n(ahead)}</b><span>{t(ahead===1?"car":"cars",ahead===1?"عربية":"عربيات")}<br/>{t("ahead of you in line","قدامك في الدور")}</span></p>}
   {service&&serviceSince!==undefined&&<ServiceMinutes since={serviceSince} t={t}/>}
   {!closed&&!complete&&!stationMode&&<ol className="guest-journey g" aria-label={t("Visit progress","مراحل الزيارة")}>{stages.map((label,i)=><li key={label} className={i<=step?"reached":""} aria-current={i===step?"step":undefined}><span aria-hidden="true"/><small>{label}</small></li>)}</ol>}
  </>;
 }
 return <>
  <div className={`guest-status-hero ${tone}`}>
   <div className="guest-hero-head">
    <span className="guest-status-icon"><Icon size={22} aria-hidden="true"/></span>
    <p className="guest-ticket-code" dir="ltr">{kind==="ticket"?code(entry.number):waitCode(entry.number)}</p>
   </div>
   <div className="guest-hero-copy" aria-live="polite" aria-atomic="true"><h1>{shownTitle}</h1><p>{shownDescription}</p></div>
   {service&&vehicle&&serviceSince!==undefined&&<p className="guest-car guest-elapsed"><Clock3 size={16} aria-hidden="true"/><Elapsed since={serviceSince} t={t}/></p>}
   {car&&<p className="guest-car"><Car size={16} aria-hidden="true"/><bdi>{car}</bdi></p>}
  </div>
  {waiting&&!stationMode&&<dl className="guest-stats">
   <div><dt><Users size={14} aria-hidden="true"/>{t("Ahead of you","قدامك")}</dt><dd>{ahead>0?<><bdi>{n(ahead)}</bdi> {vehicle?t(ahead===1?"car":"cars",ahead===1?"عربية":"عربيات"):t(ahead===1?"visit":"visits",ahead===1?"زيارة":"زيارات")}</>:t("No one","ولا حد")}</dd></div>
   <div className="wait-estimate" role="status"><dt><Clock3 size={14} aria-hidden="true"/>{t("Approx. wait","انتظار تقريبي")}</dt><dd>{wait?<><bdi dir="ltr">{n(wait.min)}–{n(wait.max)}</bdi> {t("min","د")}</>:t("Ask reception","اسأل الاستقبال")}</dd></div>
  </dl>}
  {waiting&&wait&&!stationMode&&<p className="guest-stats-note">{t("Estimate only; it can change as the queue moves.","تقدير وممكن يتغيّر مع حركة الطابور.")}</p>}
  {!closed&&!complete&&!stationMode&&<ol className="guest-journey" aria-label={t("Visit progress","مراحل الزيارة")}>{stages.map((label,i)=><li key={label} className={i<=step?"reached":""} aria-current={i===step?"step":undefined}><span>{i<step?<Check size={12} aria-hidden="true"/>:i+1}</span><small>{label}</small></li>)}</ol>}
 </>;
}

/** Time left to reach reception after the call, as a live mm:ss countdown. A timer, so it is not announced every tick. */
function ArrivalCountdown({until,t}:{until:number;t:T}) {
 const [now,setNow]=useState(()=>Date.now());
 const left=Math.max(0,until-now);
 useEffect(()=>{if(!left)return;const id=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(id);},[left>0]);
 if(!left)return <p className="guest-countdown expired" role="status">{t("Your arrival allowance expired. Please check with reception.","مهلة الوصول انتهت. راجع الاستقبال.")}</p>;
 const total=Math.ceil(left/1000),minutes=Math.floor(total/60),seconds=total%60;
 return <p className="guest-countdown"><span>{t("Time left to arrive","باقي على المهلة")}</span><bdi dir="ltr" role="timer" aria-label={t(`${minutes} minutes ${seconds} seconds left`,`باقي ${minutes} دقيقة و ${seconds} ثانية`)}>{String(minutes).padStart(2,"0")}:{String(seconds).padStart(2,"0")}</bdi></p>;
}

/** Minutes since the wash started, as one big number. Counts up on its own; never an estimate. */
function ServiceMinutes({since,t}:{since:number;t:T}) {
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const id=window.setInterval(()=>setNow(Date.now()),15000);return()=>window.clearInterval(id);},[]);
 const minutes=Math.max(0,Math.floor((Math.max(now,since)-since)/60000));
 if(!minutes)return <p className="guest-figure guest-elapsed"><span>{t("Just started","لسه بادئة")}</span></p>;
 return <p className="guest-figure guest-elapsed"><b>{minutes.toLocaleString("en-US")}</b><span>{t(minutes===1?"minute":"minutes","دقيقة")}<br/>{t("in the wash","في الغسيل")}</span></p>;
}
