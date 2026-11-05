"use client";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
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
export default function GuestReviewCard({t,kind,id,state,access:providedAccess,workspaceId}:{t:T;kind:'ticket'|'guest';id:string;state?:Workspace;access?:string;workspaceId?:string}) {
  const [access,setAccess]=useState(''),[eligible,setEligible]=useState(false);
  const [authNeeded,setAuthNeeded]=useState(false);
  const [rating,setRating]=useState(5),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
  const inFlight=useRef(false);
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
  if(!center||!eligible)return null;
  if(done)return <section className="guest-review"><p role="status">{t('Thank you. Your review is now included in this center’s rating.','شكرًا ليك. تقييمك اتضاف لتقييمات المركز.')}</p></section>;
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(inFlight.current)return;
    const latest=latestFinishedVisit(guestVisits());
    if(latest&&latest.workspaceId!==center){setEligible(false);return;}
    inFlight.current=true;setBusy(true);setError('');
    try{
      const r=await fetch('/api/customer/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({center,kind,visit:id,access:access||undefined,rating,comment})});
      const d=await r.json();
      if(r.status===401){setAuthNeeded(true);return;}
      if(!r.ok)throw new Error(d.error||t('Could not publish your review. Please retry.','مقدرناش ننشر تقييمك. حاول تاني.'));
      setDone(true);
    }catch(e){setError(e instanceof Error?e.message:t('Please retry','حاول تاني'));}
    finally{inFlight.current=false;setBusy(false);}
  }
  return <section className="guest-review" aria-label={t('Rate your last visit','قيّم آخر زيارة')}>
    <span className="discovery-eyebrow"><Star size={14} aria-hidden="true"/>{t('RATE THIS CENTER','قيّم المركز ده')}</span>
    <h2>{t('How was your visit?','كانت زيارتك عاملة إزاي؟')}</h2>
    <form onSubmit={submit}>
      <label>{t('Rating','التقييم')}<select value={rating} onChange={e=>setRating(Number(e.target.value))} disabled={busy}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
      <label>{t('Your review (optional)','تقييمك (اختياري)')}<textarea value={comment} onChange={e=>setComment(e.target.value)} maxLength={500} rows={3} disabled={busy}/></label>
      <p className="estimate-note">{t('Your rating and comment will be public, without your email, phone or vehicle details. You can rate only the center of your last finished visit saved on this device.','تقييمك وتعليقك هيظهروا للناس من غير بريدك أو موبايلك أو بيانات عربيتك. تقدر تقيّم بس مركز آخر زيارة مكتملة محفوظة على الجهاز ده.')}</p>
      {error&&<p role="alert">{error}</p>}
      <button className="btn primary full" disabled={busy||authNeeded}>{busy?t('Saving…','بنحفظ…'):t('Publish review','انشر التقييم')}</button>
    </form>
    {authNeeded&&<GuestAccount t={t} returnTo={'/guest?'+new URLSearchParams({center,action:'review'})} onSuccess={()=>{setAuthNeeded(false);setError('');}} onCancel={()=>setAuthNeeded(false)}/>}
  </section>;
}
