"use client";
import { useEffect, useRef, useState } from "react";
import {SettingsTitle} from "./settings-help";
import { Clock3 } from "lucide-react";
import { plans, trialState, type BusinessPlan as Plan, type BillingCycle, type PlanId } from "../../lib/plans";
import Pricing from "./pricing";
import "./pricing.css";
type T = (en: string, ar: string) => string;
export default function BusinessPlan({ t, compact = false }: { t: T; compact?: boolean }) {
  const retry = useRef<{ id: string; selected_plan: PlanId; billing_cycle: BillingCycle } | null>(null);
  const [plan, setPlan] = useState<Plan>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/plan", { cache: "no-store", signal: abort.signal }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error); setPlan(data.plan); setError("");
    }).catch(error => { if (!abort.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load plan."); });
    return () => abort.abort();
  }, [reload]);
  async function select(selected_plan: PlanId, billing_cycle: BillingCycle) {
    if (busy || plan?.change_request?.status === "pending") return;
    if (!retry.current || retry.current.selected_plan !== selected_plan || retry.current.billing_cycle !== billing_cycle) retry.current = { id: crypto.randomUUID(), selected_plan, billing_cycle };
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(retry.current) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setPlan(data.plan); retry.current = null; setMessage(data.plan.change_request?.status !== "pending" ? t("Request status refreshed.", "تم تحديث حالة الطلب.") : t("Request sent for creator approval. Your current package stays active until approved.", "الطلب اتبعت لموافقة صاحب المنتج. باقتك الحالية مستمرة لحد الموافقة."));
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to save."); } finally { setBusy(false); }
  }
  const pending = plan?.change_request?.status === "pending";
  const packageName = (id: PlanId) => { const item = plans.find(value => value.id === id)!; return t(item.name, item.ar); };
  const cycleName = (cycle: BillingCycle) => cycle === "annual" ? t("Annual", "سنوي") : t("Monthly", "شهري");
  const state = plan && trialState(plan);
  return <section className={`business-plan panel${compact ? " plan-compact" : ""}`} id="business-plan"><div className="plan-heading"><Clock3 size={24}/><div><SettingsTitle title={t("Your trial and package","تجربتك وباقتك")} topic="plan" t={t}/><p>{!plan ? t("Loading your plan…", "بنحمّل تفاصيل الباقة…") : plan.access_mode === "pilot" ? t("Your pilot is active. Selected package limits apply.", "التجربة الحالية مستمرة مع تطبيق حدود الباقة المختارة.") : state?.expired ? t("Your trial has ended. New check-ins are paused; you can finish existing tickets. Contact Ranna to discuss continuing the pilot. No automatic charges.", "انتهت التجربة. التسجيلات الجديدة واقفة، وتقدر تكمّل التذاكر الحالية. كلم رنّة لمناقشة استمرار التجربة. مفيش خصم تلقائي.") : t(`${state?.daysLeft} days left · selected package features`, `متبقي ${state?.daysLeft} أيام · مميزات الباقة المختارة`)}</p>{plan?.trial_ends_at && <small>{t("Trial ends: ", "التجربة بتخلص: ")}{new Date(plan.trial_ends_at).toLocaleString(t("en-GB", "ar-EG-u-nu-latn"), { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" })} {t("Cairo time", "بتوقيت القاهرة")}</small>}</div></div>
    {error && <p role="alert">{error} <button className="btn secondary" onClick={() => setReload(value => value + 1)}>{t("Retry", "حاول تاني")}</button></p>}{message && <p role="status">{message}</p>}
    {plan && <p><strong>{t("Current package: ", "الباقة الحالية: ")}{packageName(plan.selected_plan)} · {cycleName(plan.billing_cycle)}</strong></p>}
    {plan?.change_request && <p role="status">{pending ? t("Awaiting creator approval: ", "في انتظار موافقة صاحب المنتج: ") : plan.change_request.status === "rejected" ? t("Request rejected: ", "تم رفض الطلب: ") : t("Request approved: ", "تمت الموافقة على الطلب: ")}{packageName(plan.change_request.selected_plan)} · {cycleName(plan.change_request.billing_cycle)}. {pending && t("Current features and limits remain active.", "مميزات وحدود الباقة الحالية مستمرة.")}</p>}
    {plan && <button type="button" className="btn secondary" disabled={busy} onClick={() => setReload(value => value + 1)}>{t("Refresh request status", "حدّث حالة الطلب")}</button>}
    {plan && (compact ? <details><summary>{t("Compare and request a change", "قارن واطلب تغيير الباقة")}</summary><Pricing key={plan.billing_cycle} t={t} selected={plan.selected_plan} cycle={plan.billing_cycle} onSelect={select} busy={busy || pending}/></details> : <Pricing key={plan.billing_cycle} t={t} selected={plan.selected_plan} cycle={plan.billing_cycle} onSelect={select} busy={busy || pending}/>)}
  </section>;
}
