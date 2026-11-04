"use client";
import { useEffect, useState } from 'react';
import { Ticket } from 'lucide-react';
import { ticketPath } from '../../lib/guest-tickets';
import { guestVisits, closedVisit, homeDue, visitHome, type GuestVisit } from '../../lib/guest-visits';
import { isStandalone, pairRequest } from '../../lib/alert-pairing';
import './guest-tickets.css';
type T = (en: string, ar: string) => string;
export function useStandalone() {
  const [standalone, setStandalone] = useState(false);
  useEffect(() => { setStandalone(isStandalone()); }, []);
  return standalone;
}

/** Keeps the guest's ticket one tap away on the landing page; reopens it in the Home Screen app. */
export function ResumeTicket({ t }: { t: T }) {
  const standalone = useStandalone();
  const [ticket, setTicket] = useState<GuestVisit>();
  const [hasVisits,setHasVisits]=useState(false);
  useEffect(() => {const visits=guestVisits();setHasVisits(visits.length>0);setTicket(visits.find(v=>!closedVisit(v.status)&&v.link));}, []);
  useEffect(() => {
    if (!standalone) return;
    let disposed = false;
    void pairRequest({ action: 'status', side: 'app' }).then(result => {
      if (!disposed) {const url=result.ticketUrl;const p=url?new URL(url,location.origin).searchParams:undefined;const saved=guestVisits().find(v=>v.kind===p?.get('view')&&v.id===p?.get('id'));location.replace(saved&&homeDue(saved)?visitHome(saved):url || (ticket?ticketPath({...ticket,access:ticket.link!.access}):'/guest'));}
    }).catch(() => { if (!disposed) location.replace(ticket?ticketPath({...ticket,access:ticket.link!.access}):'/guest'); });
    return () => { disposed = true; };
  }, [standalone, ticket]);
  if (!ticket && !standalone && !hasVisits) return null;
  return <aside className="resume-ticket" aria-label={t("Your ticket", "تذكرتك")}>
    {ticket ? <a className="btn primary" href={ticketPath({...ticket,access:ticket.link!.access})}><Ticket size={18} aria-hidden="true"/>{t(`Back to ticket ${ticket.number}`, `ارجع لتذكرة ${ticket.number}`)}</a> : <p>{t("Scan the QR with your phone’s Camera. Connect this app once to receive alerts.", "امسح الكود بكاميرا الموبايل. وصّل التطبيق مرة واحدة علشان توصلك التنبيهات.")}</p>}
    <a className="btn secondary" href="/guest?tab=visits">{t("My visits","زياراتي")}</a>
  </aside>;
}

/** On a finished or expired ticket, offers the guest's newer active visit. */
export function OtherTicket({ t, currentId, closed }: { t: T; currentId: string; closed: boolean }) {
  const [ticket, setTicket] = useState<GuestVisit>();
  useEffect(() => { setTicket(guestVisits().find(r => !closedVisit(r.status) && r.link && r.id !== currentId)); }, [currentId, closed]);

  if (!ticket || !closed) return null;
  return <a className="btn secondary full other-ticket" href={ticketPath({...ticket,access:ticket.link!.access})}><Ticket size={18} aria-hidden="true"/>{t(`Open your current ticket ${ticket.number}`, `افتح تذكرتك الحالية ${ticket.number}`)}</a>;
}
