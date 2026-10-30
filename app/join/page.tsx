"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Workspace } from "../../lib/model";
import Brand from "../ui/ranna-brand";
import LegalLinks from "../ui/legal-links";
import { VehicleFields } from "../ui/vehicle-workspace";
import {rememberGuest} from "../../lib/guest-memory";
import { joinSchema } from "../../lib/vehicle";
import "../auth/auth.css";
export default function JoinPage(){
  const [ar,setAr]=useState(true);const [business,setBusiness]=useState<Workspace["business"]>();const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [access,setAccess]=useState("");const requestId=useRef("");
  const t=(en:string,arabic:string)=>ar?arabic:en;
  useEffect(()=>{const token=new URLSearchParams(location.search).get("access")||"";setAccess(token);fetch("/api/join?access="+encodeURIComponent(token),{cache:"no-store"}).then(async res=>{const data=await res.json();if(!res.ok)throw new Error(data.error);setBusiness(data.business);}).catch(e=>setError(e instanceof Error?e.message:"Check-in unavailable. Please ask reception."));},[]);
  useEffect(()=>{try{setAr(localStorage.getItem("ranna-language-v2")!=="en");}catch{}},[]);
  useEffect(()=>{document.documentElement.lang=ar?"ar":"en";document.documentElement.dir=ar?"rtl":"ltr";},[ar]);
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setError("");const fields=new FormData(e.currentTarget);const parsed=joinSchema.safeParse(Object.fromEntries(fields));if(!parsed.success){setError(t("Enter a valid phone number and a car model or license plate.","اكتب رقم موبايل صحيح وموديل العربية أو رقم اللوحة."));return;}setBusy(true);
    try {requestId.current ||= crypto.randomUUID();const res=await fetch("/api/join?access="+encodeURIComponent(access),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId:requestId.current,details:parsed.data})});const data=await res.json();if(!res.ok){requestId.current="";throw new Error(data.error);}rememberGuest(parsed.data);location.replace(data.url);}catch(e){setError(e instanceof Error?e.message:t("Connection interrupted. Retry safely with the same check-in.","الاتصال اتقطع. حاول تاني بنفس التسجيل."));}finally{setBusy(false);}}
  return <main className="auth-page"><header><Brand/><button className="btn secondary" onClick={()=>{setAr(!ar);try{localStorage.setItem("ranna-language-v2",ar?"en":"ar");}catch{}}}>{ar?"English":"العربية"}</button></header><section className="auth-card"><span className="eyebrow">{t("VEHICLE CHECK-IN","تسجيل العربية")}</span><h1>{business?t(business.name,business.nameAr||business.name):t("Welcome","أهلًا بيك")}</h1>{business&&<><p>{business.branch}</p><p>{t("Enter your details to join the waiting list. Keep your private ticket open to follow your turn.","سجّل بياناتك علشان تدخل قائمة الانتظار. احتفظ بتذكرتك الخاصة لمتابعة دورك.")}</p><form className="join-form" onSubmit={submit}><VehicleFields t={t} includeName/><small>{t("Your phone and vehicle details are shared with this centre’s authorized team to manage your visit. This does not subscribe you to marketing messages.","الموبايل وبيانات العربية متاحة لفريق المركز المصرح له لتنظيم زيارتك. التسجيل مش اشتراك في رسائل تسويقية.")}</small><LegalLinks t={t}/><button className="btn primary full" disabled={busy}>{busy?t("Checking in…","جاري التسجيل…"):t("Join waiting list","انضم لقائمة الانتظار")}</button></form></>}{error&&<p className="join-error" role="alert">{error}</p>}{!business&&!error&&<p role="status">{t("Loading check-in…","بنجهز التسجيل…")}</p>}</section></main>;
}
