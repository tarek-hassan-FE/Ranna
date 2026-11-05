'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Brand from './ranna-brand';
import { plans } from '../../lib/plans';
import { planQuote, pricingUpdateSchema, type PlanPricing, type PricingValues } from '../../lib/plan-pricing';
import './creator-pricing.css';
type History = { version: number; values: PricingValues; changed_at: string; changed_by: string };
const money = (value: number) => value.toLocaleString('ar-EG-u-nu-latn') + ' ج.م';
export default function CreatorPricing() {
  const router = useRouter();
  const [pricing, setPricing] = useState<PlanPricing>();
  const [history, setHistory] = useState<History[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [conflict, setConflict] = useState(false);
  const inFlight = useRef(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/creator/pricing', { cache: 'no-store', signal });
      if (response.status === 401) { location.assign('/auth?next=creator'); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (signal?.aborted) return;
      setPricing(result.pricing); setHistory(result.history); setConflict(false); setNotice('');
    } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : 'مقدرناش نحمّل الأسعار.'); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl';
    const controller = new AbortController(); void load(controller.signal); return () => controller.abort();
  }, [load]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pricing || inFlight.current || conflict) return;
    const parsed = pricingUpdateSchema.safeParse(pricing);
    if (!parsed.success) { setError('اكتب أسعار صحيحة من 1 لمليون جنيه، وخصومات صحيحة من 0 لـ100٪.'); return; }
    inFlight.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/creator/pricing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.data) });
      const result = await response.json();
      if (response.status === 409) setConflict(true);
      if (!response.ok) throw new Error(result.error);
      setPricing(result.pricing);
      // The response is authoritative; refresh server-rendered pricing for future navigation.
      router.refresh();
      setNotice('اتنشرت الأسعار والخصومات. الزوار هيشوفوا التحديث لما يفتحوا الصفحة من جديد.');
      setHistory(items => [result.change, ...items.filter(item => item.version !== result.change.version)].slice(0, 10));
    } catch (e) { setError(e instanceof Error ? e.message : 'مقدرناش نحفظ الأسعار.'); }
    finally { inFlight.current = false; setSaving(false); }
  }
  function change(key: keyof PricingValues, value: string) {
    setPricing(current => current && ({ ...current, [key]: value === '' ? NaN : Number(value) })); setNotice('');
  }
  return <main className="creator-page creator-pricing"><header><Brand/><a href="/creator" className="btn secondary">متابعة المنصّة</a></header>
    <nav className="creator-nav" aria-label="إدارة المنتج"><a href="/creator">نظرة عامة</a><a href="/creator/requests">طلبات التجربة</a><a href="/creator/places">الأماكن والمدفوعات</a><a href="/creator/pricing" aria-current="page">الباقات والأسعار</a></nav>
    <section className="creator-heading"><span className="eyebrow">رنّة · إدارة المنتج</span><h1>الباقات والأسعار والخصومات</h1><p>غيّر الأسعار المنشورة لكل فرع قبل الضريبة. المعاينة تحت بتوضح المبلغ النهائي؛ الحفظ بينشر التغييرات مباشرة.</p><button className="btn secondary" disabled={saving || loading} onClick={() => void load()}>حدّث البيانات من الخادم</button></section>
    {error && <p className="creator-error" role="alert">{error}</p>}{notice && <p className="creator-note" role="status">{notice}</p>}
    {loading ? <p role="status">جاري تحميل الأسعار…</p> : pricing && <form onSubmit={save}>
      <fieldset disabled={saving || conflict}><legend>إعدادات الأسعار المنشورة</legend>
        <section className="creator-panel"><h2>التوفير السنوي</h2><label>خصم الدفع السنوي ٪<input type="number" min="0" max="100" step="1" required value={Number.isFinite(pricing.annual_discount) ? pricing.annual_discount : ''} onChange={e => change('annual_discount', e.target.value)}/></label><p>السنوي = السعر الشهري × 12، بعد خصم الباقة ثم الخصم السنوي. بنقرّب المبلغ النهائي لأقرب جنيه مرة واحدة. اكتب 0 لإيقاف أي خصم.</p></section>
        <div className="creator-pricing-grid">{plans.map(plan => {
          const monthly = planQuote(pricing, plan.id, 'monthly'), annual = planQuote(pricing, plan.id, 'annual');
          const valid = pricingUpdateSchema.safeParse(pricing).success;
          return <section className="creator-panel" key={plan.id}><h2>{plan.ar} <small lang="en">{plan.name}</small></h2>
            <label>السعر الشهري قبل الخصم · ج.م<input type="number" required min="1" max="1000000" step="1" value={Number.isFinite(pricing[`${plan.id}_price`]) ? pricing[`${plan.id}_price`] : ''} onChange={e => change(`${plan.id}_price`, e.target.value)}/></label>
            <label>خصم الباقة العام ٪<input type="number" required min="0" max="100" step="1" value={Number.isFinite(pricing[`${plan.id}_discount`]) ? pricing[`${plan.id}_discount`] : ''} onChange={e => change(`${plan.id}_discount`, e.target.value)}/></label>
            <dl aria-label={'معاينة ' + plan.ar}><div><dt>النهائي الشهري</dt><dd>{valid ? money(monthly.amount) : '—'}</dd></div><div><dt>النهائي السنوي</dt><dd>{valid ? money(annual.amount) : '—'}</dd></div></dl><small>{plan.staff} حسابات فريق · {plan.tickets} زيارة شهريًا</small>
          </section>;
        })}</div>
        <p className="creator-note">الخصومات عامة لكل الشركاء، ومش أكواد خاصة. التغيير مبيحصّلش رسوم ومبيغيّرش صلاحيات الباقات أو مدة التجربة أو سجلات المدفوعات اليدوية. اتفق مع الشريك على المبلغ قبل تسجيل أي دفعة.</p>
        <button className="btn primary" type="submit">{saving ? 'جاري النشر…' : 'انشر الأسعار والخصومات'}</button>
      </fieldset>
    </form>}
    <section className="creator-panel"><h2>آخر تغييرات الأسعار</h2>{!history.length && <p>مفيش تغييرات مسجّلة لسه.</p>}{history.map(item => <article className="creator-pricing-history" key={item.version}><h3>الإصدار {item.version}</h3><p>{new Date(item.changed_at).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo' })} · بتوقيت القاهرة</p><small>بواسطة: <bdi>{item.changed_by}</bdi></small><p>الخصم السنوي: {item.values.annual_discount}٪</p><ul>{plans.map(plan => <li key={plan.id}>{plan.ar}: {money(item.values[`${plan.id}_price`])} شهريًا قبل الخصم · خصم الباقة {item.values[`${plan.id}_discount`]}٪</li>)}</ul></article>)}</section>
  </main>;
}
