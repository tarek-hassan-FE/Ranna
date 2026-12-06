"use client";
import CreatorNavigation from "./creator-navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Brand from "./ranna-brand";
import Pagination from "./pagination";
import { plans, type PlanId, type BillingCycle, type PlanChangeRequest } from "../../lib/plans";

type Place = {
  plan_request?: Pick<PlanChangeRequest, "id" | "selected_plan" | "billing_cycle" | "requested_at"> | null;
  id: string; name: string; owner_email: string | null; demo: boolean;
  selected_plan: PlanId | null; billing_cycle: BillingCycle | null; access_mode: string | null; access_enabled: boolean; access_version: number; trial_ends_at: string | null; paid_until: string | null;
  last_payment_id: string | null; recent_receipt_id: string | null; last_paid_on: string | null; last_paid_plan: PlanId | null;
  last_paid_cycle: BillingCycle | null; last_recorded_at: string | null; last_payment_note: string | null;
};
type Data = { places: Place[]; total: number; page: number; pages: number };
type Draft = { action: "payment" | "access" | "approve" | "reject"; place: Place; id: string; paid_on: string; note: string };
const t = (_: string, ar: string) => ar;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const date = (value: string) => new Date(value.length === 10 ? value + "T12:00:00Z" : value).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", dateStyle: "medium", ...(value.length === 10 ? {} : { timeStyle: "short" as const }) });
const packageName = (id: PlanId | null) => plans.find(p => p.id === id)?.ar || "الباقة غير متاحة";
const cycleName = (value: BillingCycle | null) => value === "annual" ? "سنوي" : "شهري";

