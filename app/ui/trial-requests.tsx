"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Check,Clock,RefreshCw,ShieldCheck,X} from "lucide-react";
import Brand from "./ranna-brand";
import Pagination from "./pagination";
import {plans} from "../../lib/plans";
type RequestItem={id:string;email:string;business_type:string;selected_plan:string;billing_cycle:string;status:"pending"|"approved"|"rejected";requested_at:string;decided_at:string|null;email_verified:boolean};
type Data={requests:RequestItem[];total:number;page:number;pages:number};
const t=(_:string,ar:string)=>ar;
const date=(v:string)=>new Date(v).toLocaleString("ar-EG-u-nu-latn",{timeZone:"Africa/Cairo",dateStyle:"medium",timeStyle:"short"});
const statuses={pending:"مستني المراجعة",approved:"موافق عليه",rejected:"مرفوض"};
export default function TrialRequests(){
  const [data,setData]=useState<Data>();const [status,setStatus]=useState("pending");const [search,setSearch]=useState("");const [page,setPage]=useState(1);
  const [error,setError]=useState("");const [notice,setNotice]=useState("");const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);
  const [decision,setDecision]=useState<{item:RequestItem;value:"approved"|"rejected"}>();const noticeRef=useRef<HTMLParagraphElement>(null);const dialog=useRef<HTMLDialogElement>(null);const returnFocus=useRef<HTMLButtonElement|null>(null);
  const load=useCallback(async(signal?:AbortSignal)=>{
    setLoading(true);
    try{const r=await fetch("/api/creator/requests?"+new URLSearchParams({status,search,page:String(page)}),{cache:"no-store",signal});if(r.status===401){location.assign('/auth?next=creator');return;}const d=await r.json();if(!r.ok)throw new Error(d.error);if(signal?.aborted)return;if(page>d.pages){setPage(d.pages);return;}setData(d);setError("");}
    catch(e){if(!(e instanceof Error&&e.name==="AbortError"))setError(e instanceof Error?e.message:"مقدرناش نحمّل الطلبات.");}finally{if(!signal?.aborted)setLoading(false);}
  },[status,search,page]);
  useEffect(()=>{document.documentElement.lang="ar";document.documentElement.dir="rtl";const c=new AbortController();const id=setTimeout(()=>void load(c.signal),250);return()=>{clearTimeout(id);c.abort();};},[load]);
  useEffect(()=>{if(decision)dialog.current?.showModal();},[decision]);
  useEffect(()=>{if(notice)noticeRef.current?.focus();},[notice]);
  function close(){if(saving)return;dialog.current?.close();setDecision(undefined);returnFocus.current?.focus();}
  async function review(){if(!decision||saving)return;setSaving(true);setError("");try{const r=await fetch('/api/creator/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:decision.item.id,decision:decision.value})});const d=await r.json();if(!r.ok)throw new Error(d.error);setNotice(decision.value==='approved'?'وافقنا على الطلب. صاحب النشاط يقدر يدخل ويبدأ تجربته.':'رفضنا الطلب. الحساب مش هيقدر يفتح مساحة نشاط.');dialog.current?.close();setDecision(undefined);returnFocus.current?.focus();await load();}catch(e){setError(e instanceof Error?e.message:'مقدرناش نحفظ القرار.');}finally{setSaving(false);}}
  return <main className="creator-page creator-requests"><header><Brand/><a className="btn secondary" href="/creator">متابعة المنصّة</a></header>
    <nav className="creator-nav" aria-label="إدارة المنتج"><a href="/creator">نظرة عامة</a><a href="/creator/requests" aria-current="page">طلبات التجربة</a><a href="/creator/places">الأماكن والمدفوعات</a><a href="/creator/pricing">الباقات والأسعار</a></nav>
    <section className="creator-heading"><span className="eyebrow">رنّة · إدارة المنتج</span><h1>طلبات التجربة</h1><p>راجع حسابات أصحاب الأنشطة الجديدة. الموافقة بتسمح بدخول النشاط؛ الـ7 أيام بتبدأ مع أول دخول بعد موافقتك.</p><button type="button" className="btn secondary" disabled={loading||saving} onClick={()=>void load()}><RefreshCw size={18} aria-hidden="true"/>حدّث الطلبات</button></section>
    <section className="creator-filters"><label>حالة الطلب<select value={status} disabled={saving} onChange={e=>{setStatus(e.target.value);setPage(1);setNotice("");}}><option value="pending">مستني المراجعة</option><option value="approved">موافق عليه</option><option value="rejected">مرفوض</option><option value="all">كل الطلبات</option></select></label><label>ابحث بالإيميل<input type="search" dir="ltr" value={search} maxLength={80} disabled={saving} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label></section>
    {error&&!decision&&<p className="creator-error" role="alert">{error}</p>}{notice&&<p role="status" className="creator-note" ref={noticeRef} tabIndex={-1}>{notice}</p>}
    <section aria-busy={loading} aria-label="قائمة طلبات التجربة" className="trial-request-list">
      {loading&&<p role="status">جاري تحميل الطلبات…</p>}{!loading&&data&&!data.requests.length&&<div className="creator-panel"><Clock size={28} aria-hidden="true"/><h2>مفيش طلبات مطابقة</h2><p>طلبات تسجيل الأنشطة الجديدة هتظهر هنا. جرّب تغيّر الفلتر عشان تشوف القرارات السابقة.</p></div>}
      {data?.requests.map(item=><article key={item.id} className="creator-panel trial-request"><div className="trial-request-top"><h2 dir="ltr">{item.email}</h2><span className={'creator-badge '+item.status}>{statuses[item.status]}</span></div><dl><div><dt>النشاط</dt><dd>مركز غسيل وعناية السيارات</dd></div><div><dt>الباقة المختارة</dt><dd>{plans.find(p=>p.id===item.selected_plan)?.ar} · {item.billing_cycle==='annual'?'سنوي':'شهري'}</dd></div><div><dt>وقت الطلب</dt><dd>{date(item.requested_at)}</dd></div><div><dt>تأكيد الإيميل</dt><dd>{item.email_verified?<><ShieldCheck size={16} aria-hidden="true"/>الإيميل متأكد</>:'لسه مأكّدش إيميله'}</dd></div>{item.decided_at&&<div><dt>وقت القرار</dt><dd>{date(item.decided_at)}</dd></div>}</dl>
        {item.status==='pending'&&<><div className="trial-request-actions"><button className="btn primary" disabled={loading||saving||!item.email_verified} onClick={e=>{returnFocus.current=e.currentTarget;setError("");setDecision({item,value:'approved'});}}><Check size={18} aria-hidden="true"/>وافق على التجربة</button><button className="btn secondary" disabled={loading||saving} onClick={e=>{returnFocus.current=e.currentTarget;setError("");setDecision({item,value:'rejected'});}}><X size={18} aria-hidden="true"/>ارفض</button></div>{!item.email_verified&&<small>صاحب الطلب لازم يأكد إيميله قبل الموافقة.</small>}</>}
      </article>)}
      {data&&<Pagination page={page} total={data.pages} onChange={setPage} t={t}/>}
    </section><p className="creator-note">القرار بيتحفظ مع حسابك ووقته. مفيش رسوم أو تجديد تلقائي، ومفيش رسالة موافقة بتتبعت تلقائيًا؛ صاحب الطلب بيشوف النتيجة لما يسجّل دخول.</p>
    <dialog ref={dialog} className="trial-review-dialog" aria-labelledby="trial-review-title" onCancel={e=>{e.preventDefault();close();}} onClose={()=>{if(!saving){setDecision(undefined);returnFocus.current?.focus();}}}>
      {decision&&<><h2 id="trial-review-title">{decision.value==='approved'?'توافق على تجربة النشاط؟':'ترفض طلب التجربة؟'}</h2><p dir="ltr">{decision.item.email}</p><p>{decision.value==='approved'?'صاحب الحساب هيقدر يفتح مساحة نشاط بالباقة اللي اختارها. التجربة 7 أيام بتبدأ مع أول دخول، ومش هنحصّل أي رسوم.':'مش هنسمح للحساب يفتح مساحة نشاط. الرفض مبيمسحش حسابه أو بيانات الطلب.'}</p>{error&&<p className="creator-error" role="alert">{error}</p>}<div className="trial-request-actions"><button className="btn primary" disabled={saving} onClick={()=>void review()}>{saving?'جاري الحفظ…':decision.value==='approved'?'تأكيد الموافقة':'تأكيد الرفض'}</button><button className="btn secondary" disabled={saving} onClick={close}>رجوع</button></div></>}
    </dialog>
  </main>;
}
