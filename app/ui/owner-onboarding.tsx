"use client";

import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import {ArrowRight,ArrowLeft,BellRing,Check,CheckCheck,CarFront,MapPin,ReceiptText,Users} from "lucide-react";
import type {Command,Workspace} from "../../lib/model";
import Brand from "./ranna-brand";
import "./owner-onboarding.css";

type T=(en:string,ar:string)=>string;
type Props={state:Workspace;t:T;run:(command:Command)=>Promise<Workspace|null>;busy:boolean;languageButton:ReactNode;signOut:()=>void;finish:()=>void};

export default function OwnerOnboarding({state,t,run,busy,languageButton,signOut,finish}:Props){
  const [step,setStep]=useState(()=>state.business.onboarding?.step??0);
  const [draft,setDraft]=useState(()=>({...state.business,name:state.business.onboarding&&state.business.name!=="Your business"?state.business.name:"",nameAr:state.business.onboarding?state.business.nameAr:"",branch:state.business.onboarding&&state.business.branch!=="Egypt"?state.business.branch:"",waitlist:state.business.onboarding?.waitlist??state.business.waitlist}));
  const [error,setError]=useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();window.scrollTo({top:0,behavior:"instant"});},[step]);
  const titles=[t("A little setup. A smoother day.","بداية بسيطة. ويوم أهدى."),t("What should we call your place?","نسمّي مكانك إيه؟"),t("How will your customers wait?","عملاؤك هيستنّوا إزاي؟"),t("Your place. Ready to go.","مكانك. جاهز للبداية.")];
  const descriptions=[t("Welcome to Ranna. Let’s make this space yours, one small step at a time.","أهلًا بيك في رنّة. نجهّز مساحة على طريقتك، خطوة بسيطة في كل مرة."),t("These details appear on your customers’ tickets. Make them feel at home.","البيانات دي بتظهر على تذاكر عملائك. خلّيهم يعرفوا إنهم في المكان الصح."),t("Pickup tickets are always available. Choose whether you also need a waiting list.","تذاكر الاستلام موجودة دايمًا. اختار لو محتاج كمان قائمة انتظار."),t("Take a quick look. You can change these details later in Settings.","بصّة أخيرة على اختياراتك. وتقدر تعدّلها بعدين من الإعدادات.")];
  const submit=async(e:FormEvent)=>{
    e.preventDefault();setError("");
    const next=Math.min(3,step+1);
    const saved=await run({action:"business.details",type:draft.type??"generic",name:draft.name.trim()||state.business.name,nameAr:draft.nameAr.trim(),branch:draft.branch.trim()||state.business.branch,pickup:draft.pickup.trim(),onboarding:{step:next,waitlist:draft.waitlist,completed:step===3}});
    if(!saved){setError(t("We couldn’t save this step. Your answers are still here. Please try again.","الخطوة ماتحفظتش. إجاباتك لسه موجودة، جرّب تاني."));return;}
    if(step===3)finish();else setStep(next);
  };
  return <div className="owner-onboarding" dir={t("ltr","rtl")}>
    <header className="onboarding-header"><Brand/>{languageButton}<button type="button" onClick={signOut} disabled={busy}>{t("Sign out","تسجيل الخروج")}</button></header>
    <main className="onboarding-main">
      <div className={`onboarding-art scene-${step}`} aria-hidden="true">
        <div className="onboarding-orbit"/><span className="onboarding-spark spark-one">✦</span><span className="onboarding-spark spark-two">✦</span>
        {step===0?<div className="onboarding-bell"><BellRing strokeWidth={1.4}/><span className="onboarding-art-badge"><Check size={20}/></span></div>:step===1?<div className="onboarding-shop"><div className="onboarding-awning"><i/><i/><i/><i/><i/></div><CarFront size={66} strokeWidth={1.3}/><span>{draft.nameAr||draft.name||t("Your place","مكانك")}</span><div className="onboarding-shop-door"/></div>:step===2?<div className="onboarding-ticket"><span>ranna · رنّة</span><b dir="ltr">A-001</b><div className="onboarding-ticket-line"/><BellRing size={32}/><span>{t("We’ll let you know","هنقولك لما ييجي دورك")}</span></div>:<div className="onboarding-ready"><CheckCheck size={76} strokeWidth={1.3}/><span>{t("Made for your day","على طريقة يومك")}</span></div>}
        <div className="onboarding-art-chip">{step===1?<MapPin size={16}/>:step===2?<Users size={16}/>:<ReceiptText size={16}/>}<span>{[t("Less waiting. More living.","انتظار أقل. راحة أكتر."),draft.branch||t("Your corner of the world","مكانك في الدنيا"),t("Every customer, in the loop","كل عميل عارف دوره"),t("Let’s welcome your first customer","نستقبل أول عميل؟")][step]}</span></div>
      </div>
      <form className="onboarding-content" onSubmit={submit}>
        <div className="onboarding-progress" aria-label={t(`Setup step ${step+1} of 4`,`خطوة ${step+1} من 4`)}>{titles.map((title,i)=><span key={i} className={i<=step?"filled":""} aria-current={i===step?"step":undefined} title={title}/>)}</div>
        <section key={step} className="onboarding-step">
          <p className="onboarding-eyebrow">{t("MAKE YOURSELF AT HOME","نوّرت مكانك")} <span dir="ltr">0{step+1} / 04</span></p>
          <h1 ref={heading} tabIndex={-1}>{titles[step]}</h1><p className="onboarding-description">{descriptions[step]}</p>
          {step===0&&<div className="onboarding-welcome"><span><Check size={18}/>{t("Just a few simple questions","كام سؤال بسيط")}</span><span><Check size={18}/>{t("Your progress is saved as you continue","كل خطوة بتتحفظ لما تكملها")}</span><span><Check size={18}/>{t("Everything can be changed later","كل حاجة ينفع تتعدّل بعدين")}</span></div>}
          {step===1&&<div className="onboarding-fields"><label>{t("Business name","اسم النشاط")}<input required pattern=".*\S.*" autoComplete="organization" maxLength={60} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder={t("e.g. Shine Auto Care","مثلاً: شاين للعناية بالسيارات")}/></label><label>{t("Arabic name (optional)","الاسم بالعربي (اختياري)")}<input dir="rtl" maxLength={60} value={draft.nameAr} onChange={e=>setDraft({...draft,nameAr:e.target.value})}/></label><label>{t("Branch or location","الفرع أو المكان")}<input required pattern=".*\S.*" autoComplete="address-level2" maxLength={70} value={draft.branch} onChange={e=>setDraft({...draft,branch:e.target.value})} placeholder={t("e.g. Maadi, Cairo","مثلاً: المعادي، القاهرة")}/></label></div>}
          {step===2&&<div className="onboarding-fields"><fieldset className="onboarding-options"><legend>{t("Waiting list","قائمة الانتظار")}</legend>{[true,false].map(enabled=><label key={String(enabled)} className={draft.waitlist===enabled?"selected":""}><input type="radio" name="waiting" checked={draft.waitlist===enabled} onChange={()=>setDraft({...draft,waitlist:enabled})}/><span><b>{enabled?t("Keep everyone in order","نظّم دور كل عميل"):t("Pickup tickets only","تذاكر استلام بس")}</b><small>{enabled?t("Call customers when it’s their turn.","نادي العميل لما ييجي دوره."):t("Let customers follow their order until it’s ready.","العميل يتابع طلبه لحد ما يجهز.")}</small></span></label>)}</fieldset><label>{t("Where should customers collect?","العميل يستلم منين؟")}<input required pattern=".*\S.*" maxLength={100} value={draft.pickup} onChange={e=>setDraft({...draft,pickup:e.target.value})}/><small>{t("Shown on each customer ticket.","بتظهر على تذكرة كل عميل.")}</small></label></div>}
          {step===3&&<dl className="onboarding-review"><div><dt>{t("Your business","نشاطك")}</dt><dd>{draft.nameAr||draft.name}<small>{draft.branch}</small></dd></div><div><dt>{t("Your flow","طريقة شغلك")}</dt><dd>{draft.waitlist?t("Waiting list & pickup","انتظار واستلام"):t("Pickup tickets","تذاكر استلام")}</dd></div><div><dt>{t("Pickup instructions","تعليمات الاستلام")}</dt><dd>{draft.pickup}</dd></div></dl>}
        </section>
        {error&&<p className="onboarding-error" role="alert">{error}</p>}
        <div className="onboarding-actions"><button className="onboarding-next" disabled={busy}>{busy?t("Saving…","بنحفظ…"):step===0?t("Let’s get started","يلا نبدأ"):step===3?t("Open my workspace","افتح مساحة شغلي"):t("Continue","كمّل")}<ArrowRight size={18}/></button>{step>0&&<button type="button" className="onboarding-back" disabled={busy} onClick={()=>{setError("");setStep(step-1);}}><ArrowLeft size={17}/>{t("Back","رجوع")}</button>}</div>
        <p className="onboarding-save-note">{t("Continue saves this step securely to your workspace.","لما تدوس كمّل، الخطوة بتتحفظ بأمان في مساحة شغلك.")}</p>
      </form>
    </main>
    <footer className="onboarding-footer"><span>{t("A calmer way to run your day.","طريقة أهدى لإدارة يومك.")}</span><a href="/privacy" target="_blank" rel="noopener noreferrer">{t("Privacy","الخصوصية")}</a><a href="/terms" target="_blank" rel="noopener noreferrer">{t("Terms","الشروط")}</a></footer>
  </div>;
}
