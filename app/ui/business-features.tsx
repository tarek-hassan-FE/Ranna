"use client";
import type {Command,Workspace} from "../../lib/model";
import {useContext} from "react";
import {planAllows} from "../../lib/entitlements";
import {promotionsEnabled} from "../../lib/vehicle";
import {PlanContext} from "./plan-access";

type Props={state:Workspace;busy:boolean;run:(command:Command,message?:string)=>Promise<Workspace|null>;t:(en:string,ar:string)=>string};
export default function BusinessFeatures({state:s,busy,run,t}:Props){
 const plan=useContext(PlanContext);
 const rows=[
  {id:"services",en:"Service packages",ar:"باقات الخدمات",description:t("Let guests choose services, see prices and leave instructions. Configure your menu in Service packages.","العميل يختار الخدمات ويشوف أسعارها ويضيف تعليماته. جهّز القائمة من باقات الخدمات."),on:Boolean(s.business.servicesEnabled),capability:"services"},
  {id:"pickup",en:"Direct pickup tickets",ar:"تذاكر الاستلام المباشرة",description:t("Create a ticket without joining the waiting queue.","إنشاء تذكرة مباشرة من غير الدخول في طابور الانتظار."),on:s.business.pickupEnabled!==false},
  {id:"join",en:"Customer QR check-in",ar:"تسجيل العملاء من الكود",description:t("Guests register themselves through the entrance QR.","العملاء يسجّلوا بياناتهم من كود المدخل."),on:Boolean(s.business.joinEnabled)},
  {id:"return",en:"Leave and return when called",ar:"المغادرة والرجوع عند النداء",description:t("Guests may keep their keys and return when called. Otherwise, keys must be handed over before joining.","العميل يقدر يحتفظ بالمفتاح ويرجع لما نناديه. عند الإيقاف لازم يسلّم المفتاح قبل التسجيل."),on:s.business.returnEnabled!==false},
  {id:"assignment",en:"Employee assignment & rotation",ar:"تعيين الموظفين وترتيب الدور",description:t("Assign work to employees and maintain their rotation. When off, staff start service manually without assignment.","تعيين العربيات للموظفين وتنظيم دورهم. عند الإيقاف الفريق يبدأ الخدمة يدويًا بدون تعيين."),on:s.business.assignmentEnabled!==false,capability:"assignment"},
  {id:"loyalty",en:"Loyalty program",ar:"برنامج الولاء",description:t("Enrollment, earning and redemption. Pausing preserves balances and history.","الاشتراك وجمع الزيارات واستبدال المكافآت. الإيقاف بيحافظ على الأرصدة والسجل."),on:s.business.loyalty,capability:"loyalty"},
  {id:"promotions",en:"Customer promotions",ar:"عروض العملاء",description:t("Show your saved offers on customer tickets and center pages during their scheduled dates. Save the offers in Promotions first.","عرض العروض المحفوظة على تذاكر العميل وصفحة المركز خلال مواعيدها. احفظ تفاصيلها في صفحة العروض الأول."),on:promotionsEnabled(s),capability:"promotions"},
 ] as const;
 return <section className="panel form-panel business-features"><h2>{t("Flows & features","المسارات والمميزات")}</h2><p>{t("Only the owner can change these switches. The internal waiting queue stays available. Existing visits can finish.","صاحب النشاط بس يقدر يغيّر المفاتيح دي. طابور الانتظار الداخلي متاح دائمًا والزيارات الحالية تقدر تكمل.")}</p>{rows.map(row=>{const locked="capability" in row&&!planAllows(plan,row.capability)&&!row.on;return <div className="business-feature" key={row.id}><div><h3 id={`feature-${row.id}`}>{t(row.en,row.ar)}</h3><p id={`feature-${row.id}-description`}>{row.description}</p>{locked&&<small>{t("Available on Growth and above","متاحة من باقة النمو")} · <a className="text-link" href="/?view=settings-plan#business-plan">{t("Compare packages","قارن الباقات")}</a></small>}</div><button type="button" role="switch" aria-checked={row.on} aria-labelledby={`feature-${row.id}`} aria-describedby={`feature-${row.id}-description`} className={`toggle ${row.on?"on":""}`} disabled={busy||locked} onClick={()=>void run({action:"feature.toggle",feature:row.id,enabled:!row.on},t("Feature updated","اتحدّثت الميزة"))}><span/></button></div>})}</section>;
}
