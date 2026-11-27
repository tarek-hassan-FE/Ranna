"use client";
import { currentBranch, withBranch } from "./branch-navigation";
import { Fragment, useState, type ComponentType } from "react";
import { CarFront, Droplets, Armchair, Wind, Sparkles, ShieldCheck, CircleDot, Cog, PanelsTopLeft, Waves, Check, Plus, Trash2 } from "lucide-react";
import { groupServices, publicCatalog, serviceIcons, servicePrice, type ServiceCategory, type ServiceCatalog, type ServicePackage, type ServiceRequest, type ServiceSelection } from "../../lib/service-packages";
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
export function ServiceChoices({catalog,selection,onChange,t,disabled,receptionBranch}:{catalog?:ServiceCatalog;selection:ServiceRequest;onChange:(next:ServiceRequest)=>void;t:T;disabled:boolean;receptionBranch?:string}){
 const items=publicCatalog(catalog).items;
 const groups=groupServices(catalog);
 const chosen = items.filter(item => selection.ids.includes(item.id));
 const total = chosen.reduce((sum, item) => sum + item.price, 0);
 const reception = receptionBranch !== undefined;
 const GroupHeading = reception ? "h4" : "h2";
 return <section className={reception ? "service-choice reception-service-choice" : "service-choice"} aria-label={t("Choose service packages","اختار باقات الخدمات")}>
  {reception ? <div className="service-choice-heading">
    <h3>{t("Services and quote","الخدمات والسعر")}</h3>
    <p>{receptionBranch} · {t("Choose the wash and any extras the guest agreed to.","اختار الغسلة والإضافات اللي اتفقت عليها مع العميل.")}</p>
  </div> : <div className="service-choice-heading"><span>{t("MADE FOR YOUR CAR","عناية على مزاج عربيتك")}</span><h1 tabIndex={-1}>{t("What can we do for your car?","نعمل إيه لعربيتك؟")}</h1><p>{t("Choose as many services as you like, or continue without choosing.","اختار أكتر من خدمة، أو كمّل من غير اختيار.")}</p></div>}
  {groups.map(({category,items})=><Fragment key={category?.id??"default"}>
    {catalog?.categories?.length ? <GroupHeading className="service-group-title">{category?t(category.en||category.ar,category.ar):t("Other services","خدمات أخرى")}</GroupHeading> : null}
    <div className="service-card-grid">{items.map(item=>{const selected=selection.ids.includes(item.id);return <label className="service-choice-card" data-selected={selected} key={item.id}>
   <input type="checkbox" checked={selected} disabled={disabled} onChange={()=>onChange({...selection,ids:selected?selection.ids.filter(id=>id!==item.id):[...selection.ids,item.id]})}/>
   <span className="service-art"><ServiceIcon icon={item.icon}/></span><span className="service-check" aria-hidden>{selected?<Check size={15}/>:<Plus size={15}/>}</span><strong>{item.title}</strong><span className="service-card-price"><bdi>{servicePrice(item.price)}</bdi> <small>{t("EGP","ج.م")}</small></span>
  </label>})}</div></Fragment>)}
  {!items.length&&<p>{t("The service menu is being prepared. You can still leave a note.","قائمة الخدمات لسه بتتجهّز. تقدر تسيب ملاحظة.")}</p>}
  {!reception && <label className="service-guest-note">{t("Anything we should know? (optional)","حاجة تحب نراعيها؟ (اختياري)")}<textarea rows={3} maxLength={500} disabled={disabled} value={selection.note} onChange={e=>onChange({...selection,note:e.target.value})} placeholder={t("For example: please pay extra attention to the back seats.","مثلاً: ياريت نهتم بتنظيف الكنبة الخلفية.")}/></label>}
  <div className="service-total" role="status" aria-live="polite">
    {reception && !chosen.length ? <span>{t("No service quote yet","لسه مفيش سعر متسجّل للخدمات")}</span> : <>
      <span>{reception ? t("Quoted total","السعر المتفق عليه") : t("Selected services total","إجمالي الخدمات المختارة")}
        <small>{t(`${chosen.length} selected`,`${chosen.length} خدمات مختارة`)}</small></span>
      <strong><bdi>{servicePrice(total)}</bdi> {t("EGP","ج.م")}</strong>
    </>}
  </div>
 </section>;
}
export function ServiceSummary({ services, t, coveredPrice, coveragePending = false, collect = false, showUnquoted = false }: {
  services?: ServiceSelection; t: T; coveredPrice?: number; coveragePending?: boolean; collect?: boolean; showUnquoted?: boolean;
}) {
  const quoted = Boolean(services?.items.length);
  if (!quoted && !services?.note && !coveragePending && !showUnquoted && coveredPrice === undefined) return null;
  const total = services?.total ?? 0;
  const money = (amount: number) => <bdi>{servicePrice(amount)} {t("EGP", "ج.م")}</bdi>;
  return <section className="service-summary" aria-label={t("Requested services", "الخدمات المطلوبة")}>
    <h3>{t("Service packages", "باقات الخدمات")}</h3>
    {services?.items.map(item => <div className="service-summary-row" key={item.id}>
      <ServiceIcon icon={item.icon}/><span>{item.title}</span>{money(item.price)}
    </div>)}
    {!quoted && !coveragePending && (showUnquoted || coveredPrice !== undefined) &&
      <p>{t("No service quote recorded. Confirm the price at reception.", "سعر الخدمات لسه مش متسجّل. أكّد السعر مع الاستقبال.")}</p>}
    {quoted && <div className="service-summary-total">
      <b>{coveredPrice !== undefined || coveragePending || collect ? t("Service total", "إجمالي الخدمات") : t("Total", "الإجمالي")}</b>
      <strong>{money(total)}</strong>
    </div>}
    {coveragePending ? <p role="status">{t("Pass coverage unavailable. Refresh before collecting.", "قيمة تغطية الاشتراك مش متاحة. حدّث الصفحة قبل التحصيل.")}</p>
      : quoted && (coveredPrice !== undefined || collect) && <>
        {coveredPrice !== undefined && <div className="service-summary-total">
          <span>{t("Covered by wash pass", "الاشتراك بيغطّي")}</span>{money(coveredPrice)}
        </div>}
        <div className="service-summary-total"><b>{collect ? t("Collect at handover", "المطلوب عند التسليم") : t("Payable after prepaid wash", "المطلوب بعد غسلة الاشتراك")}</b>
          <strong>{money(Math.max(0, total - (coveredPrice ?? 0)))}</strong>
        </div>
      </>}
    {services?.note && <div className="service-summary-note"><small>{t("Guest instructions", "تعليمات العميل")}</small><p>{services.note}</p></div>}
  </section>;
}
export function ServicePackageSettings({state,busy,run,t}:{state:Workspace;busy:boolean;run:(cmd:Command,message?:string)=>Promise<Workspace|null>;t:T}){
 const returnBranch = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("returnBranch");
 const [items,setItems]=useState<ServicePackage[]>(()=>state.business.services?.items??[]);
 const [categories,setCategories]=useState<ServiceCategory[]>(()=>state.business.services?.categories??[]);
 const [error,setError]=useState("");
 function moveCategory(index:number,direction:number) {
   setCategories(current=>{
     const updated=[...current];
     [updated[index],updated[index+direction]]=[updated[index+direction],updated[index]];
     return updated;
   });
 }
 function removeCategory(id:string) {
   setCategories(current=>current.filter(category=>category.id!==id));
   setItems(current=>current.map(item=>item.categoryId===id?{...item,categoryId:undefined}:item));
 }
 const change=(id:string,patch:Partial<ServicePackage>)=>setItems(current=>current.map(i=>i.id===id?{...i,...patch}:i));
 return <section className="panel form-panel service-settings"><header className="service-settings-heading"><div><span className="service-settings-eyebrow">{t("YOUR MENU","قائمة خدماتك")}</span><div className="settings-section-title"><h2>{t("Service packages","باقات الخدمات")}</h2><SettingsHelp title={t("Service packages","باقات الخدمات")} topic="services" t={t}/></div></div><span className="service-feature-status" data-enabled={Boolean(state.business.servicesEnabled)}>{state.business.servicesEnabled?t("Enabled","مفعّلة"):t("Disabled","متوقفة")}</span></header><p>{t("Set your service names and prices in EGP. Saved visits keep their original prices.","حدّد أسماء خدماتك وأسعارها بالجنيه المصري. الزيارات المسجلة بتحتفظ بأسعارها الأصلية.")}</p>
 {returnBranch&&<a className="text-link" href={withBranch("/?view=settings-services",returnBranch)}>{t("Return to branch availability","ارجع لخدمات الفرع")}</a>}
 <form onSubmit={async e=>{e.preventDefault();setError("");const data=new FormData(e.currentTarget);const next=items.map(i=>{const raw=digits(String(data.get(`price-${i.id}`)??"")).trim();return {...i,price:/^\d+(\.\d{1,2})?$/.test(raw)?Math.round(Number(raw)*100):NaN};});if(next.some(i=>!Number.isSafeInteger(i.price)||i.price<0||i.price>10000000)){setError(t("Use prices from 0 to 100,000 EGP, with up to two decimals.","السعر من 0 إلى 100,000 جنيه وبحد أقصى رقمين بعد العلامة."));return;}if(await run({action:"services.configure",items:next,categories},t("Service packages saved","اتحفظت باقات الخدمات")))setItems(next);}}>
 <div className="service-editor-list">
  {categories.map((category,index)=><fieldset className="service-editor" key={category.id} disabled={busy}>
    <legend>{category.ar||t("New category","تصنيف جديد")}</legend>
    <label>{t("Arabic category name","اسم التصنيف بالعربي")}<input required dir="rtl" maxLength={60} value={category.ar}
      onChange={event=>setCategories(current=>current.map(item=>item.id===category.id?{...item,ar:event.target.value}:item))}/></label>
    <label>{t("English category name (optional)","اسم التصنيف بالإنجليزي (اختياري)")}<input dir="ltr" maxLength={60} value={category.en}
      onChange={event=>setCategories(current=>current.map(item=>item.id===category.id?{...item,en:event.target.value}:item))}/></label>
    <div className="service-category-actions">
      <button type="button" className="btn secondary" disabled={index===0} onClick={()=>moveCategory(index,-1)}>{t("Move up","اطلع فوق")}</button>
      <button type="button" className="btn secondary" disabled={index===categories.length-1} onClick={()=>moveCategory(index,1)}>{t("Move down","انزل تحت")}</button>
      <button type="button" className="text-link" onClick={()=>removeCategory(category.id)}>{t("Remove category","احذف التصنيف")}</button>
    </div>
  </fieldset>)}
  <button type="button" className="btn secondary" disabled={busy||categories.length>=20}
    onClick={()=>setCategories(current=>[...current,{id:crypto.randomUUID(),ar:"",en:""}])}>{t("Add category","أضف تصنيف")}</button>
 </div>
 <div className="service-editor-list">{items.map(item=><fieldset className="service-editor" key={item.id} disabled={busy}><legend><ServiceIcon icon={item.icon}/><span>{item.title||t("New service","خدمة جديدة")}</span></legend><label>{t("Service title","اسم الخدمة")}<input required maxLength={80} value={item.title} onChange={e=>change(item.id,{title:e.target.value})}/></label>{categories.length>0&&<label>{t("Category","التصنيف")}<select value={item.categoryId??""}
    onChange={event=>change(item.id,{categoryId:event.target.value||undefined})}>
    <option value="">{t("Other services","خدمات أخرى")}</option>{categories.map(category=><option key={category.id} value={category.id}>{t(category.en||category.ar,category.ar)||t("New category","تصنيف جديد")}</option>)}
    </select></label>}<div className="form-row"><label>{t("Price (EGP)","السعر (جنيه)")}<input name={`price-${item.id}`} required inputMode="decimal" dir="ltr" defaultValue={item.price/100}/></label><label>{t("Icon","الأيقونة")}<select value={item.icon} onChange={e=>change(item.id,{icon:e.target.value as ServicePackage["icon"]})}>{serviceIcons.map(id=><option value={id} key={id}>{t(icons[id].en,icons[id].ar)}</option>)}</select></label></div><div className="service-icon-picker" role="group" aria-label={t("Choose an icon","اختار أيقونة")}>{serviceIcons.map(id=><button type="button" key={id} aria-label={t(icons[id].en,icons[id].ar)} title={t(icons[id].en,icons[id].ar)} aria-pressed={item.icon===id} onClick={()=>change(item.id,{icon:id})}><ServiceIcon icon={id}/></button>)}</div><div className="service-active"><span>{t("Available to guests","متاحة للعملاء")}</span><button type="button" role="switch" aria-checked={item.active} aria-label={`${t("Available to guests","متاحة للعملاء")}: ${item.title||t("New service","خدمة جديدة")}`} className={`toggle${item.active?" on":""}`} onClick={()=>change(item.id,{active:!item.active})}><span/></button></div><label className="policy-assisted">
  <input type="checkbox" checked={item.passEligible===true} onChange={e=>change(item.id,{passEligible:e.target.checked})}/>
  <span>{t("Can be sold on a wash pass","تتباع في اشتراك غسيل")}</span>
 </label><button type="button" className="text-link" onClick={()=>setItems(current=>current.filter(i=>i.id!==item.id))}><Trash2 size={14}/>{t("Remove service","احذف الخدمة")}</button></fieldset>)}</div>
 <button type="button" className="btn secondary" disabled={busy||items.length>=30} onClick={()=>setItems(current=>[...current,{id:crypto.randomUUID(),title:"",price:0,icon:"wash",active:true}])}><Plus size={17}/>{t("Add service","أضف خدمة")}</button>{error&&<p role="alert">{error}</p>}<button className="btn primary" disabled={busy}>{t("Save service packages","احفظ باقات الخدمات")}</button>
 </form></section>;
}


