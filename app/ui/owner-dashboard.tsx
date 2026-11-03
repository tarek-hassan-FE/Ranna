"use client";
import {useContext} from "react";
import {planAllows} from "../../lib/entitlements";
import {PlanContext} from "./plan-access";
import OperationalAlerts from "./operational-alerts";
import GuestInsights from "./guest-insights";
import type { Workspace } from "../../lib/model";
import { dashboard } from "../../lib/dashboard";
type T=(en:string,ar:string)=>string;
export default function OwnerDashboard({state:s,t,go,owner=false}:{state:Workspace;t:T;owner?:boolean;go:(view:"cashier"|"counter"|"waitlist"|"settings-team"|"settings-shifts"|"guests")=>void}) {
  const assignmentAllowed=planAllows(useContext(PlanContext),"assignment");
  const d=dashboard(s);const format=(n:number)=>n.toLocaleString(t("en-GB","ar-EG-u-nu-latn"));
  const max=Math.max(1,...d.buckets.flatMap(b=>[b.arrivals,b.completed]));
  const metrics=[
    [t("Waiting / called","مستني دوره / تم النداء"),`${format(d.waiting)} / ${format(d.called)}`,t("Reception queue","طابور الاستقبال")],
    [t("In service","في الخدمة"),format(d.inService),t("Confirmed vehicles","عربيات مسجلة")],
    [t("Ready for pickup","جاهز للاستلام"),format(d.ready),t("Awaiting handover","مستنيين التسليم")],
    [t("Completed today","تم تسليمها اليوم"),format(d.completed),t("Confirmed handovers","عمليات تسليم مؤكدة")],
    [t("Median service time today","وسيط مدة الخدمة اليوم"),d.median===null?"—":`${format(d.median)} ${t("min","د")}`,t("From service order to ready","من إنشاء طلب الخدمة لحد الجاهزية")],
    [t("Longest current wait","أطول انتظار حالي"),`${format(d.longestWait)} ${t("min","د")}`,t("Before calling the customer","قبل نداء العميل")],
  ];
  return <><div className="page-heading"><div><span className="eyebrow">{t("TODAY AT YOUR CENTER","النهارده في مركزك")}</span><h1>{t("Your operations today","متابعة شغل المركز")}</h1><p>{t("Live workload and today's recorded activity · Cairo time","ضغط الشغل الحالي وحركة اليوم المسجلة · بتوقيت القاهرة")}</p></div></div>
    {owner&&!s.tickets.some(x=>x.phone)&&!s.guests.length&&<section className="panel owner-actions"><h2>{t("Get ready for your first vehicle","جهّز المركز لأول عربية")}</h2><p>{t("Employee records manage rotation; team accounts control who can sign in. Add your team, then create a QR ticket for your first guest. Rotation is available on Growth and Business.","سجل الموظفين بينظّم الدور، وحسابات الفريق بتحدد مين يدخل النظام. ضيف فريقك وبعدين اعمل تذكرة بكود لأول عميل. دور الموظفين متاح في باقة النمو والأعمال.")}</p><div>{assignmentAllowed&&<button className="btn secondary" onClick={()=>go("settings-shifts")}>{t("1. Employees & shifts","1. الموظفين والورديات")}</button>}<button className="btn secondary" onClick={()=>go("settings-team")}>{t("2. Team access","2. صلاحيات الفريق")}</button><button className="btn primary" onClick={()=>go("cashier")}>{t("3. First ticket","3. أول تذكرة")}</button></div></section>}<div className="stats-grid owner-stats">{metrics.map(([label,value,detail])=><article className="stat-card" key={label}><span>{label}</span><strong>{value}</strong><p>{detail}</p></article>)}</div>
    <section className="panel owner-actions"><h2>{t("Needs attention","محتاج متابعة")}</h2><div><button className="btn secondary" onClick={()=>go("cashier")}>{t("Awaiting customer details","مستنيين بيانات العميل")}: {format(d.pending)}</button><button className="btn secondary" onClick={()=>go("waitlist")}>{t("Overdue arrivals","تأخروا عن مهلة الوصول")}: {format(d.overdue)}</button><button className="btn primary" onClick={()=>go("counter")}>{t("Ready to hand over","جاهز للتسليم")}: {format(d.ready)}</button></div><p>{t("Arrivals today","تسجيلات اليوم")}: {format(d.arrivals)} · {t("No-shows today","مجاش اليوم")}: {format(d.noShows)}</p></section>
    <OperationalAlerts state={s} t={t}/><div className="owner-insights"><section className="panel owner-chart"><h2>{t("Arrivals and handovers today","التسجيلات والتسليمات النهارده")}</h2><p>{t("Arrivals","التسجيلات")} <i className="chart-key arrivals"/> · {t("Handovers","التسليمات")} <i className="chart-key completed"/></p><div className="bar-chart">{d.buckets.map(b=><div className="chart-bucket" key={b.hour}><div className="bar-pair" aria-hidden="true"><i className="arrivals" style={{height:`${b.arrivals/max*100}%`}}/><i className="completed" style={{height:`${b.completed/max*100}%`}}/></div><b dir="ltr">{format(b.hour)}–{format(b.hour+4)}</b><small>{format(b.arrivals)} / {format(b.completed)}</small><span className="sr-only">{t("Arrivals / handovers","التسجيلات / التسليمات")}</span></div>)}</div>{!d.arrivals&&!d.completed&&<p>{t("Activity will appear when customers check in.","الحركة هتظهر لما العملاء يسجلوا بياناتهم.")}</p>}</section>
    <section className="panel employee-summary"><h2>{t("Employee workload","توزيع شغل الموظفين")}</h2>{!d.employees.length&&<p>{t("Add employees in Settings to see their workload.","ضيف الموظفين من الإعدادات علشان تتابع توزيع الشغل.")}</p>}{d.employees.map(e=><div key={e.id}><b>{e.name}</b><span>{e.busy?t("In service","مشغول"):e.availability==="available"?t("Available","متاح"):e.availability==="break"?t("On break","استراحة"):t("Off duty","خارج العمل")}</span><small>{t("Handovers today","تسليمات اليوم")}: {format(e.completed)}</small></div>)}</section></div>
    {owner&&<GuestInsights t={t} openDirectory={()=>go("guests")}/>}
    <p className="subtle-note">{t("Daily totals and timings use the recent operational history retained in this workspace, not a complete historical report. Linked waiting entries and service orders count as one arrival.","إحصائيات اليوم والمدد محسوبة من سجل التشغيل الأخير الموجود في مساحة العمل، مش تقرير تاريخي كامل. تسجيل الانتظار وطلب الخدمة المرتبط بيه بيتحسبوا زيارة واحدة.")}</p></>;
}
