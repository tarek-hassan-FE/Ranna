"use client";
import { vehicleName } from "../../lib/vehicle-catalog";
import { branchFetch, withBranch } from "./branch-navigation";
import {useContext,useEffect,useRef,useState} from 'react';
import {Download,LockKeyhole,Mail,RefreshCw} from 'lucide-react';
import {PlanContext} from './plan-access';
import {planAllows} from '../../lib/entitlements';
import {reportMonth,type ReportSummary,type Visit} from '../../lib/reports';
import Pagination from './pagination';
type T=(en:string,ar:string)=>string;
type Data={summary:ReportSummary;previous:ReportSummary;generatedAt:string;snapshot:boolean;partial:boolean;settings:{email_enabled:boolean;captured_since:string};emailConfigured:boolean;delivery:{status:string;sent_at:string|null}|null;visits:Visit[];page:number;pages:number;count:number};
export default function MonthlyReports({t, branch}:{branch?:string;t:T}){
 const plan=useContext(PlanContext);const [month,setMonth]=useState(()=>{if(typeof location==='undefined')return reportMonth();const value=new URLSearchParams(location.search).get('month');return value&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(value)&&value<=reportMonth()?value:reportMonth();});
 const [data,setData]=useState<Data>();const [error,setError]=useState('');const [page,setPage]=useState(1);const [reload,setReload]=useState(0);const [saving,setSaving]=useState(false);const [loading,setLoading]=useState(false);
 const visitsHeading=useRef<HTMLHeadingElement>(null);const paging=useRef(false);
 const allowed=planAllows(plan,'reports');
 useEffect(()=>{if(!data||!paging.current)return;paging.current=false;const frame=requestAnimationFrame(()=>{const heading=visitsHeading.current;if(!heading)return;heading.focus({preventScroll:true});const offset=(document.querySelector('.app-shell .topbar')?.getBoundingClientRect().bottom||0)+12;window.scrollTo({top:Math.max(0,window.scrollY+heading.getBoundingClientRect().top-offset),behavior:'instant'});});return()=>cancelAnimationFrame(frame);},[data]);
 useEffect(()=>{if(!allowed)return;const abort=new AbortController();setLoading(true);setError('');branchFetch(`/api/reports?month=${month}&page=${page}`,{cache:'no-store',signal:abort.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error);setData(d);}).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Unavailable');}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});return()=>abort.abort();},[allowed,month,page,reload]);
 async function toggle(){if(!data)return;setSaving(true);setError('');try{const r=await branchFetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({emailEnabled:!data.settings.email_enabled})});const d=await r.json();if(!r.ok)throw new Error(d.error);setReload(n=>n+1);}catch(e){setError(e instanceof Error?e.message:'Unavailable');}finally{setSaving(false);}}
 const n=(value:number|null)=>value===null?'—':value.toLocaleString('en-GB');
 const status=(s:string)=>({preparing:t('In service','في الخدمة'),ready:t('Ready','جاهز'),collected:t('Completed','اتسلّم'),completed:t('Completed','اتسلّم'),waiting:t('Waiting','مستني دوره'),called:t('Called','اتنادى عليه'),cancelled:t('Cancelled','ملغي'),no_show:t('No show','مجاش')}[s]||s);
 const summary=data?.summary;
 const delta=summary&&data.previous.visits?Math.round((summary.visits-data.previous.visits)/data.previous.visits*100):null;
 const maxDailyVisits = Math.max(0, ...(summary?.daily ?? []).map(day => day.visits));
 const peak=summary?.hours.reduce((a,b)=>b.visits>a.visits?b:a,{hour:0,visits:0});
 return <div className="monthly-reports"><header className="page-heading"><div>
   <h1>{t("Monthly reports","التقارير الشهرية")}</h1>
   <p>{branch && <><bdi>{branch}</bdi> · </>}{t("Cairo time","بتوقيت القاهرة")}</p>
 </div></header>
 {!allowed?<section className="panel report-section"><LockKeyhole/><h2>{t('Monthly records on Business','سجل شهري مع باقة الأعمال')}</h2><p>{t('Compare performance, review visits and download CSV reports.','قارن أداء الشهور، راجع الزيارات، ونزّل تقارير CSV.')}</p><a className="btn primary" href={withBranch("/?view=settings-plan")}>{t('Upgrade to Business','رقّي لباقة الأعمال')}</a></section>:<>
 <section className="panel report-section report-toolbar"><label>{t('Report month','شهر التقرير')}<input type="month" dir="ltr" min="2000-01" max={reportMonth()} value={month} onChange={e=>{if(/^20\d{2}-(0[1-9]|1[0-2])$/.test(e.target.value)){setMonth(e.target.value);setPage(1);setData(undefined);}}}/></label><button type="button" className="btn secondary" disabled={loading} onClick={()=>setReload(n=>n+1)}><RefreshCw size={18}/>{t('Refresh','حدّث التقرير')}</button></section>
 {error&&<p role="alert" className="auth-error">{error}</p>}{loading&&<p role="status">{t('Loading report…','بنحمّل التقرير…')}</p>}
 {data&&summary&&<>
 <div className="report-notice">{data.partial?<p>{t('Partial history: older visits may be missing. Reliable capture started on ','السجل مش كامل: زيارات قديمة ممكن تكون ناقصة. التسجيل المستمر بدأ يوم ')}<bdi>{new Date(data.settings.captured_since).toLocaleDateString('en-GB',{timeZone:'Africa/Cairo'})}</bdi>.</p>:null}<p>{data.snapshot?t('Saved monthly snapshot, generated ','نسخة شهرية محفوظة، اتعملت يوم '):t('Current month: figures update as work progresses. Generated ','الشهر الحالي: الأرقام بتتحدّث مع الشغل. اتعمل التقرير يوم ')}<bdi>{new Date(data.generatedAt).toLocaleString('en-GB',{timeZone:'Africa/Cairo'})}</bdi>.</p><p>{t('Visits belong to their check-in month; completion counts show their status when the report was generated. Linked queue and service entries count once.','الزيارة بتتحسب في شهر تسجيلها؛ عدد الزيارات المكتملة حسب حالتها وقت إعداد التقرير. الانتظار وتذكرة الخدمة المرتبطة بيه بيتحسبوا زيارة واحدة.')}</p></div>
 <section className="panel report-section" aria-labelledby="monthly-visits">
   <h2 id="monthly-visits">{t("Visit summary","ملخص الزيارات")}</h2>
   <dl className="report-metrics">{([
     [t("Confirmed visits","الزيارات المؤكدة"),summary.visits],
     [t("Completed visits","الزيارات اللي خلصت"),summary.completed],
   ] as const).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{n(value)}</dd></div>)}</dl>
   <dl className="overview-totals">{([
     [t("Unique guests","عملاء مختلفين"),summary.uniqueGuests],
     [t("Returning visits","زيارات متكررة"),summary.returningVisits],
     [t("No-shows","عملاء مجوش"),summary.noShows],
     [t("Cancelled visits","زيارات اتلغت"),summary.cancelled],
     [t("Median wait · min","وسيط الانتظار · دقيقة"),summary.medianWait],
     [t("Median service · min","وسيط الخدمة · دقيقة"),summary.medianService],
   ] as const).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{n(value)}</dd></div>)}</dl>
 </section>
 <p className="subtle-note">{t('Completion rate','نسبة الزيارات اللي خلصت')}: {summary.visits?n(Math.round(summary.completed/summary.visits*100))+'%':'—'}. {t('Change vs previous month','التغيير عن الشهر اللي فات')}: {delta===null?t('Not enough previous data','مفيش بيانات سابقة كفاية'):n(delta)+'%'} {month===reportMonth()?t('(current month is still in progress)','(الشهر الحالي لسه مخلصش)'):''}. {t('Timing samples: wait / service','عدد الزيارات اللي ليها مدد مسجلة: انتظار / خدمة')}: {n(summary.waitSamples)} / {n(summary.serviceSamples)}. {t('Awaiting guest details','مستنية بيانات العميل')}: {n(summary.pending)}.</p>
 <section className="panel report-section"><h2>{t('Daily activity','حركة الشغل اليومية')}</h2>{maxDailyVisits > 0 && <div className="report-bars" role="img" aria-label={t('Confirmed visits by day; exact values in CSV','الزيارات المؤكدة لكل يوم؛ الأرقام التفصيلية في CSV')}>{summary.daily.map(d=><div key={d.date} title={`${d.date}: ${d.visits}`}><i style={{height:(d.visits/maxDailyVisits*100)+'%'}}/><small>{Number(d.date.slice(-2))}</small></div>)}</div>}<p>{peak?.visits?t('Busiest arrival hour: ','أكتر ساعة فيها تسجيلات: ')+String(peak.hour).padStart(2,'0')+':00':t('Activity appears when guests confirm their details.','الحركة هتظهر لما العملاء يأكدوا بياناتهم.')}</p></section>
 <section className="panel report-section"><h2>{t('Download your records','نزّل سجلاتك')}</h2><p>{t('Excel-compatible CSV. Guest exports contain private contact details; share carefully. Visit rows use the latest known status, while past performance is a saved snapshot.','ملفات CSV بتفتح في Excel. ملف الزيارات فيه بيانات تواصل خاصة؛ شاركه بحرص. تفاصيل الزيارات بتعرض آخر حالة مسجلة، وأداء الشهور اللي خلصت نسخة محفوظة.')}</p><div className="report-downloads">{[['performance',t('Monthly performance','أداء الشهر')],['visits',t('Guest visits','زيارات العملاء')],['employees',t('Employee performance','أداء الموظفين')]].map(([format,label])=><a className="btn secondary" key={format} download href={withBranch(`/api/reports?month=${month}&format=${format}`)}><Download size={18}/>{label}</a>)}</div></section>
 <section className="panel report-section"><div className="report-email-heading"><div><h2><Mail size={19}/>{t('Monthly email','إيميل كل شهر')}</h2><p>{t('Send the performance CSV to your verified owner email. Guest details stay behind sign-in.','ابعت ملف أداء الشهر لإيميل صاحب النشاط المؤكد. تفاصيل العملاء بتفضل محتاجة تسجيل دخول.')}</p></div><button type="button" className={`toggle ${data.settings.email_enabled?'on':''}`} role="switch" aria-checked={data.settings.email_enabled} aria-label={t('Monthly report emails','إيميل التقرير الشهري')} disabled={saving||(!data.emailConfigured&&!data.settings.email_enabled)} onClick={toggle}><span/></button></div>{!data.emailConfigured&&<p>{t('Email setup is pending. CSV downloads already work.','إعداد إرسال الإيميل لسه مخلصش. تقدر تنزّل ملفات CSV دلوقتي.')}</p>}<p>{t('Delivery: ','حالة الإرسال: ')}{data.delivery?({sent:t('Sent','اتبعت'),failed:t('Retry pending','في انتظار محاولة تانية'),sending:t('Sending','جاري الإرسال'),pending:t('Pending','في الانتظار'),uncertain:t('Needs support review','محتاج مراجعة الدعم')}[data.delivery.status]||'—'):t('No delivery for this month','مفيش إرسال للشهر ده')}</p></section>
 <section className="panel report-section"><h2 ref={visitsHeading} tabIndex={-1}>{t('Visit records','سجل الزيارات')} · {n(data.count)}</h2><div className="report-table" tabIndex={0} role="region" aria-label={t('Visit records; scroll horizontally for details','سجل الزيارات؛ اسحب بالعرض لباقي التفاصيل')}><table><thead><tr>{[t('Ticket','التذكرة'),t('Date','التاريخ'),t('Phone','الموبايل'),t('Vehicle','العربية'),t('Status','الحالة'),t('Employee','الموظف')].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.visits.map(v=><tr key={v.kind+v.visitId}><td><bdi>{String(v.number).padStart(3,'0')}</bdi></td><td><bdi>{new Date(v.createdAt).toLocaleDateString('en-GB',{timeZone:'Africa/Cairo'})}</bdi></td><td><bdi dir="ltr">{v.phone||'—'}</bdi></td><td>{v.carModel?vehicleName(v.carModel,t("en","ar")==="ar"):'—'}<br/><bdi>{v.plate}</bdi></td><td>{status(v.status)}</td><td>{v.employeeName||'—'}</td></tr>)}</tbody></table></div>{!data.count&&<p>{t('No retained visits in this month.','مفيش زيارات محفوظة للشهر ده.')}</p>}<Pagination page={data.page} total={data.pages} onChange={next=>{if(!loading){paging.current=true;setPage(next);}}} t={t}/></section>
 </>}
 </>}
 </div>;
}
