"use client";
import { useEffect,useState,type FormEvent } from "react";
import Brand from "../ui/ranna-brand";
import "./auth.css";
export default function AuthPage(){
  const [ar,setAr]=useState(false);const [mode,setMode]=useState("signin");
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");const [error,setError]=useState("");
  const t=(en:string,arabic:string)=>ar?arabic:en;
  useEffect(()=>{if(new URLSearchParams(location.search).get("reset")==="1")setMode("password");if(new URLSearchParams(location.search).has("error"))setError("This confirmation link is invalid or expired. رابط التأكيد غير صالح أو منتهي.");},[]);
  useEffect(()=>{document.documentElement.lang=ar?"ar":"en";document.documentElement.dir=ar?"rtl":"ltr";},[ar]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");setMessage("");
    const form=new FormData(e.currentTarget);
    try{
      const res=await fetch("/api/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:mode,email:mode==="password"?undefined:form.get("email"),password:mode==="recover"?undefined:form.get("password")})});
      const data=await res.json();if(!res.ok)throw new Error(data.error);
      if(mode==="signin"||mode==="password"){location.assign("/?view=overview");return;}
      setMessage(data.message);
    }catch(e){setError(e instanceof Error?e.message:t("Unable to connect. Please retry.","تعذّر الاتصال. حاول تاني."));}finally{setBusy(false);}
  }
  return <main className="auth-page"><header><Brand/><button className="btn secondary" onClick={()=>setAr(!ar)}>{ar?"English":"العربية"}</button></header><section className="auth-card"><span className="eyebrow">RANNA · رنّة</span><h1>{mode==="signup"?t("Join your workspace","انضم لمساحة العمل"):mode==="recover"?t("Recover your account","استرجع حسابك"):mode==="password"?t("Choose a new password","اختار كلمة مرور جديدة"):t("Welcome back.","أهلًا بيك.")}</h1><p>{t("A clearer queue starts here. Owners and invited team members sign in below.","طابور أوضح بيبدأ هنا. الدخول لأصحاب الأنشطة وأعضاء الفريق المدعوين.")}</p><form onSubmit={submit}>{mode!=="password"&&<label>{t("Email","البريد الإلكتروني")}<input type="email" dir="ltr" name="email" autoComplete="email" required maxLength={254}/></label>}{mode!=="recover"&&<label>{t("Password · at least 12 characters","كلمة المرور · ١٢ حرف على الأقل")}<input type="password" name="password" minLength={12} maxLength={128} autoComplete={mode==="signin"?"current-password":"new-password"} required/></label>}<button className="btn primary full" disabled={busy}>{busy?t("Please wait…","لحظة…"):mode==="signup"?t("Create account","اعمل حساب"):mode==="recover"?t("Send recovery link","ابعت رابط الاسترجاع"):mode==="password"?t("Save password","احفظ كلمة المرور"):t("Sign in","تسجيل الدخول")}</button></form>{error&&<p role="alert" className="auth-error">{error}</p>}{message&&<p role="status">{message}</p>}<div className="auth-links">{mode!=="signin"&&<button onClick={()=>{setMode("signin");setError("");setMessage("");}}>{t("Back to sign in","رجوع لتسجيل الدخول")}</button>}{mode==="signin"&&<><button onClick={()=>setMode("signup")}>{t("Invited? Create your account","عندك دعوة؟ اعمل حسابك")}</button><button onClick={()=>setMode("recover")}>{t("Forgot password?","نسيت كلمة المرور؟")}</button></>}</div><small>{t("Customers do not need an account. Open the link provided with your ticket.","العميل مش محتاج حساب. افتح الرابط اللي وصلك مع تذكرتك.")}</small></section></main>;
}