export default function CreatorPlaces() {
  const [data, setData] = useState<Data>();
  const [search, setSearch] = useState(""); const [demos, setDemos] = useState(false); const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);
  const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [draft, setDraft] = useState<Draft>();
  const dialog = useRef<HTMLDialogElement>(null); const trigger = useRef<HTMLButtonElement | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null); const inFlight = useRef(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetch("/api/creator/places?" + new URLSearchParams({ search, page: String(page), demos: demos ? "1" : "0" }), { cache: "no-store", signal });
      if (response.status === 401) { location.assign("/auth?next=creator"); return; }
      const result = await response.json(); if (!response.ok) throw new Error(result.error);
      if (signal?.aborted) return;
      if (page !== result.page) { setPage(result.page); return; }
      setData(result); setError("");
    } catch (e) { if (!signal?.aborted) setError(e instanceof Error ? e.message : "مقدرناش نحمّل الأماكن."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [search, page, demos]);
  useEffect(() => { const params = new URLSearchParams(window.location.search); setSearch(params.get("search")?.slice(0,80) || ""); setDemos(params.get("demos") === "1"); }, []);
  useEffect(() => {
    document.documentElement.lang = "ar"; document.documentElement.dir = "rtl";
    const controller = new AbortController(); const timer = setTimeout(() => void load(controller.signal), 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [load]);
  useEffect(() => {
    if (draft && !dialog.current?.open) {
      dialog.current?.showModal();
      if (draft.action !== "payment") dialog.current?.querySelector<HTMLButtonElement>("[data-dialog-cancel]")?.focus();
    }
  }, [draft]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  function close() { if (inFlight.current) return; dialog.current?.close(); setDraft(undefined); setError(""); trigger.current?.focus(); }
  async function save() {
    if (!draft || inFlight.current) return;
    inFlight.current = true; setSaving(true); setError("");
    try {
      const reviewing = draft.action === "approve" || draft.action === "reject";
      const r = await fetch(reviewing ? "/api/creator/places/plan" : draft.action === "access" ? "/api/creator/places/access" : "/api/creator/places", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reviewing ? { workspace: draft.place.id, id: draft.place.plan_request!.id, decision: draft.action === "approve" ? "approved" : "rejected" } : draft.action === "access" ? { workspace: draft.place.id, enabled: !draft.place.access_enabled, version: draft.place.access_version } : {
        id: draft.id, workspace: draft.place.id, selected_plan: draft.place.selected_plan, billing_cycle: draft.place.billing_cycle,
        previous_payment: draft.place.recent_receipt_id, paid_on: draft.paid_on, note: draft.note,
      }) });
      const result = await r.json(); if (!r.ok) throw new Error(result.error);
      setNotice(reviewing ? `تم ${draft.action === "approve" ? "قبول" : "رفض"} طلب تغيير باقة ${draft.place.name}.` : draft.action === "access" ? `ات${draft.place.access_enabled ? "وقف" : "فعّل"} وصول ${draft.place.name}.` : `اتسجّل دفع ${draft.place.name} بتاريخ ${date(draft.paid_on)}.${result.payment?.paid_until ? ` الوصول المدفوع لحد ${date(result.payment.paid_until)}.` : ""}`);
      dialog.current?.close(); setDraft(undefined); trigger.current?.focus(); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "مقدرناش نحفظ التغيير. حاول تاني بنفس البيانات."); }
    finally { inFlight.current = false; setSaving(false); }
  }
  return <main className="creator-page creator-requests creator-places">
    <header><Brand /><a className="btn secondary" href="/creator">متابعة المنصّة</a></header>
    <CreatorNavigation current="/creator/places"/>
    <section className="creator-heading"><h1>الأماكن والمدفوعات</h1><p>كل الأماكن المسجّلة وباقاتها وآخر دفعة سجّلتها يدويًا. التواريخ بتوقيت القاهرة.</p><button className="btn secondary" disabled={loading || saving || !!draft} onClick={() => void load()}>حدّث القائمة</button></section>
    <section className="creator-filters"><label>ابحث باسم المكان أو إيميل صاحبه<input type="search" maxLength={80} value={search} disabled={saving || !!draft} onChange={e => { setSearch(e.target.value); setPage(1); }} /></label><label><input type="checkbox" checked={demos} disabled={saving || !!draft} onChange={e => { setDemos(e.target.checked); setPage(1); }} />اعرض مراكز الاختبار كمان</label></section>
    {error && !draft && <p className="creator-error" role="alert">{error}</p>}
    {notice && <p className="creator-note" ref={noticeRef} tabIndex={-1} role="status">{notice}</p>}
    <section className="trial-request-list" aria-label="الأماكن المسجّلة" aria-busy={loading}>
      {loading && <p role="status">جاري تحميل الأماكن…</p>}
      {data && <p>{data.total.toLocaleString("en-GB")} مكان مطابق</p>}
      {!loading && data?.places.length === 0 && <p className="creator-panel">مفيش أماكن مطابقة. جرّب تغيّر البحث أو تعرض مراكز الاختبار.</p>}
      {data?.places.map(place => <article key={place.id} className="creator-panel trial-request">
        <div className="trial-request-top"><h2>{place.name}</h2><span className="creator-badge">{place.access_enabled ? "الوصول مفعّل" : "الوصول متوقف"}</span>{place.demo && <span className="creator-badge">مركز اختبار</span>}</div>
        <p dir="ltr">{place.owner_email || "مفيش بريد صاحب نشاط مسجّل"}</p>
        <dl><div><dt>الباقة المختارة</dt><dd>{packageName(place.selected_plan)}{place.billing_cycle && ` · ${cycleName(place.billing_cycle)}`}</dd></div>
          <div><dt>الوصول الحالي</dt><dd>{place.access_mode === "pilot" ? "تشغيل تجريبي مستمر" : place.paid_until && Date.parse(place.paid_until) > Date.now() ? "مدفوع" : place.paid_until ? "الفترة المدفوعة خلصت" : place.access_mode === "trial" ? (place.trial_ends_at && Date.parse(place.trial_ends_at) > Date.now() ? "تجربة محدودة" : "التجربة خلصت") : "غير متاح"}</dd>{place.paid_until && <small>مدفوع لحد: {date(place.paid_until)}</small>}{place.trial_ends_at && <small>نهاية التجربة: {date(place.trial_ends_at)}</small>}</div>
          <div><dt>آخر تاريخ دفع مسجّل</dt><dd>{place.last_paid_on ? date(place.last_paid_on) : "مفيش دفعات مسجّلة"}</dd>{place.last_paid_plan && <small>{packageName(place.last_paid_plan)} · {cycleName(place.last_paid_cycle)}</small>}</div>
          <div><dt>وقت تسجيل آخر دفعة معروضة</dt><dd>{place.last_recorded_at ? date(place.last_recorded_at) : "—"}</dd></div>
          {place.last_payment_note && <div><dt>ملاحظة الدفعة</dt><dd>{place.last_payment_note}</dd></div>}
        </dl>
        {place.plan_request && <section className="creator-note" aria-label="طلب تغيير الباقة"><h3>طلب تغيير الباقة في انتظار المراجعة</h3><p>{packageName(place.plan_request.selected_plan)} · {cycleName(place.plan_request.billing_cycle)}<br/>تاريخ الطلب: {date(place.plan_request.requested_at)}</p><p>الباقة الحالية مستمرة لحد الموافقة. الموافقة مش بتسجّل دفعة أو تمدّ التجربة.</p><div className="trial-request-actions">{(["approve", "reject"] as const).map(action => <button key={action} type="button" className="btn secondary" disabled={loading || saving || !!draft} onClick={e => { trigger.current = e.currentTarget; setError(""); setNotice(""); setDraft({ action, place, id: place.plan_request!.id, paid_on: today(), note: "" }); }}>{action === "approve" ? "وافق على تغيير الباقة" : "ارفض الطلب"}</button>)}</div></section>}
        <div className="trial-request-actions"><button className="btn primary" disabled={loading || saving || !!draft || !place.selected_plan} onClick={e => { trigger.current = e.currentTarget; setError(""); setNotice(""); setDraft({ action: "payment", place, id: crypto.randomUUID(), paid_on: today(), note: "" }); }}>سجّل إن المكان دفع</button><button className="btn secondary" disabled={loading || saving || !!draft || !place.selected_plan} onClick={e => { trigger.current = e.currentTarget; setError(""); setNotice(""); setDraft({ action: "access", place, id: crypto.randomUUID(), paid_on: today(), note: "" }); }}>{place.access_enabled ? "وقّف الوصول" : "فعّل الوصول"}</button></div>
      </article>)}
      {data && <Pagination page={page} total={data.pages} onChange={setPage} t={t} />}
    </section>
    <p className="creator-note">تسجيل الدفع يدوي ومش بيخصم فلوس. كل دفعة بتفتح الوصول المدفوع شهر (أو سنة للاشتراك السنوي) من يوم الدفع، ولو فيه فترة مدفوعة لسه شغالة بتتمدّ من آخرها. اختيار الباقة لوحده مش دليل دفع.</p>
    <dialog ref={dialog} className="trial-review-dialog" aria-labelledby="payment-title" onCancel={e => { e.preventDefault(); close(); }} onKeyDown={e => {
      if (e.key !== "Tab") return;
      const elements = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input:not(:disabled),textarea:not(:disabled),button:not(:disabled)"));
      const first = elements[0], last = elements.at(-1);
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }}>
      {draft && <form onSubmit={e => { e.preventDefault(); void save(); }}><h2 id="payment-title">{draft.action === "approve" ? "توافق على تغيير الباقة؟" : draft.action === "reject" ? "ترفض طلب تغيير الباقة؟" : draft.action === "payment" ? "تأكيد تسجيل الدفع" : draft.place.access_enabled ? "توقّف وصول المكان؟" : "تفعّل وصول المكان؟"}</h2><p><b>{draft.place.name}</b><br />{packageName(draft.place.selected_plan)} · {cycleName(draft.place.billing_cycle)}</p>
        {draft.action === "approve" || draft.action === "reject" ? <p>الباقة المطلوبة: <b>{packageName(draft.place.plan_request!.selected_plan)} · {cycleName(draft.place.plan_request!.billing_cycle)}</b><br/>{draft.action === "approve" ? "الموافقة هتطبّق مميزات الباقة وحد حسابات الفريق فورًا. مش هتسجّل دفعة أو تمدّ التجربة." : "الرفض هيحتفظ بالباقة الحالية، وصاحب النشاط يقدر يبعت طلب جديد."}</p> : draft.action === "payment" ? <><p>أكّد إنك استلمت الدفع خارج رنّة. هنحفظ التاريخ والباقة وحسابك في سجل خاص، ونمدّ الوصول المدفوع {draft.place.billing_cycle === "annual" ? "سنة" : "شهر"}.</p>
        <label>تاريخ الدفع<input autoFocus type="date" required min="2000-01-01" max={today()} value={draft.paid_on} disabled={saving} onChange={e => setDraft({ ...draft, paid_on: e.target.value })} /></label>
        <label>ملاحظة اختيارية<textarea maxLength={300} value={draft.note} disabled={saving} onChange={e => setDraft({ ...draft, note: e.target.value })} /></label></> : <p>{draft.place.access_enabled ? "هنوقف وصول صاحب النشاط والفريق وروابط العملاء والتسجيل بالـQR والإشعارات والتقارير المجدولة. بيانات المكان هتفضل محفوظة وتقدر تفعّله تاني من هنا." : "هنرجّع وصول المكان بنفس حساباته وروابطه. تاريخ التجربة وحدود الباقة هيفضلوا زي ما هم؛ التفعيل مش بيسجّل دفعة أو يمدّ التجربة."}</p>}
        {error && <p role="alert" className="creator-error">{error}</p>}
        <div className="trial-request-actions"><button className="btn primary" type="submit" disabled={saving}>{saving ? "جاري الحفظ…" : draft.action === "approve" ? "أكّد الموافقة وتطبيق الباقة" : draft.action === "reject" ? "أكّد رفض الطلب" : draft.action === "payment" ? "أكّد استلام الدفع" : draft.place.access_enabled ? "أكّد إيقاف الوصول" : "أكّد تفعيل الوصول"}</button><button className="btn secondary" type="button" data-dialog-cancel autoFocus={draft.action !== "payment"} disabled={saving} onClick={close}>رجوع</button></div>
      </form>}
    </dialog>
  </main>;
}
