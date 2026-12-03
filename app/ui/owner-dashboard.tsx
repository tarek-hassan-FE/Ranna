"use client";
import { CarName } from "./car-identity";
import {withBranch} from "./branch-navigation";
import {type ReactNode} from "react";
import OperationalAlerts from "./operational-alerts";
import type { Workspace } from "../../lib/model";
import { isVehicleBusiness } from "../../lib/vehicle";
import { dashboard } from "../../lib/dashboard";
import "./owner-dashboard.css";
import { shiftVisits, visitAttention } from "../../lib/shift-board";
import { attentionText } from "./my-shift";
type T=(en:string,ar:string)=>string;
export default function OwnerDashboard({state:s,t,go,branchSetup,dailyStats,weeklySummary}:{state:Workspace;t:T;branchSetup?:ReactNode;dailyStats?:ReactNode;weeklySummary?:ReactNode;go:(view:"shift"|"cashier"|"counter"|"waitlist", filter?: string)=>void}) {
  const vehicle = isVehicleBusiness(s);
  // Exceptions only, from the same rules the shift board uses; each one opens that car on the board.
  const attention = vehicle ? shiftVisits(s).flatMap(v=>visitAttention(s,v).map(kind=>({visit:v,kind}))) : [];
  const availability = {
    free:t("Available","متاح"), busy:t("In service","في الخدمة"), break:t("On break","استراحة"),
    off:t("Off duty","خارج الشغل"), other_shift:t("Outside active shift","خارج الوردية النشطة"),
  };
  const d=dashboard(s);const format=(n:number)=>n.toLocaleString(t("en-GB","ar-EG-u-nu-latn"));
  const max=Math.max(1,...d.buckets.flatMap(b=>[b.arrivals,b.completed]));
  // Three live numbers. Called cars are the front of the waiting line, as on the shift board.
  const now = [
    ["waiting", t("Waiting", "مستنيين"), d.waiting + d.called],
    ["in_service", t("In service", "في الخدمة"), d.inService],
    ["ready", t("Ready", "جاهزة"), d.ready],
  ] as const;
  const dailyTotals = [
    [t("Arrivals", "زيارات بدأت"), format(d.arrivals)],
    [t("Handovers", vehicle ? "عربيات اتسلّمت" : "طلبات اتسلّمت"), format(d.completed)],
    [t("No-shows", "ماجوش بعد النداء"), format(d.noShows)],
    [t("Median service time", "وسيط وقت الخدمة"), d.median === null ? "—" : t(`${format(d.median)} min`, `${format(d.median)} د`)],
  ];
  return <><div className="page-heading"><div><h1>{t("Branch overview","متابعة الفرع")}</h1><p>{s.business.branch} · {t("Today, Cairo time","النهارده، بتوقيت القاهرة")}</p></div></div>
    <section className="overview-now" aria-labelledby="branch-now">
      <h2 id="branch-now">{t("Branch right now","الفرع دلوقتي")}</h2>
      <div className="overview-now-grid">{now.map(([stage,label,value]) =>
        <button key={stage} type="button" className={`overview-now-tile stage-${stage}`} onClick={()=>vehicle ? go("shift",stage) : go(stage==="waiting" ? "waitlist" : stage==="ready" ? "counter" : "cashier")}>
          <span>{label}</span><b>{format(value)}</b>
        </button>)}</div>
      {d.waiting > 0 && <a className="text-link overview-wait" href={withBranch(vehicle ? "/?view=shift&id=waiting" : "/?view=waitlist")}>
        {t(`Longest wait ${format(d.longestWait)} min`, `أطول انتظار ${format(d.longestWait)} د`)}
      </a>}
    </section>
    {vehicle ? <section className="panel overview-attention" aria-labelledby="overview-attention">
      <h2 id="overview-attention">{t("Needs attention","محتاج متابعة")} {attention.length > 0 && <span>{format(attention.length)}</span>}</h2>
      {attention.length ? <ul>{attention.map(({visit:v,kind}) => <li key={v.id+kind}>
        <button type="button" className={`overview-attention-item ${kind}`} onClick={()=>go("shift","visit:"+v.id)}><b><CarName t={t} carModel={v.carModel} plate={v.plate}/></b><span>{attentionText(t,kind)}</span><small><bdi dir="ltr">{v.number}</bdi></small></button>
      </li>)}</ul> : <p className="subtle-note">{t("Nothing needs attention","مفيش حاجة محتاجة متابعة")}</p>}
    </section> : (d.pending > 0 || d.overdue > 0) && <section className="panel owner-actions"><h2>{t("Needs attention","محتاج متابعة")}</h2><div>{d.pending > 0 && <button className="btn secondary" onClick={()=>go("cashier")}>{t("Awaiting customer details","مستنيين بيانات العميل")}: {format(d.pending)}</button>}{d.overdue > 0 && <button className="btn secondary" onClick={()=>go("waitlist")}>{t("Overdue arrivals","تأخروا عن مهلة الوصول")}: {format(d.overdue)}</button>}</div></section>}
    {branchSetup}
    {!vehicle && <OperationalAlerts state={s} t={t}/>}
    <section className="overview-metrics" aria-labelledby="branch-today">
      <h2 id="branch-today">{t("Today’s summary","ملخص النهارده")}</h2>
      <dl className="overview-totals">{dailyTotals.map(([label,value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      )}</dl>
    </section>
    {weeklySummary}
    {dailyStats}
    <div className="owner-insights"><section className="panel owner-chart"><h2>{t("Arrivals and handovers today","التسجيلات والتسليمات النهارده")}</h2>{d.arrivals || d.completed ? <><p>{t("Arrivals","التسجيلات")} <i className="chart-key arrivals"/> · {t("Handovers","التسليمات")} <i className="chart-key completed"/></p><div className="bar-chart">{d.buckets.map(b=><div className="chart-bucket" key={b.hour}><div className="bar-pair" aria-hidden="true"><i className="arrivals" style={{height:`${b.arrivals/max*100}%`}}/><i className="completed" style={{height:`${b.completed/max*100}%`}}/></div><b dir="ltr">{format(b.hour)}–{format(b.hour+4)}</b><small>{format(b.arrivals)} / {format(b.completed)}</small><span className="sr-only">{t("Arrivals / handovers","التسجيلات / التسليمات")}</span></div>)}</div></> : <p>{t("Activity will appear when customers check in.","الحركة هتظهر لما العملاء يسجلوا بياناتهم.")}</p>}</section>
    <section className="panel employee-summary"><h2>{t("Employee workload","توزيع شغل الموظفين")}</h2>{!d.employees.length&&<p>{t("Add employees in Settings to see their workload.","ضيف الموظفين من الإعدادات علشان تتابع توزيع الشغل.")}</p>}{d.employees.map(e=><div key={e.id}><b>{e.name}</b><span>{e.finishing?t("Finishing assigned car · outside active shift","بيخلّص عربية اتعيّنت له · خارج الوردية النشطة"):availability[e.status]}{e.assignment && <> · <bdi>{e.assignment}</bdi></>}</span><small>{t("Handovers today","تسليمات اليوم")}: {format(e.completed)}</small></div>)}</section></div>
    <p className="subtle-note">{t("Daily totals and timings use the recent operational history retained in this workspace, not a complete historical report. Linked waiting entries and service orders count as one arrival.","إحصائيات اليوم والمدد محسوبة من سجل التشغيل الأخير الموجود في مساحة العمل، مش تقرير تاريخي كامل. تسجيل الانتظار وطلب الخدمة المرتبط بيه بيتحسبوا زيارة واحدة.")}</p></>;
}
