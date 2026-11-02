"use client";
import { useEffect, useRef, useState } from 'react';
import { Bell, Check, ClipboardPaste, Copy, Loader2, X } from 'lucide-react';
import { pairRequest, pairingToken } from '../../lib/alert-pairing';
import { cycleDialogFocus } from './dialog-focus';
import './notification-pairing.css';
type T = (en: string, ar: string) => string;

export function BrowserPairing({ t }: { t: T }) {
  const [clipboard, setClipboard] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  const language = t("en", "ar");
  useEffect(() => {
    let disposed = false;
    setClipboard(''); setCopied(false); setError('');
    const access = new URLSearchParams(location.search).get('access');
    if (access) void pairRequest({ action: 'offer', access }).then(result => {
      if (!disposed) setClipboard(result.clipboard || '');
    }).catch(() => { if (!disposed) setError(t('Couldn’t prepare a connection code. Try again.', 'مقدرناش نجهّز كود التوصيل. حاول تاني.')); });
    // A code expires in ten minutes. Do not silently replace the system clipboard.
    const timeout = setTimeout(() => { if (!disposed) { setClipboard(''); setError(t('Code expired. Get a new code below.', 'الكود انتهى. جهّز كود جديد من تحت.')); } }, 600000);
    return () => { disposed = true; clearTimeout(timeout); };
  // Translation changes are represented by language, not the render-time function.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation, language]);
  async function copy() {
    try {
      // Token is already prepared: keep the write directly inside the tap gesture.
      await navigator.clipboard.writeText(clipboard); setCopied(true); setError('');
    } catch { setError(t('Copy the connection code from the field below, then paste it in Ranna.', 'انسخ كود التوصيل من الخانة تحت، وبعدها الصقه في رنّة.')); }
  }
  return <div className="notification-pairing">
    <p>{t('Connect this browser to the Ranna Home Screen app once. Future Camera scans in this browser can send alerts to that app.', 'وصّل المتصفح ده بتطبيق رنّة على الشاشة الرئيسية مرة واحدة. بعد كده مسح الكود بكاميرا الموبايل من نفس المتصفح يوصّل التنبيهات للتطبيق.')}</p>
    <button type="button" className="btn primary full" disabled={!clipboard} onClick={copy}><Copy size={16}/>{copied ? t('Connection code copied', 'كود التوصيل اتنسخ') : t('Copy connection code', 'انسخ كود التوصيل')}</button>
    <p>{t('Then open Ranna from your Home Screen → Connect notifications → Paste & connect. Allow Paste if iPhone asks, then enable notifications.', 'بعدها افتح رنّة من الشاشة الرئيسية ← توصيل التنبيهات ← الصق ووصّل. وافق على اللصق لو آيفون طلب، وبعدها فعّل الإشعارات.')}</p>
    <p>{t('Not installed yet? In Safari, tap Share → Add to Home Screen, keeping “Open as Web App” enabled. Then open the saved app.', 'لسه مضفتش رنّة؟ في Safari اضغط مشاركة ← إضافة للشاشة الرئيسية، وخلّي «فتح كتطبيق ويب» شغّال. بعدها افتح التطبيق المحفوظ.')}</p>
    {error && <><p role="alert">{error}</p>{clipboard && <label>{t('Connection code', 'كود التوصيل')}<input readOnly value={clipboard} dir="ltr" onFocus={event => event.currentTarget.select()}/></label>}<button type="button" className="text-link" onClick={() => setGeneration(n => n + 1)}>{t('Get a new connection code', 'جهّز كود توصيل جديد')}</button></>}
    <small>{t('No account needed. Code works once for ten minutes. Keep it private. Clearing browser data or changing browsers may require reconnecting.', 'من غير حساب. الكود خاص بيك، بيتستخدم مرة واحدة خلال ١٠ دقايق. مسح بيانات المتصفح أو تغيير المتصفح ممكن يحتاج توصيل من جديد.')}</small>
  </div>;
}

export function AppPairing({ t }: { t: T }) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [paired, setPaired] = useState(false);
  const [ticketUrl, setTicketUrl] = useState<string>();
  const [error, setError] = useState('');
  const [manual, setManual] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    let disposed = false;
    void pairRequest({ action: 'status', side: 'app' }).then(result => { if (!disposed) { setPaired(Boolean(result.paired)); setTicketUrl(result.ticketUrl); } }).catch(() => {});
    return () => { disposed = true; dialog.current?.close(); trigger.current?.focus({ preventScroll: true }); };
  }, [open]);
  async function connect(text: string) {
    if (!pairingToken(text)) throw new Error(t('Copy a Ranna connection code from your ticket first.', 'انسخ كود التوصيل من تذكرتك الأول.'));
    const result = await pairRequest({ action: 'connect', clipboard: text.trim() });
    setPaired(true);
    try { localStorage.removeItem("ranna-pair-disconnected-v1"); } catch {}
    if (result.ticketUrl) location.assign(result.ticketUrl);
  }
  async function paste() {
    setWorking(true); setError('');
    try { await connect(await navigator.clipboard.readText()); }
    catch (error) { setError(error instanceof Error && !['NotAllowedError', 'SecurityError'].includes(error.name) ? error.message : t('Allow Paste, or paste the code in the field below.', 'اسمح باللصق، أو الصق الكود في الخانة تحت.')); }
    finally { setWorking(false); }
  }
  async function submitManual(event: React.FormEvent) {
    event.preventDefault(); setWorking(true); setError('');
    try { await connect(manual); } catch (error) { setError((error as Error).message); } finally { setWorking(false); }
  }
  async function disconnect() {
    setWorking(true); setError('');
    try { await pairRequest({ action: 'disconnect', side: 'app' }); setPaired(false); try { localStorage.setItem("ranna-pair-disconnected-v1", "on"); } catch {} location.reload(); }
    catch { setError(t('Couldn’t disconnect. Please retry.', 'مقدرناش نفصل التوصيل. حاول تاني.')); }
    finally { setWorking(false); }
  }
  return <>
    <button ref={trigger} type="button" className="btn secondary notification-pair-trigger" aria-label={t("Connect notifications", "توصيل التنبيهات")} onClick={() => { setOpen(true); setError(''); }}><Bell size={17}/><span>{t('Connect notifications', 'توصيل التنبيهات')}</span></button>
    {open && <dialog ref={dialog} className="notification-pair-dialog" aria-labelledby="notification-pair-title" onKeyDown={cycleDialogFocus} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}>
      <header><h2 id="notification-pair-title">{t('Connect notifications', 'توصيل التنبيهات')}</h2><button type="button" className="icon-button" onClick={() => setOpen(false)} aria-label={t('Close', 'اقفل')}><X size={21}/></button></header>
      {paired ? <><p><Check size={16}/>{t('This app is paired. Enable notifications on your ticket if you haven’t already.', 'التطبيق متوصّل. فعّل الإشعارات من تذكرتك لو لسه مفعّلتهاش.')}</p>{ticketUrl && <a className="btn primary full" href={ticketUrl}>{t("Open latest ticket", "افتح آخر تذكرة")}</a>}<button type="button" className="btn secondary full" disabled={working} onClick={disconnect}>{t('Disconnect this app', 'افصل توصيل التطبيق')}</button></> : <>
        <p>{t('On your ticket in the browser, tap “Copy connection code”. Then return here and tap “Paste & connect”. No account needed.', 'من تذكرتك في المتصفح اضغط «انسخ كود التوصيل». بعدها ارجع هنا واضغط «الصق ووصّل». من غير حساب.')}</p>
        <button type="button" className="btn primary full" disabled={working} onClick={paste}>{working ? <Loader2 size={17} className="spin"/> : <ClipboardPaste size={17}/>} {t('Paste & connect', 'الصق ووصّل')}</button>
        <small>{t('iPhone may ask you to allow Paste. Nothing is read until you tap.', 'آيفون ممكن يطلب السماح باللصق. مش بنقرا المنسوخ غير لما تضغط.')}</small>
        <form onSubmit={submitManual}><label>{t('Or paste your connection code here', 'أو الصق كود التوصيل هنا')}<input value={manual} onChange={event => setManual(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} dir="ltr" maxLength={100}/></label><button className="btn secondary full" disabled={working || !pairingToken(manual)}>{t('Connect', 'وصّل')}</button></form>
      </>}
      {error && <p className="pair-error" role="alert">{error}</p>}
    </dialog>}
  </>;
}
