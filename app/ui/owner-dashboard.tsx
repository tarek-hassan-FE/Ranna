"use client";
import Link from "next/link";
import {withBranch} from "./branch-navigation";
import {useContext, type ReactNode} from "react";
import {planAllows} from "../../lib/entitlements";
import {PlanContext} from "./plan-access";
import OperationalAlerts from "./operational-alerts";
import type { Workspace } from "../../lib/model";
import { isVehicleBusiness } from "../../lib/vehicle";
import { dashboard } from "../../lib/dashboard";
type T=(en:string,ar:string)=>string;
export default function OwnerDashboard({state:s,t,go,owner=false,branchSetup}:{state:Workspace;t:T;owner?:boolean;branchSetup?:ReactNode;go:(view:"shift"|"cashier"|"counter"|"waitlist"|"settings-team"|"settings-shifts"|"guests", filter?: string)=>void}) {
  const assignmentAllowed=planAllows(useContext(PlanContext),"assignment");
  const vehicle = isVehicleBusiness(s);
  const availability = {
    free:t("Available","متاح"), busy:t("In service","في الخدمة"), break:t("On break","استراحة"),
    off:t("Off duty","خارج الشغل"), other_shift:t("Outside active shift","خارج الوردية النشطة"),
  };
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
  return <><div className="page-heading"><div><h1>{t("Branch overview","متابعة الفرع")}</h1><p>{s.business.branch} · {t("Today, Cairo time","النهارده، بتوقيت القاهرة")}</p></div>{vehicle && <Link className="btn secondary" href={withBranch("/?view=close")}>{t("Daily close","إغلاق اليوم")}</Link>}</div>
    {owner&&!vehicle&&!s.tickets.some(x=>x.phone)&&!s.guests.length&&<section className="panel owner-actions"><h2>{t("Finish branch setup","كمّل إعداد الفرع")}</h2><p>{t("Check in your first guest, or finish setting up the branch and its team.","سجّل أول عميل، أو كمّل إعداد الفرع والفريق.")}</p><div>{assignmentAllowed&&<button className="btn secondary" onClick={()=>go("settings-shifts")}>{t("Employees & shifts","الموظفين والورديات")}</button>}<button className="btn secondary" onClick={()=>go("settings-team")}>{t("Team access","صلاحيات الفريق")}</button><button className="btn primary" onClick={()=>go("cashier")}>{t("First ticket","أول تذكرة")}</button><Link className="text-link" href={withBranch("/?view=settings-home")}>{t("Open settings","افتح الإعدادات")}</Link></div></section>}
    {(d.pending > 0 || d.overdue > 0 || d.ready > 0) && <section className="panel owner-actions"><h2>{t("Needs attention","محتاج متابعة")}</h2><div>{d.pending > 0 && <button className="btn secondary" onClick={()=>vehicle ? go("shift","missing_details") : go("cashier")}>{t("Awaiting customer details","مستنيين بيانات العميل")}: {format(d.pending)}</button>}{d.overdue > 0 && <button className="btn secondary" onClick={()=>vehicle ? go("shift","arrival_expired") : go("waitlist")}>{t("Overdue arrivals","تأخروا عن مهلة الوصول")}: {format(d.overdue)}</button>}{d.ready > 0 && <button className="btn primary" onClick={()=>vehicle ? go("shift","ready") : go("counter")}>{t("Ready to hand over","جاهز للتسليم")}: {format(d.ready)}</button>}</div><p>{t("Arrivals today","تسجيلات اليوم")}: {format(d.arrivals)} · {t("No-shows today","مجاش اليوم")}: {format(d.noShows)}</p></section>}
    {branchSetup}
    <OperationalAlerts state={s} t={t}/>
    <div className="stats-grid owner-stats">{metrics.map(([label,value,detail])=><article className="stat-card" key={label}><span>{label}</span><strong>{value}</strong><p>{detail}</p></article>)}</div>
    <div className="owner-insights"><section className="panel owner-chart"><h2>{t("Arrivals and handovers today","التسجيلات والتسليمات النهارده")}</h2><p>{t("Arrivals","التسجيلات")} <i className="chart-key arrivals"/> · {t("Handovers","التسليمات")} <i className="chart-key completed"/></p><div className="bar-chart">{d.buckets.map(b=><div className="chart-bucket" key={b.hour}><div className="bar-pair" aria-hidden="true"><i className="arrivals" style={{height:`${b.arrivals/max*100}%`}}/><i className="completed" style={{height:`${b.completed/max*100}%`}}/></div><b dir="ltr">{format(b.hour)}–{format(b.hour+4)}</b><small>{format(b.arrivals)} / {format(b.completed)}</small><span className="sr-only">{t("Arrivals / handovers","التسجيلات / التسليمات")}</span></div>)}</div>{!d.arrivals&&!d.completed&&<p>{t("Activity will appear when customers check in.","الحركة هتظهر لما العملاء يسجلوا بياناتهم.")}</p>}</section>
    <section className="panel employee-summary"><h2>{t("Employee workload","توزيع شغل الموظفين")}</h2>{!d.employees.length&&<p>{t("Add employees in Settings to see their workload.","ضيف الموظفين من الإعدادات علشان تتابع توزيع الشغل.")}</p>}{d.employees.map(e=><div key={e.id}><b>{e.name}</b><span>{e.finishing?t("Finishing assigned car · outside active shift","بيخلّص عربية اتعيّنت له · خارج الوردية النشطة"):availability[e.status]}{e.assignment && <> · <bdi>{e.assignment}</bdi></>}</span><small>{t("Handovers today","تسليمات اليوم")}: {format(e.completed)}</small></div>)}</section></div>
    <p className="subtle-note">{t("Daily totals and timings use the recent operational history retained in this workspace, not a complete historical report. Linked waiting entries and service orders count as one arrival.","إحصائيات اليوم والمدد محسوبة من سجل التشغيل الأخير الموجود في مساحة العمل، مش تقرير تاريخي كامل. تسجيل الانتظار وطلب الخدمة المرتبط بيه بيتحسبوا زيارة واحدة.")}</p></>;
}
