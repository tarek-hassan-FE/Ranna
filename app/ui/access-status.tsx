"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {Clock,Mail,ShieldCheck} from "lucide-react";
import Brand from "./ranna-brand";
import {legal} from "../../lib/legal";
export default function AccessStatus({status}:{status:"pending"|"rejected"|"unverified"|"unavailable"}){
  const router=useRouter();const [error,setError]=useState('');
  useEffect(()=>{document.documentElement.lang='ar';document.documentElement.dir='rtl';if(status!=='pending')return;const timer=setInterval(()=>{if(document.visibilityState==='visible')router.refresh();},30000);return()=>clearInterval(timer);},[router,status]);
  async function signout(){const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'signout'})});if(r.ok)location.assign('/auth');else setError('مقدرناش نسجّل خروجك. حاول تاني.');}
  return <main className="creator-page"><header><Brand/><button className="btn secondary" onClick={()=>void signout()}>تسجيل الخروج</button></header><section className="creator-panel access-status" aria-labelledby="access-title">{status==='pending'?<Clock size={40} aria-hidden="true"/>:status==='unverified'?<Mail size={40} aria-hidden="true"/>:<ShieldCheck size={40} aria-hidden="true"/>}<h1 id="access-title">{status==='pending'?'طلبك مستني الموافقة':status==='rejected'?'طلب التجربة متوافقش عليه':status==='unverified'?'أكد إيميلك الأول':'الحساب لسه ملوش صلاحية دخول'}</h1><p>{status==='pending'?'إيميلك اتأكد وطلبك وصل لرنّة. هنراجع الطلب قبل ما تفتح مساحة نشاطك. التجربة 7 أيام هتبدأ مع أول دخول بعد الموافقة، مش من وقت التسجيل.':status==='rejected'?'رنّة راجعت طلبك ومقدرتش توافق عليه حاليًا. تقدر تتواصل معانا لو محتاج تستفسر. حسابك متمسحش.':status==='unverified'?'افتح رسالة التأكيد في إيميلك واتبع الرابط. لو الرسالة موصلتش، بص في الرسائل غير المرغوب فيها أو تواصل مع رنّة.':'لو أنت من فريق الشغل، اطلب من صاحب النشاط يضيف إيميلك. لو بتسجّل نشاط جديد، تواصل مع رنّة.'}</p>{status==='pending'&&<><button className="btn primary" onClick={()=>router.refresh()}>حدّث حالة الطلب</button><small>الصفحة بتراجع الحالة كل 30 ثانية وهي مفتوحة. بعد الموافقة هتدخل على نشاطك تلقائيًا.</small></>}<a className="btn secondary" href={'mailto:'+legal.contactEmail}>تواصل مع رنّة</a>{error&&<p className="creator-error" role="alert">{error}</p>}</section></main>;
}
