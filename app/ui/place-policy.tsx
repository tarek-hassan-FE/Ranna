"use client";

import { useRef, useState, type FormEvent } from "react";
import type { PlacePolicy, PolicyAcceptance, PolicyVisit } from "../../lib/place-policy";
import type { Command, Workspace } from "../../lib/model";
import BrandedQR from "./branded-qr";
import { branchFetch } from "./branch-navigation";
import "./place-policy.css";

type Translate = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;

export function PolicyText({ policy, t }: { policy: Pick<PlacePolicy, "ar"|"en">; t: Translate }) {
  const english = Boolean(policy.en) && t("en", "ar") === "en";
  return <p className="place-policy-copy" lang={english ? "en" : "ar"} dir={english ? "ltr" : "rtl"}>{english ? policy.en : policy.ar}</p>;
}

export function PolicyPrompt({ policy, accept, t, busy }: {
  policy: PlacePolicy; accept: (choice: PolicyAcceptance) => void; t: Translate; busy: boolean;
}) {
  const language = policy.en && t("en", "ar") === "en" ? "en" : "ar";
  return <section className="place-policy-prompt" aria-labelledby="place-policy-heading">
    <h2 id="place-policy-heading">{t("Center policy", "سياسة المركز")}</h2>
    <PolicyText policy={policy} t={t}/>
    <button className="btn primary full" disabled={busy} onClick={() => accept({ version: policy.version, language })}>
      {t("I’ve read the policy. Continue", "قرأت سياسة المركز، كمّل")}
    </button>
  </section>;
}

export function PolicySettings({ policy, t, refresh }: { policy?: PlacePolicy; t: Translate; refresh: () => Promise<boolean> }) {
  const [draft, setDraft] = useState({ ar: policy?.ar ?? "", en: policy?.en ?? "", assisted: policy?.assisted ?? false });
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!preview || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await branchFetch("/api/place-policy", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      if (!response.ok) throw new Error((await response.json()).error);
      setSaved(true);
      setPreview(false);
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t("Could not publish policy.", "تعذّر نشر السياسة."));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function patch(value: Partial<typeof draft>) {
    setDraft(current => ({ ...current, ...value }));
    setPreview(false);
    setSaved(false);
  }

  return <section className="panel form-panel">
    <h2>{t("Policy text", "نص السياسة")}</h2>
    <p>{t("Publish the policy guests will see before check-in at every branch.", "انشر السياسة اللي العميل هيقراها قبل التسجيل في كل الفروع.")}</p>
    <form onSubmit={publish}>
      <label>{t("Policy in Arabic", "السياسة بالعربي")}
        <textarea required rows={5} maxLength={4000} dir="rtl" disabled={busy} value={draft.ar} onChange={e => patch({ar:e.target.value})}/></label>
      <label>{t("Policy in English (optional)", "السياسة بالإنجليزي (اختياري)")}
        <textarea rows={5} maxLength={4000} dir="ltr" disabled={busy} value={draft.en} onChange={e => patch({en:e.target.value})}/></label>
      <label className="policy-assisted"><input type="checkbox" checked={draft.assisted} disabled={busy} onChange={e => patch({assisted:e.target.checked})}/>
        {t("Allow staff to record acknowledgement after the guest reads the policy", "اسمح للفريق يسجّل التأكيد بعد ما العميل يقرا السياسة")}</label>
      {preview ? <>
        <p className="place-policy-copy" lang="ar" dir="rtl">{draft.ar.trim()}</p>
        {draft.en.trim() && <p className="place-policy-copy" lang="en" dir="ltr">{draft.en.trim()}</p>}
        <button className="btn primary" disabled={busy}>{t("Publish to all branches", "انشر لكل الفروع")}</button>
      </> : <button type="button" className="btn secondary" disabled={busy || !draft.ar.trim()} onClick={() => setPreview(true)}>{t("Preview policy", "عاين السياسة")}</button>}
    </form>
    {saved && <p role="status">{t("Policy published.", "اتنشرت السياسة.")}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function StaffPolicy({ entry, kind, policy, link, run, busy, t }: {
  entry: PolicyVisit & { id:string }; kind: "guest"|"ticket"; policy?: PlacePolicy;
  link:string; run:Run; busy:boolean; t:Translate;
}) {
  if (!entry.policyRequired || !policy) return null;
  if (entry.policyReceipt) return <p className="shift-hint">{entry.policyReceipt.source === "staff"
    ? t("Policy acknowledgement recorded by staff", "الفريق سجّل تأكيد السياسة")
    : t("Guest acknowledged the policy", "العميل أكّد الاطلاع على السياسة")}</p>;
  const language = policy.en && t("en", "ar") === "en" ? "en" : "ar";
  return <details className="policy-reception">
    <summary>{t("Policy acknowledgement pending", "مستنيين تأكيد الاطلاع على السياسة")}</summary>
    <PolicyText policy={policy} t={t}/>
    <BrandedQR value={link} caption="CHECK IN" label={t("Customer policy QR","كود سياسة المركز للعميل")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("Open the customer ticket","افتح تذكرة العميل")}/>
    <a className="btn secondary" href={link} target="_blank" rel="noreferrer">{t("Open customer ticket", "افتح تذكرة العميل")}</a>
    {policy.assisted && <button type="button" className="btn secondary" disabled={busy}
      onClick={() => {
        if (confirm(t("Has the guest read and acknowledged this policy?", "العميل قرأ السياسة وأكّد اطلاعه عليها؟")))
          void run({action:"policy.acknowledge",kind,id:entry.id,source:"staff",acceptance:{version:policy.version,language}});
      }}>{t("Record guest acknowledgement", "سجّل تأكيد العميل")}</button>}
  </details>;
}
