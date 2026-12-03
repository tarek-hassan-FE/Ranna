"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from "react";
import { CarFront, Check, Crown, PenLine, UserCheck } from "lucide-react";
import { PlateNumber } from "./plate-number";
import { cycleDialogFocus } from "./dialog-focus";

type T = (en: string, ar: string) => string;

/**
 * Reception typed a number we know: show who it is and let them confirm in one tap.
 * An in-app overlay (not window.confirm or a native <dialog>) so it looks the same everywhere.
 * Escape means "No"; focus stays inside while open and goes back to the opener on close.
 */
export function ConfirmGuestDialog({ t, name, visits, car, plate, section, onConfirm, onDecline, returnFocus }: {
  t: T; name: string; visits?: number; car: string; plate: string; section?: string;
  onConfirm: () => void; onDecline: () => void; returnFocus?: RefObject<HTMLElement | null>;
}) {
  const id = useId();
  const confirm = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const opener = returnFocus?.current;
    confirm.current?.focus({ preventScroll: true });
    const html = document.documentElement, overflow = html.style.overflow;
    html.style.overflow = "hidden";
    return () => { html.style.overflow = overflow; opener?.focus({ preventScroll: true }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open and close once.
  }, []);

  function keys(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onDecline(); return; }
    cycleDialogFocus(event);
  }

  return <div className="qr-confirm-backdrop">
    <div className="qr-confirm" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-who`} onKeyDown={keys}>
      <span className="qr-art" aria-hidden><UserCheck size={32}/></span>
      <h2 id={`${id}-title`}>{t("Is this the guest?", "هو ده العميل؟")}</h2>
      <ul id={`${id}-who`} className="qr-confirm-who">
        <li className="qr-confirm-name"><b>{name || t("Returning guest", "عميل راجع")}</b>
          {visits ? <span>{t(`${visits} visits`, `${visits} زيارات`)}</span> : null}</li>
        <li><CarFront size={18} aria-hidden/><span>{car || t("Car", "عربية")}</span><PlateNumber plate={plate}/></li>
        {section && <li><Crown size={18} aria-hidden/><span>{section}</span></li>}
      </ul>
      <button ref={confirm} type="button" className="btn primary full large" onClick={onConfirm}><Check size={20} aria-hidden/>{t("Yes, that's them", "أيوه، هو ده")}</button>
      <button type="button" className="btn secondary full large" onClick={onDecline}><PenLine size={20} aria-hidden/>{t("No, enter details", "لأ، دخّل البيانات")}</button>
    </div>
  </div>;
}
