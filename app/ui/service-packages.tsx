"use client";
import { useState, type ComponentType } from "react";
import { CarFront, Droplets, Armchair, Wind, Sparkles, ShieldCheck, CircleDot, Cog, PanelsTopLeft, Waves, Check, Plus, Trash2 } from "lucide-react";
import { serviceIcons, servicePrice, type ServiceCatalog, type ServicePackage, type ServiceRequest, type ServiceSelection } from "../../lib/service-packages";
import type { Command, Workspace } from "../../lib/model";
import { digits } from "../../lib/vehicle";
import SettingsHelp from "./settings-help";
import "./service-packages.css";
type T=(en:string,ar:string)=>string;
const icons:Record<ServicePackage["icon"],{Icon:ComponentType<{size?:number;"aria-hidden"?:boolean}>;en:string;ar:string}>={
 wash:{Icon:Droplets,en:"Exterior wash",ar:"غسيل خارجي"},interior:{Icon:Armchair,en:"Interior cleaning",ar:"تنظيف داخلي"},
 vacuum:{Icon:Wind,en:"Vacuuming",ar:"تنظيف بالمكنسة"},polish:{Icon:Sparkles,en:"Polish & wax",ar:"تلميع وشمع"},
 ceramic:{Icon:ShieldCheck,en:"Ceramic protection",ar:"حماية سيراميك"},wheels:{Icon:CircleDot,en:"Wheels & tires",ar:"جنوط وإطارات"},
 engine:{Icon:Cog,en:"Engine cleaning",ar:"تنظيف الموتور"},glass:{Icon:PanelsTopLeft,en:"Glass cleaning",ar:"تنظيف الزجاج"},
 steam:{Icon:Waves,en:"Steam cleaning",ar:"تنظيف بالبخار"},full:{Icon:CarFront,en:"Full detailing",ar:"عناية شاملة"},
};
export function ServiceIcon({icon}:{icon:ServicePackage["icon"]}){const Icon=(icons[icon]??icons.wash).Icon;return <Icon size={26} aria-hidden/>;}
export function ServiceChoices({catalog,selection,onChange,t,disabled}:{catalog?:ServiceCatalog;selection:ServiceRequest;onChange:(next:ServiceRequest)=>void;t:T;disabled:boolean}){
 const items=catalog?.items.filter(i=>i.active)??[];
 const total=items.filter(i=>selection.ids.includes(i.id)).reduce((sum,i)=>sum+i.price,0);
 return <section className="service-choice" aria-label={t("Choose service packages","اختار باقات الخدمات")}>
  <div className="service-choice-heading"><span>{t("MADE FOR YOUR CAR","عناية على مزاج عربيتك")}</span><h1 tabIndex={-1}>{t("What can we do for your car?","نعمل إيه لعربيتك؟")}</h1><p>{t("Choose as many services as you like, or continue without choosing.","اختار أكتر من خدمة، أو كمّل من غير اختيار.")}</p></div>
  <div className="service-card-grid">{items.map(item=>{const selected=selection.ids.includes(item.id);return <label className="service-choice-card" data-selected={selected} key={item.id}>
   <input type="checkbox" checked={selected} disabled={disabled} onChange={()=>onChange({...selection,ids:selected?selection.ids.filter(id=>id!==item.id):[...selection.ids,item.id]})}/>
   <span className="service-art"><ServiceIcon icon={item.icon}/></span><span className="service-check" aria-hidden>{selected?<Check size={15}/>:<Plus size={15}/>}</span><strong>{item.title}</strong><span className="service-card-price"><bdi>{servicePrice(item.price)}</bdi> <small>{t("EGP","ج.م")}</small></span>
  </label>})}</div>
  {!items.length&&<p>{t("The service menu is being prepared. You can still leave a note.","قائمة الخدمات لسه بتتجهّز. تقدر تسيب ملاحظة.")}</p>}
  <label className="service-guest-note">{t("Anything we should know? (optional)","حاجة تحب نراعيها؟ (اختياري)")}<textarea rows={3} maxLength={500} disabled={disabled} value={selection.note} onChange={e=>onChange({...selection,note:e.target.value})} placeholder={t("For example: please pay extra attention to the back seats.","مثلاً: ياريت نهتم بتنظيف الكنبة الخلفية.")}/></label>
  <div className="service-total" role="status" aria-live="polite"><span>{t("Selected services total","إجمالي الخدمات المختارة")}<small>{t(`${selection.ids.length} selected`,`${selection.ids.length} خدمات مختارة`)}</small></span><strong><bdi>{servicePrice(total)}</bdi> {t("EGP","ج.م")}</strong></div>
 </section>;
}
export function ServiceSummary({services,t}:{services?:ServiceSelection;t:T}){
 if(!services||(!services.items.length&&!services.note))return null;
 return <section className="service-summary" aria-label={t("Requested services","الخدمات المطلوبة")}><h3>{t("Service packages","باقات الخدمات")}</h3>{services.items.map(item=><div className="service-summary-row" key={item.id}><ServiceIcon icon={item.icon}/><span>{item.title}</span><bdi>{servicePrice(item.price)} {t("EGP","ج.م")}</bdi></div>)}{services.items.length>0&&<div className="service-summary-total"><b>{t("Total","الإجمالي")}</b><strong><bdi>{servicePrice(services.total)} {t("EGP","ج.م")}</bdi></strong></div>}{services.note&&<div className="service-summary-note"><small>{t("Guest instructions","تعليمات العميل")}</small><p>{services.note}</p></div>}</section>;
}
export function ServicePackageSettings({state,busy,run,t}:{state:Workspace;busy:boolean;run:(cmd:Command,message?:string)=>Promise<Workspace|null>;t:T}){
 const [items,setItems]=useState<ServicePackage[]>(()=>state.business.services?.items??[]);
 const [error,setError]=useState("");
 const change=(id:string,patch:Partial<ServicePackage>)=>setItems(current=>current.map(i=>i.id===id?{...i,...patch}:i));
 return <section className="panel form-panel service-settings"><header className="service-settings-heading"><div><span className="service-settings-eyebrow">{t("YOUR MENU","قائمة خدماتك")}</span><div className="settings-section-title"><h2>{t("Service packages","باقات الخدمات")}</h2><SettingsHelp title={t("Service packages","باقات الخدمات")} topic="services" t={t}/></div></div><span className="service-feature-status" data-enabled={Boolean(state.business.servicesEnabled)}>{state.business.servicesEnabled?t("Enabled","مفعّلة"):t("Disabled","متوقفة")}</span></header><p>{t("Set your service names and prices in EGP. Saved visits keep their original prices.","حدّد أسماء خدماتك وأسعارها بالجنيه المصري. الزيارات المسجلة بتحتفظ بأسعارها الأصلية.")} <a href="/?view=settings">{t("Manage availability in Business details","إدارة التشغيل من بيانات النشاط")}</a></p>
 <form onSubmit={async e=>{e.preventDefault();setError("");const data=new FormData(e.currentTarget);const next=items.map(i=>{const raw=digits(String(data.get(`price-${i.id}`)??"")).trim();return {...i,price:/^\d+(\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN};});if(next.some(i=>!Number.isSafeInteger(i.price)||i.price<0||i.price>10000000)){setError(t("Use prices from 0 to 100,000 EGP, with up to two decimals.","السعر من 0 إلى 100,000 جنيه وبحد أقصى رقمين بعد العلامة."));return;}if(await run({action:"services.configure",items:next},t("Service packages saved","اتحفظت باقات الخدمات")))setItems(next);}}>
 <div className="service-editor-list">{items.map(item=><fieldset className="service-editor" key={item.id} disabled={busy}><legend><ServiceIcon icon={item.icon}/><span>{item.title||t("New service","خدمة جديدة")}</span></legend><label>{t("Service title","اسم الخدمة")}<input required maxLength={80} value={item.title} onChange={e=>change(item.id,{title:e.target.value})}/></label><div className="form-row"><label>{t("Price (EGP)","السعر (جنيه)")}<input name={`price-${item.id}`} required inputMode="decimal" dir="ltr" defaultValue={item.price/100}/></label><label>{t("Icon","الأيقونة")}<select value={item.icon} onChange={e=>change(item.id,{icon:e.target.value as ServicePackage["icon"]})}>{serviceIcons.map(id=><option value={id} key={id}>{t(icons[id].en,icons[id].ar)}</option>)}</select></label></div><div className="service-icon-picker" role="group" aria-label={t("Choose an icon","اختار أيقونة")}>{serviceIcons.map(id=><button type="button" key={id} aria-label={t(icons[id].en,icons[id].ar)} title={t(icons[id].en,icons[id].ar)} aria-pressed={item.icon===id} onClick={()=>change(item.id,{icon:id})}><ServiceIcon icon={id}/></button>)}</div><div className="service-active"><span>{t("Available to guests","متاحة للعملاء")}</span><button type="button" role="switch" aria-checked={item.active} aria-label={`${t("Available to guests","متاحة للعملاء")}: ${item.title||t("New service","خدمة جديدة")}`} className={`toggle${item.active?" on":""}`} onClick={()=>change(item.id,{active:!item.active})}><span/></button></div><button type="button" className="text-link" onClick={()=>setItems(current=>current.filter(i=>i.id!==item.id))}><Trash2 size={14}/>{t("Remove service","احذف الخدمة")}</button></fieldset>)}</div>
 <button type="button" className="btn secondary" disabled={busy||items.length>=30} onClick={()=>setItems(current=>[...current,{id:crypto.randomUUID(),title:"",price:0,icon:"wash",active:true}])}><Plus size={17}/>{t("Add service","أضف خدمة")}</button>{error&&<p role="alert">{error}</p>}<button className="btn primary" disabled={busy}>{t("Save service packages","احفظ باقات الخدمات")}</button>
 </form></section>;
}
