"use client";
import { useDialogs } from './confirm-dialog';
import { vehicleName } from "../../lib/vehicle-catalog";
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Ticket, Compass, ArrowUpRight, LogIn, LayoutDashboard } from 'lucide-react';
import { guestVisits, finishedVisit, closedVisit, latestFinishedVisit, removeGuestVisit, saveGuestVisit, visitKey, latestGuestVisit, visitHome, type GuestVisit } from '../../lib/guest-visits';
import { ticketPath } from '../../lib/guest-tickets';
import type { Workspace } from '../../lib/model';
import Brand from './ranna-brand';
import GuestPrivacyFooter from './guest-privacy-footer';
import { PaymentCard } from './payment-instructions';
import { ServiceSummary } from './service-packages';
import GuestCenterDiscovery from './guest-center-discovery';
import GuestReviewCard from './guest-review';
import { AppPairing } from './notification-pairing';
import { useStandalone } from './guest-tickets';
import { accountRoute, type AccountRoute } from './account-route';
import './guest-home.css';
type T=(en:string,ar:string)=>string;
function statusLabel(status:GuestVisit['status'],t:T){
  const labels:Record<GuestVisit['status'],string>={preparing:t('Preparing','بتتجهّز'),waiting:t('Waiting','مستني دوره'),called:t('Your turn','الدور عليك'),in_service:t('In service','في الخدمة'),ready:t('Ready','جاهز'),collected:t('Collected','اتسلّم'),completed:t('Completed','خلصت'),seated:t('Served','تمت الخدمة'),cancelled:t('Cancelled','ملغي'),no_show:t('Skipped','الدور اتخطى'),unknown:t('Saved visit','زيارة محفوظة')};
  return labels[status];
}
function VisitCard({visit,initialOpen,rateable,t,onUpdate,onRemove}:{visit:GuestVisit;initialOpen:boolean;rateable:boolean;t:T;onUpdate:()=>void;onRemove:()=>void}) {
  const [open,setOpen]=useState(initialOpen);
  const card=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{if(!initialOpen)return;const frame=requestAnimationFrame(()=>{card.current?.scrollIntoView({block:"start"});});return()=>cancelAnimationFrame(frame);},[initialOpen]);
  const [fresh,setFresh]=useState(false);
  useEffect(()=>{
    if(!open||!visit.link)return;
    const controller=new AbortController();
    async function refresh(){
      setFresh(false);
      try{
        const response=await fetch(`/api/ticket?access=${encodeURIComponent(visit.link!.access)}`,{cache:'no-store',signal:controller.signal});
        if(!response.ok)return;
        const data=await response.json() as {workspace:Workspace};
        if(controller.signal.aborted)return;
        const saved=saveGuestVisit(data.workspace,visit.kind,visit.id,visit.link!.access);
        if(saved){setFresh(true);onUpdate();}
      }catch{/* Saved details remain available. */}
    }
    void refresh();
    const resume=()=>{if(document.visibilityState==='visible')void refresh();};
    document.addEventListener('visibilitychange',resume);
    return()=>{controller.abort();document.removeEventListener('visibilitychange',resume);};
    // Updating saved details must not start a fetch loop.
  },[open,visit.kind,visit.id,visit.link?.access,onUpdate]);
  const date=(at:number)=>new Date(at).toLocaleString(t('en-GB','ar-EG'),{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Cairo'});
  return <details ref={card} className="visit-card" data-finished={finishedVisit(visit.status)} open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span className="visit-card-heading"><strong>{visit.business?t(visit.business.name,visit.business.nameAr||visit.business.name):t('Saved visit','زيارة محفوظة')}</strong><span>{visit.business?.branch}</span></span><span className="visit-card-number" dir="ltr">{visit.number}</span><span className="visit-card-date">{visit.observedOnly?t("Saved: ","اتحفظت: "):""}{date(visit.visitAt)}</span><span className="visit-card-status">{statusLabel(visit.status,t)}</span><ChevronDown size={18} aria-hidden="true"/></summary>
    {open&&<div className="visit-card-details">
      <p className="visit-saved" role="status">{fresh?t('Updated just now','اتحدّثت دلوقتي'):t('Saved on this device','محفوظة على الجهاز ده')} · {t('Last updated: ','آخر تحديث: ')}{date(visit.updatedAt)}</p>
      {(visit.carModel||visit.plate)&&<p>{[vehicleName(visit.carModel,t("en","ar")==="ar"),visit.plate].filter(Boolean).join(' · ')}</p>}
      {visit.completedAt&&<p>{t('Finished: ','انتهت: ')}{date(visit.completedAt)}</p>}
      <ServiceSummary services={visit.services} t={t}/>
      {visit.business?.pickup&&<p>{visit.business.pickup}</p>}
      {visit.payment?.enabled&&<><p className="visit-saved">{t('Payment guidance saved with this visit may have changed. Confirm with the business; this is not proof of payment.','تعليمات الدفع المحفوظة ممكن تكون اتغيّرت. أكّد مع المركز؛ دي مش إثبات دفع.')}</p><PaymentCard payment={visit.payment} t={t}/></>}
      {!visit.link&&<p className="visit-saved">{t('The live ticket link has expired. Saved details remain available here.','رابط التذكرة المباشر انتهى. التفاصيل المحفوظة لسه متاحة هنا.')}</p>}
      {visit.link&&<a className="btn primary full" href={ticketPath({...visit,access:visit.link.access})}><Ticket size={16}/>{t('Open live ticket','افتح التذكرة المباشرة')}</a>}
      {rateable&&<GuestReviewCard t={t} kind={visit.kind} id={visit.id} access={visit.link?.access??''} workspaceId={visit.workspaceId}/>}
      <button className="text-link" onClick={onRemove}>{t('Remove from this device','امسح الزيارة من الجهاز')}</button>
    </div>}
  </details>;
}
/** Sign-in entry for the guest home, which is the installed app's only home screen. */
function SessionAction({t}:{t:T}){
  const [account,setAccount]=useState<AccountRoute>();
  const [busy,setBusy]=useState(false);
  useEffect(()=>{const controller=new AbortController();void accountRoute(controller.signal).then(route=>{if(!controller.signal.aborted)setAccount(route);});return()=>controller.abort();},[]);
  if(!account)return null;
  if(!account.signedIn)return <a className="btn secondary guest-session-action" href="/auth"><LogIn size={16} aria-hidden="true"/>{t('Sign in','تسجيل الدخول')}</a>;
  if(account.destination!=='/guest')return <a className="btn secondary guest-session-action" href={account.destination}><LayoutDashboard size={16} aria-hidden="true"/>{t('My workspace','مساحة عملي')}</a>;
  return <button type="button" className="btn secondary guest-session-action" disabled={busy} onClick={async()=>{setBusy(true);try{const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'signout'})});if(r.ok){location.reload();return;}}catch{/* Stay signed in; the button can be retried. */}setBusy(false);}}>{t('Sign out','تسجيل الخروج')}</button>;
}
export default function GuestHome(){
  const { ask } = useDialogs();
  const [visits,setVisits]=useState<GuestVisit[]>([]);
  const [language,setLanguage]=useState('ar');
  const [selected,setSelected]=useState('');
  const [ready,setReady]=useState(false);
  const [tab,setTab]=useState<'centers'|'visits'>('centers');
  const standalone=useStandalone();
  const t:T=useCallback((en,ar)=>language==='ar'?ar:en,[language]);
  const latest=latestGuestVisit(visits);
  const lastFinished=latestFinishedVisit(visits);
  const reload=useCallback(()=>setVisits(guestVisits()),[]);
  useEffect(()=>{reload();const params=new URLSearchParams(location.search);setSelected(params.get('visit')||'');if(params.has('visit')||params.get('tab')==='visits')setTab('visits');try{setLanguage(localStorage.getItem('ranna-language-v2')||'ar');}catch{}setReady(true);window.addEventListener('storage',reload);return()=>window.removeEventListener('storage',reload);},[reload]);
  useEffect(()=>{if(!ready)return;document.documentElement.lang=language;document.documentElement.dir=language==='ar'?'rtl':'ltr';try{localStorage.setItem('ranna-language-v2',language);}catch{}},[language,ready]);
  function changeTab(next:'centers'|'visits'){setTab(next);history.replaceState({},'',next==='visits'?'/guest?tab=visits':'/guest');}
  return <div className="customer-page guest-home"><header><Brand onClick={()=>changeTab('centers')}/><div className="customer-header-actions">{standalone&&<AppPairing t={t}/>}{ready&&<SessionAction t={t}/>}<button className="language-button" onClick={()=>setLanguage(language==='ar'?'en':'ar')}>{t('العربية','English')}</button></div></header><main>
    <nav className="guest-home-tabs" aria-label={t('Guest navigation','تنقّل العميل')}><button type="button" aria-pressed={tab==='centers'} onClick={()=>changeTab('centers')}><Compass size={18} aria-hidden="true"/>{t('Explore centers','اكتشف المراكز')}</button><button type="button" aria-pressed={tab==='visits'} onClick={()=>changeTab('visits')}><Ticket size={18} aria-hidden="true"/>{t('Previous visits','الزيارات السابقة')}</button></nav>
    {ready&&tab==='centers'&&latest&&<a className="latest-visit-card" data-finished={finishedVisit(latest.status)} data-closed={closedVisit(latest.status)} href={latest.link?ticketPath({...latest,access:latest.link.access}):visitHome(latest)}>
      <span className="latest-visit-icon"><Ticket size={22} aria-hidden="true"/></span>
      <span className="latest-visit-copy"><small>{t('Latest visit','آخر زيارة')} · <bdi dir="ltr">{latest.number}</bdi></small><strong>{latest.business?t(latest.business.name,latest.business.nameAr||latest.business.name):t('Your visit','زيارتك')}</strong><span>{statusLabel(latest.status,t)} · {new Date(latest.visitAt).toLocaleDateString(t('en-GB','ar-EG'),{timeZone:'Africa/Cairo'})}</span></span>
      <span className="latest-visit-action">{latest.link?t('View ticket','شوف التذكرة'):t('Saved details','التفاصيل المحفوظة')}<ArrowUpRight size={18} aria-hidden="true"/></span>
    </a>}
    {ready&&tab==='centers'&&<GuestCenterDiscovery t={t} onReviewDone={()=>{}}/>}
    {tab==='visits'&&<section className="visit-history"><h1>{t('My visits','زياراتي')}</h1><p className="visit-home-intro">{t('Visits opened on this device, kept for 90 days. Clearing browser data removes them.','زيارات فتحتها على الجهاز ده، بتتحفظ لمدة 90 يوم. مسح بيانات المتصفح بيمسحها.')}</p>
    {ready&&visits.length===0&&<section className="visit-empty"><Ticket size={28}/><h2>{t('No saved visits yet','مفيش زيارات محفوظة لسه')}</h2><p>{t('Explore a Ranna center or scan its QR code to start a visit.','اكتشف مركز مع رنّة أو امسح كوده علشان تبدأ زيارة.')}</p><button className="btn primary" onClick={()=>changeTab('centers')}>{t('Explore centers','اكتشف المراكز')}</button></section>}
    {visits.map(v=><VisitCard key={visitKey(v)} visit={v} initialOpen={selected===visitKey(v)} rateable={finishedVisit(v.status)&&Boolean(v.workspaceId)&&v.workspaceId===lastFinished?.workspaceId} t={t} onUpdate={reload} onRemove={()=>{removeGuestVisit(visitKey(v));reload();}}/>)}
    {visits.length>0&&<button className="text-link visit-clear" onClick={async()=>{if(await ask({t,title:t('Clear all visits saved on this device?','تمسح كل الزيارات المحفوظة على الجهاز؟'),action:t('Clear visits','امسح الزيارات'),danger:true})){removeGuestVisit();reload();}}}>{t('Clear visit history','امسح سجل الزيارات')}</button>}
    </section>}
  </main><GuestPrivacyFooter t={t} discovery/></div>;
}
