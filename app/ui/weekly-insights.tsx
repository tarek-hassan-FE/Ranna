"use client";
import { branchFetch } from "./branch-navigation";
import { useEffect, useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { weeklyHeadlines, type Week, type WeeklyInsights as Insights } from "../../lib/insights";
import "./weekly-insights.css";

type T = (en: string, ar: string) => string;
type Data = Insights & { partial: boolean; generatedAt: string };

// A short weekly read for the owner: what happened, where cars wait, who did the work, who came back.
// Headlines first; every breakdown sits behind a native disclosure so the phone screen stays short.
export default function WeeklyInsights({ t }: { t: T }) {
  const [week, setWeek] = useState<Week>("current");
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setError(""); setData(undefined);
    branchFetch(`/api/insights?week=${week}`, { cache: "no-store", signal: abort.signal })
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setData(d); })
      .catch(e => { if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Unavailable"); });
    return () => abort.abort();
  }, [week]);

  const n = (v: number | null) => v === null ? "—" : v.toLocaleString("en-GB");
  const locale = t("en-GB", "ar-EG-u-nu-latn");
  const dayLabel = (date: string, style: "short" | "long" = "short") => new Date(date + "T12:00:00Z").toLocaleDateString(locale, { weekday: style, timeZone: "UTC" });
  const dateLabel = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const stageName = (id: string) => {
    const fixed: Record<string, string> = { waiting: t("Waiting", "مستنية دورها"), in_service: t("In service", "في الخدمة"), ready: t("Ready, awaiting pickup", "جاهزة ومستنية التسليم") };
    return fixed[id] ?? data?.stages.items.find(s => s.id === id)?.name ?? id;
  };
  const lines = data ? weeklyHeadlines(data, t, stageName) : [];
  const shareText = data ? [t(`Ranna weekly summary · ${dateLabel(data.week.start)} – ${dateLabel(data.week.end)}`, `ملخص رنّة للأسبوع · ${dateLabel(data.week.start)} – ${dateLabel(data.week.end)}`), ...lines.map(l => "• " + l)].join("\n") : "";
  async function copy() {
    try { await navigator.clipboard.writeText(shareText); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  }
  const maxDay = Math.max(1, ...(data?.days ?? []).map(d => d.cars));
  const topHours = data ? [...data.hours].filter(h => h.cars).sort((a, b) => b.cars - a.cars || a.hour - b.hour).slice(0, 3) : [];
  const hh = (h: number) => String(h).padStart(2, "0") + ":00";

  const perDay = (heading: string, rows: { id: string; name: string; cars: number; days: number[] }[]) => data && <div className="weekly-table" role="region" tabIndex={0} aria-label={t("Scroll sideways for every day", "اسحب بالعرض لباقي الأيام")}><table>
    <thead><tr><th>{heading}</th>{data.days.map(d => <th key={d.date}>{dayLabel(d.date)}</th>)}<th>{t("Week", "الأسبوع")}</th></tr></thead>
    <tbody>{rows.map(r => <tr key={r.id}><th scope="row">{r.name}</th>{r.days.map((c, i) => <td key={i}>{c ? n(c) : "·"}</td>)}<td><b>{n(r.cars)}</b></td></tr>)}</tbody>
  </table></div>;

  return <section className="panel weekly-insights" aria-labelledby="weekly-insights">
    <div className="weekly-heading">
      <div>
        <h2 id="weekly-insights">{t("Weekly summary", "ملخص الأسبوع")}</h2>
        {data && <p className="subtle-note"><bdi>{dateLabel(data.week.start)} – {dateLabel(data.week.end)}</bdi> · {data.week.complete ? t("Saturday to Friday", "من السبت للجمعة") : t("So far, Cairo time", "لحد دلوقتي، بتوقيت القاهرة")}</p>}
      </div>
      <div className="weekly-switch" role="group" aria-label={t("Week", "الأسبوع")}>
        {(["current", "previous"] as const).map(w => <button key={w} type="button" aria-pressed={week === w} onClick={() => setWeek(w)}>
          {w === "current" ? t("This week", "الأسبوع ده") : t("Last week", "الأسبوع اللي فات")}
        </button>)}
      </div>
    </div>
    {error && <p role="alert" className="auth-error">{error}</p>}
    {!data && !error && <p role="status" className="subtle-note">{t("Loading the week…", "بنجهّز ملخص الأسبوع…")}</p>}
    {data && <>
      <ul className="weekly-headlines">{lines.map(line => <li key={line}>{line}</li>)}</ul>
      {data.totals.cars > 0 && <div className="weekly-share">
        <a className="btn secondary" href={"https://wa.me/?text=" + encodeURIComponent(shareText)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />{t("Send on WhatsApp", "ابعته على واتساب")}</a>
        <button type="button" className="btn secondary" onClick={copy}><Copy size={18} />{copied ? t("Copied", "اتنسخ") : t("Copy summary", "انسخ الملخص")}</button>
      </div>}

      {data.totals.cars > 0 && <>
        <details className="weekly-block">
          <summary>{t("Days and busy hours", "الأيام وساعات الزحمة")}</summary>
          <ol className="weekly-days">{data.days.map(d => <li key={d.date}>
            <span>{dayLabel(d.date)}</span>
            <i aria-hidden="true"><b style={{ inlineSize: `${d.cars / maxDay * 100}%` }} /></i>
            <span className="weekly-num">{n(d.cars)}</span>
          </li>)}</ol>
          {topHours.length > 0 && <p>{t("Busiest hours: ", "أزحم ساعات: ")}{topHours.map(h => <bdi key={h.hour} className="weekly-chip">{hh(h.hour)} · {n(h.cars)}</bdi>)}</p>}
        </details>

        <details className="weekly-block">
          <summary>{data.stages.source === "stations" ? t("Time at each station", "الوقت في كل محطة") : t("Time at each stage", "الوقت في كل مرحلة")}</summary>
          <ul className="weekly-rows">{data.stages.items.map(s => <li key={s.id} className={s.id === data.stages.slowest ? "is-slowest" : undefined} data-stage={s.stage}>
            <div><b>{stageName(s.id)}</b>{s.id === data.stages.slowest && <span className="weekly-flag">{t("Longest stage", "أطول مرحلة")}</span>}</div>
            <span>{s.median === null ? t("No timings yet", "مفيش مدد مسجلة لسه") : t(`Median ${n(s.median)} min · ${n(s.samples)} cars`, `وسيط ${n(s.median)} د · ${n(s.samples)} عربية`)}</span>
            {s.longest && <small>{t("Longest: ", "أطول مرة: ")}{n(s.longest.minutes)} {t("min", "د")}</small>}
          </li>)}</ul>
          <p className="subtle-note">{t("Waiting runs from check-in to service start, In service until ready, Ready until handover. Stretches over 12 hours are left out as unclosed visits.", "الانتظار من التسجيل لحد بداية الخدمة، والخدمة لحد ما تجهز، والجاهزة لحد التسليم. المدد اللي أكتر من 12 ساعة مش محسوبة لأنها غالبًا زيارة متقفلتش.")}</p>
        </details>

        {data.sections.length > 0 && <details className="weekly-block">
          <summary>{t("Cars per section", "العربيات في كل قسم")}</summary>
          {perDay(t("Section", "القسم"), data.sections.map(r => ({ ...r, name: t(r.en ?? r.name, r.ar ?? r.name) })))}
        </details>}

        <details className="weekly-block">
          <summary>{t("Services per day", "الخدمات كل يوم")}</summary>
          {data.services.length ? perDay(t("Service", "الخدمة"), data.services) : <p>{t("Services appear here once guests pick them at check-in.", "الخدمات هتظهر هنا لما العملاء يختاروها وقت التسجيل.")}</p>}
        </details>

        <details className="weekly-block">
          <summary>{t("Who handled which cars", "مين اشتغل على إيه")}</summary>
          {data.team.length ? <ul className="weekly-rows">{data.team.map(e => <li key={e.id}>
            <div><b>{e.name}</b></div>
            <span>{t(`${n(e.cars)} cars · ${n(e.handedOver)} handed over`, `${n(e.cars)} عربية · ${n(e.handedOver)} اتسلّمت`)}</span>
            {e.stations > 0 && <small>{t(`${n(e.stations)} stations finished`, `خلّص ${n(e.stations)} محطة`)}</small>}
            {e.medianService !== null && <small>{t(`Median service ${n(e.medianService)} min`, `وسيط الخدمة ${n(e.medianService)} د`)}</small>}
          </li>)}</ul> : <p>{t("No employee was recorded on a car this week.", "مفيش موظف اتسجّل على عربية الأسبوع ده.")}</p>}
          {data.unassigned > 0 && <p className="subtle-note">{t(`${n(data.unassigned)} cars had no employee recorded.`, `${n(data.unassigned)} عربية من غير موظف متسجّل.`)}</p>}
        </details>

        <details className="weekly-block">
          <summary>{t("Repeat customers", "العملاء اللي رجعوا")}</summary>
          <dl className="overview-totals">
            <div><dt>{t("Customers", "عملاء")}</dt><dd>{n(data.customers.unique)}</dd></div>
            <div><dt>{t("Came back", "رجعوا تاني")}</dt><dd>{n(data.customers.returning)}</dd></div>
            <div><dt>{t("First visit", "أول زيارة")}</dt><dd>{n(data.customers.new)}</dd></div>
          </dl>
          {data.customers.regulars.length > 0 && <ul className="weekly-rows">{data.customers.regulars.map((c, i) => <li key={i}>
            <div><b>{c.name || t("Guest", "عميل")}</b></div>
            <bdi dir="ltr" className="weekly-num">{c.phone}</bdi>
            <small>{t(`${n(c.visits)} visits this week`, `${n(c.visits)} زيارة الأسبوع ده`)}</small>
          </li>)}</ul>}
          <p className="subtle-note">{t("Matched by phone number. “Came back” means an earlier visit to this branch exists.", "الربط برقم الموبايل. «رجعوا تاني» يعني ليهم زيارة قبل كده في الفرع ده.")}</p>
        </details>
      </>}
      {data.partial && <p className="subtle-note">{t("Visit history for this branch started recently, so the comparison may be incomplete.", "تسجيل الزيارات للفرع ده بدأ قريب، فالمقارنة ممكن تكون ناقصة.")}</p>}
      <p className="subtle-note">{t("Counts confirmed visits by check-in day. Shared text has no customer names or phone numbers.", "بيعدّ الزيارات المؤكدة حسب يوم التسجيل. النص اللي بيتبعت مفيهوش أسامي أو أرقام عملاء.")}</p>
    </>}
  </section>;
}
