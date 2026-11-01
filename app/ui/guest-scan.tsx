"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, Loader2, ScanLine, Ticket, X } from "lucide-react";
import { activeTicket, guestLinkPath, rememberedTickets, ticketPath, type RememberedTicket } from "../../lib/guest-tickets";
import { cycleDialogFocus } from "./dialog-focus";
import "./guest-scan.css";

type T = (en: string, ar: string) => string;

/** True inside a Home Screen app (iPhone standalone or installed PWA). */
export function useStandalone() {
  const [standalone, setStandalone] = useState(false);
  useEffect(() => {
    setStandalone(matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  }, []);
  return standalone;
}

// iPhone opens camera-scanned links in Safari, never in a Home Screen app, so the
// installed app scans QR codes itself to keep new visits (and their alerts) inside it.
export function GuestScan({ t, label }: { t: T; label?: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const invalid = t("That isn’t a Ranna check-in or ticket code. Ask the team for the right one.", "ده مش كود تسجيل أو تذكرة رنّة. اطلب الكود الصح من الفريق.");

  function openLink(text: string) {
    const path = guestLinkPath(text, location.origin);
    if (!path) { setError(invalid); return false; }
    location.assign(path);
    return true;
  }

  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    let stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout> | undefined, stopped = false;
    const canvas = document.createElement("canvas");
    (async () => {
      setError(""); setStarting(true);
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        const [{ default: jsQR }, media] = await Promise.all([import("jsqr"), navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })]);
        stream = media;
        if (stopped || !video.current) return;
        video.current.srcObject = media;
        await video.current.play();
        setStarting(false);
        const scan = () => {
          if (stopped) return;
          const v = video.current;
          if (v && v.videoWidth) {
            const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
            canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
            const context = canvas.getContext("2d", { willReadFrequently: true });
            context?.drawImage(v, 0, 0, canvas.width, canvas.height);
            const image = context?.getImageData(0, 0, canvas.width, canvas.height);
            const found = image && jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
            if (found?.data && openLink(found.data)) { stopped = true; return; }
          }
          timer = setTimeout(scan, 250);
        };
        scan();
      } catch {
        setStarting(false);
        if (!stopped) setError(t("Camera unavailable. Allow camera access for Ranna in Settings, or paste your ticket link.", "الكاميرا مش متاحة. اسمح لرنّة باستخدام الكاميرا من الإعدادات، أو الصق رابط تذكرتك."));
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      dialog.current?.close();
      document.body.style.overflow = before;
      trigger.current?.focus({ preventScroll: true });
    };
    // openLink/t only read stable values for this open dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function paste() {
    setError("");
    try { openLink(await navigator.clipboard.readText()); }
    catch { setError(t("Couldn’t read the clipboard. Copy your ticket link first, then try again.", "مقدرناش نقرا المنسوخ. انسخ رابط تذكرتك الأول وحاول تاني.")); }
  }

  return <>
    <button type="button" ref={trigger} className="btn secondary guest-scan-trigger" aria-label={label || t("Scan QR", "امسح الكود")} onClick={() => setOpen(true)}><ScanLine size={18} aria-hidden="true"/><span>{label || t("Scan QR", "امسح الكود")}</span></button>
    {open && <dialog ref={dialog} className="guest-scan-dialog" aria-labelledby="guest-scan-title" onKeyDown={cycleDialogFocus} onClose={() => setOpen(false)} onCancel={() => setOpen(false)}>
      <header><h2 id="guest-scan-title">{t("Scan a Ranna QR code", "امسح كود رنّة")}</h2><button type="button" className="icon-button" aria-label={t("Close", "اقفل")} onClick={() => setOpen(false)}><X size={21}/></button></header>
      <p>{t("Point your camera at the entrance or ticket QR. Your visit opens here so alerts reach this app.", "وجّه الكاميرا على كود المدخل أو كود التذكرة. الزيارة هتفتح هنا علشان التنبيهات توصلك على التطبيق.")}</p>
      <div className="guest-scan-video">{starting && <Loader2 className="spin" size={28} aria-label={t("Starting camera…", "بنشغّل الكاميرا…")}/>}<video ref={video} muted playsInline aria-hidden="true"/></div>
      {error && <p className="guest-scan-error" role="alert">{error}</p>}
      <button type="button" className="btn secondary full" onClick={paste}><ClipboardPaste size={18} aria-hidden="true"/>{t("Paste ticket link", "الصق رابط التذكرة")}</button>
    </dialog>}
  </>;
}

/** Keeps the guest's ticket one tap away on the landing page; reopens it in the Home Screen app. */
export function ResumeTicket({ t }: { t: T }) {
  const standalone = useStandalone();
  const [ticket, setTicket] = useState<RememberedTicket>();
  useEffect(() => { setTicket(activeTicket()); }, []);
  useEffect(() => { if (standalone && ticket) location.replace(ticketPath(ticket)); }, [standalone, ticket]);
  if (!ticket && !standalone) return null;
  return <aside className="resume-ticket" aria-label={t("Your ticket", "تذكرتك")}>
    {ticket ? <a className="btn primary" href={ticketPath(ticket)}><Ticket size={18} aria-hidden="true"/>{t(`Back to ticket ${ticket.number}`, `ارجع لتذكرة ${ticket.number}`)}</a> : <p>{t("Scan the QR at the entrance or reception to follow your visit here.", "امسح الكود عند المدخل أو الاستقبال علشان تتابع زيارتك هنا.")}</p>}
    {standalone && <GuestScan t={t}/>}
  </aside>;
}

/** On a finished or expired ticket, points to the guest's newer active visit (and opens it in the Home Screen app). */
export function OtherTicket({ t, currentId, closed }: { t: T; currentId: string; closed: boolean }) {
  const standalone = useStandalone();
  const [ticket, setTicket] = useState<RememberedTicket>();
  useEffect(() => { setTicket(rememberedTickets().find(r => !r.closed && r.id !== currentId)); }, [currentId, closed]);
  useEffect(() => { if (standalone && closed && ticket) location.replace(ticketPath(ticket)); }, [standalone, closed, ticket]);
  if (!ticket || !closed) return null;
  return <a className="btn secondary full other-ticket" href={ticketPath(ticket)}><Ticket size={18} aria-hidden="true"/>{t(`Open your current ticket ${ticket.number}`, `افتح تذكرتك الحالية ${ticket.number}`)}</a>;
}
