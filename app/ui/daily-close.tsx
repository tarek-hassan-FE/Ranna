"use client";

import {CallCustomer, CarName, carRef} from "./car-identity";
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { cairoDate } from "../../lib/cairo-time";
import { closeLanes, type CloseLane, type CloseVisit, type DailyClose } from "../../lib/daily-close";
import { code, waitCode, type Command, type Workspace } from "../../lib/model";
import { servicePrice } from "../../lib/service-packages";
import { branchFetch, withBranch } from "./branch-navigation";
import Pagination, { usePage } from "./pagination";

type Translate = (en: string, ar: string) => string;
type ActivityProps = { state: Workspace; role?: string; t: Translate; run: (command: Command, message?: string) => Promise<Workspace | null>; busy: boolean };

function useDailyReport(branch: string, day: string, lane: CloseLane, page: number) {
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: DailyClose; error?: string }>();
  const query = new URLSearchParams({day, lane, page: String(page)}).toString();
  const key = JSON.stringify([branch, query, refresh]);

  useEffect(() => {
    const controller = new AbortController();
    branchFetch("/api/daily-close?" + query, {cache: "no-store", signal: controller.signal}, branch)
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) setResult({key, data});
      })
      .catch(error => {
        if (!controller.signal.aborted) setResult({key, error: error.message});
      });
    return () => controller.abort();
  }, [branch, key, query]);

  return {
    data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    loading: result?.key !== key,
    refresh: () => setRefresh(n => n + 1),
  };
}

function ReportControls({day, setDay, report, t}: {
  day: string; setDay: (day: string) => void; report: ReturnType<typeof useDailyReport>; t: Translate;
}) {
  return <div className="daily-report-controls">
    <label>{t("Report date", "تاريخ التقرير")}
      <input type="date" dir="ltr" value={day} max={cairoDate(Date.now())}
        onChange={event => { if (event.target.value) setDay(event.target.value); }}/>
    </label>
    <button type="button" className="btn secondary" disabled={report.loading} onClick={report.refresh}>
      <RefreshCw size={16} aria-hidden/>{t("Refresh", "حدّث")}
    </button>
  </div>;
}

function ReportStatus({report, t}: {report: ReturnType<typeof useDailyReport>; t: Translate}) {
  if (report.loading) return <p role="status">{t("Loading report…", "بنحمّل التقرير…")}</p>;
  if (report.error) return <p role="alert">{report.error}</p>;
  return null;
}

function visitLabels(t: Translate) {
  return {
    all: t("All visits", "كل الزيارات"),
    completed: t("Handed over", "اتسلّمت"),
    skipped: t("Skipped", "اتخطّت"),
    cancelled: t("Cancelled", "اتلغت"),
    outstanding: t("Open", "لسه مفتوحة"),
  };
}
const money = (amount: number, t: Translate) => <bdi>{servicePrice(amount)} {t("EGP", "ج.م")}</bdi>;

export function DailyStats({branch, t}: {branch: string; t: Translate}) {
  const [day, setDay] = useState(() => cairoDate(Date.now()));
  const report = useDailyReport(branch, day, "all", 1);
  const data = report.data;
  const labels = visitLabels(t);
  const stats = data && (["completed", "skipped", "cancelled", "outstanding"] as const)
    .filter(status => status !== "outstanding" || data.today);

  return <section className="panel form-panel daily-report" aria-labelledby="daily-stats">
    <div className="daily-report-heading">
      <div><h2 id="daily-stats">{t("Daily totals", "إجماليات اليوم")}</h2>
        <p className="subtle-note">{t("Cairo time", "بتوقيت القاهرة")}{data?.today && data.activeShift ? " · " + data.activeShift : ""}</p>
      </div>
      <ReportControls day={day} setDay={setDay} report={report} t={t}/>
    </div>
    <ReportStatus report={report} t={t}/>
    {data && <>
      <dl className="daily-report-counts">{stats?.map(status =>
        <div key={status}><dt>{labels[status]}</dt><dd>{data.totals[status]}</dd></div>
      )}</dl>
      <h3>{t("Payments and wash passes", "الدفع واشتراكات الغسيل")}</h3>
      <dl className="overview-totals">
        <div><dt>{t("Wash pass payments received", "مدفوعات الاشتراكات المستلمة")}</dt>
          <dd>{money(data.passes.received, t)} · {t(`${data.passes.sold} sold`, `${data.passes.sold} اتباعوا`)}</dd></div>
        <div><dt>{t("Wash pass activity", "حركة اشتراكات الغسيل")}</dt>
          <dd>{t(`${data.passes.redeemed} used · ${data.passes.released} returned`, `${data.passes.redeemed} اتخصمت · ${data.passes.released} رجعت`)}</dd></div>
        <div><dt>{t("Service value covered by passes", "قيمة الخدمات اللي غطّاها الاشتراك")}</dt><dd>{money(data.passes.coverage, t)}</dd></div>
        <div><dt>{t("Due at completed handovers", "المطلوب عند التسليمات المكتملة")} <small>{t("Payment unconfirmed", "الدفع مش مؤكّد")}</small></dt>
          <dd>{money(data.totals.completedDue, t)}</dd></div>
        {data.today && <div><dt>{t("Quoted balance on open visits", "المطلوب حسب الأسعار المسجّلة للزيارات المفتوحة")}</dt><dd>{money(data.totals.outstandingDue, t)}</dd></div>}
        <div><dt>{t("Visits with an unknown amount", "زيارات بمبلغ غير معروف")}</dt><dd>{data.totals.unknown}</dd></div>
      </dl>
    </>}
  </section>;
}

