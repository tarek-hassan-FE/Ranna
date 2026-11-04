"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Ticket } from 'lucide-react';
import { guestVisits, closedVisit, removeGuestVisit, saveGuestVisit, visitKey, type GuestVisit } from '../../lib/guest-visits';
import { ticketPath } from '../../lib/guest-tickets';
import type { Workspace } from '../../lib/model';
import Brand from './ranna-brand';
import GuestPrivacyFooter from './guest-privacy-footer';
import { PaymentCard } from './payment-instructions';
import { ServiceSummary } from './service-packages';
import './guest-home.css';
type T=(en:string,ar:string)=>string;
function VisitCard({visit,initialOpen,t,onUpdate,onRemove}:{visit:GuestVisit;initialOpen:boolean;t:T;onUpdate:()=>void;onRemove:()=>void}) {
  const [open,setOpen]=useState(initialOpen);
  const card=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{if(!initialOpen)return;const frame=requestAnimationFrame(()=>{card.current?.scrollIntoView({block:"start"});card.current?.querySelector("summary")?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);},[initialOpen]);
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
  const labels:Record<string,string>={preparing:t('Preparing','بتتجهّز'),waiting:t('Waiting','مستني دوره'),called:t('Your turn','الدور عليك'),in_service:t('In service','في الخدمة'),ready:t('Ready','جاهز'),collected:t('Collected','اتسلّم'),completed:t('Completed','خلصت'),seated:t('Served','تمت الخدمة'),cancelled:t('Cancelled','ملغي'),no_show:t('Skipped','الدور اتخطى'),unknown:t('Saved visit','زيارة محفوظة')};
  return <details ref={card} className="visit-card" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span className="visit-card-heading"><strong>{visit.business?t(visit.business.name,visit.business.nameAr||visit.business.name):t('Saved visit','زيارة محفوظة')}</strong><span>{visit.business?.branch}</span></span><span className="visit-card-number" dir="ltr">{visit.number}</span><span className="visit-card-date">{visit.observedOnly?t("Saved: ","اتحفظت: "):""}{date(visit.visitAt)}</span><span className="visit-card-status">{labels[visit.status]}</span><ChevronDown size={18} aria-hidden="true"/></summary>
    {open&&<div className="visit-card-details">
      <p className="visit-saved" role="status">{fresh?t('Updated just now','اتحدّثت دلوقتي'):t('Saved on this device','محفوظة على الجهاز ده')} · {t('Last updated: ','آخر تحديث: ')}{date(visit.updatedAt)}</p>
      {(visit.carModel||visit.plate)&&<p>{[visit.carModel,visit.plate].filter(Boolean).join(' · ')}</p>}
      {visit.completedAt&&<p>{t('Finished: ','انتهت: ')}{date(visit.completedAt)}</p>}
      <ServiceSummary services={visit.services} t={t}/>
      {visit.business?.pickup&&<p>{visit.business.pickup}</p>}
      {visit.payment?.enabled&&<><p className="visit-saved">{t('Payment guidance saved with this visit may have changed. Confirm with the business; this is not proof of payment.','تعليمات الدفع المحفوظة ممكن تكون اتغيّرت. أكّد مع المركز؛ دي مش إثبات دفع.')}</p><PaymentCard payment={visit.payment} t={t}/></>}
      {!visit.link&&<p className="visit-saved">{t('The live ticket link has expired. Saved details remain available here.','رابط التذكرة المباشر انتهى. التفاصيل المحفوظة لسه متاحة هنا.')}</p>}
      {visit.link&&!closedVisit(visit.status)&&<a className="btn primary full" href={ticketPath({...visit,access:visit.link.access})}><Ticket size={16}/>{t('Open live ticket','افتح التذكرة المباشرة')}</a>}
      <button className="text-link" onClick={onRemove}>{t('Remove from this device','امسح الزيارة من الجهاز')}</button>
    </div>}
  </details>;
}
export default function GuestHome(){
  const [visits,setVisits]=useState<GuestVisit[]>([]);
  const [language,setLanguage]=useState('ar');
  const [selected,setSelected]=useState('');
  const [ready,setReady]=useState(false);
  const t:T=(en,ar)=>language==='ar'?ar:en;
  const reload=useCallback(()=>setVisits(guestVisits()),[]);
  useEffect(()=>{reload();setSelected(new URLSearchParams(location.search).get('visit')||'');try{setLanguage(localStorage.getItem('ranna-language-v2')||'ar');}catch{}setReady(true);window.addEventListener('storage',reload);return()=>window.removeEventListener('storage',reload);},[reload]);
  useEffect(()=>{if(!ready)return;document.documentElement.lang=language;document.documentElement.dir=language==='ar'?'rtl':'ltr';try{localStorage.setItem('ranna-language-v2',language);}catch{}},[language,ready]);
  return <div className="customer-page guest-home"><header><Brand onClick={()=>window.scrollTo({top:0,behavior:'instant'})}/><button className="language-button" onClick={()=>setLanguage(language==='ar'?'en':'ar')}>{t('العربية','English')}</button></header><main><h1>{t('My visits','زياراتي')}</h1><p className="visit-home-intro">{t('Visits opened on this device, kept for 90 days. Clearing browser data removes them.','زيارات فتحتها على الجهاز ده، بتتحفظ لمدة 90 يوم. مسح بيانات المتصفح بيمسحها.')}</p>
    {ready&&visits.length===0&&<section className="visit-empty"><Ticket size={28}/><h2>{t('No saved visits yet','مفيش زيارات محفوظة لسه')}</h2><p>{t('Scan a business QR code with your phone camera to start a visit.','امسح كود المركز بكاميرا الموبايل علشان تبدأ زيارة.')}</p></section>}
    {visits.map(v=><VisitCard key={visitKey(v)} visit={v} initialOpen={selected===visitKey(v)} t={t} onUpdate={reload} onRemove={()=>{removeGuestVisit(visitKey(v));reload();}}/>)}
    {visits.length>0&&<button className="text-link visit-clear" onClick={()=>{if(confirm(t('Clear all visits saved on this device?','تمسح كل الزيارات المحفوظة على الجهاز؟'))){removeGuestVisit();reload();}}}>{t('Clear visit history','امسح سجل الزيارات')}</button>}
  </main><GuestPrivacyFooter t={t}/></div>;
}
