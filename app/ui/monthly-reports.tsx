"use client";
import { vehicleName } from "../../lib/vehicle-catalog";
import { branchFetch, withBranch } from "./branch-navigation";
import { useContext, useEffect, useRef, useState } from "react";
import { Download, LockKeyhole, Mail, RefreshCw } from "lucide-react";
import { PlanContext } from "./plan-access";
import { planAllows } from "../../lib/entitlements";
import { cairoDate } from "../../lib/cairo-time";
import { code, waitCode } from "../../lib/model";
import { servicePrice } from "../../lib/service-packages";
import { periodKind, periodOf, previousPeriod, reportMonth, serviceMinutes, validPeriod, visitCharged, type PeriodKind, type PeriodTotals, type ReportSummary, type Visit } from "../../lib/reports";
import { PlateNumber } from "./plate-number";
import Pagination from "./pagination";

type T = (en: string, ar: string) => string;
type Data = { summary: ReportSummary; totals: PeriodTotals; previousCars: number; generatedAt: string; snapshot: boolean; partial: boolean; settings: { email_enabled: boolean; captured_since: string }; emailConfigured: boolean; delivery: { status: string; sent_at: string | null } | null; visits: Visit[]; page: number; pages: number; count: number };

const quarters = () => { const list = [periodOf("quarter")]; while (list.length < 8) list.push(previousPeriod(list.at(-1)!)); return list; };

