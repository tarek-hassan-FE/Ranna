"use client";
import { withBranch } from "./branch-navigation";
import { useEffect, useRef, useState } from "react";
import {SettingsTitle} from "./settings-help";
import { CircleCheck, CircleX, Clock3, RefreshCw, TriangleAlert, X } from "lucide-react";
import { plans, accessState, type BusinessPlan as Plan, type BillingCycle, type PlanId } from "../../lib/plans";
import Pricing from "./pricing";
import "./pricing.css";
import "./business-plan.css";
type T = (en: string, ar: string) => string;
// Decided requests are announced once per device; the id is not sensitive.
const SEEN_KEY = "ranna-plan-request-seen-v1";
const TRIAL_REMINDER_DAYS = 3;
function seenRequest() { try { return localStorage.getItem(SEEN_KEY); } catch { return null; } }
function markSeen(id: string) { try { localStorage.setItem(SEEN_KEY, id); } catch {} }
export default function BusinessPlan({ t, compact = false }: { t: T; compact?: boolean }) {
  const retry = useRef<{ id: string; selected_plan: PlanId; billing_cycle: BillingCycle } | null>(null);
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [decided, setDecided] = useState<string>();
  function receive(next: Plan) {
    setPlan(next);
    const request = next.change_request;
    if (request && request.status !== "pending" && seenRequest() !== request.id) { setDecided(request.id); markSeen(request.id); }
  }
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/plan", { cache: "no-store", signal: abort.signal }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error); receive(data.plan); setError("");
    }).catch(error => { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load plan."); })
      .finally(() => { if (!abort.signal.aborted) setRefreshing(false); });
    // Full-document navigation may skip unmount; WebKit reports the orphaned fetch otherwise.
    const stop = () => abort.abort();
    addEventListener("beforeunload", stop); addEventListener("pagehide", stop);
    return () => { stop(); removeEventListener("beforeunload", stop); removeEventListener("pagehide", stop); };
  }, [reload]);
  async function select(selected_plan: PlanId, billing_cycle: BillingCycle) {
    if (busy || plan?.change_request?.status === "pending") return;
    if (!retry.current || retry.current.selected_plan !== selected_plan || retry.current.billing_cycle !== billing_cycle) retry.current = { id: crypto.randomUUID(), selected_plan, billing_cycle };
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(retry.current) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      receive(data.plan); retry.current = null;
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to save."); } finally { setBusy(false); }
  }
  const refresh = () => { setRefreshing(true); setReload(value => value + 1); };
  const request = plan?.change_request;
  const pending = request?.status === "pending";
  const packageName = (id: PlanId) => { const item = plans.find(value => value.id === id)!; return t(item.name, item.ar); };
  const cycleName = (cycle: BillingCycle) => cycle === "annual" ? t("Annual", "سنوي") : t("Monthly", "شهري");
  const state = plan ? accessState(plan) : undefined;
  const paid = state?.kind === "paid";
  const endDate = state?.endsAt ? new Date(state.endsAt).toLocaleString(t("en-GB", "ar-EG-u-nu-latn"), { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" }) : "";
  const trialEnding = !!state && state.kind !== "pilot" && (state.expired || (state.daysLeft ?? 0) <= TRIAL_REMINDER_DAYS);
  const trialText = paid
    ? state?.expired
      ? t("Your paid period has ended. New check-ins are paused; you can finish current tickets. Contact Ranna to renew.", "الفترة المدفوعة خلصت. التسجيلات الجديدة واقفة، وتقدر تكمّل التذاكر الحالية. كلّم رنّة عشان تجدّد.")
      : state?.daysLeft === 1 ? t("Your paid period ends in 1 day. Contact Ranna to renew.", "الفترة المدفوعة بتخلص بعد يوم واحد. كلّم رنّة عشان تجدّد.") : t(`Your paid period ends in ${state?.daysLeft} days. Contact Ranna to renew.`, `الفترة المدفوعة بتخلص بعد ${state?.daysLeft} أيام. كلّم رنّة عشان تجدّد.`)
    : state?.expired
      ? t("Your trial has ended. New check-ins are paused; you can finish current tickets. Contact Ranna to continue.", "التجربة خلصت. التسجيلات الجديدة واقفة، وتقدر تكمّل التذاكر الحالية. كلّم رنّة عشان تكمّل.")
      : state?.daysLeft === 1 ? t("Your trial ends in 1 day.", "التجربة بتخلص بعد يوم واحد.") : t(`Your trial ends in ${state?.daysLeft} days.`, `التجربة بتخلص بعد ${state?.daysLeft} أيام.`);

  const requestNotice = request && (pending
    ? <div className="plan-notice is-pending" role="status"><Clock3 size={20} aria-hidden="true"/><div><b>{t("Change requested: ", "طلبت تغيير الباقة: ")}{packageName(request.selected_plan)} · {cycleName(request.billing_cycle)}</b><p>{t("Waiting for approval. Your current package stays active.", "في انتظار الموافقة. باقتك الحالية شغالة لحد ما يتوافق.")}</p></div><button type="button" className="plan-notice-action" disabled={refreshing} onClick={refresh}><RefreshCw size={16} aria-hidden="true"/>{t("Check status", "حدّث الحالة")}</button></div>
    : decided === request.id && (request.status === "approved"
      ? <div className="plan-notice is-approved" role="status"><CircleCheck size={20} aria-hidden="true"/><div><b>{t("Package change approved", "تمت الموافقة على تغيير الباقة")}</b><p>{t("You're now on ", "إنت دلوقتي على باقة ")}{packageName(request.selected_plan)} · {cycleName(request.billing_cycle)}.</p></div><button type="button" className="plan-notice-close" aria-label={t("Dismiss", "إخفاء")} onClick={() => setDecided(undefined)}><X size={18}/></button></div>
      : <div className="plan-notice is-rejected" role="status"><CircleX size={20} aria-hidden="true"/><div><b>{t("Package change not approved", "طلب تغيير الباقة اترفض")}</b><p>{packageName(request.selected_plan)} · {cycleName(request.billing_cycle)}. {t("You can send a new request.", "تقدر تبعت طلب جديد.")}</p></div><button type="button" className="plan-notice-close" aria-label={t("Dismiss", "إخفاء")} onClick={() => setDecided(undefined)}><X size={18}/></button></div>));

  if (compact) {
    // Dashboard: render only when the owner has something to know or do.
    if (!plan || (!trialEnding && !requestNotice)) return null;
    return <section className="plan-alerts" aria-label={t("Package", "الباقة")}>
      {trialEnding && <div className={`plan-notice ${state?.expired ? "is-rejected" : "is-pending"}`} role="status"><TriangleAlert size={20} aria-hidden="true"/><div><b>{trialText}</b></div><a className="plan-notice-action" href={withBranch("/?view=settings-plan#business-plan")}>{t("View package", "شوف الباقة")}</a></div>}
      {requestNotice}
    </section>;
  }

  return <section className="business-plan panel" id="business-plan">
    <SettingsTitle title={t("Current package", "الباقة الحالية")} topic="plan" t={t}/>
    {error && <p role="alert">{error} <button className="btn secondary" onClick={refresh}>{t("Retry", "حاول تاني")}</button></p>}
    {!plan ? !error && <p>{t("Loading your package…", "بنحمّل تفاصيل الباقة…")}</p> : <>
      <div className="plan-summary">
        <div><strong>{packageName(plan.selected_plan)}</strong><span>{cycleName(plan.billing_cycle)}</span></div>
        <span className={`plan-badge${state?.expired ? " is-ended" : ""}`}>{state?.kind === "pilot" ? t("Pilot active", "تجربة مفتوحة") : paid ? (state?.expired ? t("Paid period ended", "الفترة المدفوعة خلصت") : t("Paid · active", "مدفوع · شغّال")) : state?.expired ? t("Trial ended", "التجربة خلصت") : state?.daysLeft === 1 ? t("Trial · 1 day left", "تجربة · فاضل يوم") : t(`Trial · ${state?.daysLeft} days left`, `تجربة · فاضل ${state?.daysLeft} أيام`)}</span>
      </div>
      {state?.endsAt && state.kind !== "pilot" && <p className="plan-trial-end">{state.expired ? trialText : <>{paid ? t("Paid until ", "مدفوع لحد ") : t("Trial ends ", "التجربة بتخلص ")}{endDate} {t("Cairo time", "بتوقيت القاهرة")}</>}</p>}
      {requestNotice}
      <h3 className="plan-change-title">{t("Change package", "غيّر الباقة")}</h3>
      <Pricing key={plan.billing_cycle} t={t} selected={plan.selected_plan} cycle={plan.billing_cycle} onSelect={select} busy={busy || pending}/>
    </>}
  </section>;
}