type ActivityVisit = Pick<CloseVisit, "id" | "kind" | "number" | "plate" | "status" | "disposition" | "at">
  & Partial<Pick<CloseVisit, "quoted" | "covered" | "due" | "passState">>;

function ActivityRows({rows, branch, state, role, t, run, busy}: ActivityProps & {rows: ActivityVisit[]; branch?: string}) {
  const labels = visitLabels(t);
  const stages: Record<string, string> = {
    waiting: t("Waiting", "في الانتظار"), called: t("Called", "اتنادى"), in_service: t("In service", "في الخدمة"),
    preparing: t("In service", "في الخدمة"), ready: t("Ready", "جاهزة"),
  };
  const canRestore = ["owner", "admin", "counter", "operator"].includes(role ?? "");
  if (!rows.length) return <p className="subtle-note">{t("No matching visits.", "مفيش زيارات مطابقة.")}</p>;

  return <ul className="visit-activity-list">{rows.map(visit => {
    const number = visit.kind === "guest" ? waitCode(visit.number) : code(visit.number);
    const live = visit.disposition === "outstanding";
    const skipped = canRestore && visit.disposition === "skipped" && state.guests.some(guest => guest.id === visit.id && guest.status === "no_show");
    // Recent visits are still in the workspace, so they also have the model and mobile; older ones have the plate.
    const entry = visit.kind === "guest" ? state.guests.find(guest => guest.id === visit.id) : state.tickets.find(ticket => ticket.id === visit.id);
    const car = {carModel: entry?.carModel, plate: visit.plate, number};
    return <li key={visit.kind + visit.id + visit.disposition}>
      <div className="visit-activity-identity">
        <b><CarName t={t} carModel={car.carModel} plate={car.plate}/></b>
        {entry?.phone && <span className="car-phone"><bdi dir="ltr">{entry.phone}</bdi><CallCustomer t={t} phone={entry.phone} car={carRef(t, car)}/></span>}
        <span className={`status ${visit.status}`}>{live ? stages[visit.status] : labels[visit.disposition]}</span>
        <time dateTime={visit.at}>{new Date(visit.at).toLocaleString(t("en-GB", "ar-EG"), {
          ...(branch ? {} : {month: "short", day: "numeric"}), hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo",
        })}</time>
        <small><bdi dir="ltr">{number}</bdi></small>
      </div>
      {branch && <div className="visit-activity-amounts">
        {visit.quoted != null && <span>{t("Quoted", "السعر المسجّل")} · {money(visit.quoted, t)}</span>}
        {visit.covered != null && <span>{t("Pass coverage", "تغطية الاشتراك")} · {money(visit.covered, t)}</span>}
        {(live || visit.disposition === "completed") && <span>{visit.due == null
          ? t("Amount unknown", "المبلغ غير معروف") : <>{t("Due before payment", "المطلوب قبل الدفع")} · {money(visit.due, t)}</>}</span>}
        {visit.passState === "released" && <span>{t("Pass wash returned", "غسلة الاشتراك رجعت")}</span>}
      </div>}
      {live && <a className="text-link" href={withBranch("/?view=shift&id=" + encodeURIComponent("visit:" + visit.id), branch)}>
        {t("Open in My shift", "افتح في ورديتي")}
      </a>}
      {skipped && <button type="button" className="btn secondary" disabled={busy}
        onClick={() => void run({action: "guest.status", id: visit.id, status: "waiting"}, t("Visit rejoined at the end", "الزيارة رجعت لآخر الدور"))}>
        {t("Rejoin at end", "رجّع لآخر الطابور")}
      </button>}
    </li>;
  })}</ul>;
}

