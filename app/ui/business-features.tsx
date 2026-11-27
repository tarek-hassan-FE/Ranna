"use client";
import { withBranch } from "./branch-navigation";
import type {Command,Workspace} from "../../lib/model";
import {useContext} from "react";
import {planAllows} from "../../lib/entitlements";
import {promotionsEnabled} from "../../lib/vehicle";
import {PlanContext} from "./plan-access";

type Props={features: readonly Feature[]; owner: boolean; scope: string;state:Workspace;busy:boolean;run:(command:Command,message?:string)=>Promise<Workspace|null>;t:(en:string,ar:string)=>string};
type Feature = Extract<Command, { action: "feature.toggle" }>["feature"] | "waitlist";
export default function BusinessFeatures({state:s,busy,run,t,features,owner,scope}:Props){
 const plan=useContext(PlanContext);
 const rows=[
  {id:"services",en:"Service packages",ar:"باقات الخدمات",description:t("Let guests choose services, see prices and leave instructions. Configure your menu below.","العميل يختار الخدمات ويشوف أسعارها ويضيف تعليماته. جهّز القائمة هنا."),on:Boolean(s.business.servicesEnabled),capability:"services"},
  {id:"waitlist",en:"Waiting list",ar:"قائمة الانتظار",description:t("Let staff add guests to the queue.","خلّي الفريق يضيف عملاء للدور."),on:s.business.waitlist},
  {id:"pickup",en:"Direct pickup tickets",ar:"تذاكر الاستلام المباشرة",description:t("Create a ticket without joining the waiting queue.","إنشاء تذكرة مباشرة من غير الدخول في طابور الانتظار."),on:s.business.pickupEnabled!==false},
  {id:"join",en:"Entrance QR check-in",ar:"التسجيل بكود المدخل",description:t("Guests register themselves through the entrance QR.","العملاء يسجّلوا بياناتهم من كود المدخل."),on:Boolean(s.business.joinEnabled)},
  {id:"return",en:"Let guests join the queue and keep their keys",ar:"السماح للعميل يحجز دور ويحتفظ بالمفتاح",description:t("At the entrance, guests can keep their keys and return when called. When off, they must hand over their keys to check in by QR.","عند المدخل، العميل يقدر يحتفظ بالمفتاح ويرجع لما نناديه. لو الاختيار مقفول، لازم يسلّم المفتاح قبل التسجيل بالكود."),on:s.business.returnEnabled!==false},
  {id:"assignment",en:"Employee assignment & rotation",ar:"تعيين الموظفين وترتيب الدور",description:t("Assign work to employees and maintain their rotation. When off, staff start service manually without assignment.","تعيين العربيات للموظفين وتنظيم دورهم. عند الإيقاف الفريق يبدأ الخدمة يدويًا بدون تعيين."),on:s.business.assignmentEnabled!==false,capability:"assignment"},
  {id:"loyalty",en:"Loyalty program",ar:"برنامج الولاء",description:t("Enrollment, earning and redemption. Pausing preserves balances and history.","الاشتراك وجمع الزيارات واستبدال المكافآت. الإيقاف بيحافظ على الأرصدة والسجل."),on:s.business.loyalty,capability:"loyalty"},
  {id:"promotions",en:"Customer promotions",ar:"عروض العملاء",description:t("Show your saved offers on customer tickets and center pages during their scheduled dates. Save the offers in Promotions first.","عرض العروض المحفوظة على تذاكر العميل وصفحة المركز خلال مواعيدها. احفظ تفاصيلها في صفحة العروض الأول."),on:promotionsEnabled(s),capability:"promotions"},
 ] as const;
 return <section className="panel form-panel business-features"><h2>{t("Feature controls","تشغيل المميزات")}</h2><p className="workspace-scope">{scope}</p>{rows.filter(row=>features.includes(row.id)).map(row=>{const locked="capability" in row&&!planAllows(plan,row.capability)&&!row.on;return <div className="business-feature" key={row.id}><div><h3 id={`feature-${row.id}`}>{t(row.en,row.ar)}</h3><p id={`feature-${row.id}-description`}>{row.description}</p>{!owner&&!locked&&<small>{t("Only the owner can change this.","صاحب النشاط بس يقدر يغيّر الاختيار ده.")}</small>}{locked&&<small>{t("Available on Growth and above","متاحة من باقة النمو")} · <a className="text-link" href={withBranch("/?view=settings-plan#business-plan")}>{t("Compare packages","قارن الباقات")}</a></small>}</div><button type="button" role="switch" aria-checked={row.on} aria-labelledby={`feature-${row.id}`} aria-describedby={`feature-${row.id}-description`} className={`toggle ${row.on?"on":""}`} disabled={busy||locked||!owner} onClick={()=>void run(row.id === "waitlist" ? {action:"module.toggle",module:"waitlist",enabled:!row.on} : {action:"feature.toggle",feature:row.id,enabled:!row.on},t("Feature updated","اتحدّثت الميزة"))}><span/></button></div>})}</section>;
}
