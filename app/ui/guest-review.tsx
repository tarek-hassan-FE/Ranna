"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Star, X } from 'lucide-react';
import { guestVisits, latestFinishedVisit, saveGuestVisit } from '../../lib/guest-visits';
import type { Workspace } from '../../lib/model';
import GuestAccount from './guest-account';
import './guest-home.css';
type T=(en:string,ar:string)=>string;
function accessWorkspace(access:string):string|undefined {
  try{return JSON.parse(atob(access.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'))).workspace;}catch{return undefined;}
}
// Device history limits the UI to the last finished center. The API independently
// verifies the account, signed capability and completed visit; history is not proof.
/**
 * layout "g" (car wash done screen): stars and the send button share a dark card at the top, then `children`
 * (rewards, receipt) follow. The dialog only opens when notes or sign-in are needed.
 */
export default function GuestReviewCard({t,kind,id,state,access:providedAccess,workspaceId,layout,children}:{t:T;kind:'ticket'|'guest';id:string;state?:Workspace;access?:string;workspaceId?:string;layout?:'g';children?:ReactNode}) {
  const [access,setAccess]=useState(''),[eligible,setEligible]=useState(false);
  const [rating,setRating]=useState(5),[picked,setPicked]=useState(false),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[authNeeded,setAuthNeeded]=useState(false),[done,setDone]=useState(false);
  const [open,setOpen]=useState(false);
  const inFlight=useRef(false),dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const center=workspaceId??accessWorkspace(access);
  useEffect(()=>{
    const token=providedAccess??new URLSearchParams(location.search).get('access')??'';
    setAccess(token);
    // Save before checking eligibility: the sibling memory effect cannot trigger
    // a render when a guest opens a finished ticket for the first time.
    const current=state?saveGuestVisit(state,kind,id,token):undefined;
    const refresh=()=>setEligible(Boolean((workspaceId??accessWorkspace(token))&&(latestFinishedVisit(guestVisits())??current)?.workspaceId===(workspaceId??accessWorkspace(token))));
    refresh();window.addEventListener('storage',refresh);window.addEventListener('focus',refresh);
    return()=>{window.removeEventListener('storage',refresh);window.removeEventListener('focus',refresh);};
  },[state,kind,id,providedAccess,workspaceId]);
  useEffect(()=>{
    const element=dialog.current;
    if(!element)return;
    if(open&&!element.open)element.showModal();
    else if(!open&&element.open)element.close();
  },[open]);
  const g=layout==='g';
  if(!center||!eligible)return g?<>{children}</>:null;
  const thanks=<p className="guest-review-success" role="status">{t('Thank you. Your review is now included in this center’s rating.','شكرًا ليك. تقييمك اتضاف لتقييمات المركز.')}</p>;
  if(done)return g?<>{thanks}{children}</>:thanks;
  async function submit(e?:FormEvent<HTMLFormElement>){
    e?.preventDefault();if(inFlight.current)return;
    const latest=latestFinishedVisit(guestVisits());
    if(latest&&latest.workspaceId!==center){setEligible(false);return;}
    inFlight.current=true;setBusy(true);setError('');
    try{
      const r=await fetch('/api/customer/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({center,kind,visit:id,access:access||undefined,rating,comment})});
      const d=await r.json();
      if(r.status===401){setAuthNeeded(true);setOpen(true);return;}
      if(!r.ok)throw new Error(d.error||t('Could not publish your review. Please retry.','مقدرناش ننشر تقييمك. حاول تاني.'));
      setDone(true);setOpen(false);
    }catch(e){setError(e instanceof Error?e.message:t('Please retry','حاول تاني'));}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <>
    {g?<section className="guest-g-rate" aria-labelledby="guest-rate-title">
      <h2 id="guest-rate-title">{t('How was the wash?','إيه رأيك في الغسلة؟')}</h2>
      <div className="guest-g-rate-stars" role="group" aria-label={t('Rate your visit','قيّم زيارتك')}>
        {[1,2,3,4,5].map(n=><button key={n} type="button" aria-pressed={picked&&rating===n} aria-label={t(`${n} out of 5 stars`,`${n} من 5 نجوم`)} className={picked&&n<=rating?'selected':''} disabled={busy} onClick={()=>{setRating(n);setPicked(true);setError('');}}><Star size={32} aria-hidden="true"/></button>)}
      </div>
      {error&&!open&&<p role="alert">{error}</p>}
      <button ref={trigger} type="button" className="btn lime full guest-g-rate-send" disabled={!picked||busy} onClick={()=>void submit()}>{busy?t('Sending…','بنبعت…'):t('Send rating','ابعت التقييم')}</button>
    </section>:<button ref={trigger} type="button" className="guest-review-trigger" onClick={()=>setOpen(true)}>
      <Star size={19} aria-hidden="true"/>{t('Rate your visit','قيّم زيارتك')}
    </button>}
    {g&&children}
    <dialog ref={dialog} className="guest-review-dialog" aria-labelledby="guest-review-title" onCancel={event=>{event.preventDefault();setOpen(false);}} onClose={()=>{setOpen(false);trigger.current?.focus();}}>
      <header><div><span className="discovery-eyebrow">{t('RATE THIS CENTER','قيّم المركز ده')}</span><h2 id="guest-review-title">{t('How was your visit?','كانت زيارتك عاملة إزاي؟')}</h2></div><button type="button" className="guest-review-close" aria-label={t('Close','اقفل')} onClick={()=>setOpen(false)} disabled={busy}><X size={20} aria-hidden="true"/></button></header>
      <form onSubmit={submit}>
        <fieldset className="guest-rating-fieldset" disabled={busy}>
          <legend>{t('Your rating','تقييمك')}</legend>
          <div className="guest-rating-stars" role="radiogroup" aria-label={t('Choose a rating from one to five stars','اختار تقييم من نجمة لخمسة')}>
            {[1,2,3,4,5].map(n=><label key={n} title={t(`${n} ${n===1?'star':'stars'}`,`${n} نجوم`)} className={n<=rating?'selected':''}>
              <input type="radio" name="rating" value={n} checked={rating===n} onChange={()=>setRating(n)} aria-label={t(`${n} out of 5 stars`,`${n} من 5 نجوم`)}/>
              <Star size={34} aria-hidden="true"/>
            </label>)}
          </div>
        </fieldset>
        <label className="guest-review-notes">{t('Notes or description (optional)','ملاحظات أو وصف (اختياري)')}<textarea value={comment} onChange={e=>setComment(e.target.value)} maxLength={500} rows={4} disabled={busy}/></label>
        <p className="guest-review-privacy">{t('Your rating and notes will be public without your email, phone or vehicle details.','تقييمك وملاحظاتك هيظهروا للناس من غير بريدك أو موبايلك أو بيانات عربيتك.')}</p>
        {error&&<p role="alert">{error}</p>}
        <button className="btn primary full" disabled={busy||authNeeded}>{busy?t('Saving…','بنحفظ…'):t('Publish review','انشر التقييم')}</button>
      </form>
      {authNeeded&&<GuestAccount t={t} returnTo={location.pathname+location.search} onSuccess={()=>{setAuthNeeded(false);setError('');}} onCancel={()=>setAuthNeeded(false)}/>}
    </dialog>
  </>;
}
