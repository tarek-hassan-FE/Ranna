"use client";
import {createContext,useContext,useId,useState,type ReactNode} from "react";
import {LockKeyhole} from "lucide-react";
import {usageWarning,type PlanAccess} from "../../lib/entitlements";
export const PlanContext=createContext<PlanAccess|undefined>(undefined);
type T=(en:string,ar:string)=>string;
export function FeatureGate({t,children}:{t:T;children:ReactNode}){
  const plan=useContext(PlanContext),id=useId();const [open,setOpen]=useState(false);
  if(plan?.premium)return children;
  return <section className={`feature-lock ${open?"expanded":""}`}><button type="button" className="upgrade-trigger" aria-describedby={id} aria-expanded={open} onClick={()=>setOpen(!open)}><LockKeyhole size={18}/>{t("Upgrade to unlock","رقّي الباقة لفتح الميزة")}</button><div className="upgrade-tooltip"><span id={id} role="tooltip">{t("Upgrade to Growth or Business to get this feature.","رقّي لباقة النمو أو الأعمال لاستخدام الميزة.")}</span> <a href="/?view=settings#business-plan">{t("Compare packages","قارن الباقات")}</a></div><fieldset disabled inert className="locked-preview" aria-hidden="true">{children}</fieldset></section>;
}
export function PlanUsage({t,owner}:{t:T;owner:boolean}){
  const p=useContext(PlanContext);if(!p)return null;const warning=usageWarning(p);
  return <aside className={`plan-usage ${warning||""}`} aria-label={t("Monthly ticket allowance","استهلاك التذاكر الشهري")}><div><b>{t("Monthly visits","الزيارات الشهرية")}: <bdi dir="ltr">{p.used.toLocaleString(t("en","ar"))} / {p.limit.toLocaleString(t("en","ar"))}</bdi></b><progress value={p.used} max={p.limit}/><small>{t("Resets ","يتجدد ")}{new Date(p.resetsAt).toLocaleDateString(t("en-GB","ar-EG"),{timeZone:"Africa/Cairo"})}</small></div>{warning&&<p role="status">{warning==="limit"?t("Limit reached. Finish current visits or upgrade to accept new ones.","وصلت للحد. كمّل الزيارات الحالية أو رقّي الباقة لاستقبال زيارات جديدة."):t("You have used 80% or more of this month’s allowance.","استهلكت ٨٠٪ أو أكثر من حد الزيارات الشهري.")}{owner?<a className="btn secondary" href="/?view=settings#business-plan">{t("Upgrade package","ترقية الباقة")}</a>:t(" Ask the owner to upgrade."," اطلب من صاحب النشاط ترقية الباقة.")}</p>}</aside>;
}
