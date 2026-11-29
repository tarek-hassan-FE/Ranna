"use client";
import { useEffect, useState } from 'react';
import { Ticket } from 'lucide-react';
import type { Workspace } from '../../lib/model';
import { guestLinkPath, ticketPath } from '../../lib/guest-tickets';
import { guestVisits, closedVisit, saveGuestVisit, latestGuestVisit, type GuestVisit } from '../../lib/guest-visits';
import { isStandalone, pairRequest } from '../../lib/alert-pairing';
import { accountRoute } from './account-route';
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
    const controller=new AbortController();
    // A slow or offline network must not trap the launch on the landing page.
    const timer=setTimeout(()=>controller.abort(),8000);
    async function launch(){
      // Resolve once at the app's root entry, never on a ticket status update,
      // timer, visibility change or explicit link from the home screen.
      // A signed-in center team member opens their workspace; guests continue to their visits.
      const account=await accountRoute(controller.signal);
      if(disposed)return;
      if(account.signedIn&&account.destination!=='/guest'){location.replace(account.destination);return;}
      const visits=guestVisits();
      const latest=latestGuestVisit(visits);
      let url=latest?.link?ticketPath({...latest,access:latest.link.access}):undefined;
      try{const result=await pairRequest({action:'status',side:'app'},controller.signal);if(result.ticketUrl)url=guestLinkPath(result.ticketUrl,location.origin)??url;}catch{/* Local visits remain available without pairing. */}
      if(disposed)return;
      if(!url){location.replace('/guest');return;}
      const params=new URL(url,location.origin).searchParams;
      const kind=params.get('view'),id=params.get('id'),access=params.get('access');
      if((kind!=='ticket'&&kind!=='guest')||!id||!access){location.replace('/guest');return;}
      const previous=visits.find(v=>v.kind===kind&&v.id===id);
      let destination=previous&&closedVisit(previous.status)?'/guest':url;
      try{
        const response=await fetch('/api/ticket?access='+encodeURIComponent(access),{cache:'no-store',signal:controller.signal});
        if(response.ok){
          const data=await response.json() as {workspace:Workspace};
          if(disposed)return;
          const visit=saveGuestVisit(data.workspace,kind,id,access);
          // Don't strand a guest if this browser cannot persist their ticket.
          destination=visit&&closedVisit(visit.status)&&guestVisits().some(v=>v.kind===kind&&v.id===id)?'/guest':url;
        }else if([401,403,404].includes(response.status)&&visits.some(v=>v.kind===kind&&v.id===id))destination='/guest';
      }catch{
        const saved=visits.find(v=>v.kind===kind&&v.id===id);
        if(saved&&closedVisit(saved.status))destination='/guest';
      }
      if(!disposed)location.replace(destination);
    }
    void launch();
    return () => { disposed = true;clearTimeout(timer);controller.abort(); };
  }, [standalone]);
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
