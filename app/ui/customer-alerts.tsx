"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, Check, Loader2, Smartphone } from "lucide-react";
import { isStandalone, pairRequest } from "../../lib/alert-pairing";
import { BrowserPairing } from "./notification-pairing";
const accessQuery = () => `access=${encodeURIComponent(new URLSearchParams(location.search).get("access") || "")}`;
type Props = { compact?: boolean; id: string; kind: "ticket" | "guest"; readyAt?: number; acknowledgedAt?: number; active: boolean; t: (en: string, ar: string) => string };
type Mode = "checking" | "available" | "enabled" | "blocked" | "unsupported" | "install" | "unavailable" | "error";

export default function CustomerAlerts({ id, kind, readyAt, acknowledgedAt, active, t, compact = false }: Props) {
  const [mode, setMode] = useState<Mode>("checking");
  const [working, setWorking] = useState(false);
  const [vibration, setVibration] = useState(false);
  const [canVibrate, setCanVibrate] = useState(false);
  const [error, setError] = useState("");
  const [pairedBrowser, setPairedBrowser] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const publicKey = useRef("");
  const lastVibration = useRef(0);
  const language = t("en", "ar");
  const preferenceKey = `caller-alerts:${kind}:${id}`;

  async function pairedEnrollment(action: "enroll" | "enable" | "mute", side: "browser" | "app") {
    return pairRequest({ action, side, access: new URLSearchParams(location.search).get("access") || "", language });
  }
  async function save(subscription: PushSubscription, remove = false, unmute = false) {
    if (isStandalone()) {
      const paired = await pairRequest({ action: "register", subscription: subscription.toJSON(), language });
      if (paired.revoked && !unmute) return false;
      if (paired.paired) {
        const result = await pairedEnrollment(remove ? "mute" : unmute ? "enable" : "enroll", "app");
        if (result.full) throw new Error("device-limit");
        return Boolean(result.enabled);
      }
    }
    const response = await fetch(`/api/alerts?${accessQuery()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: subscription.toJSON(), language, remove }) });
    if (!response.ok) throw new Error("subscription-save-failed");
    return !remove;
  }

  useEffect(() => {
    let disposed = false;
    setCanVibrate("vibrate" in navigator);
    // One stable app launcher; paired visits are resolved securely by the server.
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = "/api/manifest";
    if (!active) { setMode("available"); return; }
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (ios && !standalone) {
      const enroll = async () => {
        if (disposed || document.visibilityState !== "visible") return;
        try {
          const result = await pairedEnrollment("enroll", "browser");
          if (disposed) return;
          setPairedBrowser(Boolean(result.paired));
          setError("");
          if (result.full) { setMode("error"); setError(t("This ticket has reached its notification device limit. Keep this page open.", "التذكرة وصلت للحد الأقصى لأجهزة التنبيه. خلّي الصفحة مفتوحة.")); }
          else setMode(result.enabled ? "enabled" : result.muted ? "available" : "install");
        } catch { if (!disposed) setMode("install"); }
      };
      void enroll();
      const timer = setInterval(() => { void enroll(); }, 10000);
      document.addEventListener("visibilitychange", enroll);
      return () => { disposed = true; clearInterval(timer); document.removeEventListener("visibilitychange", enroll); };
    }
    if (standalone && (!("Notification" in window) || Notification.permission !== "granted"))
      void pairRequest({ action: "register", subscription: null, language }).catch(() => {});
    if (!isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setMode("unsupported"); return; }
    if (Notification.permission === "denied") {
      setMode("blocked");
      return;
    }
    (async () => {
      try {
        const response = await fetch(`/api/alerts?${accessQuery()}`, { cache: "no-store" });
        if (!response.ok) throw new Error("config-failed");
        const config = await response.json() as { enabled: boolean; publicKey?: string };
        if (!config.enabled || !config.publicKey) { if (!disposed) setMode("unavailable"); return; }
        publicKey.current = config.publicKey;
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        const ready = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("worker-timeout")), 12000))]);
        if (disposed) return;
        registration.current = ready;
        const subscription = await ready.pushManager.getSubscription();
        let muted = false;
        try { muted = localStorage.getItem(preferenceKey) === "off" || localStorage.getItem("ranna-pair-disconnected-v1") === "on"; } catch {}
        if (standalone && muted) {
          const pairing = await pairRequest({ action: "status", side: "app" });
          if (pairing.paired) muted = false; // Paired mute is shared with Safari and enforced by SQL.
        }
        if (Notification.permission === "granted" && !muted && active) {
          const key=config.publicKey.replace(/-/g,"+").replace(/_/g,"/");
          const applicationServerKey=Uint8Array.from(atob(key+"=".repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
          const current=subscription || await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
          const enabled = await save(current);
          try {localStorage.setItem("ranna-notifications-v1","on");}catch{}
          if (!disposed) { setMode(enabled ? "enabled" : "available"); setVibration(enabled); }
        } else if (!disposed) setMode("available");
      } catch { if (!disposed) setMode("error"); }
    })();
    return () => { disposed = true; };
    // Re-enroll a remembered subscription when a skipped ticket is returned to the queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, kind, language, active]);

  useEffect(() => {
    if (readyAt && !acknowledgedAt && vibration && lastVibration.current !== readyAt && document.visibilityState === "visible") {
      lastVibration.current = readyAt;
      navigator.vibrate?.([200, 100, 200, 100, 400]);
    }
    if (acknowledgedAt || !active) {
      navigator.vibrate?.(0);
      if ("serviceWorker" in navigator) void navigator.serviceWorker.getRegistration("/").then(async reg => {
        const notifications = await reg?.getNotifications();
        notifications?.filter(n => n.data?.id === id && n.data?.kind === kind).forEach(n => n.close());
      }).catch(() => {});
    }
  }, [readyAt, acknowledgedAt, vibration, active, id, kind]);

  async function enable() {
    if (working || (!registration.current && !pairedBrowser)) return;
    setWorking(true); setError(""); setVibration(true);
    try {
      if (pairedBrowser) {
        const result = await pairedEnrollment("enable", "browser");
        if (!result.enabled) throw new Error("pairing-unavailable");
        setMode("enabled"); return;
      }
      // Keep the browser prompt directly attached to the customer's button tap.
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") { setMode(permission === "denied" ? "blocked" : "available"); return; }
      const key = publicKey.current.replace(/-/g, "+").replace(/_/g, "/");
      const applicationServerKey = Uint8Array.from(atob(key + "=".repeat((4 - key.length % 4) % 4)), c => c.charCodeAt(0));
      const subscription = await registration.current!.pushManager.getSubscription() || await registration.current!.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      if (!await save(subscription, false, true)) throw new Error("enrollment-failed");
      try { localStorage.setItem(preferenceKey, "on"); localStorage.removeItem("ranna-pair-disconnected-v1"); localStorage.setItem("ranna-notifications-v1","on"); } catch {}
      setMode("enabled");
    } catch { setMode("error"); setError(t("We couldn’t enable notifications. Keep this page open or try again.", "مقدرناش نفعّل الإشعارات. خلّي الصفحة مفتوحة أو حاول تاني.")); }
    finally { setWorking(false); }
  }
  async function disable() {
    setWorking(true); setError("");
    try {
      if (pairedBrowser) await pairedEnrollment("mute", "browser");
      else {
        const subscription = await registration.current?.pushManager.getSubscription();
        if (subscription) await save(subscription, true);
      }
      try { localStorage.setItem(preferenceKey,"off"); } catch {}
      setMode("available"); setVibration(false);
    } catch { setError(t("Couldn’t turn off this ticket’s alerts. Please retry.", "مقدرناش نقفل تنبيهات التذكرة. حاول تاني.")); }
    finally { setWorking(false); }
  }

  if (!active || readyAt) return null;
  return <aside className={`customer-alerts ${mode === "enabled" ? "enabled" : ""}`} aria-label={t("Order alerts", "تنبيهات الطلب")}>
    {!compact && <div className="alert-heading"><span>{mode === "enabled" ? <BellRing size={21}/> : <Bell size={21}/>}</span><div><b>{mode === "enabled" ? t("You’re connected.", "التنبيهات شغّالة.") : t("We’ll give you a nudge.", "هننبّهك أول ما يجهز.")}</b><p>{mode === "enabled" ? (kind === "guest" ? t("We’ll notify you when your turn is close, when service starts and when it’s ready. Your phone settings may silence sound or vibration.", "هنبعتلك إشعار لما دورك يقرّب، ولما الخدمة تبدأ، وأول ما يجهز. إعدادات موبايلك ممكن تمنع الصوت أو الاهتزاز.") : t("We’ll send a notification when it’s ready. Your phone settings may silence sound or vibration.", "هنبعت إشعار أول ما يجهز. إعدادات موبايلك ممكن تمنع الصوت أو الاهتزاز.")) : t("Enable alerts for this ticket, then enjoy your wait.", "فعّل تنبيهات التذكرة وخد راحتك مستني دوره.")}</p></div></div>}
    {mode === "checking" && <p className="alert-detail"><Loader2 size={14} className="spin"/>{t("Checking notification support…", "بنتأكد من دعم الإشعارات…")}</p>}
    {(mode === "available" || mode === "error") && <button className="btn primary full" disabled={working || (!registration.current && !pairedBrowser)} onClick={enable}>{working ? <Loader2 size={16} className="spin"/> : <Bell size={16}/>} {typeof Notification!=="undefined"&&Notification.permission==="granted"?t("Reconnect notifications","وصّل التنبيهات تاني"):t("Enable notifications", "فعّل الإشعارات")}</button>}
    {mode === "enabled" && <div className="alert-enabled"><span><Check size={15}/>{t("Notifications enabled", "الإشعارات مفعّلة")}</span><button disabled={working} onClick={disable}>{t("Mute this ticket", "إيقاف للتذكرة دي")}</button></div>}
    {mode === "install" && <BrowserPairing t={t}/>}
    {pairedBrowser && <button type="button" className="alert-vibrate" disabled={working} onClick={async () => {
      setWorking(true);
      try { await pairRequest({ action: "disconnect", side: "browser" }); setPairedBrowser(false); setMode("install"); }
      catch { setError(t("Couldn’t disconnect. Please retry.", "مقدرناش نفصل التوصيل. حاول تاني.")); }
      finally { setWorking(false); }
    }}>{t("Disconnect this browser from the app", "افصل توصيل المتصفح بالتطبيق")}</button>}
    {mode === "blocked" && <p className="alert-detail">{t("Notifications are blocked in your browser settings. Allow them there and reload, or keep this page open.", "الإشعارات محظورة في إعدادات المتصفح. اسمح بيها من الإعدادات وحدّث الصفحة، أو خلّي الصفحة مفتوحة.")}</p>}
    {["unsupported", "unavailable"].includes(mode) && <p className="alert-detail">{t("Background alerts aren’t available here. Keep this page open; your ticket will update automatically.", "التنبيهات خارج الصفحة مش متاحة هنا. خلّي الصفحة مفتوحة والتذكرة هتتحدّث لوحدها.")}</p>}
    {mode === "error" && !error && <p className="alert-detail">{t("Couldn’t connect notifications. Keep this page open, or reload to try again.", "مقدرناش نوصّل الإشعارات. خلّي الصفحة مفتوحة أو حدّثها للمحاولة تاني.")}</p>}
    {!compact && mode !== "enabled" && canVibrate && <button className="alert-vibrate" onClick={() => { setVibration(!vibration); if (!vibration) navigator.vibrate?.(120); }}>{vibration ? <Check size={14}/> : <Smartphone size={14}/>} {vibration ? t("Page vibration on", "اهتزاز الصفحة مفعّل") : t("Enable vibration while this page is open", "فعّل الاهتزاز والصفحة مفتوحة")}</button>}
    {error && <p className="alert-error" role="alert">{error}</p>}
    {!compact && <small>{t("Your choice. You can still follow your order without permission.", "الاختيار ليك. تقدر تتابع الطلب من غير أي صلاحيات.")}</small>}
  </aside>;
}
