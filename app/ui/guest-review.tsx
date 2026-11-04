"use client";
import { useEffect, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import GuestAccount from './guest-account';
type T=(en:string,ar:string)=>string;
function accessWorkspace(access:string) {
  try{return JSON.parse(atob(access.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'))).workspace;}catch{return undefined;}
}
// Reviews stay account-gated server-side; this only mirrors that on the finished ticket.
export default function GuestReviewCard({t,kind,id}:{t:T;kind:'ticket'|'guest';id:string}) {
  const access=typeof location!=='undefined'?new URLSearchParams(location.search).get('access')||'':'';
  const center=access?accessWorkspace(access):undefined;
  const [account,setAccount]=useState<{name:string;email:string}|null|false|undefined>();
  const [rating,setRating]=useState(5),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
  async function loadAccount(signal?:AbortSignal) {
    try{const r=await fetch('/api/customer/account',{cache:'no-store',signal});if(!r.ok){setAccount(null);return;}const d=await r.json();if(!signal?.aborted)setAccount(d.account);}
    catch{if(!signal?.aborted)setAccount(null);}
  }
  useEffect(()=>{if(!center)return;const c=new AbortController();void loadAccount(c.signal);return()=>c.abort();},[center]);
  if(!center||account===undefined)return null;
  if(done)return <section className="guest-review"><p role="status">{t('Thank you. Your review is now included in this center’s rating.','شكرًا ليك. تقييمك اتضاف لتقييمات المركز.')}</p></section>;
  if(account===false)return null;
  if(!account)return <section className="guest-review" aria-labelledby="guest-review-title"><span className="discovery-eyebrow"><Star size={14} aria-hidden="true"/>{t('RATE THIS CENTER','قيّم المركز ده')}</span><h2 id="guest-review-title">{t('How was your visit?','كانت زيارتك عاملة إزاي؟')}</h2><GuestAccount t={t} returnTo="/guest?tab=visits" onSuccess={()=>void loadAccount()} onCancel={()=>setAccount(false)}/></section>;
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setBusy(true);setError('');
   try{const r=await fetch('/api/customer/reviews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({center,kind,visit:id,access,rating,comment})});const d=await r.json();
    if(r.status===401){setAccount(null);return;}if(r.status===409){setDone(true);return;}if(!r.ok)throw new Error(d.error);setDone(true);}
   catch(e){setError(e instanceof Error?e.message:t('Please retry','حاول تاني'));}finally{setBusy(false);}}
  return <section className="guest-review" aria-labelledby="guest-review-title"><span className="discovery-eyebrow"><Star size={14} aria-hidden="true"/>{t('RATE THIS CENTER','قيّم المركز ده')}</span><h2 id="guest-review-title">{t('How was your visit?','كانت زيارتك عاملة إزاي؟')}</h2><form onSubmit={submit}>
   <label>{t('Rating','التقييم')}<select value={rating} onChange={e=>setRating(Number(e.target.value))} disabled={busy}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
   <label>{t('Your review (optional)','تقييمك (اختياري)')}<textarea value={comment} onChange={e=>setComment(e.target.value)} maxLength={500} rows={3} disabled={busy}/></label>
   <p className="estimate-note">{t('Your rating and comment will be public, without your email, phone or vehicle details. You can rate only the center of your last visit.','تقييمك وتعليقك هيظهروا للناس من غير بريدك أو موبايلك أو بيانات عربيتك. تقدر تقيّم بس مركز آخر زيارة ليك.')}</p>
   {error&&<p role="alert">{error}</p>}
   <button className="btn primary full" disabled={busy}>{busy?t('Saving…','بنحفظ…'):t('Publish review','انشر التقييم')}</button></form></section>;
}