export default function MonthlyReports({ t, branch }: { branch?: string; t: T }) {
  const plan = useContext(PlanContext);
  // Report emails link to ?month=YYYY-MM.
  const [period, setPeriod] = useState(() => { const value = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("month"); return value && validPeriod(value) && value <= reportMonth() ? value : reportMonth(); });
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const visitsHeading = useRef<HTMLHeadingElement>(null);
  const paging = useRef(false);
  const allowed = planAllows(plan, "reports");
  const kind = periodKind(period);
  const ar = t("en", "ar") === "ar";
  useEffect(() => {
    if (!data || !paging.current) return;
    paging.current = false;
    const frame = requestAnimationFrame(() => {
      const heading = visitsHeading.current;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      const offset = (document.querySelector(".app-shell .topbar")?.getBoundingClientRect().bottom || 0) + 12;
      window.scrollTo({ top: Math.max(0, window.scrollY + heading.getBoundingClientRect().top - offset), behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [data]);
  useEffect(() => {
    if (!allowed) return;
    const abort = new AbortController();
    setLoading(true); setError("");
    branchFetch(`/api/reports?period=${period}&page=${page}`, { cache: "no-store", signal: abort.signal })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setData(d); })
      .catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Unavailable"); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [allowed, period, page, reload]);
  async function toggle() {
    if (!data) return;
    setSaving(true); setError("");
    try {
      const r = await branchFetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailEnabled: !data.settings.email_enabled }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setReload(n => n + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Unavailable"); } finally { setSaving(false); }
  }
  const choose = (next: string) => { if (!validPeriod(next) || next === period) return; setPeriod(next); setPage(1); setData(undefined); };
  const n = (value: number | null) => value === null ? "—" : value.toLocaleString("en-GB");
  const money = (piastres: number | null) => piastres === null ? "—" : <bdi>{servicePrice(piastres)} {t("EGP", "ج.م")}</bdi>;
  const status = (s: string) => ({ preparing: t("In service", "في الخدمة"), in_service: t("In service", "في الخدمة"), ready: t("Ready", "جاهز"), collected: t("Handed over", "اتسلّمت"), completed: t("Handed over", "اتسلّمت"), waiting: t("Waiting", "مستني دوره"), called: t("Called", "اتنادى عليه"), cancelled: t("Cancelled", "ملغي"), no_show: t("No show", "مجاش") }[s] || s);
  const quarterName = (q: string) => t(`Q${q.slice(6)} ${q.slice(0, 4)}`, `الربع ${q.slice(6)} · ${q.slice(0, 4)}`);
  const summary = data?.summary, totals = data?.totals;
  const delta = totals && data.previousCars ? Math.round((totals.cars - data.previousCars) / data.previousCars * 100) : null;
  const maxCars = Math.max(0, ...(totals?.trend ?? []).map(x => x.cars));
  const kinds: [PeriodKind, string][] = [["day", t("Day", "يوم")], ["month", t("Month", "شهر")], ["quarter", t("Quarter", "ربع سنة")]];
  const download = (format: string) => withBranch(`/api/reports?period=${period}&format=${format}`);
  const current = period === periodOf(kind);

  return <div className="monthly-reports"><header className="page-heading"><div>
    <h1>{t("Reports", "التقارير")}</h1>
    <p>{branch && <><bdi>{branch}</bdi> · </>}{t("Cairo time", "بتوقيت القاهرة")}</p>
  </div></header>
  {!allowed ? <section className="panel report-section"><LockKeyhole/><h2>{t("Monthly records on Business", "سجل شهري مع باقة الأعمال")}</h2><p>{t("Compare performance, review visits and download CSV reports.", "قارن أداء الشهور، راجع الزيارات، ونزّل تقارير CSV.")}</p><a className="btn primary" href={withBranch("/?view=settings-plan")}>{t("Upgrade to Business", "رقّي لباقة الأعمال")}</a></section> : <>
  <section className="panel report-section report-toolbar">
    <div className="report-kinds" role="group" aria-label={t("Report period", "فترة التقرير")}>{kinds.map(([id, label]) =>
      <button key={id} type="button" aria-pressed={id === kind} onClick={() => { if (id !== kind) choose(periodOf(id)); }}>{label}</button>)}</div>
    {kind === "day" && <label>{t("Report day", "يوم التقرير")}<input type="date" dir="ltr" min="2000-01-01" max={cairoDate(Date.now())} defaultValue={period} onChange={e => choose(e.target.value)}/></label>}
    {kind === "month" && <label>{t("Report month", "شهر التقرير")}<input type="month" dir="ltr" min="2000-01" max={reportMonth()} defaultValue={period} onChange={e => choose(e.target.value)}/></label>}
    {kind === "quarter" && <label>{t("Report quarter", "ربع السنة")}<select aria-label={t("Report quarter", "ربع السنة")} value={period} onChange={e => choose(e.target.value)}>{quarters().map(q => <option key={q} value={q}>{quarterName(q)}</option>)}</select></label>}
    <button type="button" className="btn secondary" disabled={loading} onClick={() => setReload(x => x + 1)}><RefreshCw size={18}/>{t("Refresh", "حدّث التقرير")}</button>
  </section>
  {error && <p role="alert" className="auth-error">{error}</p>}{loading && <p role="status">{t("Loading report…", "بنحمّل التقرير…")}</p>}
  {data && summary && totals && <>
  <section className="panel report-section" aria-labelledby="report-summary">
    <h2 id="report-summary">{t("Summary", "الملخص")}</h2>
    <dl className="report-metrics">
      <div><dt>{t("Cars handed over", "عربيات اتسلّمت")}</dt><dd>{n(totals.cars)}</dd></div>
      <div><dt>{t("Charged", "المطلوب من العملاء")}</dt><dd>{money(totals.revenue)}</dd></div>
      {totals.cost !== null && <><div><dt>{t("Cost of services", "تكلفة الخدمات")}</dt><dd>{money(totals.cost)}</dd></div>
      <div><dt>{t("Margin", "هامش الربح")}</dt><dd>{money(totals.margin)}</dd></div></>}
    </dl>
    <p className="subtle-note">{t("The amount due at handover. Customers pay you directly; Ranna doesn't process payments.", "المبلغ المطلوب عند التسليم. العميل بيدفع لك مباشرة، ورنّة مش بتحصّل فلوس.")}
      {totals.unpriced > 0 && <> {t(`Cars with no recorded amount: ${totals.unpriced}.`, `عربيات من غير مبلغ متسجّل: ${totals.unpriced}.`)}</>}</p>
    {totals.missingCost > 0 && totals.cost === null ? <p className="subtle-note">{t("Add what each service costs you in the service menu to see cost and margin for new visits.", "ضيف تكلفة كل خدمة من قائمة الخدمات علشان تشوف التكلفة وهامش الربح للزيارات الجديدة.")}</p>
      : totals.cost !== null && totals.costed < totals.cars && <p className="subtle-note">{t(`Cost and margin cover ${totals.costed} of ${totals.cars} cars. Cars without a saved cost or paid with a wash pass are left out.`, `التكلفة وهامش الربح محسوبين لـ ${totals.costed} من ${totals.cars} عربية، من غير العربيات اللي مالهاش تكلفة متسجّلة أو مدفوعة باشتراك غسيل.`)}</p>}
    <p className="subtle-note">{t("Cars compared with the previous period", "عدد العربيات مقارنة بالفترة اللي فاتت")}: {delta === null ? t("not enough previous data", "مفيش بيانات سابقة كفاية") : <bdi dir="ltr">{delta > 0 ? "+" : ""}{delta}%</bdi>}{current && <> {t("(this period is still in progress)", "(الفترة دي لسه مخلصتش)")}</>}</p>
  </section>
  <section className="panel report-section" aria-labelledby="report-services">
    <h2 id="report-services">{t("Most used services", "أكتر خدمات اتطلبت")}</h2>
    {totals.services.length ? <ol className="report-services">{totals.services.map(x => <li key={x.id}>
      <span><bdi>{x.title}</bdi></span><b>{t(x.cars === 1 ? "1 car" : `${x.cars} cars`, `${x.cars} عربية`)}</b>
      <i aria-hidden style={{ inlineSize: x.cars / totals.services[0].cars * 100 + "%" }}/>
    </li>)}</ol> : <p>{t("No services recorded for handed-over cars in this period.", "مفيش خدمات متسجّلة لعربيات اتسلّمت في الفترة دي.")}</p>}
  </section>
  <section className="panel report-section"><h2>{t("Cars over time", "حركة العربيات")}</h2>{maxCars > 0 && <div className={`report-bars is-${kind}`} role="img" aria-label={t("Cars handed over, by check-in time", "العربيات اللي اتسلّمت حسب وقت التسجيل")}>{totals.trend.map(x => <div key={x.label} title={`${x.label}: ${x.cars}`}><i style={{ height: x.cars / maxCars * 100 + "%" }}/><small>{kind === "quarter" ? x.label : Number(x.label.slice(-2))}</small></div>)}</div>}<p>{totals.peakHour ? t("Busiest arrival hour: ", "أكتر ساعة فيها تسجيلات: ") + totals.peakHour + ":00" : t("No arrivals recorded in this period.", "مفيش تسجيلات في الفترة دي.")}</p></section>
  <section className="panel report-section">
    <div className="report-table-heading"><h2 ref={visitsHeading} tabIndex={-1}>{t("Visit records", "سجل الزيارات")} · {n(data.count)}</h2>
      {data.count > 0 && <a className="btn secondary" download href={download("visits")}><Download size={18} aria-hidden/>{t("Download CSV", "نزّل CSV")}</a>}</div>
    {data.count > 0 ? <div className="report-table" tabIndex={0} role="region" aria-label={t("Visit records", "سجل الزيارات")}><table role="table">
      <thead><tr role="row">{[t("Car", "العربية"), t("Date", "التاريخ"), t("Services", "الخدمات"), t("Service time", "مدة الخدمة"), t("Charged", "المبلغ"), t("Status", "الحالة")].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{data.visits.map(v => { const minutes = serviceMinutes(v); return <tr role="row" key={v.kind + v.visitId}>
        <td role="cell"><b><bdi dir="ltr">{v.kind === "guest" ? waitCode(v.queueNumber ?? v.number) : code(v.number)}</bdi></b> <PlateNumber plate={v.plate}/>{v.carModel && <><br/>{vehicleName(v.carModel, ar)}</>}</td>
        <td role="cell"><bdi>{new Date(v.createdAt).toLocaleDateString("en-GB", { timeZone: "Africa/Cairo" })}</bdi></td>
        <td role="cell" className="report-cell-services"><bdi>{v.services?.items?.map(x => x.title).join(t(", ", "، ")) || "—"}</bdi></td>
        <td role="cell">{minutes === null ? "—" : t(`${minutes} min`, `${minutes} دقيقة`)}</td>
        <td role="cell">{money(visitCharged(v))}</td>
        <td role="cell">{status(v.status)}</td>
      </tr>; })}</tbody></table></div> : <p>{t("No retained visits in this period.", "مفيش زيارات محفوظة للفترة دي.")}</p>}
    <Pagination page={data.page} total={data.pages} onChange={next=>{if(!loading){paging.current=true;setPage(next);}}} t={t}/>
  </section>
  <section className="panel report-section" aria-labelledby="report-guests">
    <h2 id="report-guests">{t("Guests and times", "العملاء والمدد")}</h2>
    <dl className="overview-totals">{([
      [t("Unique guests", "عملاء مختلفين"), summary.uniqueGuests],
      [t("Returning visits", "زيارات متكررة"), summary.returningVisits],
      [t("No-shows", "عملاء مجوش"), summary.noShows],
      [t("Cancelled visits", "زيارات اتلغت"), summary.cancelled],
      [t("Median wait · min", "وسيط الانتظار · دقيقة"), summary.medianWait],
      [t("Median service · min", "وسيط الخدمة · دقيقة"), summary.medianService],
    ] as const).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{n(value)}</dd></div>)}</dl>
    <p className="subtle-note">{t("These count visits with a guest mobile number.", "الأرقام دي للزيارات اللي ليها رقم موبايل.")} {t("Timing samples: wait / service", "عدد الزيارات اللي ليها مدد مسجلة: انتظار / خدمة")}: {n(summary.waitSamples)} / {n(summary.serviceSamples)}.</p>
  </section>
  <section className="panel report-section"><h2>{t("More downloads", "ملفات تانية")}</h2><p>{t("Excel-compatible CSV. Visit records contain private contact details; share carefully.", "ملفات CSV بتفتح في Excel. سجل الزيارات فيه بيانات تواصل خاصة؛ شاركه بحرص.")}</p><div className="report-downloads">{[["performance", t("Performance", "الأداء")], ["employees", t("Employee performance", "أداء الموظفين")]].map(([format, label]) => <a className="btn secondary" key={format} download href={download(format)}><Download size={18} aria-hidden/>{label}</a>)}</div></section>
 <section className="panel report-section"><div className="report-email-heading"><div><h2><Mail size={19}/>{t('Monthly email','إيميل كل شهر')}</h2><p>{t('Send the performance CSV to your verified owner email. Guest details stay behind sign-in.','ابعت ملف أداء الشهر لإيميل صاحب النشاط المؤكد. تفاصيل العملاء بتفضل محتاجة تسجيل دخول.')}</p></div><button type="button" className={`toggle ${data.settings.email_enabled?'on':''}`} role="switch" aria-checked={data.settings.email_enabled} aria-label={t('Monthly report emails','إيميل التقرير الشهري')} disabled={saving||(!data.emailConfigured&&!data.settings.email_enabled)} onClick={toggle}><span/></button></div>{!data.emailConfigured&&<p>{t('Email setup is pending. CSV downloads already work.','إعداد إرسال الإيميل لسه مخلصش. تقدر تنزّل ملفات CSV دلوقتي.')}</p>}{kind==='month'&&<p>{t('Delivery: ','حالة الإرسال: ')}{data.delivery?({sent:t('Sent','اتبعت'),failed:t('Retry pending','في انتظار محاولة تانية'),sending:t('Sending','جاري الإرسال'),pending:t('Pending','في الانتظار'),uncertain:t('Needs support review','محتاج مراجعة الدعم')}[data.delivery.status]||'—'):t('No delivery for this month','مفيش إرسال للشهر ده')}</p>}</section>
  <div className="report-notice">{data.partial && <p>{t("Partial history: older visits may be missing. Reliable capture started on ", "السجل مش كامل: زيارات قديمة ممكن تكون ناقصة. التسجيل المستمر بدأ يوم ")}<bdi>{new Date(data.settings.captured_since).toLocaleDateString("en-GB", { timeZone: "Africa/Cairo" })}</bdi>.</p>}<p>{t("Visits count in the period they checked in, with their latest status. Generated ", "الزيارة بتتحسب في فترة تسجيلها، بآخر حالة ليها. اتعمل التقرير يوم ")}<bdi>{new Date(data.generatedAt).toLocaleString("en-GB", { timeZone: "Africa/Cairo" })}</bdi>.</p></div>
  </>}
  </>}
  </div>;
}