function ArchivedVisitActivity({branch, ...props}: ActivityProps & {branch: string}) {
  const {t, run} = props;
  const [day, setDay] = useState(() => cairoDate(Date.now()));
  const [lane, setLane] = useState<CloseLane>("all");
  const [page, setPage] = useState(1);
  const report = useDailyReport(branch, day, lane, page);
  const labels = visitLabels(t);
  const today = day === cairoDate(Date.now());

  const rejoin: ActivityProps["run"] = async (command, message) => {
    const updated = await run(command, message);
    if (updated && page > 1 && report.data?.visits.length === 1) setPage(page - 1);
    else if (updated) report.refresh();
    return updated;
  };

  return <>
    <div className="daily-report-heading">
      <h2 id="visit-activity-title">{t("Visit activity", "حركة الزيارات")}</h2>
      <ReportControls day={day} setDay={date => {
        setDay(date);
        setPage(1);
        if (date !== cairoDate(Date.now()) && lane === "outstanding") setLane("all");
      }} report={report} t={t}/>
    </div>
    <label className="visit-activity-filter">{t("Show visits", "اعرض الزيارات")}
      <select value={lane} onChange={event => { setLane(event.target.value as CloseLane); setPage(1); }}>
        {closeLanes.filter(key => key !== "outstanding" || today).map(key => <option key={key} value={key}>{labels[key]}</option>)}
      </select>
    </label>
    <ReportStatus report={report} t={t}/>
    {report.data && <>
      {report.data.totals.approximate > 0 && <p className="subtle-note">
        {t("Some older skips or cancellations use the call or check-in time.", "بعض حالات التخطي أو الإلغاء القديمة بتظهر بوقت النداء أو التسجيل.")}
      </p>}
      <ActivityRows {...props} rows={report.data.visits} branch={branch} run={rejoin}/>
      <Pagination page={page} total={Math.max(1, Math.ceil(report.data.count / 20))} onChange={setPage} t={t}/>
    </>}
  </>;
}

function RecentVisitActivity(props: ActivityProps) {
  const {state, t} = props;
  const visits: ActivityVisit[] = [];
  for (const guest of state.guests) {
    if (!["completed", "seated", "no_show", "cancelled"].includes(guest.status)) continue;
    visits.push({id: guest.id, kind: "guest", number: guest.number, plate: guest.plate ?? null, status: guest.status,
      disposition: guest.status === "no_show" ? "skipped" : guest.status === "cancelled" ? "cancelled" : "completed",
      at: new Date(guest.completedAt ?? guest.calledAt ?? guest.createdAt).toISOString()});
  }
  for (const ticket of state.tickets) {
    if (ticket.guestId || !["collected", "cancelled"].includes(ticket.status)) continue;
    visits.push({id: ticket.id, kind: "ticket", number: ticket.number, plate: ticket.plate ?? null, status: ticket.status,
      disposition: ticket.status === "cancelled" ? "cancelled" : "completed",
      at: new Date(ticket.collectedAt ?? ticket.createdAt).toISOString()});
  }
  visits.sort((a, b) => b.at.localeCompare(a.at));
  const page = usePage(visits, "");
  return <>
    <div className="daily-report-heading"><h2 id="visit-activity-title">{t("Recent visit activity", "آخر حركة للزيارات")}</h2></div>
    <ActivityRows {...props} rows={page.items}/>
    <Pagination page={page.page} total={page.total} onChange={page.setPage} t={t}/>
  </>;
}

export function VisitActivity({branch, ...props}: ActivityProps & {branch?: string}) {
  if (!["owner", "admin", "cashier", "operator", "counter"].includes(props.role ?? "")) return null;
  return <section id="visit-activity" className="panel form-panel daily-report visit-activity" aria-labelledby="visit-activity-title">
    {branch ? <ArchivedVisitActivity {...props} branch={branch}/> : <RecentVisitActivity {...props}/>}
  </section>;
}