export function BranchServiceAvailability({ catalog, primaryBranch, t, run, busy }: {
  catalog?: ServiceCatalog; primaryBranch?: string; t:T; run:(command:Command,message?:string)=>Promise<Workspace|null>; busy:boolean;
}) {
  const [hidden,setHidden]=useState(()=>catalog?.hiddenIds??[]);
  const items=catalog?.items.filter(item=>item.active)??[];
  return <section className="panel form-panel">
    <h2>{t("Branch service menu","خدمات الفرع")}</h2>
    <p>{t("Manage categories, names and prices from the primary branch. Choose which services are available here.","عدّل التصنيفات والأسماء والأسعار من الفرع الرئيسي، واختار الخدمات المتاحة هنا.")}</p>
    {primaryBranch&&<a className="text-link" href={withBranch("/?view=settings-services&returnBranch="+encodeURIComponent(typeof location === "undefined" ? "" : currentBranch() ?? ""),primaryBranch)}>{t("Edit the shared menu","عدّل قائمة كل الفروع")}</a>}
    {items.length>0&&<form onSubmit={event=>{event.preventDefault();void run({action:"services.availability",hiddenIds:hidden},t("Branch menu saved","اتحفظت خدمات الفرع"));}}>
      {items.map(item=><label className="policy-assisted" key={item.id}>
        <input type="checkbox" checked={!hidden.includes(item.id)} disabled={busy}
          onChange={event=>setHidden(current=>event.target.checked?current.filter(id=>id!==item.id):[...current,item.id])}/>
        {item.title}
      </label>)}
      <button className="btn primary" disabled={busy}>{t("Save branch availability","احفظ الخدمات المتاحة")}</button>
    </form>}
  </section>;
}
