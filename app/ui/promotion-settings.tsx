"use client";
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Command, Workspace } from '../../lib/model';
import { currentPromotions } from '../../lib/vehicle';
import { cairoBoundary, cairoDate } from '../../lib/cairo-time';
import { SettingsTitle } from './settings-help';

type T=(en:string,ar:string)=>string;
type Row={title:string;description:string;url:string;start:string;end:string};
const MAX_OFFERS=6;
const emptyRow=():Row=>({title:'',description:'',url:'',start:'',end:''});
const savedRow=(offer:{title:string;description:string;url:string;startAt:number|null;endAt:number|null}):Row=>({
  title:offer.title,description:offer.description,url:offer.url,
  start:offer.startAt?cairoDate(offer.startAt):'',end:offer.endAt?cairoDate(offer.endAt):'',
});
const boundary=(date:string,end=false)=>date?cairoBoundary(date,end):null;

// Up to six scheduled offers. The global switch lives in Business features.
export default function PromotionSettings({state,run,busy,t}:{state:Workspace;run:(command:Command,message?:string)=>Promise<Workspace|null>;busy:boolean;t:T}){
  const saved=currentPromotions(state);
  const [rows,setRows]=useState<Row[]>(()=>saved.length?saved.map(savedRow):[emptyRow()]);
  const [error,setError]=useState('');
  const update=(index:number,patch:Partial<Row>)=>setRows(current=>current.map((row,i)=>i===index?{...row,...patch}:row));
  async function submit(){
    setError('');
    const filled=rows.filter(row=>row.title.trim()||row.description.trim()||row.url.trim());
    if(filled.some(row=>!row.title.trim()||!row.description.trim())){
      setError(t("Each offer needs a title and details.","كل عرض محتاج عنوان وتفاصيل."));return;
    }
    if(filled.some(row=>row.start&&row.end&&row.end<row.start)){
      setError(t("An offer must end on or after its start date.","نهاية العرض لازم تكون بعد بدايته."));return;
    }
    await run({action:"promotions.configure",promotions:filled.map(row=>({
      title:row.title.trim(),description:row.description.trim(),url:row.url.trim(),
      startAt:boundary(row.start),endAt:boundary(row.end,true),
    }))},t("Customer offers saved","اتحفظت عروض العملاء"));
  }
  return <section className="panel form-panel">
    <SettingsTitle title={t("Offers on guest tickets","العروض على تذاكر العملاء")} topic="promotions" t={t}/>
    <p>{t(`Add up to ${MAX_OFFERS} offers. Only offers inside their dates appear on customer tickets when the customer promotions switch is on.`,`تقدر تضيف لحد ${MAX_OFFERS} عروض. بيظهر للعميل بس العروض اللي في ميعادها لما مفتاح عروض العملاء يكون مفعّل.`)}</p>
    {rows.map((row,index)=><fieldset className="promotion-row" key={index}>
      <legend>{t(`Offer ${index+1}`,`العرض ${index+1}`)}</legend>
      <label>{t("Title","عنوان العرض")}<input maxLength={80} value={row.title} onChange={e=>update(index,{title:e.target.value})}/></label>
      <label>{t("Details","تفاصيل العرض")}<textarea rows={2} maxLength={300} value={row.description} onChange={e=>update(index,{description:e.target.value})}/></label>
      <label>{t("Link (optional)","رابط العرض (اختياري)")}<input type="url" dir="ltr" maxLength={500} value={row.url} onChange={e=>update(index,{url:e.target.value})} placeholder="https://"/></label>
      <div className="form-row"><label>{t("Show from","يظهر من")}<input type="date" lang="en-GB" dir="ltr" value={row.start} onChange={e=>update(index,{start:e.target.value})}/></label><label>{t("Show until","يظهر لحد")}<input type="date" lang="en-GB" dir="ltr" value={row.end} onChange={e=>update(index,{end:e.target.value})}/></label></div>
      {rows.length>1&&<button type="button" className="btn secondary small" disabled={busy} onClick={()=>setRows(current=>current.filter((_,i)=>i!==index))}><Trash2 size={15} aria-hidden="true"/>{t("Remove this offer","شيل العرض ده")}</button>}
    </fieldset>)}
    {error&&<p role="alert">{error}</p>}
    <div className="promotion-actions">
      <button type="button" className="btn secondary" disabled={busy||rows.length>=MAX_OFFERS} onClick={()=>setRows(current=>[...current,emptyRow()])}><Plus size={16} aria-hidden="true"/>{t("Add another offer","ضيف عرض تاني")}</button>
      <button type="button" className="btn primary" disabled={busy} onClick={()=>void submit()}>{t("Save offers","احفظ العروض")}</button>
    </div>
  </section>;
}
