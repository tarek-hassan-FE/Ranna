"use client";
import {createContext,useContext,useId,useState,type ReactNode} from "react";
import {LockKeyhole} from "lucide-react";
import {usageWarning,planAllows,type PlanAccess} from "../../lib/entitlements";
import {planFeatures,type PlanFeature} from "../../lib/plans";
export const PlanOwnerContext=createContext(false);
export const PlanContext=createContext<PlanAccess|undefined>(undefined);
type T=(en:string,ar:string)=>string;
export function FeatureGate({t,children,feature}:{t:T;children:ReactNode;feature:PlanFeature}){
  const owner=useContext(PlanOwnerContext);const plan=useContext(PlanContext),id=useId();const [open,setOpen]=useState(false);
  if(planAllows(plan,feature))return children;
  return <section className={`feature-lock ${open?"expanded":""}`}><button type="button" className="upgrade-trigger" aria-describedby={id} aria-expanded={open} onClick={()=>setOpen(!open)}><LockKeyhole size={18}/>{t("Upgrade to unlock","رقّي الباقة لفتح الميزة")}</button><div className="upgrade-tooltip"><span id={id} role="tooltip">{t(planFeatures[feature].en,planFeatures[feature].ar)} · {feature==="reports"?t("Upgrade to Business.","رقّي لباقة الأعمال."):t("Upgrade to Growth or Business to get this feature.","رقّي لباقة النمو أو الأعمال لاستخدام الميزة.")}</span> {owner?<a href="/?view=settings-plan#business-plan">{t("Compare packages","قارن الباقات")}</a>:<p>{t("Ask the business owner to upgrade.","اطلب من صاحب النشاط يرقّي الباقة.")}</p>}</div><fieldset disabled inert className="locked-preview" aria-hidden="true">{children}</fieldset></section>;
}
export function PlanUsage({t,owner}:{t:T;owner:boolean}){
  const p=useContext(PlanContext);if(!p)return null;const warning=usageWarning(p);if(!warning)return null;
  return <aside className={`plan-usage ${warning||""}`} aria-label={t("Monthly ticket allowance","استهلاك التذاكر الشهري")}><div><b>{t("Monthly visits","الزيارات الشهرية")}: <bdi dir="ltr">{p.used.toLocaleString("en-GB")} / {p.limit.toLocaleString("en-GB")}</bdi></b><progress value={p.used} max={p.limit}/><small>{t("Resets ","يتجدد ")}{new Date(p.resetsAt).toLocaleDateString(t("en-GB","ar-EG-u-nu-latn"),{timeZone:"Africa/Cairo"})}</small></div>{warning&&<p role="status">{warning==="limit"?t("Limit reached. Finish current visits or upgrade to accept new ones.","وصلت للحد. كمّل الزيارات الحالية أو رقّي الباقة لاستقبال زيارات جديدة."):t("You have used 80% or more of this month’s allowance.","استهلكت 80٪ أو أكتر من حد الزيارات الشهري.")}{owner?<a className="btn secondary" href="/?view=settings-plan#business-plan">{t("Upgrade package","ترقية الباقة")}</a>:t(" Ask the owner to upgrade."," اطلب من صاحب النشاط ترقية الباقة.")}</p>}</aside>;
}
