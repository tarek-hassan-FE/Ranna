"use client";
// Showing a customer their tracking QR again is an edge case: a quiet link on the card that opens a dialog.
import { useEffect, useId, useRef, useState } from "react";
import { Copy, Loader2, QrCode } from "lucide-react";
import { TrackingQR } from "./my-shift";
import { cycleDialogFocus } from "./dialog-focus";

type T = (en: string, ar: string) => string;
export type TrackingSource = (guestId: string) => string | undefined | Promise<string | undefined>;
type Props = { t: T; guestId: string; car: string; source: TrackingSource };

export default function TrackingLink(props: Props) {
  const [open, setOpen] = useState(false);
  const { t, car } = props;
  return <>
    <button type="button" className="mvp-qr" aria-haspopup="dialog" aria-label={`${t("Show tracking QR", "اعرض كود المتابعة")} · ${car}`} onClick={() => setOpen(true)}>
      <QrCode size={16} aria-hidden />{t("Show tracking QR", "اعرض كود المتابعة")}
    </button>
    {open && <TrackingDialog {...props} close={() => setOpen(false)} />}
  </>;
}

function TrackingDialog({ t, guestId, car, source, close }: Props & { close: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState<string | null>();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    return () => { element?.close(); document.body.style.overflow = overflow; };
  }, []);
  // Asked for once per opening: the list refreshes every few seconds and must not refetch the link.
  useEffect(() => {
    let live = true;
    Promise.resolve(source(guestId)).then(next => { // A link without its signed token would open a dead page, so treat it as unavailable.
      if (live) setUrl(next && !/[?&]access=(&|$)/.test(next) ? next : null); }, () => { if (live) setUrl(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guestId]);
  return <dialog ref={dialog} className="confirm-dialog tracking-dialog" aria-labelledby={`${id}-title`} onKeyDown={cycleDialogFocus}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div>
      <h2 id={`${id}-title`}>{t("Tracking QR", "كود المتابعة")} · <bdi>{car}</bdi></h2>
      {url === undefined && <p role="status"><Loader2 className="spin" size={18} aria-hidden /> {t("Preparing QR…", "بنجهّز الكود…")}</p>}
      {url === null && <p role="alert">{t("Could not get the link. Close and try again.", "ماقدرناش نجيب الرابط. اقفل وجرّب تاني.")}</p>}
      {url && <>
        <p>{t("The customer scans it to follow this car. The link is private to this visit.", "العميل يمسح الكود ويتابع العربية. الرابط خاص بالزيارة دي بس.")}</p>
        <TrackingQR url={url} t={t} />
      </>}
      <div className="confirm-dialog-actions">
        {url && <button type="button" className="btn secondary" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setCopied(false); } }}>
          <Copy size={16} aria-hidden /> {copied ? t("Link copied", "الرابط اتنسخ") : t("Copy link", "انسخ الرابط")}</button>}
        <button type="button" className="btn primary" onClick={close}>{t("Close", "اقفل")}</button>
      </div>
    </div>
  </dialog>;
}
