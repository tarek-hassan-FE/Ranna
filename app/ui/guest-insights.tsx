"use client";
import { branchFetch } from "./branch-navigation";
import {useEffect,useState} from "react";
import {Phone,UserRoundX,Repeat2} from "lucide-react";
import Pagination from "./pagination";
import {frequencyBuckets,lapseOptions,activeWindowDays,daysSince,share,type LapseDays,type GuestInsights as Insights} from "../../lib/guest-insights";
import "./guest-insights.css";
type T=(en:string,ar:string)=>string;
export default function GuestInsights({t,openDirectory}:{t:T;openDirectory:()=>void}){
  const [days,setDays]=useState<LapseDays>(60),[page,setPage]=useState(1);
  const [data,setData]=useState<Insights|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const format=(n:number)=>n.toLocaleString(t("en-GB","ar-EG-u-nu-latn"));
  useEffect(()=>{const abort=new AbortController();setLoading(true);
    branchFetch(`/api/guest-insights?${new URLSearchParams({days:String(days),page:String(page)})}`,{signal:abort.signal,cache:"no-store"}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error);setData(d);setError("");})
      .catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:t("Unable to load guest insights","مقدرناش نحمّل بيانات العملاء"));})
      .finally(()=>{if(!abort.signal.aborted)setLoading(false);});
    return()=>abort.abort();},[days,page]);
  const total=data?.total??0,returning=total-(data?.frequency.once??0);
  return <section className="panel guest-insights" aria-busy={loading}>
    <div className="guest-insights-heading"><div><h2>{t("Guest visit frequency","معدل زيارات العملاء")}</h2><p>{t("How often your guests come back, counted from every check-in with a phone number.","العملاء بيرجعوا قد إيه، محسوبة من كل تسجيل برقم موبايل.")}</p></div><button className="btn secondary" onClick={openDirectory}>{t("Guest directory","سجل العملاء")}</button></div>
    {error&&<p role="alert">{error}</p>}
    {!error&&data&&!total&&<p className="guest-insights-empty">{t("Guest frequency will appear after customers check in with their phone numbers.","معدل الزيارات هيظهر لما العملاء يسجلوا بأرقام موبايلاتهم.")}</p>}
    {!error&&data&&total>0&&<>
      <div className="guest-insights-stats">
        <article><span>{t("Guests","العملاء")}</span><strong>{format(total)}</strong></article>
        <article><span>{t("Came back","رجعوا تاني")}</span><strong>{format(share(returning,total))}%</strong><small>{t(`${format(returning)} returning guests`,`${format(returning)} عميل متكرر`)}</small></article>
        <article><span>{t(`Active in ${activeWindowDays} days`,`زاروا آخر ${activeWindowDays} يوم`)}</span><strong>{format(data.active)}</strong></article>
      </div>
      <ul className="frequency-bars" aria-label={t("Guests by number of visits","العملاء حسب عدد الزيارات")}>{frequencyBuckets.map(b=>{const count=data.frequency[b.id];return <li key={b.id} className={b.id}><span>{t(b.en,b.ar)}</span><i aria-hidden="true"><b style={{width:`${count?Math.max(2,share(count,total)):0}%`}}/></i><strong>{format(count)}</strong><small>{format(share(count,total))}%</small></li>;})}</ul>
    </>}
    {!error&&data&&total>0&&<div className="lapsed-guests">
      <div className="lapsed-heading"><div><h3><UserRoundX size={18} aria-hidden="true"/>{t("Regulars you haven't seen lately","عملاء متكررين بقالهم فترة مجوش")}</h3><p>{t("Guests with two or more visits whose last check-in is older than the period you choose.","عملاء زاروك مرتين أو أكتر وآخر زيارة ليهم أقدم من المدة اللي تختارها.")}</p></div>
        <div className="lapse-switch" role="group" aria-label={t("Not seen for","مجوش من")}>{lapseOptions.map(d=><button key={d} type="button" aria-pressed={days===d} onClick={()=>{setDays(d);setPage(1);}}>{t(`${d}+ days`,`+${d} يوم`)}</button>)}</div></div>
      <p role="status" className="lapsed-summary"><Repeat2 size={16} aria-hidden="true"/>{loading?t("Loading…","بنحمّل…"):t(`${format(data.lapsed)} regulars not seen for ${days}+ days · ${format(data.neverReturned)} one-time guests didn't return`,`${format(data.lapsed)} عميل متكرر مجاش من ${days} يوم أو أكتر · ${format(data.neverReturned)} عميل زار مرة واحدة ومرجعش`)}</p>
      {!data.guests.length&&!loading&&<p className="guest-insights-empty">{t("No regulars have been away this long. Nice work.","مفيش عملاء متكررين غايبين المدة دي. شغل حلو.")}</p>}
      <ul className="lapsed-list">{data.guests.map(g=>{const away=daysSince(g.last_seen);return <li key={g.phone}>
        <div><b>{g.name||t("Guest","عميل")}</b><small>{[g.car_model,g.plate].filter(Boolean).join(" · ")||"—"}</small></div>
        <span className="lapsed-visits">{t(`${format(g.visits)} visits`,`زيارات: ${format(g.visits)}`)}</span>
        <span className="lapsed-away">{t(`${format(away)} days ago`,`من ${format(away)} يوم`)}</span>
        <a className="btn secondary small" href={`tel:${g.phone}`} dir="ltr" aria-label={t(`Call ${g.name||"guest"}`,`اتصل بـ ${g.name||"العميل"}`)}><Phone size={15} aria-hidden="true"/>{g.phone}</a>
      </li>;})}</ul>
      <Pagination page={Math.min(page,data.pages)} total={data.pages} onChange={setPage} t={t}/>
    </div>}
    <p className="subtle-note">{t("Visits count every check-in recorded with a phone number, including visits later cancelled. Only you can see this section.","الزيارات بتحسب كل تسجيل برقم موبايل، حتى لو اتلغى بعدين. القسم ده ظاهر ليك بس.")}</p>
  </section>;
}
