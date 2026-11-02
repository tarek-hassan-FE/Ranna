"use client";
import { useEffect, useState } from 'react';
import { Ticket } from 'lucide-react';
import { activeTicket, rememberedTickets, ticketPath, type RememberedTicket } from '../../lib/guest-tickets';
import { isStandalone, pairRequest } from '../../lib/alert-pairing';
import { AppPairing } from './notification-pairing';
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
  const [ticket, setTicket] = useState<RememberedTicket>();
  useEffect(() => { setTicket(activeTicket()); }, []);
  useEffect(() => {
    if (!standalone) return;
    let disposed = false;
    void pairRequest({ action: 'status', side: 'app' }).then(result => {
      if (!disposed && (result.ticketUrl || ticket)) location.replace(result.ticketUrl || ticketPath(ticket!));
    }).catch(() => { if (!disposed && ticket) location.replace(ticketPath(ticket)); });
    return () => { disposed = true; };
  }, [standalone, ticket]);
  if (!ticket && !standalone) return null;
  return <aside className="resume-ticket" aria-label={t("Your ticket", "تذكرتك")}>
    {ticket ? <a className="btn primary" href={ticketPath(ticket)}><Ticket size={18} aria-hidden="true"/>{t(`Back to ticket ${ticket.number}`, `ارجع لتذكرة ${ticket.number}`)}</a> : <p>{t("Scan the QR with your phone’s Camera. Connect this app once to receive alerts.", "امسح الكود بكاميرا الموبايل. وصّل التطبيق مرة واحدة علشان توصلك التنبيهات.")}</p>}
    {standalone && <AppPairing t={t}/>}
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
