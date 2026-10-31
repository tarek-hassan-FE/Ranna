"use client";
import { useEffect, useState } from "react";
import {SettingsTitle} from "./settings-help";
import { Clock3 } from "lucide-react";
import { trialState, type BusinessPlan as Plan, type BillingCycle, type PlanId } from "../../lib/plans";
import Pricing from "./pricing";
import "./pricing.css";
type T = (en: string, ar: string) => string;
export default function BusinessPlan({ t, compact = false }: { t: T; compact?: boolean }) {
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
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selected_plan, billing_cycle }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setPlan(data.plan); setMessage(t("Package selected. Feature and usage limits now apply. No charge was made.", "الباقة اتحددت وحدودها بتتطبق. مفيش رسوم اتخصمت."));
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to save."); } finally { setBusy(false); }
  }
  const state = plan && trialState(plan);
  return <section className={`business-plan panel${compact ? " plan-compact" : ""}`} id="business-plan"><div className="plan-heading"><Clock3 size={24}/><div><SettingsTitle title={t("Your trial and package","تجربتك وباقتك")} topic="plan" t={t}/><p>{!plan ? t("Loading your plan…", "بنحمّل تفاصيل الباقة…") : plan.access_mode === "pilot" ? t("Your pilot is active. Selected package limits apply.", "التجربة الحالية مستمرة مع تطبيق حدود الباقة المختارة.") : state?.expired ? t("Your trial has ended. New check-ins are paused; you can finish existing tickets. Contact Ranna to discuss continuing the pilot. No automatic charges.", "انتهت التجربة. التسجيلات الجديدة واقفة، وتقدر تكمّل التذاكر الحالية. كلم رنّة لمناقشة استمرار التجربة. مفيش خصم تلقائي.") : t(`${state?.daysLeft} days left · selected package features`, `متبقي ${state?.daysLeft} أيام · مميزات الباقة المختارة`)}</p>{plan?.trial_ends_at && <small>{t("Trial ends: ", "التجربة بتخلص: ")}{new Date(plan.trial_ends_at).toLocaleString(t("en-GB", "ar-EG-u-nu-latn"), { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" })} {t("Cairo time", "بتوقيت القاهرة")}</small>}</div></div>
    {error && <p role="alert">{error} <button className="btn secondary" onClick={() => setReload(value => value + 1)}>{t("Retry", "حاول تاني")}</button></p>}{message && <p role="status">{message}</p>}
    {plan && (compact ? <details><summary>{t("Compare and change packages", "قارن وغيّر الباقة")}</summary><Pricing key={plan.billing_cycle} t={t} selected={plan.selected_plan} cycle={plan.billing_cycle} onSelect={select} busy={busy}/></details> : <Pricing key={plan.billing_cycle} t={t} selected={plan.selected_plan} cycle={plan.billing_cycle} onSelect={select} busy={busy}/>)}
  </section>;
}
