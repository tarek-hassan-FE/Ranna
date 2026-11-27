"use client";
import {waitingDefaults} from "../../lib/vehicle";

import {useContext,useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {ArrowRight,ArrowLeft,BellRing,Check,CheckCheck,CarFront,MapPin,ReceiptText,Users,Clock3,QrCode,Timer,Wallet} from "lucide-react";
import type {Command,Workspace} from "../../lib/model";
import {operationDefaults} from "../../lib/operations";
import {rolePresets} from "../../lib/role-presets";
import PositiveInput from "./positive-input";
import {emptyPayment,paymentError} from "./payment-instructions";
import {PlanContext} from "./plan-access";
import {planAllows} from "../../lib/entitlements";
import Brand from "./ranna-brand";
import "./owner-onboarding.css";

type T=(en:string,ar:string)=>string;
type Props={state:Workspace;t:T;run:(command:Command)=>Promise<Workspace|null>;busy:boolean;languageButton:ReactNode;signOut:()=>void;finish:()=>void};

export default function OwnerOnboarding({state,t,run,busy,languageButton,signOut,finish}:Props){
  const hasCustomerQr=state.business.type!=="generic";
  const hasServicePackages=planAllows(useContext(PlanContext),"services");
  const [step,setStep]=useState(()=>{
    const saved = Math.min(state.business.onboarding?.step ?? 0, hasServicePackages ? 9 : 8);
    return hasCustomerQr&&saved>=3?Math.max(3,saved-1):saved;
  });
  const [draft,setDraft]=useState(()=>{
    const b=state.business,saved=b.onboarding;
    return {...b,name:saved&&b.name!=="Your business"?b.name:"",nameAr:saved?b.nameAr:"",branch:saved&&b.branch!=="Egypt"?b.branch:"",
      waitlist:b.type!=="generic"?true:saved?.waitlist??b.waitlist,joinEnabled:b.type!=="generic"?true:saved?.joinEnabled??b.joinEnabled??false,
      servicesEnabled:Boolean(b.servicesEnabled),
      waitPolicy:saved?.waitPolicy??b.waitPolicy??waitingDefaults,
      operations:saved?.operations??b.operations??{...operationDefaults},
      payment:saved?.payment??b.payment??emptyPayment};
  });
  const [error,setError]=useState("");
  const [selectedRoles,setSelectedRoles]=useState<string[]>(state.business.onboarding?.rolePresets??rolePresets.map(p=>p.id));
  const [savingRoles,setSavingRoles]=useState(false);
  const locked=busy||savingRoles;
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();window.scrollTo({top:0,behavior:"instant"});},[step]);
  const allTitles=[
    t("A little setup. A smoother day.","بداية بسيطة. ويوم أهدى."),
    t("What should we call your place?","نسمّي مكانك إيه؟"),
    t("A clear check-in. An easy pickup.","استقبال واضح. واستلام أسهل."),
    t("Need a queue before service?","محتاج طابور قبل الخدمة؟"),
    t("Give every turn a little time.","ادي لكل دور وقته."),
    t("What does a typical visit look like?","الزيارة عندك بتاخد قد إيه؟"),
    t("Give your team a clear role.","كل واحد في فريقك يعرف دوره."),
    t("Make paying the easy part.","خلّي الدفع أسهل حاجة."),
    ...(hasServicePackages?[t("Offer service packages","قدّم باقات خدمات")]:[]),
    t("Review your setup","راجع إعدادات مكانك")
  ];
  const titles=hasCustomerQr?[...allTitles.slice(0,3),...allTitles.slice(4)]:allTitles;
  const screenStep=hasCustomerQr&&step>=3?step+1:step;
  const reviewStep=hasServicePackages?9:8;
  const descriptions=[
    t("Welcome to Ranna. Let’s make this space yours, one small step at a time.","أهلًا بيك في رنّة. نجهّز مساحة على طريقتك، خطوة بسيطة في كل مرة."),
    t("These details appear on your customers’ tickets. Make them feel at home.","البيانات دي بتظهر على تذاكر عملائك. خلّيهم يعرفوا إنهم في المكان الصح."),
    t("Staff can register visits in the internal queue. Direct pickup tickets and customer QR check-in are separate flows you can control in Business details.","الفريق يقدر يسجّل الزيارات في الطابور الداخلي. التذاكر المباشرة وتسجيل العملاء من الكود مسارين مستقلين تقدر تتحكم فيهم من بيانات النشاط."),
    t("The waiting list keeps customers in order until you can serve them.","قائمة الانتظار بتنظّم دور العملاء لحد ما تقدر تخدمهم."),
    t("When you call a customer from the waiting list, how long should they have to arrive?","لما تنادي عميل من قائمة الانتظار، تحب تدي له مهلة وصول قد إيه؟"),
    t("Set a starting estimate and gentle follow-up flags for your team. You can adjust them as you learn your rhythm.","حدد تقدير مبدئي لمدة الخدمة ومواعيد متابعة للفريق. وتقدر تظبطهم مع الوقت على حسب شغلك."),
    t("Choose ready-made roles to add to your workspace. Assign people later in Team access. Existing roles are kept.","اختار أدوار جاهزة تضيفها لمساحة شغلك. تقدر تعيّن الموظفين بعدين من صلاحيات الفريق. الأدوار الموجودة بتفضل زي ما هي."),
    t("Optional: tell guests how to pay once their ticket is finished, with a short note, an InstaPay link or both. You can skip this and add it later in Settings.","اختياري: قول للعميل يدفع إزاي بعد ما تذكرته تخلص، بملاحظة قصيرة أو لينك إنستاباي أو الاتنين. تقدر تتخطى الخطوة وتضيفها بعدين من الإعدادات."),
    ...(hasServicePackages?[t("Let guests choose services and see prices. Add service names and prices later in Settings.","خلّي العملاء يختاروا خدماتهم ويشوفوا الأسعار. تقدر تضيف الخدمات والأسعار من الإعدادات.")]:[]),
    t("Take a quick look. You can change these details later in Settings.","بصّة أخيرة على اختياراتك. وتقدر تعدّلها بعدين من الإعدادات.")
  ];
  const chips=[t("Less waiting. More living.","انتظار أقل. راحة أكتر."),draft.branch||t("Your corner of the world","مكانك في الدنيا"),t("From check-in to handover","من الاستقبال للاستلام"),t("Every customer, in the loop","كل عميل عارف دوره"),t("A fair turn for everyone","دور واضح لكل عميل"),t("Stay one step ahead","خليك سابق بخطوة"),t("A team that works together","فريق يكمل بعضه"),t("Paid in a tap","الدفع بلمسة"),...(hasServicePackages?[t("Services, your way","الخدمات على مزاجك")]:[]),t("Let’s welcome your first customer","نستقبل أول عميل؟")];
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError("");
    const finishNow = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "finish_setup";
    const payment={...draft.payment,instructions:draft.payment.instructions.trim(),url:draft.payment.url.trim()};
    if(screenStep===7){const problem=paymentError(payment,t);if(problem){setError(problem);return;}}
    if(screenStep===6&&!finishNow){
      setSavingRoles(true);
      try{
        const response=await fetch("/api/roles",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"presets",presets:selectedRoles})});
        const data=await response.json();if(!response.ok)throw new Error(data.error);
      }catch{setError(t("We couldn’t add the roles. Try again; existing roles are safe.","مقدرناش نضيف الأدوار. جرّب تاني؛ الأدوار الموجودة محفوظة."));setSavingRoles(false);return;}
    }
    if(screenStep===8&&hasServicePackages&&Boolean(draft.servicesEnabled)!==Boolean(state.business.servicesEnabled)){
      const updated=await run({action:"feature.toggle",feature:"services",enabled:Boolean(draft.servicesEnabled)});
      if(!updated){setError(t("We couldn’t save service packages. Please try again.","مقدرناش نحفظ باقات الخدمات. جرّب تاني."));return;}
    }
    const next=Math.min(titles.length-1,step+1);
    const savedStep=hasCustomerQr&&next>=3?next+1:next;
    const saved=await run({action:"business.details",type:draft.type??"generic",name:draft.name.trim()||state.business.name,nameAr:draft.nameAr.trim(),branch:draft.branch.trim()||state.business.branch,pickup:draft.pickup.trim(),onboarding:{step:savedStep,rolePresets:selectedRoles as (typeof rolePresets)[number]["id"][],waitlist:draft.waitlist,joinEnabled:hasCustomerQr?true:draft.joinEnabled,waitPolicy:draft.waitPolicy,operations:draft.operations,payment,completed:finishNow||screenStep===reviewStep}});
    if(!saved){setSavingRoles(false);setError(t("We couldn’t save this step. Your answers are still here. Please try again.","الخطوة ماتحفظتش. إجاباتك لسه موجودة، جرّب تاني."));return;}
    setSavingRoles(false);
    if(finishNow||screenStep===reviewStep)finish();else setStep(next);
  };
  return <div className="owner-onboarding" dir={t("ltr","rtl")}>
    <header className="onboarding-header"><Brand/>{languageButton}<button type="button" onClick={signOut} disabled={locked}>{t("Sign out","تسجيل الخروج")}</button></header>
    <main className="onboarding-main">
      <div className={`onboarding-art scene-${screenStep}`} aria-hidden="true">
        <div className="onboarding-orbit"/><span className="onboarding-spark spark-one">✦</span><span className="onboarding-spark spark-two">✦</span>
        {screenStep===0?<div className="onboarding-bell"><BellRing strokeWidth={1.4}/><span className="onboarding-art-badge"><Check size={20}/></span></div>:screenStep===1?<div className="onboarding-shop"><div className="onboarding-awning"><i/><i/><i/><i/><i/></div><CarFront size={66} strokeWidth={1.3}/><span>{draft.nameAr||draft.name||t("Your place","مكانك")}</span><div className="onboarding-shop-door"/></div>:screenStep===2?<div className="onboarding-ticket"><span>ranna · رنّة</span><b dir="ltr">A-001</b><div className="onboarding-ticket-line"/><BellRing size={32}/><span>{t("Ready for pickup","جاهز للاستلام")}</span></div>:screenStep===3?<div className="onboarding-queue-art"><div><Users size={24}/><b dir="ltr">W-01</b><Check size={18}/></div><div><Users size={24}/><b dir="ltr">W-02</b><span>02</span></div><div><QrCode size={24}/><span>{t("Join the queue","سجّل دورك")}</span></div></div>:screenStep===4||screenStep===5?<div className="onboarding-clock-art">{screenStep===4?<Timer size={80} strokeWidth={1.3}/>:<Clock3 size={80} strokeWidth={1.3}/>}<b dir="ltr">{screenStep===4?draft.waitPolicy.graceMinutes:draft.operations.serviceMinutes} <small>min</small></b><span>{screenStep===4?t("A moment to arrive","وقت للوصول"):t("Time, on your side","الوقت في صفّك")}</span></div>:screenStep===6?<div className="onboarding-ready"><Users size={76} strokeWidth={1.3}/><span>{t("Everyone has a part","كل واحد ليه دور")}</span></div>:screenStep===7?<div className="onboarding-ticket"><span>ranna · رنّة</span><b dir="ltr">A-001</b><div className="onboarding-ticket-line"/><Wallet size={32}/><span>{t("Ready to pay","جاهز للدفع")}</span></div>:<div className="onboarding-ready"><CheckCheck size={76} strokeWidth={1.3}/><span>{t("Made for your day","على طريقة يومك")}</span></div>}
        <div className="onboarding-art-chip">{screenStep===1?<MapPin size={16}/>:screenStep===3?<Users size={16}/>:screenStep===4||screenStep===5?<Clock3 size={16}/>:<ReceiptText size={16}/>}<span>{chips[screenStep]}</span></div>
      </div>
      <form className="onboarding-content" onSubmit={submit}>
        <div className="onboarding-progress" aria-label={t(`Setup step ${step+1} of ${titles.length}`,`خطوة ${step+1} من ${titles.length}`)}>{titles.map((title,i)=><span key={i} className={i<=step?"filled":""} aria-current={i===step?"step":undefined} title={title}/>)}</div>
        <section key={step} className="onboarding-step">
          <p className="onboarding-eyebrow">{t("MAKE YOURSELF AT HOME","نوّرت مكانك")} <span dir="ltr">0{step+1} / 0{titles.length}</span></p>
          <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1><p className="onboarding-description">{descriptions[screenStep]}</p>
          <fieldset className="onboarding-controls" disabled={locked}>
          {screenStep===0&&<div className="onboarding-welcome"><span><Check size={18}/>{t("Just a few simple questions","كام سؤال بسيط")}</span><span><Check size={18}/>{t("Your progress is saved as you continue","كل خطوة بتتحفظ لما تكملها")}</span><span><Check size={18}/>{t("Everything can be changed later","كل حاجة ينفع تتعدّل بعدين")}</span></div>}
          {screenStep===1&&<div className="onboarding-fields"><label>{t("Business name","اسم النشاط")}<input required pattern=".*\S.*" autoComplete="organization" maxLength={60} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder={t("e.g. Shine Auto Care","مثلاً: شاين للعناية بالسيارات")}/></label><label>{t("Arabic name (optional)","الاسم بالعربي (اختياري)")}<input dir="rtl" maxLength={60} value={draft.nameAr} onChange={e=>setDraft({...draft,nameAr:e.target.value})}/></label><label>{t("Branch or location","الفرع أو المكان")}<input required pattern=".*\S.*" autoComplete="address-level2" maxLength={70} value={draft.branch} onChange={e=>setDraft({...draft,branch:e.target.value})} placeholder={t("e.g. Maadi, Cairo","مثلاً: المعادي، القاهرة")}/></label></div>}
          {screenStep===2&&<div className="onboarding-fields"><div className="onboarding-feature-note"><ReceiptText size={22}/><div><b>{t("Private tickets for every visit","تذكرة خاصة لكل زيارة")}</b><p>{t("Each visit gets a private tracking link. You can independently control direct pickup tickets and customer QR check-in later in Business details.","كل زيارة ليها رابط متابعة خاص. تقدر تتحكم في التذاكر المباشرة وتسجيل العملاء من الكود بشكل مستقل بعدين من بيانات النشاط.")}</p></div></div><label>{t("Where should customers collect?","العميل يستلم منين؟")}<input required pattern=".*\S.*" maxLength={100} value={draft.pickup} onChange={e=>setDraft({...draft,pickup:e.target.value})}/><small>{t("Shown on each customer ticket.","بتظهر على تذكرة كل عميل.")}</small></label></div>}
          {screenStep===3&&draft.type==="generic"&&<div className="onboarding-fields"><label className="onboarding-choice"><input type="checkbox" checked={draft.waitlist} onChange={e=>setDraft({...draft,waitlist:e.target.checked})}/><span><b>{t("Enable waiting list","شغّل قائمة الانتظار")}</b><small>{t("Queue customers and call their turn before starting service.","رتّب العملاء ونادي دورهم قبل بداية الخدمة.")}</small></span></label></div>}
          {screenStep===4&&(draft.waitlist?<div className="onboarding-fields"><label>{t("Arrival grace after calling (minutes)","مهلة الوصول بعد النداء (دقائق)")}<PositiveInput required min={1} max={60} value={draft.waitPolicy.graceMinutes} onChange={e=>setDraft({...draft,waitPolicy:{...draft.waitPolicy,graceMinutes:Number(e.target.value)}})}/></label><fieldset className="onboarding-options"><legend>{t("If the customer doesn’t arrive","لو العميل مجاش في المهلة")}</legend>{(["manual","auto"] as const).map(mode=><label key={mode} className={draft.waitPolicy.mode===mode?"selected":""}><input type="radio" name="arrival-mode" checked={draft.waitPolicy.mode===mode} onChange={()=>setDraft({...draft,waitPolicy:{...draft.waitPolicy,mode}})}/><span><b>{mode==="manual"?t("Let the team decide","خلّي الفريق يقرر"):t("Skip the turn automatically","تخطّى الدور تلقائيًا")}</b><small>{mode==="manual"?t("Flag the missed arrival; staff confirm whether to skip.","نوضّح إن المهلة خلصت، والفريق يأكد التخطي."):t("The system marks the turn as missed after the grace period.","النظام بيعلّم الدور كعدم حضور بعد انتهاء المهلة.")}</small></span></label>)}</fieldset></div>:<div className="onboarding-feature-note"><Clock3 size={24}/><div><b>{t("No queue, no arrival deadline","مفيش طابور، يبقى مفيش مهلة وصول")}</b><p>{t("Your waiting list is off. These rules won’t affect check-in tickets. You can set them later if you enable the queue.","قائمة الانتظار مقفولة. القواعد دي مش بتأثر على تذاكر الاستقبال. تقدر تظبطها بعدين لو شغّلت القائمة.")}</p></div></div>)}
          {screenStep===5&&<div className="onboarding-fields">{([
            ["serviceMinutes",t("Typical service duration (minutes)","مدة الخدمة المعتادة (دقائق)"),1,240,t("Used for approximate waiting times until there is enough service history.","بنستخدمها لتقدير وقت الانتظار لحد ما يتوفر سجل كافي للخدمة.")],
            ["stalledMinutes",t("Flag a long service after (minutes)","نبّه على الخدمة الطويلة بعد (دقائق)"),5,480,t("A visible follow-up flag for the owner and service team.","علامة متابعة ظاهرة لصاحب النشاط وفريق الخدمة.")],
            ["pickupMinutes",t("Flag a ready ticket not collected after (minutes)","نبّه على التذكرة الجاهزة من غير استلام بعد (دقائق)"),5,240,t("Helps the team follow up on ready vehicles.","بتساعد الفريق يتابع العربيات الجاهزة.")]
          ] as const).map(([key,label,min,max,hint])=><label key={key}>{label}<PositiveInput required min={min} max={max} value={draft.operations[key]} onChange={e=>setDraft({...draft,operations:{...draft.operations,[key]:Number(e.target.value)}})}/><small>{hint}</small></label>)}<p className="onboarding-inline-note">{t("These are estimates and in-app flags, not promised wait times or extra customer messages.","دي تقديرات وعلامات متابعة جوّه التطبيق، مش مواعيد مضمونة أو رسائل زيادة للعميل.")}</p></div>}
          {screenStep===6&&<div className="onboarding-fields">{rolePresets.map(p=><label className="onboarding-choice" key={p.id}><input type="checkbox" checked={selectedRoles.includes(p.id)} onChange={e=>setSelectedRoles(e.target.checked?[...selectedRoles,p.id]:selectedRoles.filter(id=>id!==p.id))}/><span><b>{t(p.name,p.ar)}</b><small>{t(p.detail,p.detailAr)}</small></span></label>)}<p className="onboarding-inline-note">{t("Only you manage team access, roles, packages, reports and the guest directory. Adding a role grants nobody access until you assign it. Deselecting a preset does not remove an existing role.","إدارة الفريق والأدوار والباقات والتقارير وسجل العملاء ليك بس. إضافة الدور مش بتدي صلاحية لأي حد لحد ما تعيّنه. إلغاء اختيار دور جاهز مش بيمسح دور موجود.")}</p></div>}
          {screenStep===7&&<div className="onboarding-fields"><label className="onboarding-choice"><input type="checkbox" checked={draft.payment.enabled} onChange={e=>setDraft({...draft,payment:{...draft.payment,enabled:e.target.checked}})}/><span><b>{t("Show payment instructions","اعرض تعليمات الدفع")}</b><small>{t("Guests see them only after their ticket is marked ready, and after handover.","العميل بيشوفها بس بعد ما تذكرته تتعلّم جاهزة، وبعد الاستلام.")}</small></span></label><label>{t("Payment instructions (optional)","تعليمات الدفع (اختياري)")}<textarea maxLength={400} rows={3} value={draft.payment.instructions} onChange={e=>setDraft({...draft,payment:{...draft.payment,instructions:e.target.value}})} placeholder={t("e.g. Pay by InstaPay to shine@instapay or in cash at reception.","مثلاً: ادفع بإنستاباي على shine@instapay أو كاش في الاستقبال.")}/></label><label>{t("InstaPay link (optional)","لينك إنستاباي (اختياري)")}<input type="url" dir="ltr" inputMode="url" maxLength={500} value={draft.payment.url} onChange={e=>setDraft({...draft,payment:{...draft.payment,url:e.target.value}})} placeholder="https://ipn.eg/S/…"/></label><p className="onboarding-inline-note">{t("No amounts are shown. Ranna doesn’t take or confirm payments; confirm with your guest at handover.","مفيش مبالغ بتظهر. رنّة مش بتستلم ولا بتأكد الدفع؛ أكّد مع العميل عند التسليم.")}</p></div>}
          {screenStep===8&&hasServicePackages&&<div className="onboarding-fields"><label className="onboarding-choice"><input type="checkbox" checked={Boolean(draft.servicesEnabled)} onChange={e=>setDraft({...draft,servicesEnabled:e.target.checked})}/><span><b>{t("Enable service packages","فعّل باقات الخدمات")}</b><small>{t("Guests can choose services and see their prices when you have added your menu. Add service names, icons and prices later in Settings.","العملاء يقدروا يختاروا الخدمات ويشوفوا أسعارها بعد ما تجهّز القائمة. أضف أسماء الخدمات والأيقونات والأسعار من الإعدادات.")}</small></span></label><div className="onboarding-feature-note"><ReceiptText size={22}/><div><b>{t("Your menu stays in your control","قائمة خدماتك تحت سيطرتك")}</b><p>{t("You can edit the menu or switch this feature off at any time in Business details.","تقدر تعدّل القائمة أو توقف الميزة في أي وقت من بيانات النشاط.")}</p></div></div></div>}
          {screenStep===reviewStep&&<><dl className="onboarding-review"><div><dt>{t("Team role presets","أدوار الفريق الجاهزة")}</dt><dd>{selectedRoles.length?rolePresets.filter(p=>selectedRoles.includes(p.id)).map(p=>t(p.name,p.ar)).join(t(", ","، ")):t("No new presets selected","مفيش أدوار جديدة مختارة")}<small>{t("Existing roles are kept. Assign team members in Settings.","الأدوار الموجودة محفوظة. عيّن الموظفين من الإعدادات.")}</small></dd></div><div><dt>{t("Your business","نشاطك")}</dt><dd>{draft.nameAr||draft.name}<small>{draft.branch}</small></dd></div><div><dt>{t("Direct pickup tickets","تذاكر الاستلام المباشرة")}</dt><dd>{draft.pickupEnabled!==false?t("Enabled · owner can change later","شغّالة · صاحب النشاط يقدر يغيّرها بعدين"):t("Off","مقفولة")}<small>{draft.pickup}</small></dd></div><div><dt>{(draft.type!=="generic"?t("Internal waiting queue","طابور الانتظار الداخلي"):t("Waiting list","قائمة الانتظار"))}</dt><dd>{draft.waitlist?t("Enabled","شغّالة"):t("Off","مقفولة")}{draft.waitlist&&<small>{draft.joinEnabled?t("Entrance QR enabled","التسجيل من كود المدخل شغّال"):t("Entrance QR off","التسجيل من كود المدخل مقفول")} · {draft.waitPolicy.graceMinutes} {t("min arrival grace","د مهلة وصول")} · {draft.waitPolicy.mode==="manual"?t("Team confirms skips","الفريق يأكد التخطي"):t("Automatic skips","تخطي تلقائي")}</small>}</dd></div>{hasServicePackages&&<div><dt>{t("Service packages","باقات الخدمات")}</dt><dd>{draft.servicesEnabled?t("Enabled","مفعّلة"):t("Off","متوقفة")}</dd></div>}<div><dt>{t("Payment instructions","تعليمات الدفع")}</dt><dd>{draft.payment.enabled?t("Shown on finished tickets","بتظهر على التذاكر اللي خلصت"):t("Off","مقفولة")}{draft.payment.enabled&&<small>{[draft.payment.instructions.trim(),draft.payment.url.trim()&&t("InstaPay link added","لينك إنستاباي مضاف")].filter(Boolean).join(" · ")}</small>}</dd></div><div><dt>{t("Service & follow-up","الخدمة والمتابعة")}</dt><dd>{draft.operations.serviceMinutes} {t("min typical service","د مدة الخدمة")}<small>{t(`Flag service after ${draft.operations.stalledMinutes} min · pickup after ${draft.operations.pickupMinutes} min`,`متابعة الخدمة بعد ${draft.operations.stalledMinutes} د · الاستلام بعد ${draft.operations.pickupMinutes} د`)}</small></dd></div></dl><p className="onboarding-inline-note">{t("Next, you can add your team and explore shifts, loyalty and promotions in Settings. Package limits apply.","بعد البداية، تقدر تضيف فريقك وتستكشف الورديات والولاء والعروض من الإعدادات، حسب باقتك.")}</p></>}
          </fieldset>
        </section>
        {error&&<p className="onboarding-error" role="alert">{error}</p>}
        <div className="onboarding-actions"><button className="onboarding-next" disabled={locked}>{locked?t("Saving…","بنحفظ…"):step===0?t("Let’s get started","يلا نبدأ"):step===titles.length-1?t("Open my workspace","افتح مساحة شغلي"):t("Continue","كمّل")}<ArrowRight size={18}/></button>{step>0&&<button type="button" className="onboarding-back" disabled={locked} onClick={()=>{setError("");setStep(step-1);}}><ArrowLeft size={17}/>{t("Back","رجوع")}</button>}</div>
        {screenStep>=4&&screenStep<reviewStep&&<button type="submit" name="finish_setup" className="onboarding-finish" disabled={locked}>{t("Finish with current settings","خلص الإعداد بالاختيارات الحالية")}</button>}
        <p className="onboarding-save-note">{t("Continue saves this step securely to your workspace.","لما تدوس كمّل، الخطوة بتتحفظ بأمان في مساحة شغلك.")}</p>
      </form>
    </main>
    <footer className="onboarding-footer"><span>{t("A calmer way to run your day.","طريقة أهدى لإدارة يومك.")}</span><a href="/privacy" target="_blank" rel="noopener noreferrer">{t("Privacy","الخصوصية")}</a><a href="/terms" target="_blank" rel="noopener noreferrer">{t("Terms","الشروط")}</a></footer>
  </div>;
}
