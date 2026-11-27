"use client";
import { withBranch } from "./branch-navigation";
import {createContext,useContext,useId,useState,type ReactNode} from "react";
import {LockKeyhole} from "lucide-react";
import {planAllows,type PlanAccess} from "../../lib/entitlements";
import {planFeatures,type PlanFeature} from "../../lib/plans";
export const PlanOwnerContext=createContext(false);
export const PlanContext=createContext<PlanAccess|undefined>(undefined);
type T=(en:string,ar:string)=>string;
export function FeatureGate({t,children,feature}:{t:T;children:ReactNode;feature:PlanFeature}){
  const owner=useContext(PlanOwnerContext);const plan=useContext(PlanContext),id=useId();const [open,setOpen]=useState(false);
  if(planAllows(plan,feature))return children;
  return <section className={`feature-lock ${open?"expanded":""}`}><button type="button" className="upgrade-trigger" aria-describedby={id} aria-expanded={open} onClick={()=>setOpen(!open)}><LockKeyhole size={18}/>{t("Upgrade to unlock","رقّي الباقة لفتح الميزة")}</button><div className="upgrade-tooltip"><span id={id} role="tooltip">{t(planFeatures[feature].en,planFeatures[feature].ar)} · {feature==="reports"?t("Upgrade to Business.","رقّي لباقة الأعمال."):t("Upgrade to Growth or Business to get this feature.","رقّي لباقة النمو أو الأعمال لاستخدام الميزة.")}</span> {owner?<a href={withBranch("/?view=settings-plan#business-plan")}>{t("Compare packages","قارن الباقات")}</a>:<p>{t("Ask the business owner to upgrade.","اطلب من صاحب النشاط يرقّي الباقة.")}</p>}</div><fieldset disabled inert className="locked-preview" aria-hidden="true">{children}</fieldset></section>;
}
