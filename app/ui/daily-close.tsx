"use client";

import {useEffect,useState} from "react";
import {cairoDate} from "../../lib/cairo-time";
import {closeLanes,type CloseLane,type DailyClose as Summary} from "../../lib/daily-close";
import {code,waitCode} from "../../lib/model";
import {servicePrice} from "../../lib/service-packages";
import {branchFetch,withBranch} from "./branch-navigation";
import Pagination from "./pagination";

type Translate = (en:string, ar:string)=>string;

export default function DailyClose({branch,t}:{branch:string;t:Translate}) {
  const [day,setDay] = useState(()=>cairoDate(Date.now()));
  const [lane,setLane] = useState<CloseLane>("all");
  const [page,setPage] = useState(1);
  const [refresh,setRefresh] = useState(0);
  const [data,setData] = useState<Summary>();
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);

  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const query = new URLSearchParams({day,lane,page:String(page)});
    branchFetch("/api/daily-close?"+query,{cache:"no-store",signal:controller.signal},branch)
      .then(async response=>{
        const value = await response.json();
        if (!response.ok) throw new Error(value.error);
        if (!controller.signal.aborted) setData(value);
      })
      .catch(failure=>{if(!controller.signal.aborted)setError(failure.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[branch,day,lane,page,refresh]);

  const labels = {
    all:t("All visits","كل الزيارات"), completed:t("Completed","اتسلّمت"), skipped:t("Skipped","اتخطّت"),
    cancelled:t("Cancelled","اتلغت"), outstanding:t("Outstanding","لسه مفتوحة"),
  };
  const stages:Record<string,string> = {
    waiting:t("Waiting","في الانتظار"), called:t("Called","اتنادى"), in_service:t("In service","في الخدمة"),
    preparing:t("In service","في الخدمة"), ready:t("Ready","جاهزة"),
  };
  const money = (amount:number) => <bdi>{servicePrice(amount)} {t("EGP","ج.م")}</bdi>;
  const summary = data?.day===day ? data : undefined;

  return <div className="daily-close">
    <div className="page-heading"><div><h1>{t("Daily close","إغلاق اليوم")}</h1>
      <p>{summary?.branch} {summary?.branch && "· "} {t("Cairo time","بتوقيت القاهرة")}</p>
    </div></div>
    <section className="panel form-panel">
      <div className="panel-heading">
        <label>{t("Report date","تاريخ التقرير")}<input type="date" dir="ltr" value={day} max={cairoDate(Date.now())}
          onChange={event=>{if(event.target.value){setDay(event.target.value);setPage(1);}}}/></label>
        <button type="button" className="btn secondary" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>{t("Refresh","حدّث")}</button>
      </div>
      {summary?.today && <p>{t("Active shift","الوردية النشطة")} · {summary.activeShift || t("All employees","كل الموظفين")}</p>}
      {loading && <p role="status">{t("Loading daily close…","بنحمّل إغلاق اليوم…")}</p>}
      {error && <p role="alert">{error}</p>}
    </section>

    {summary && <>
      <div className="stats-grid owner-stats">
        {(["completed","skipped","cancelled","outstanding"] as const).filter(key=>key!=="outstanding"||summary.today).map(key=>
          <article className="stat-card" key={key}><span>{labels[key]}</span><strong>{summary.totals[key]}</strong></article>)}
      </div>
      <section className="panel form-panel">
        <h2>{t("Payments and prepaid washes","الدفع واشتراكات الغسيل")}</h2>
        <dl className="close-totals">
          <div><dt>{t("Pass payments recorded at this branch","مدفوعات الاشتراكات المسجّلة في الفرع ده")}</dt><dd>{money(summary.passes.received)} · {t(`${summary.passes.sold} sold`,`${summary.passes.sold} اشتراك اتبيع`)}</dd></div>
          <div><dt>{t("Pass usage at this branch","استخدام الاشتراكات في الفرع ده")}</dt><dd>{t(`${summary.passes.redeemed} used · ${summary.passes.released} returned`,`${summary.passes.redeemed} اتخصمت · ${summary.passes.released} رجعت`)}</dd></div>
          <div><dt>{t("Service value covered by passes","سعر الخدمات اللي غطّتها الاشتراكات")}</dt><dd>{money(summary.passes.coverage)}</dd></div>
          <div><dt>{t("Due at completed handovers · receipt unconfirmed","المطلوب عند التسليمات المكتملة · الاستلام غير مؤكّد")}</dt><dd>{money(summary.totals.completedDue)}</dd></div>
          {summary.today && <div><dt>{t("Quoted balance on open visits","المطلوب حسب الأسعار المسجّلة للزيارات المفتوحة")}</dt><dd>{money(summary.totals.outstandingDue)}</dd></div>}
          <div><dt>{t("Visits with an unknown amount","زيارات بمبلغ غير معروف")}</dt><dd>{summary.totals.unknown}</dd></div>
        </dl>
        <p className="subtle-note">{t("Pass coverage is separate from payments received. Confirm visit payments in your till or payment system.","تغطية الاشتراك منفصلة عن المدفوعات اللي استلمتها. أكّد مدفوعات الزيارات في الكاشير أو نظام الدفع.")}</p>
      </section>
      <section className="panel form-panel">
        <div className="panel-heading"><h2>{t("Visit activity","حركة الزيارات")}</h2>
          <label>{t("Show visits","اعرض الزيارات")}<select value={lane} onChange={event=>{setLane(event.target.value as CloseLane);setPage(1);}}>
            {closeLanes.map(key=><option key={key} value={key}>{labels[key]}</option>)}
          </select></label>
        </div>
        {!summary.today && <p className="subtle-note">{t("Past dates show terminal activity. Open visits are shown on today's report.","الأيام السابقة بتعرض الزيارات اللي انتهت. الزيارات المفتوحة بتظهر في تقرير النهارده.")}</p>}
        {summary.totals.approximate>0 && <p className="subtle-note">{t("Some older skips or cancellations use the call or check-in date because the action time was unavailable.","بعض حالات التخطي أو الإلغاء القديمة محسوبة بتاريخ النداء أو التسجيل لأن وقت الإجراء مش متاح.")}</p>}
        {!summary.visits.length && <p>{t("No visits match this date and filter.","مفيش زيارات مطابقة للتاريخ والتصفية.")}</p>}
        <ul className="staff-list close-visits">
          {summary.visits.map(visit=>{
            const label = visit.kind==="guest" ? waitCode(visit.number) : code(visit.number);
            const target = visit.disposition==="outstanding" ? "shift" : "waitlist";
            return <li key={visit.kind+visit.id+visit.disposition}>
              <div><b><bdi>{label}</bdi> {visit.plate && <bdi>{visit.plate}</bdi>}</b>
                <small>{visit.disposition==="outstanding" ? stages[visit.status] : labels[visit.disposition]} · {new Date(visit.at).toLocaleTimeString(t("en-GB","ar-EG"),{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"})}</small>
                {visit.passState==="released" && <small>{t("Pass wash returned","غسلة الاشتراك رجعت")}</small>}
              </div>
              <div>
                {visit.quoted!==null && <small>{t("Quoted","السعر المسجّل")} · {money(visit.quoted)}</small>}
                {visit.covered!==null && <small>{t("Pass coverage","الاشتراك بيغطي")} · {money(visit.covered)}</small>}
                {(visit.disposition==="completed" || visit.disposition==="outstanding") && <small>{visit.due===null
                  ? t("Amount unknown","المبلغ غير معروف") : <>{t("Due before payment","المطلوب قبل الدفع")} · {money(visit.due)}</>}</small>}
              </div>
              <a className="text-link" href={withBranch("/?view="+target+"&id="+encodeURIComponent("visit:"+visit.id),branch)}>
                {visit.disposition==="outstanding" ? t("Open in My shift","افتح في ورديتي") : t("Find in visit history","دوّر في سجل الزيارات")}
              </a>
            </li>;
          })}
        </ul>
        <Pagination page={page} total={Math.max(1,Math.ceil(summary.count/20))} onChange={setPage} t={t}/>
      </section>
    </>}
  </div>;
}
