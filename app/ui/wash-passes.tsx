"use client";

import { useContext, useRef, useState, type FormEvent } from "react";
import { cairoDate } from "../../lib/cairo-time";
import { planAllows } from "../../lib/entitlements";
import { passSaleServices, servicePrice, type ServiceCatalog } from "../../lib/service-packages";
import { digits } from "../../lib/vehicle";
import type { WashPassReceipt, WashPassSummary, WashPeriod } from "../../lib/wash-passes";
import { branchFetch, withBranch } from "./branch-navigation";
import { PlateField } from "./plate-field";
import { PlateNumber } from "./plate-number";
import { PlanContext } from "./plan-access";

type Translate = (en: string, ar: string) => string;
const day = (date: string, inclusive=false) => cairoDate(Date.parse(date) - (inclusive ? 1 : 0));

function monthThrough(start: string) {
  const date = new Date(start + "T00:00:00Z");
  const year = date.getUTCFullYear(), month = date.getUTCMonth(), current = date.getUTCDate();
  const last = new Date(Date.UTC(year,month+2,0)).getUTCDate();
  return new Date(Date.UTC(year,month+1,Math.min(current,last)-1)).toISOString().slice(0,10);
}

export function WashPassChoice({ visit, selected, choose, disabled, t }: {
  visit:string; selected:string; choose:(id:string)=>void; disabled:boolean; t:Translate;
}) {
  const [passes,setPasses]=useState<WashPeriod[]>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function find() {
    choose("");
    setBusy(true);
    setError("");
    try {
      const response=await branchFetch("/api/wash-passes?visit="+encodeURIComponent(visit),{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error);
      setPasses(data.passes);
    } catch(failure) {
      setError(failure instanceof Error ? failure.message : t("Could not load passes.","تعذّر تحميل الاشتراكات."));
      setPasses(undefined);
    } finally { setBusy(false); }
  }
  return <details className="start-change">
    <summary>{selected?t("Prepaid wash selected","تم اختيار غسلة من الاشتراك"):t("Use a prepaid wash","استخدم غسلة من الاشتراك")}</summary>
    <button type="button" className="btn secondary" disabled={busy||disabled} onClick={()=>void find()}>
      {busy?t("Checking…","بنراجع…"):t("Check eligible passes","راجع الاشتراكات المتاحة")}
    </button>
    {error&&<p role="alert">{error}</p>}
    {passes && (passes.length?<label>{t("Payment for this wash","طريقة حساب الغسلة")}
      <select value={selected} disabled={disabled} onChange={event=>choose(event.target.value)}>
        <option value="">{t("Regular payment","دفع عادي")}</option>
        {passes.map(pass=><option key={pass.id} value={pass.id}>
          {t(`${pass.service_title} · ${pass.remaining} available · expires ${day(pass.expires_at,true)}`,`${pass.service_title} · المتاح ${pass.remaining} · ينتهي ${day(pass.expires_at,true)}`)}
        </option>)}
      </select>
    </label>:<p role="status">{t("No eligible pass for this phone, plate and service.","مفيش اشتراك متاح للموبايل واللوحة والخدمة دي.")}</p>)}
  </details>;
}

export function WashPassStatus({ pass, t }: { pass:WashPassSummary; t:Translate }) {
  return <section className="service-summary" aria-label={t("Prepaid wash pass","اشتراك الغسيل")}>
    <h3>{t("Prepaid wash pass","اشتراك الغسيل")}</h3>
    <p>{pass.title} · {pass.state==="reserved" ? t("Wash reserved","غسلة محجوزة") :
      pass.state==="redeemed" ? t("Wash used","اتخصمت غسلة") : t("Reservation released","اتلغى حجز الغسلة")}</p>
    <p>{t(`${pass.remaining} washes available`,`الغسلات المتاحة: ${pass.remaining}`)} · {t("Valid through","صالح لحد")} <bdi>{day(pass.endsAt,true)}</bdi></p>
  </section>;
}

export function WashPassDesk({ catalog, owner, t, startSale = false }: { startSale?:boolean; catalog?:ServiceCatalog; owner:boolean; t:Translate }) {
  const servicesIncluded=planAllows(useContext(PlanContext),"services");
  const items=passSaleServices(catalog);
  const canSell=servicesIncluded && items.length>0;
  const [phone,setPhone]=useState("");
  const [passes,setPasses]=useState<WashPeriod[]>();
  const [sale,setSale]=useState(startSale && canSell);
  const [plate,setPlate]=useState("");
  const [renew,setRenew]=useState<WashPeriod>();
  const [adjust,setAdjust]=useState<string>();
  const [start,setStart]=useState(()=>cairoDate(Date.now()));
  const [through,setThrough]=useState(()=>monthThrough(cairoDate(Date.now())));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [saved,setSaved]=useState("");
  const [receipt,setReceipt]=useState<WashPassReceipt>();
  const [lookupWarning,setLookupWarning]=useState(false);
  const pending=useRef(false), request=useRef<{ key:string; id:string }|undefined>(undefined);
  const today=cairoDate(Date.now());

  async function lookup(mobile: string) {
    const response=await branchFetch("/api/wash-passes?phone="+encodeURIComponent(mobile), {cache:"no-store"});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error);
    setPasses(data.passes);
  }
  async function work(callback:()=>Promise<void>) {
    if(pending.current)return;
    pending.current=true;
    setBusy(true);
    setError("");
    try { await callback(); }
    catch(failure){setError(failure instanceof Error?failure.message:t("Could not save.","تعذّر الحفظ."));}
    finally{pending.current=false;setBusy(false);}
  }
  async function send(input:Record<string,unknown>) {
    const key=JSON.stringify(input);
    if(request.current?.key!==key)request.current={key,id:crypto.randomUUID()};
    const response=await branchFetch("/api/wash-passes",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,id:request.current.id}),
    });
    const data=await response.json();
    if(!response.ok)throw new Error(data.error);
    request.current=undefined;
    return data as {receipt?:WashPassReceipt};
  }

  async function refreshAfterSale(mobile:string) {
    setLookupWarning(false);
    try { await lookup(mobile); } catch {
      setPasses(undefined);
      setLookupWarning(true);
    }
  }
  function newSale(pass?:WashPeriod) {
    const firstDay=pass ? [today, day(pass.expires_at)].sort()[1] : today;
    setStart(firstDay);setThrough(monthThrough(firstDay));setRenew(pass);setPlate("");setSale(true);setError("");setSaved("");setReceipt(undefined);setLookupWarning(false);
  }
  function sell(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const mobile=String(data.get("phone")??"").trim();
    const paid=digits(String(data.get("paid")??"")).trim();
    if(!/^\d+(\.\d{1,2})?$/.test(paid)||Number(paid)<=0){setError(t("Enter the amount received in EGP.","ادخل المبلغ اللي استلمته بالجنيه."));return;}
    void work(async()=>{
      const result = await send({action:"sell",phone:mobile,plate:data.get("plate"),serviceId:data.get("service"),quantity:Number(digits(String(data.get("quantity")))),paid:Math.round(Number(paid)*100),start,through,renewedFrom:renew?.id});
      if(mobile!==phone)setPasses(undefined);
      setPhone(mobile);
      setSale(false);setRenew(undefined);
      setSaved(t("Wash pass recorded.","اتسجّل اشتراك الغسيل."));
      setReceipt(result.receipt);
      await refreshAfterSale(mobile);
    });
  }
  return <section className="panel form-panel wash-pass-desk">
    <header className="panel-heading">
      <h2>{t("Wash passes","اشتراكات الغسيل")}</h2>
      {!sale&&<button type="button" className="btn primary" disabled={busy||!canSell} onClick={()=>newSale()}>
        {t("Sell a wash pass","بيع اشتراك غسيل")}
      </button>}
    </header>
    {!canSell&&<p>
      {servicesIncluded
        ? t("To sell a pass, the owner must mark a priced service as pass-eligible and make it available at this branch.","علشان تبيع اشتراك، صاحب المركز لازم يحدد خدمة بسعر للاشتراكات ويخلّيها متاحة في الفرع ده.")
        : t("Selling wash passes requires a Growth or Business plan.","بيع اشتراكات الغسيل متاح على باقة النمو أو الأعمال.")}
      {owner&&<> <a className="text-link" href={withBranch(servicesIncluded?"/?view=services":"/?view=settings-plan")}>
        {servicesIncluded?t("Open service menu","افتح قائمة الخدمات"):t("View Ranna plan","شوف باقة رنّة")}
      </a></>}
    </p>}
    {receipt && <section className="service-summary" aria-label={t("Saved wash pass","اشتراك الغسيل المحفوظ")}>
      <h3>{t("Sale receipt","إيصال البيع")}</h3>
      <p>{receipt.service_title} · <PlateNumber plate={receipt.plate}/></p>
      <p>{t(`${receipt.quantity} washes`,`${receipt.quantity} غسلات`)} · <bdi>{day(receipt.starts_at)} – {day(receipt.expires_at,true)}</bdi></p>
      <p>{t("Amount received","المبلغ المستلم")} · <bdi>{servicePrice(receipt.price_piasters)} {t("EGP","ج.م")}</bdi></p>
    </section>}
    {lookupWarning && <p role="alert">{t("The pass is saved. The balance list could not refresh.","الاشتراك اتحفظ. تعذّر تحديث قائمة الأرصدة.")}{" "}
      <button type="button" className="text-link" disabled={busy} onClick={()=>void work(()=>refreshAfterSale(phone))}>{t("Retry lookup","حاول البحث تاني")}</button>
    </p>}
    {!sale&&<form onSubmit={event=>{event.preventDefault();void work(receipt?()=>refreshAfterSale(phone):()=>lookup(phone));}}>
      <label>{t("Customer mobile","موبايل العميل")}
        <input type="tel" required dir="ltr" value={phone} maxLength={40} disabled={busy}
          onChange={event=>{setPhone(event.target.value);setPasses(undefined);setAdjust(undefined);setError("");setSaved("");setReceipt(undefined);setLookupWarning(false);}}/>
      </label>
      <button className="btn secondary" disabled={busy}>{t("Find passes","دوّر على الاشتراكات")}</button>
    </form>}
    {!sale&&passes&&<>
      {!passes.length&&<p>{t("No passes found for this number.","مفيش اشتراكات للرقم ده.")}</p>}
      {passes.map(pass=><article key={pass.id} className="service-summary">
        <h3>{pass.service_title} · <PlateNumber plate={pass.plate}/></h3>
        <p>{t(`${pass.remaining} washes available`,`الغسلات المتاحة: ${pass.remaining}`)} · <bdi>{day(pass.starts_at)} – {day(pass.expires_at,true)}</bdi></p>
        {canSell && items.some(item=>item.id===pass.service_id)
          ? <button type="button" className="btn secondary" disabled={busy} onClick={()=>newSale(pass)}>{t("Renew pass","جدّد الاشتراك")}</button>
          : <p className="workspace-scope">{t("Renewal is unavailable for this service at this branch. The recorded pass terms still apply.","التجديد للخدمة دي مش متاح في الفرع ده. شروط الاشتراك المسجّل لسه سارية.")}</p>}
        {owner&&<details><summary>{t("Usage and corrections","الاستخدام وتصحيح الرصيد")}</summary>
          {pass.uses?.map(use=><p key={use.ticket_id}>
            {use.branch||use.workspace_id} · <bdi>{use.visit_number}</bdi> · {use.state==="reserved"?t("Reserved","محجوز"):use.state==="redeemed"?t("Used","اتخصم"):t("Released","اتلغى الحجز")}
            {" · "}<bdi>{use.closed_staff||use.staff||use.staff_actor}</bdi> · <bdi>{day(use.closed_at||use.reserved_at)}</bdi>
          </p>)}
          {pass.adjustments?.map(correction=><p key={correction.id}><bdi>{correction.delta>0?"+":""}{correction.delta}</bdi> · {correction.reason} · <bdi>{correction.staff||correction.staff_actor}</bdi> · <bdi>{day(correction.created_at)}</bdi></p>)}
          {adjust===pass.id?<form onSubmit={event=>{
            event.preventDefault();const data=new FormData(event.currentTarget);
            void work(async()=>{await send({action:"adjust",period:pass.id,delta:Number(data.get("delta")),reason:data.get("reason")});
              setAdjust(undefined);setSaved(t("Balance corrected.","اتعدّل الرصيد."));await lookup(phone);});
          }}>
            <label>{t("Washes to add or subtract","عدد الغسلات للإضافة أو الخصم")}<input name="delta" type="number" min={-100} max={100} required/></label>
            <label>{t("Reason","السبب")}<input name="reason" maxLength={160} required/></label>
            <button className="btn primary" disabled={busy}>{t("Save correction","احفظ التصحيح")}</button>
          </form>:<button type="button" className="btn secondary" onClick={()=>setAdjust(pass.id)} disabled={busy}>{t("Correct balance","صحّح الرصيد")}</button>}
        </details>}
      </article>)}
    </>}
    {sale&&<form onSubmit={sell} key={renew?.id??"new"}>
      <h3>{renew?t("Record a paid renewal","سجّل التجديد المدفوع"):t("New wash pass","اشتراك غسيل جديد")}</h3>
      <label>{t("Customer mobile","موبايل العميل")}
        <input name="phone" type="tel" required dir="ltr" maxLength={40} defaultValue={renew?.phone??phone} readOnly={Boolean(renew)} autoFocus={!renew}/>
      </label>
      {renew?<label>{t("Vehicle plate","لوحة العربية")}<input name="plate" dir="auto" maxLength={24} defaultValue={renew.plate} readOnly required autoFocus/></label>
        :<div className="wash-pass-plate"><span id="wash-pass-plate-label">{t("Vehicle plate","لوحة العربية")}</span><PlateField id="wash-pass-plate" t={t} value={plate} onChange={setPlate} disabled={busy} required/></div>}
      <label>{t("Covered wash","الغسلة المشمولة")}{renew ?
        <><input type="hidden" name="service" value={renew.service_id}/><input readOnly value={items.find(item=>item.id===renew.service_id)?.title ?? renew.service_title}/></>
        : <select name="service" defaultValue="" required>
        <option value="" disabled>{t("Choose a service","اختار الخدمة")}</option>
        {items.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
      </select>}</label>
      <div className="form-row">
        <label>{t("Number of washes","عدد الغسلات")}<input name="quantity" inputMode="numeric" defaultValue={renew?.quantity} required/></label>
        <label>{t("Amount received (EGP)","المبلغ المستلم (جنيه)")}<input name="paid" inputMode="decimal" defaultValue={renew?servicePrice(renew.price_piasters).replaceAll(",",""):undefined} required/></label>
        <label>{t("Valid from","صالح من")}<input type="date" value={start} required onChange={event=>{setStart(event.target.value);if(event.target.value)setThrough(monthThrough(event.target.value));}}/></label>
        <label>{t("Valid through","صالح لحد")}<input type="date" value={through} min={start} required onChange={event=>setThrough(event.target.value)}/></label>
      </div>
      <button className="btn primary" disabled={busy||!canSell||Boolean(renew && !items.some(item=>item.id===renew.service_id))}>{t("Record paid pass","سجّل الاشتراك المدفوع")}</button>
      <button type="button" className="btn secondary" disabled={busy} onClick={()=>{setSale(false);setError("");}}>{t("Cancel","إلغاء")}</button>
    </form>}
    {error&&<p role="alert">{error}</p>}
    {saved&&<p role="status">{saved}</p>}
  </section>;
}
