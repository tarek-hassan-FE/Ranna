"use client";
import { PolicyPrompt } from "../ui/place-policy";
import type { PolicyAcceptance } from "../../lib/place-policy";
import type { ServiceRequest } from "../../lib/service-packages";
import { useEffect, useRef, useState } from "react";
import type { Workspace } from "../../lib/model";
import GuestPrivacyFooter from "../ui/guest-privacy-footer";
import Brand from "../ui/ranna-brand";
import GuestIntakeSteps from "../ui/guest-intake-steps";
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

  async function submit(details: GuestDetails & {name: string}, keysHandedOver: boolean, services?:ServiceRequest) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      requestId.current ||= crypto.randomUUID();
      const res = await fetch("/api/join?access=" + encodeURIComponent(access), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: requestId.current, details, keysHandedOver, services, acceptance }),
      });
      const data = await res.json();
      if (!res.ok) {
        requestId.current = "";
        if (res.status === 409 && /center policy/i.test(data.error || "")) {
          const current = await fetch("/api/join?access=" + encodeURIComponent(access), { cache:"no-store" });
          if (current.ok) { setBusiness((await current.json()).business); setAcceptance(undefined); }
        }
        throw new Error(data.error);
      }
      rememberGuest(details);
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
        </div> : business.placePolicy && acceptance?.version !== business.placePolicy.version
          ? <PolicyPrompt key={business.placePolicy.version} policy={business.placePolicy} accept={choice=>{setError("");setAcceptance(choice);}} t={t} busy={busy}/>
          : <GuestIntakeSteps servicesEnabled={business.servicesEnabled} catalog={business.services} t={t} withKeys returnEnabled={business.returnEnabled !== false} busy={busy} error={error} submitLabel={t("Check in", "سجّل وصولي")} onSubmit={submit}/>}

      </>}
      {error && (!business || activeVisit || business.placePolicy && acceptance?.version!==business.placePolicy.version) && <p className="join-error" role="alert">{error}</p>}
      {!business && !error && <p role="status">{t("Loading check-in…", "بنجهز التسجيل…")}</p>}
    </section>
    <GuestPrivacyFooter t={t}/>
  </main>;
}
