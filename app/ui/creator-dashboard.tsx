"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Brand from "./ranna-brand";
import Pagination from "./pagination";
import "./creator-control.css";
type Business = {
    id: string;
    name: string;
    owner_email: string;
    demo: boolean;
    status: string;
    last_activity: string | null;
    staff: number;
    visitors: number;
    waiting: number;
    stalled: number;
    uncollected: number;
    errors: number;
    failed_push: number;
};
type Incident = {
    id: string;
    business: string | null;
    code: string;
    route: string;
    occurrences: number;
    last_seen: string;
};
type Data = {
    generatedAt: string;
    summary: {
        places: number;
        active: number;
        setup: number;
        registeredGuests: number;
        uniqueVisitors: number;
        checkIns: number;
        errors: number;
        failedPush: number;
        followUps: number;
    };
    businesses: Business[];
    incidents: Incident[];
    businessPages: number;
    incidentPages: number;
};
const ar = (_: string, text: string) => text;
const n = (v: number) => Number(v).toLocaleString('ar-EG-u-nu-latn');
const date = (v: string | null) => v ? new Date(v).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }) : 'مفيش نشاط مسجّل';
export default function CreatorDashboard() {
    const [data, setData] = useState<Data>();
    const [pending, setPending] = useState<number>();
    const [pendingError, setPendingError] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const sequence = useRef(0);
    const [demos, setDemos] = useState(false);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('all');
    const [places, setPlaces] = useState(1);
    const [issues, setIssues] = useState(1);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const load = useCallback(async (signal?: AbortSignal) => { const requestId = ++sequence.current; setBusy(true); try {
        const p = new URLSearchParams({ demos: demos ? '1' : '0', search, status, places: String(places), issues: String(issues) });
        const r = await fetch('/api/creator?' + p, { cache: 'no-store', signal });
        if (r.status === 401) {
            location.assign('/auth?next=creator');
            return;
        }
        const d = await r.json();
        if (!r.ok)
            throw new Error(d.error);
        if (signal?.aborted || requestId !== sequence.current)
            return;
        setData(d);
        setError('');
    }
    catch (e) {
        if (requestId === sequence.current && !(e instanceof Error && e.name === 'AbortError'))
            setError(e instanceof Error ? e.message : 'مقدرناش نحمّل البيانات');
    }
    finally {
        if (!signal?.aborted && requestId === sequence.current)
            setBusy(false);
    } }, [demos, search, status, places, issues]);
    useEffect(() => { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; const controller = new AbortController(); const timeout = setTimeout(() => void load(controller.signal), 250); const interval = setInterval(() => { if (document.visibilityState === 'visible')
        void load(controller.signal); }, 60000); return () => { clearTimeout(timeout); clearInterval(interval); controller.abort(); }; }, [load]);
    useEffect(() => { const controller = new AbortController(); async function requests() { try {
        const r = await fetch('/api/creator/requests?status=pending&page=1&search=', { cache: 'no-store', signal: controller.signal });
        if (!r.ok)
            throw new Error();
        const result = await r.json();
        if (!controller.signal.aborted) {
            setPending(result.total);
            setPendingError(false);
        }
    }
    catch {
        if (!controller.signal.aborted)
            setPendingError(true);
    } } void requests(); const timer = setInterval(() => { if (document.visibilityState === 'visible')
        void requests(); }, 60000); return () => { controller.abort(); clearInterval(timer); }; }, [refresh]);
    const attention = data ? data.summary.errors + data.summary.failedPush + data.summary.followUps : 0;
    const activeRate = data && data.summary.places ? Math.round(data.summary.active / data.summary.places * 100) : 0;
    const manage = (b: Business) => '/creator/places?' + new URLSearchParams({ search: b.owner_email || b.name, demos: demos ? '1' : '0' });
    async function signout() { const r = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signout' }) }); if (r.ok)
        location.assign('/auth?next=creator');
    else
        setError('فيه مشكلة في تسجيل الخروج. حاول تاني.'); }
    return <main className="creator-page creator-control"><header><Brand /><div><a href="/?view=overview">مساحة نشاطي</a><button className="btn secondary" onClick={signout}>تسجيل الخروج</button></div></header><nav className="creator-nav" aria-label="إدارة المنتج"><a href="/creator" aria-current="page">نظرة عامة</a><a href="/creator/requests">طلبات التجربة</a><a href="/creator/places">الأماكن والمدفوعات</a><a href="/creator/pricing">الباقات والأسعار</a></nav><section className="creator-heading"><span className="eyebrow">رنّة · إدارة المنتج</span><h1>غرفة تحكّم رنّة</h1><p>ابدأ بالأولوية، تابع تشغيل الأنشطة، وراجع قرارات الوصول والمدفوعات. كل الأوقات بتوقيت القاهرة.</p><button className="btn primary" disabled={busy} onClick={() => { setRefresh(v => v + 1); void load(); }}>{busy ? 'جاري التحديث…' : 'حدّث البيانات'}</button>{data && <small>آخر تحديث: {date(data.generatedAt)}</small>}</section>{error && <p className="creator-error" role="alert">{error} {data && "البيانات المعروضة من آخر تحديث ناجح؛ ممكن تكون قديمة."}</p>}<section className="creator-command-grid" aria-label="إجراءات إدارة المنتج"><a href="/creator/requests"><span>النمو والتجارب</span><strong>{pendingError ? "تعذّر تحميل الطلبات" : pending === undefined ? "جاري التحميل…" : `${n(pending)} طلب في انتظار المراجعة`}</strong><small>راجع تأكيد البريد ووافق أو ارفض الطلب ←</small></a><a href="/creator/places"><span>الأماكن والمدفوعات</span><strong>إدارة الوصول وتوثيق الدفع</strong><small>راجع الباقة، سجّل استلام دفعة أو غيّر الوصول ←</small></a><a href="#creator-health"><span>جودة التشغيل · آخر 24 ساعة</span><strong>{data ? (attention ? "فيه إشارات محتاجة مراجعة" : "مفيش إشارات متابعة مسجّلة") : "جاري تحميل الحالة…"}</strong><small>الأخطاء والإشعارات والمتابعات التشغيلية ←</small></a></section><section className="creator-filters" aria-label="تصفية قائمة الأنشطة"><label><input type="checkbox" checked={demos} onChange={e => { setDemos(e.target.checked); setPlaces(1); setIssues(1); }}/>اعرض مراكز الاختبار كمان</label><label>ابحث باسم النشاط أو بريد صاحبه<input value={search} maxLength={80} onChange={e => { setSearch(e.target.value); setPlaces(1); }}/></label><label>حالة النشاط<select value={status} onChange={e => { setStatus(e.target.value); setPlaces(1); }}><option value="all">كل الحالات</option><option value="active">نشط آخر 24 ساعة</option><option value="inactive">بدون نشاط حديث</option><option value="setup">الإعداد غير مكتمل</option></select></label></section>{!data && !error && <p role="status">جاري تحميل لوحة المنتج…</p>}{data && <><section className="creator-pulse" aria-label="مؤشرات استخدام المنتج"><div><span>نسبة التشغيل · آخر 24 ساعة</span><strong>{n(activeRate)}%</strong><p>{n(data.summary.active)} من {n(data.summary.places)} مكان عندهم نشاط تشغيلي مسجّل</p><meter min={0} max={100} value={activeRate} aria-label="نسبة الأماكن النشطة"/></div><div><span>جاهزية الإعداد</span><strong>{n(Math.max(0, data.summary.places - data.summary.setup))}</strong><p>مكان مكتمل الإعداد · {n(data.summary.setup)} لسه بيجهّزوا</p><button className="btn secondary" onClick={() => { setStatus("setup"); setPlaces(1); document.getElementById("creator-businesses")?.scrollIntoView(); }}>راجع الأماكن تحت الإعداد</button></div></section><div className="creator-stats">{[
                ['الأماكن المسجّلة', data.summary.places], ['نشطة آخر 24 ساعة', data.summary.active], ['الإعداد غير مكتمل', data.summary.setup], ['حسابات ضيوف مسجّلة', data.summary.registeredGuests], ['أرقام زوار مختلفة', data.summary.uniqueVisitors], ['تسجيلات الزيارة المحفوظة', data.summary.checkIns], ['أخطاء آخر 24 ساعة', data.summary.errors], ['مهام إشعارات فشلت — 24 ساعة', data.summary.failedPush], ['خدمة أو استلام محتاج متابعة', data.summary.followUps]
            ].map(([label, value]) => <article key={label}><span>{label}</span><strong>{n(Number(value))}</strong></article>)}</div><p className="creator-note">نشط = فيه تشغيل مسجّل خلال آخر 24 ساعة، مش اشتراك مدفوع. حسابات الضيوف مؤكّدة ومرتبطة بالأنشطة المعروضة؛ أرقام الزوار مش بالضرورة حسابات مسجّلة. مراكز الاختبار مستبعدة لوحده.</p><section className="creator-panel" id="creator-businesses"><h2>الأماكن وحالتها</h2><p>البحث والحالة بيصفّوا القائمة فقط. المؤشرات فوق بتشمل كل الأماكن حسب اختيار مراكز الاختبار.</p><div className="creator-table"><table><thead><tr><th>النشاط</th><th>الحالة</th><th>الفريق / الزوار</th><th>قائمة الانتظار</th><th>المتابعات</th><th>الأخطاء / الإشعارات الفاشلة</th><th>آخر تشغيل</th><th>الإجراء</th></tr></thead><tbody>{data.businesses.map(b => <tr key={b.id}><td><b>{b.name || 'نشاط بدون اسم'}</b>{b.demo && <small>مركز اختبار</small>}<small dir="ltr">{b.owner_email}</small></td><td><span className={'creator-badge ' + b.status}>{b.status === 'active' ? 'نشط' : b.status === 'setup' ? 'تحت الإعداد' : 'بدون نشاط حديث'}</span></td><td>{n(b.staff)} / {n(b.visitors)}</td><td>{n(b.waiting)}</td><td>{n(b.stalled)} خدمة · {n(b.uncollected)} استلام</td><td>{n(b.errors)} / {n(b.failed_push)}</td><td>{date(b.last_activity)}</td><td><a className="btn secondary" href={manage(b)}>إدارة المكان</a></td></tr>)}</tbody></table></div>{!data.businesses.length && <p>مفيش أنشطة مطابقة. جرّب عرض مراكز الاختبار لو لسه بتجهّز أول عميل.</p>}<Pagination page={places} total={data.businessPages} onChange={setPlaces} t={ar}/></section><section className="creator-panel" id="creator-health"><h2>أولويات التشغيل</h2><div className="creator-health-grid"><article><strong>{n(data.summary.errors)}</strong><span>مرات الخطأ · 24 ساعة</span><a href="#creator-incidents">راجع سجل الأخطاء ←</a></article><article><strong>{n(data.summary.failedPush)}</strong><span>مهام إشعارات فاشلة وغير مكتملة · 24 ساعة</span><p>راجع صلاحية الإشعارات وسجلات المزوّد قبل إعادة المحاولة.</p></article><article><strong>{n(data.summary.followUps)}</strong><span>خدمة أو استلام متأخر حاليًا</span><p>راجع صف المكان وتابع مع فريقه؛ الحالة مش بتتغيّر تلقائيًا من اللوحة.</p></article></div><h2 id="creator-incidents">الأخطاء المسجّلة — آخر 24 ساعة</h2><p>بنجمّع نفس الخطأ خلال 5 دقائق. التسجيل بيبدأ من تفعيل المراقبة، ومش بيحتوي على كلمات مرور أو روابط تذاكر أو بيانات العملاء.</p>{data.incidents.map(i => <article className="creator-incident" key={i.id}><b>{i.business || 'خطأ عام بالمنصّة'}</b><span>{({ api_unavailable: 'فيه مشكلة في تنفيذ طلب API', queue_settlement_failed: 'فشل تحديث أدوار الانتظار', push_delivery_failed: 'فشل توصيل إشعار' } as Record<string, string>)[i.code] || 'خطأ تشغيلي'}</span><code dir="ltr">{i.route}</code><small>{n(i.occurrences)} مرات · {date(i.last_seen)}</small>{i.business && <a href={"/creator/places?" + new URLSearchParams({ search: i.business, demos: demos ? "1" : "0" })}>راجع المكان ←</a>}</article>)}{!data.incidents.length && <p>مفيش أخطاء مسجّلة في الفترة دي.</p>}<Pagination page={issues} total={data.incidentPages} onChange={setIssues} t={ar}/></section><p className="creator-note">الأخطاء المتوقعة زي إدخال بيانات غلط أو رفض الدخول مش محسوبة كعطل. أعطال المنصّة أو قاعدة البيانات بالكامل ممكن تحتاج مراجعة Vercel وSupabase مباشرة.</p></>}</main>;
}
