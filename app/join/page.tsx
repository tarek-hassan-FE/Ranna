"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Workspace } from "../../lib/model";
import Brand from "../ui/ranna-brand";
import LegalLinks from "../ui/legal-links";
import { VehicleFields, KeyChoice, useGuestValidation } from "../ui/guest-fields";
import { rememberGuest } from "../../lib/guest-memory";
import { joinSchema } from "../../lib/vehicle";
import "../auth/auth.css";

export default function JoinPage() {
  const [keys, setKeys] = useState("");
  const validation = useGuestValidation(true);
  const [ar, setAr] = useState(true);
  const [business, setBusiness] = useState<Workspace["business"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [access, setAccess] = useState("");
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

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    if (busy || !validation.check(e.currentTarget)) return;
    const fields = new FormData(e.currentTarget);
    const parsed = joinSchema.safeParse(Object.fromEntries(["name", "phone", "carModel", "plate"].map(key => [key, fields.get(key) || ""])));
    if (!parsed.success) return;
    setBusy(true);
    try {
      requestId.current ||= crypto.randomUUID();
      const res = await fetch("/api/join?access=" + encodeURIComponent(access), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: requestId.current, details: parsed.data, keysHandedOver: keys === "yes" }),
      });
      const data = await res.json();
      if (!res.ok) { requestId.current = ""; throw new Error(data.error); }
      rememberGuest(parsed.data); location.replace(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Connection interrupted. Retry safely with the same check-in.", "الاتصال اتقطع. حاول تاني بنفس التسجيل."));
    } finally { setBusy(false); }
  }

  return <main className="auth-page">
    <header><Brand/><button className="btn secondary" onClick={() => {
      setAr(!ar); try { localStorage.setItem("ranna-language-v2", ar ? "en" : "ar"); } catch {}
    }}>{ar ? "English" : "العربية"}</button></header>
    <section className="auth-card">
      <span className="eyebrow">{t("VEHICLE CHECK-IN", "تسجيل العربية")}</span>
      <h1>{business ? t(business.name, business.nameAr || business.name) : t("Welcome", "أهلًا بيك")}</h1>
      {business && <>
        <p>{business.branch}</p>
        <p>{t("Check in, then follow your vehicle from your private ticket.", "سجّل وصولك وتابع عربيتك من تذكرتك الخاصة.")}</p>
        {activeVisit ? <div className="join-active" role="status">
          <p><b>{t("You already have an active visit here.", "عندك زيارة شغالة هنا بالفعل.")}</b> {t("Follow it from your ticket. Ask reception if you need to register another vehicle.", "تابعها من تذكرتك. لو محتاج تسجّل عربية تانية اسأل الاستقبال.")}</p>
          <a className="btn primary full" href={activeVisit}>{t("Open my ticket", "افتح تذكرتي")}</a>
        </div> : <form className="join-form guest-intake-form" noValidate onSubmit={submit} onBlur={validation.onBlur} onChange={validation.onChange}>
          <VehicleFields t={t} includeName errors={validation.errors}/>
          <KeyChoice value={keys} onChange={setKeys} returnEnabled={business.returnEnabled !== false} error={validation.errors.keys} t={t}/>
          {error && <p className="join-error" role="alert">{error}</p>}
          <button className="btn primary full" disabled={busy}>{busy ? t("Checking in…", "بنسجّلك…") : t("Check in", "سجّل وصولي")}</button>
          <details className="guest-disclosure">
            <summary>{t("Privacy & your details", "الخصوصية وبياناتك")}</summary>
            <small>{t("Your phone and vehicle details are shared with this centre’s authorized team to manage your visit. This does not subscribe you to marketing messages.", "الموبايل وبيانات العربية متاحة لفريق المركز المصرح له لتنظيم زيارتك. التسجيل مش اشتراك في رسائل تسويقية.")}</small>
            <LegalLinks t={t}/>
          </details>
        </form>}
      </>}
      {error && (!business || activeVisit) && <p className="join-error" role="alert">{error}</p>}
      {!business && !error && <p role="status">{t("Loading check-in…", "بنجهز التسجيل…")}</p>}
    </section>
  </main>;
}
