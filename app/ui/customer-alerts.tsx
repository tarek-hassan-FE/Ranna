"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, Check, Copy, Loader2, Smartphone } from "lucide-react";
const accessQuery = () => `access=${encodeURIComponent(new URLSearchParams(location.search).get("access") || "")}`;
type Props = { id: string; kind: "ticket" | "guest"; readyAt?: number; acknowledgedAt?: number; active: boolean; t: (en: string, ar: string) => string };
type Mode = "checking" | "available" | "enabled" | "blocked" | "unsupported" | "install" | "unavailable" | "error";

export default function CustomerAlerts({ id, kind, readyAt, acknowledgedAt, active, t }: Props) {
  const [mode, setMode] = useState<Mode>("checking");
  const [working, setWorking] = useState(false);
  const [vibration, setVibration] = useState(false);
  const [canVibrate, setCanVibrate] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const publicKey = useRef("");
  const lastVibration = useRef(0);
  const language = t("en", "ar");
  const preferenceKey = `caller-alerts:${kind}:${id}`;

  async function save(subscription: PushSubscription, remove = false) {
    const response = await fetch(`/api/alerts?${accessQuery()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: subscription.toJSON(), language, remove }) });
    if (!response.ok) throw new Error("subscription-save-failed");
  }

  useEffect(() => {
    let disposed = false;
    setCanVibrate("vibrate" in navigator);
    // Preserve this ticket when iPhone users add the page to their Home Screen.
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = `/api/manifest?kind=${kind}&id=${encodeURIComponent(id)}&${accessQuery()}`;
    if (!active) { setMode("available"); return; }
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (ios && !standalone) { setMode("install"); return; }
    if (!isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setMode("unsupported"); return; }
    if (Notification.permission === "denied") { setMode("blocked"); return; }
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
        try { muted = localStorage.getItem(preferenceKey) === "off"; } catch {}
        if (Notification.permission === "granted" && !muted && active) {
          const key=config.publicKey.replace(/-/g,"+").replace(/_/g,"/");
          const applicationServerKey=Uint8Array.from(atob(key+"=".repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
          const current=subscription || await ready.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
          await save(current);
          try {localStorage.setItem("ranna-notifications-v1","on");}catch{}
          if (!disposed) { setMode("enabled"); setVibration(true); }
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
    if (working || !registration.current) return;
    setWorking(true); setError(""); setVibration(true);
    try {
      // Keep the browser prompt directly attached to the customer's button tap.
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") { setMode(permission === "denied" ? "blocked" : "available"); return; }
      const key = publicKey.current.replace(/-/g, "+").replace(/_/g, "/");
      const applicationServerKey = Uint8Array.from(atob(key + "=".repeat((4 - key.length % 4) % 4)), c => c.charCodeAt(0));
      const subscription = await registration.current.pushManager.getSubscription() || await registration.current.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      await save(subscription);
      try { localStorage.setItem(preferenceKey, "on"); localStorage.setItem("ranna-notifications-v1","on"); } catch {}
      setMode("enabled");
    } catch { setMode("error"); setError(t("We couldn’t enable notifications. Keep this page open or try again.", "مقدرناش نفعّل الإشعارات. خلّي الصفحة مفتوحة أو حاول تاني.")); }
    finally { setWorking(false); }
  }
  async function copyLink() {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); }
    catch { setError(t("Copy the link from Safari’s address bar instead.", "انسخ الرابط من شريط العنوان في Safari.")); }
  }
  async function disable() {
    setWorking(true); setError("");
    try {
      const subscription = await registration.current?.pushManager.getSubscription();
      if (subscription) await save(subscription, true);
      try { localStorage.setItem(preferenceKey,"off"); } catch {}
      setMode("available"); setVibration(false);
    } catch { setError(t("Couldn’t turn off this ticket’s alerts. Please retry.", "مقدرناش نقفل تنبيهات التذكرة. حاول تاني.")); }
    finally { setWorking(false); }
  }

  if (!active || readyAt) return null;
  return <aside className={`customer-alerts ${mode === "enabled" ? "enabled" : ""}`} aria-label={t("Order alerts", "تنبيهات الطلب")}>
    <div className="alert-heading"><span>{mode === "enabled" ? <BellRing size={21}/> : <Bell size={21}/>}</span><div><b>{mode === "enabled" ? t("You’re connected.", "التنبيهات شغّالة.") : t("We’ll give you a nudge.", "هننبّهك أول ما يجهز.")}</b><p>{mode === "enabled" ? (kind === "guest" ? t("We’ll notify you when your turn is close, when service starts and when it’s ready. Your phone settings may silence sound or vibration.", "هنبعتلك إشعار لما دورك يقرّب، ولما الخدمة تبدأ، وأول ما يجهز. إعدادات موبايلك ممكن تمنع الصوت أو الاهتزاز.") : t("We’ll send a notification when it’s ready. Your phone settings may silence sound or vibration.", "هنبعت إشعار أول ما يجهز. إعدادات موبايلك ممكن تمنع الصوت أو الاهتزاز.")) : t("Enable alerts for this ticket, then enjoy your wait.", "فعّل تنبيهات التذكرة وخد راحتك مستني دوره.")}</p></div></div>
    {mode === "checking" && <p className="alert-detail"><Loader2 size={14} className="spin"/>{t("Checking notification support…", "بنتأكد من دعم الإشعارات…")}</p>}
    {(mode === "available" || mode === "error") && <button className="btn primary full" disabled={working || !registration.current} onClick={enable}>{working ? <Loader2 size={16} className="spin"/> : <Bell size={16}/>} {typeof Notification!=="undefined"&&Notification.permission==="granted"?t("Reconnect notifications","وصّل التنبيهات تاني"):t("Enable notifications", "فعّل الإشعارات")}</button>}
    {mode === "enabled" && <div className="alert-enabled"><span><Check size={15}/>{t("Notifications enabled", "الإشعارات مفعّلة")}</span><button disabled={working} onClick={disable}>{t("Mute this ticket", "إيقاف للتذكرة دي")}</button></div>}
    {mode === "install" && <div className="alert-install"><Smartphone size={19}/><div><p>{t("On iPhone, alerts work only from the Home Screen app: tap Share → Add to Home Screen, open Ranna from your Home Screen, then enable notifications. Or keep this page open for live updates.", "على آيفون التنبيهات بتشتغل من تطبيق الشاشة الرئيسية بس: اضغط مشاركة ← إضافة للشاشة الرئيسية، افتح رنّة من الشاشة الرئيسية وفعّل الإشعارات. أو خلّي الصفحة مفتوحة للتحديث المباشر.")}</p><p>{t("Already added Ranna? Copy this link, open the app, tap “Scan QR” → “Paste ticket link”.", "ضفت رنّة قبل كده؟ انسخ الرابط ده، افتح التطبيق واضغط «امسح الكود» ← «الصق رابط التذكرة».")}</p><button type="button" className="customer-copy-link" onClick={copyLink}><Copy size={14}/>{copied ? t("Link copied", "الرابط اتنسخ") : t("Copy ticket link", "انسخ رابط التذكرة")}</button></div></div>}
    {mode === "blocked" && <p className="alert-detail">{t("Notifications are blocked in your browser settings. Allow them there and reload, or keep this page open.", "الإشعارات محظورة في إعدادات المتصفح. اسمح بيها من الإعدادات وحدّث الصفحة، أو خلّي الصفحة مفتوحة.")}</p>}
    {["unsupported", "unavailable"].includes(mode) && <p className="alert-detail">{t("Background alerts aren’t available here. Keep this page open; your ticket will update automatically.", "التنبيهات خارج الصفحة مش متاحة هنا. خلّي الصفحة مفتوحة والتذكرة هتتحدّث لوحدها.")}</p>}
    {mode === "error" && !error && <p className="alert-detail">{t("Couldn’t connect notifications. Keep this page open, or reload to try again.", "مقدرناش نوصّل الإشعارات. خلّي الصفحة مفتوحة أو حدّثها للمحاولة تاني.")}</p>}
    {mode !== "enabled" && canVibrate && <button className="alert-vibrate" onClick={() => { setVibration(!vibration); if (!vibration) navigator.vibrate?.(120); }}>{vibration ? <Check size={14}/> : <Smartphone size={14}/>} {vibration ? t("Page vibration on", "اهتزاز الصفحة مفعّل") : t("Enable vibration while this page is open", "فعّل الاهتزاز والصفحة مفتوحة")}</button>}
    {error && <p className="alert-error" role="alert">{error}</p>}
    <small>{t("Your choice. You can still follow your order without permission.", "الاختيار ليك. تقدر تتابع الطلب من غير أي صلاحيات.")}</small>
  </aside>;
}
