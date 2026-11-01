"use client";
import {useState,type FormEvent} from "react";
import {Wallet,ExternalLink} from "lucide-react";
import type {Command,Workspace} from "../../lib/model";
import {paymentSchema,isInstapayLink,type PaymentInstructions} from "../../lib/payment";
import {SettingsTitle} from "./settings-help";

type T=(en:string,ar:string)=>string;
export const emptyPayment:PaymentInstructions={enabled:false,instructions:"",url:""};
export function paymentError(payment:PaymentInstructions,t:T){
  const parsed=paymentSchema.safeParse(payment);
  if(parsed.success)return "";
  return payment.url.trim()&&!paymentSchema.safeParse({...payment,enabled:false}).success?t("Use a valid HTTPS link, e.g. https://ipn.eg/…","اكتب لينك HTTPS صحيح، مثلاً https://ipn.eg/…"):t("Add payment instructions or an InstaPay link, or turn them off.","اكتب تعليمات الدفع أو لينك إنستاباي، أو اقفل الإظهار.");
}

export function PaymentFields({value,onChange,t}:{value:PaymentInstructions;onChange:(v:PaymentInstructions)=>void;t:T}){
  return <div className="payment-fields">
    <label className="vehicle-checkbox"><input type="checkbox" name="paymentEnabled" checked={value.enabled} onChange={e=>onChange({...value,enabled:e.target.checked})}/>{t("Show payment instructions on finished tickets","اعرض تعليمات الدفع على التذاكر اللي خلصت")}</label>
    <label>{t("Payment instructions","تعليمات الدفع")}<span>{t("optional","اختياري")}</span><textarea name="paymentInstructions" maxLength={400} rows={4} value={value.instructions} onChange={e=>onChange({...value,instructions:e.target.value})} placeholder={t("e.g. Pay by InstaPay to shine@instapay or in cash at reception.","مثلاً: ادفع بإنستاباي على shine@instapay أو كاش في الاستقبال.")}/></label>
    <label>{t("InstaPay link","لينك إنستاباي")}<span>{t("optional","اختياري")}</span><input name="paymentUrl" type="url" dir="ltr" inputMode="url" maxLength={500} value={value.url} onChange={e=>onChange({...value,url:e.target.value})} placeholder="https://ipn.eg/S/…"/><small>{t("Guests open this link to pay from their banking app.","العميل بيفتح اللينك ده ويدفع من تطبيق البنك.")}</small></label>
  </div>;
}

export function PaymentSettings({state:s,t,run,busy}:{state:Workspace;t:T;run:(command:Command,message?:string)=>Promise<Workspace|null>;busy:boolean}){
  const [payment,setPayment]=useState<PaymentInstructions>(()=>s.business.payment??emptyPayment);
  const [error,setError]=useState("");
  async function submit(e:FormEvent){
    e.preventDefault();
    const next={...payment,instructions:payment.instructions.trim(),url:payment.url.trim()};
    const problem=paymentError(next,t);setError(problem);if(problem)return;
    await run({action:"payment.configure",payment:next},next.enabled?t("Payment instructions saved and shown on finished tickets","اتحفظت تعليمات الدفع وهتظهر على التذاكر اللي خلصت"):t("Payment instructions saved and hidden","اتحفظت تعليمات الدفع ومش هتظهر للعملاء"));
  }
  return <section className="panel form-panel"><SettingsTitle title={t("Payment instructions","تعليمات الدفع")} topic="payments" t={t}/><form onSubmit={submit} noValidate>
    <PaymentFields value={payment} onChange={v=>{setPayment(v);setError("");}} t={t}/>
    {error&&<p className="form-error" role="alert">{error}</p>}
    <p>{t("Shown only after a ticket is marked ready, and kept after handover. No amount is shown, and Ranna doesn’t take or confirm payments.","بتظهر بس بعد ما التذكرة تتعلّم جاهزة، وبتفضل بعد الاستلام. مفيش مبلغ بيظهر، ورنّة مش بتستلم ولا بتأكد الدفع.")}</p>
    <section className="vehicle-note"><b>{t("Guest preview","معاينة للعميل")}</b>{payment.instructions.trim()||payment.url.trim()?<PaymentCard payment={payment} t={t} preview/>:<p>{t("Nothing to show yet.","مفيش حاجة تظهر لسه.")}</p>}</section>
    <button className="btn primary" disabled={busy}>{t("Save payment instructions","احفظ تعليمات الدفع")}</button>
  </form></section>;
}

export function PaymentCard({payment,t,preview=false}:{payment:PaymentInstructions;t:T;preview?:boolean}){
  const url=payment.url.trim();
  const instapay=url&&isInstapayLink(url);
  return <aside className="customer-payment" aria-label={t("How to pay","طريقة الدفع")}>
    <span className="eyebrow"><Wallet size={14} aria-hidden="true"/>{t("PAYMENT","الدفع")}</span>
    <h2>{t("Ready to pay?","جاهز تدفع؟")}</h2>
    {payment.instructions.trim()&&<p className="customer-payment-text">{payment.instructions.trim()}</p>}
    {url&&(preview?<span className="btn primary full" aria-disabled="true">{instapay?t("Pay with InstaPay","ادفع بإنستاباي"):t("Open payment link","افتح لينك الدفع")}<ExternalLink size={15}/></span>:<a className="btn primary full" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{instapay?t("Pay with InstaPay","ادفع بإنستاباي"):t("Open payment link","افتح لينك الدفع")}<ExternalLink size={15}/></a>)}
    <small>{t("Confirm the amount with the team. Ranna doesn’t process payments.","أكّد المبلغ مع الفريق. رنّة مش بتتعامل مع الدفع.")}</small>
  </aside>;
}
