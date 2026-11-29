"use client";
import { PolicyPrompt } from "../ui/place-policy";
import type { PolicyAcceptance } from "../../lib/place-policy";
import { publicCatalog, type ServiceRequest } from "../../lib/service-packages";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "../../lib/model";
import GuestPrivacyFooter from "../ui/guest-privacy-footer";
import Brand from "../ui/ranna-brand";
import GuestIntakeSteps, { GuestStepProgress } from "../ui/guest-intake-steps";
import { KeyChoice } from "../ui/guest-fields";
import { rememberGuest, type GuestDetails } from "../../lib/guest-memory";
import "../auth/auth.css";

export default function JoinPage() {
  const [ar, setAr] = useState(true);
  const [business, setBusiness] = useState<Workspace["business"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState("");
  const [acceptance,setAcceptance]=useState<PolicyAcceptance>();
  const [activeVisit, setActiveVisit] = useState("");
  const [keys, setKeys] = useState("");
  const [keysConfirmed, setKeysConfirmed] = useState(false);
  const [intakeStarted, setIntakeStarted] = useState(false);
  const keyHeading = useRef<HTMLHeadingElement>(null);
  const requestId = useRef("");
  const t = (en: string, arabic: string) => ar ? arabic : en;

  useEffect(() => {
    const token = new URLSearchParams(location.search).get("access") || "";
    const controller = new AbortController();
    setAccess(token);
    fetch("/api/join?access=" + encodeURIComponent(token), { cache: "no-store", signal: controller.signal }).then(async res => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setBusiness(data.business); setActiveVisit(data.activeVisit || "");
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Check-in unavailable. Please ask reception."); });
    return () => controller.abort();
  }, []);
  useEffect(() => { try { setAr(localStorage.getItem("ranna-language-v2") !== "en"); } catch {} }, []);
  useEffect(() => { document.documentElement.lang = ar ? "ar" : "en"; document.documentElement.dir = ar ? "rtl" : "ltr"; }, [ar]);

  const policyPending = Boolean(business?.placePolicy && acceptance?.version !== business.placePolicy.version);
  const canKeepKeys = business?.returnEnabled !== false;
  const showKeys = Boolean(business && !activeVisit && !policyPending && !keysConfirmed);
  const showIntake = !activeVisit && !policyPending && keysConfirmed;
  const withServices = Boolean(business?.servicesEnabled && publicCatalog(business.services).items.length);

  useEffect(() => {
    if (showKeys) keyHeading.current?.focus();
  }, [showKeys]);

  function confirmKeys(handedOver: boolean) {
    setKeys(handedOver ? "yes" : "no");
    setError("");
    setKeysConfirmed(true);
    setIntakeStarted(true);
  }

  async function submit(details: GuestDetails & {name: string}, services?:ServiceRequest) {
    if (busy || !showIntake) return;
    setError("");
    setBusy(true);
    try {
      requestId.current ||= crypto.randomUUID();
      const res = await fetch("/api/join?access=" + encodeURIComponent(access), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: requestId.current, details: { ...details, phone: details.phone || undefined }, keysHandedOver: keys === "yes", services, acceptance }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status < 500) requestId.current = "";
        const keysChanged = res.status === 409 && data.code === "keys_required";
        const policyChanged = res.status === 409 && /center policy/i.test(data.error || "");
        if (keysChanged || policyChanged) {
          if (keysChanged) {
            setKeys("");
            setKeysConfirmed(false);
            setBusiness(previous => previous && { ...previous, returnEnabled: false });
          }
          if (policyChanged) setAcceptance(undefined);
          const current = await fetch("/api/join?access=" + encodeURIComponent(access), { cache:"no-store" });
          const latest = await current.json();
          if (current.ok) {
            setBusiness(latest.business);
            setActiveVisit(latest.activeVisit || "");
            if (keysChanged) {
              setError(t("This branch changed its check-in rules. Confirm who has your keys.", "الفرع غيّر طريقة تسجيل الوصول. أكّد المفتاح مع مين."));
              return;
            }
          } else if (current.status === 404) {
            setBusiness(undefined);
            throw new Error(latest.error);
          }
        }
        if (res.status === 404) setBusiness(undefined);
        throw new Error(data.error);
      }
      if (details.phone) rememberGuest(details);
      const ticket = new URL(data.url, location.origin);
      ticket.searchParams.set("setup", "notifications");
      location.replace(ticket.href);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Connection interrupted. Retry safely with the same check-in.", "الاتصال اتقطع. حاول تاني بنفس التسجيل."));
    } finally { setBusy(false); }
  }

  return <main className="auth-page guest-join-page">
    <header><Brand/><button className="btn secondary" onClick={() => {
      setAr(!ar); try { localStorage.setItem("ranna-language-v2", ar ? "en" : "ar"); } catch {}
    }}>{ar ? "English" : "العربية"}</button></header>
    <section className="auth-card guest-join-card">
      {business && <>
        <p className="guest-business-name">{t(business.name, business.nameAr || business.name)}{business.branch && <span> · {business.branch}</span>}</p>
        {activeVisit ? <div className="join-active" role="status">
          <p><b>{t("You already have an active visit here.", "عندك زيارة شغالة هنا بالفعل.")}</b> {t("Follow it from your ticket. Ask reception if you need to register another vehicle.", "تابعها من تذكرتك. لو محتاج تسجّل عربية تانية اسأل الاستقبال.")}</p>
          <a className="btn primary full" href={activeVisit}>{t("Open my ticket", "افتح تذكرتي")}</a>
        </div> : <>
          {policyPending && business.placePolicy && <PolicyPrompt key={business.placePolicy.version} policy={business.placePolicy}
            accept={choice => { setError(""); setAcceptance(choice); }} t={t} busy={busy}/>}
          {showKeys && <section className="guest-key-step">
            <GuestStepProgress step={0} withKeys withServices={withServices} t={t}/>
            <div className="guest-step-heading">
              <h1 ref={keyHeading} tabIndex={-1}>{canKeepKeys
                ? t("Who has your keys?", "المفتاح مع مين؟")
                : t("Hand your keys to reception to check in", "سلّم المفتاح للاستقبال علشان تسجّل وصولك")}</h1>
            </div>
            {canKeepKeys ? <form className="join-form" onSubmit={event => {
              event.preventDefault();
              if (keys) confirmKeys(keys === "yes");
            }}>
              <KeyChoice value={keys} onChange={setKeys} t={t}/>
              <button className="btn primary full" disabled={busy || !keys}>{t("Continue", "كمّل")}</button>
            </form> : <>
              <p>{t("Once the team has your keys, confirm below.", "لما تسلّم المفتاح للفريق، أكّد هنا.")}</p>
              <button type="button" className="btn primary full" disabled={busy}
                onClick={() => confirmKeys(true)}>{t("I’ve handed over my keys", "سلّمت المفتاح")}</button>
            </>}
          </section>}
          {intakeStarted && <div hidden={!showIntake}>
            <GuestIntakeSteps servicesEnabled={withServices} catalog={business.services} t={t} withKeys visible={showIntake}
              onBack={() => { setKeysConfirmed(false); setError(""); }} busy={busy} error={error} submitLabel={keys === "no" ? t("Join the queue", "احجز دورك") : t("Check in", "سجّل وصولي")}
              onSubmit={submit}/>
          </div>}
        </>}
      </>}
      {error && !showIntake && <p className="join-error" role="alert">{error}</p>}
      {!business && !error && <p role="status">{t("Loading check-in…", "بنجهز التسجيل…")}</p>}
    </section>
    <GuestPrivacyFooter t={t}/>
  </main>;
}
