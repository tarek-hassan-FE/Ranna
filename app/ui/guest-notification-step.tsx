"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Download, Check, Bell } from "lucide-react";
import { isStandalone } from "../../lib/alert-pairing";
import CustomerAlerts, { type Mode } from "./customer-alerts";
import { GuestStepProgress } from "./guest-intake-steps";
import "./guest-intake-steps.css";

type T = (en: string, ar: string) => string;
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{outcome: "accepted" | "dismissed"}> };

export function useGuestInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    setInstalled(isStandalone());
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const available = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt); };
    const completed = () => { setInstalled(true); setPrompt(undefined); };
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", completed);
    return () => { window.removeEventListener("beforeinstallprompt", available); window.removeEventListener("appinstalled", completed); };
  }, []);
  async function install() {
    if (!prompt || working) return;
    setWorking(true); setMessage(""); setPrompt(undefined);
    try {
      // Browser installation must be requested directly from this tap.
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setMessage(choice.outcome === "accepted" ? "accepted" : "dismissed");
    } catch { setMessage("error"); }
    finally { setWorking(false); }
  }
  return {prompt, installed, ios, working, message, install};
}

function InstallRanna({t, state}: {t: T; state: ReturnType<typeof useGuestInstall>}) {
  const {prompt, installed, ios, working, message, install} = state;
  if (installed) return <div className="guest-install"><p><Check size={16} aria-hidden="true"/> {t("Ranna is installed. Enable notifications below.", "رنّة متضاف على الشاشة الرئيسية. فعّل التنبيهات تحت.")}</p></div>;
  // Safari's existing pairing UI below contains installation and app-connection instructions.
  if (ios) return null;
  return <div className="guest-install">
    {prompt ? <button type="button" className="btn secondary full" disabled={working} onClick={install}><Download size={18} aria-hidden="true"/>{t("Install Ranna", "ثبّت رنّة")}</button> : <details><summary>{t("Add Ranna to your Home Screen", "ضيف رنّة للشاشة الرئيسية")}</summary><p>{t("Open your browser menu and choose Install app or Add to Home Screen if available. Then open Ranna. If installation is unavailable, you can still follow your ticket here.", "افتح قائمة المتصفح واختار تثبيت التطبيق أو إضافة للشاشة الرئيسية لو متاحة. بعدها افتح رنّة. لو التثبيت مش متاح، تقدر تتابع تذكرتك هنا.")}</p></details>}
    {message && <p role="status">{message === "accepted" ? t("Installation requested. After it finishes, open Ranna and enable notifications.", "طلبنا التثبيت. لما يخلص افتح رنّة وفعّل التنبيهات.") : message === "dismissed" ? t("Installation skipped. Your check-in is already saved.", "تخطّيت التثبيت. تسجيلك محفوظ بالفعل.") : t("Installation couldn’t start. Use the browser menu or continue to your ticket.", "مقدرناش نبدأ التثبيت. استخدم قائمة المتصفح أو كمّل لتذكرتك.")}</p>}
  </div>;
}

export default function GuestNotificationStep({ t, id, kind, onDone, install, withServices=false }: { withServices?:boolean; t: T; id: string; kind: "ticket" | "guest"; onDone: () => void; install: ReturnType<typeof useGuestInstall> }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [mode, setMode] = useState<Mode>("checking");
  useEffect(() => { if (mode === "enabled") onDone(); }, [mode, onDone]);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => { if (mode !== "checking" && mode !== "enabled") { heading.current?.focus({preventScroll: true}); window.scrollTo({top: 0, behavior: "instant"}); } }, [mode]);
  return <section className="customer-ticket guest-notification-step">
    {mode === "checking" && <p role="status">{t("Checking your notifications…", "بنتأكد من تنبيهاتك…")}</p>}
    <div hidden={mode === "checking" || mode === "enabled"}>
    <GuestStepProgress step={(kind === "guest" ? 3 : 2)+(withServices?1:0)} withServices={withServices} withKeys={kind === "guest"} carFirst={kind === "guest"} t={t}/>
    <div className="guest-notification-intro">
      <span className="guest-notification-icon"><Bell size={28} strokeWidth={1.5} aria-hidden="true"/></span>
      <p className="guest-optional-label">{t("Checked in · Optional", "تم التسجيل · اختياري")}</p>
      <h1 tabIndex={-1} ref={heading}>{t("Stay updated.", "خليك متابع.")}</h1>
      <p>{t("Get an alert when your car is ready.", "يوصلك تنبيه أول ما عربيتك تجهز.")}</p>
    </div>
    <div className="guest-notification-options" hidden={!expanded}>
      <InstallRanna t={t} state={install}/>
      <CustomerAlerts kind={kind} id={id} active compact t={t} onModeChange={setMode}/>
      <button type="button" className="btn primary guest-notification-skip" onClick={onDone}>{t("Continue to my ticket", "كمّل لتذكرتي")}</button>
    </div>
    {!expanded && <button type="button" className="btn primary guest-notification-skip" onClick={() => setExpanded(true)}>{t("Set up notifications", "فعّل التنبيهات")}</button>}
    <button type="button" className="guest-notification-later" onClick={onDone}>{t("Not now", "مش دلوقتي")}</button>
    </div>
  </section>;
}
