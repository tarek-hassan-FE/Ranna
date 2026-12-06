"use client";
import { vehicleName } from "../../lib/vehicle-catalog";
import { ServiceChoices } from "./service-packages";
import type { ServiceCatalog, ServiceRequest } from "../../lib/service-packages";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { joinSchema } from "../../lib/vehicle";
import { guestVehicleDetailsSchema } from "../../lib/guest-vehicle";
import { savedCatalogVehicle } from "../../lib/vehicle-catalog";
import { CarFront, Phone, UserRound, RectangleEllipsis } from "lucide-react";
import { recalledGuest, type GuestDetails } from "../../lib/guest-memory";
import { VehicleFields, useGuestValidation, type GuestField } from "./guest-fields";
import "./guest-intake-steps.css";

type T = (en: string, ar: string) => string;
const contact: readonly GuestField[] = ["phone", "name"];
const vehicle: readonly GuestField[] = ["carModel", "plate"];
const all: readonly GuestField[] = [...contact, ...vehicle];

/** `carFirst`: the entrance-QR check-in, in reception's order (car, services, then the guest's details). */
export function GuestStepProgress({ step, withKeys, withServices=false, carFirst=false, t }: { step: number; withKeys: boolean; withServices?:boolean; carFirst?:boolean; t: T }) {
  const services = withServices ? [t("Services", "الخدمات")] : [];
  const middle = carFirst ? [t("Your vehicle", "عربيتك"), ...services, t("Your details", "بياناتك")] : [t("Your details", "بياناتك"), t("Your vehicle", "عربيتك"), ...services];
  const labels = [...(withKeys ? [t("Keys", "المفتاح")] : []), ...middle, t("Notifications", "التنبيهات")];
  return <nav className="guest-step-progress" aria-label={t("Check-in progress", "خطوات التسجيل")}>
    <span className="guest-step-counter" aria-hidden="true">{step + 1} / {labels.length}</span>
    <ol>{labels.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
      <span className="guest-sr-only">{label}{index === labels.length - 1 ? t(" (optional)", " (اختياري)") : ""}</span>
    </li>)}</ol>
  </nav>;
}

export default function GuestIntakeSteps({ t, withKeys = false, visible = true, onBack, busy, error, submitLabel, onSubmit, servicesEnabled=false, catalog }: {
  t: T; servicesEnabled?:boolean; catalog?:ServiceCatalog; withKeys?: boolean; visible?: boolean; onBack?: () => void; busy: boolean; error?: string; submitLabel: string;
  onSubmit: (details: GuestDetails & {name: string}, services?:ServiceRequest) => Promise<void>;
}) {
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<GuestDetails>();
  const [review, setReview] = useState(false);
  useEffect(() => {
    let cancelled = false;
    function restore(details?: GuestDetails) {
      if (cancelled) return;
      const parsed = joinSchema.safeParse(details && {name:details.name || "", phone:details.phone, carModel:details.carModel, plate:details.plate});
      if (parsed.success) {
        const carModel = savedCatalogVehicle(parsed.data.carModel);
        setSaved({ ...parsed.data, carModel: carModel || parsed.data.carModel });
        setReview(true);
      }
      setLoaded(true);
    }
    const local = recalledGuest();
    if (local) restore(local);
    else fetch("/api/customer/profile", {cache:"no-store"}).then(r => r.ok ? r.json() : null).then(data => restore(data?.profile)).catch(() => restore());
    return () => { cancelled = true; };
  }, []);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState("forward");
  const form = useRef<HTMLFormElement>(null);
  const validation = useGuestValidation(step === 0 ? contact : vehicle);
  const detailsLastStep = 1;
  const lastStep=detailsLastStep+(servicesEnabled?1:0);
  const [selection,setSelection]=useState<ServiceRequest>({revision:catalog?.revision??0,ids:[],note:""});
  const titles = [t("Your mobile number.", "رقم موبايلك."), t("Your vehicle.", "عربيتك.")];

  function focusStep(next: number) {
    if(servicesEnabled && next===lastStep){const heading=form.current?.querySelector<HTMLElement>(".service-choice h1");heading?.focus({preventScroll:true});heading?.scrollIntoView({block:"center",behavior:"instant"});return;}
    const panel = form.current?.querySelector<HTMLElement>(`[data-step-panel="${next}"]`);
    const input = panel?.querySelector<HTMLInputElement>('input:checked, input:not([type="radio"])') || panel?.querySelector<HTMLInputElement>("input");
    const filled = next === 0 ? Boolean(panel?.querySelector<HTMLInputElement>('[name="phone"]')?.value) : Array.from(panel?.querySelectorAll<HTMLInputElement>("input") || []).some(field => Boolean(field.value));
    const target = filled ? form.current?.querySelector<HTMLElement>("h1") : input;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", behavior: "instant" });
  }
  // Initial navigation has no tap to preserve; focus is still useful with hardware keyboards.
  useLayoutEffect(() => {
    if (!loaded || !visible) return;
    if (review) form.current?.querySelector("h1")?.focus();
    else focusStep(step);
  }, [loaded, visible]);
  function move(next: number) {
    flushSync(() => { setDirection(next < step ? "back" : "forward"); setStep(next); });
    // Keep this synchronous with Next/Back, before any animation or async work.
    focusStep(next);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!review && step<=detailsLastStep && !validation.check(event.currentTarget)) return;
    if (!review && step < lastStep) { move(step + 1); return; }
    if (!validation.check(event.currentTarget, all, field => setStep(contact.includes(field) ? 0 : 1))) return;
    const fields = new FormData(event.currentTarget);
    const parsed = guestVehicleDetailsSchema.safeParse(Object.fromEntries(["name", "phone", "carModel", "plate"].map(key => [key, fields.get(key) || ""])));
    if (parsed.success && review && servicesEnabled) { flushSync(()=>setReview(false));move(lastStep);return; }
    if (parsed.success) await onSubmit(parsed.data, servicesEnabled ? selection : undefined);
  }
  if (!loaded) return <p role="status">{t("Loading your details…", "بنجهز بياناتك…")}</p>;
  return <form ref={form} className="join-form guest-intake-form guest-stepped-form" noValidate onPointerDownCapture={validation.onPointerDownCapture} onPointerCancel={validation.onPointerCancel} onClickCapture={validation.onClickCapture} onKeyDownCapture={validation.onKeyDownCapture} onSubmit={submit} onBlur={validation.onBlur} onChange={validation.onChange}>
    {review && saved ? <section className="guest-confirm-card" aria-labelledby="guest-confirm-title">
      <span className="guest-confirm-icon"><CarFront size={26} aria-hidden="true"/></span>
      <h1 id="guest-confirm-title" tabIndex={-1}>{t("Welcome back.", "أهلاً برجوعك.")}</h1>
      <p>{t("Same details for this visit?", "نستخدم نفس البيانات للزيارة دي؟")}</p>
      <dl>{saved.name && <div><dt><UserRound size={17}/><span className="guest-sr-only">{t("Name", "الاسم")}</span></dt><dd>{saved.name}</dd></div>}
      <div><dt><Phone size={17}/><span className="guest-sr-only">{t("Mobile number", "رقم الموبايل")}</span></dt><dd><bdi dir="ltr">{saved.phone}</bdi></dd></div>
      {saved.carModel && <div><dt><CarFront size={17}/><span className="guest-sr-only">{t("Car model", "موديل العربية")}</span></dt><dd>{vehicleName(saved.carModel, t("en", "ar") === "ar")}</dd></div>}
      {saved.plate && <div><dt><RectangleEllipsis size={17}/><span className="guest-sr-only">{t("License plate", "رقم اللوحة")}</span></dt><dd>{saved.plate}</dd></div>}</dl>
      <button type="button" className="text-link" disabled={busy} onClick={() => { flushSync(() => setReview(false)); move(0); }}>{t("Change details", "غيّر البيانات")}</button>
    </section> : <><GuestStepProgress step={step + Number(withKeys)} withKeys={withKeys} withServices={servicesEnabled} t={t}/>
    {step<=detailsLastStep&&<div className="guest-step-heading"><h1 tabIndex={-1}>{titles[step]}</h1></div>}</>}
    <div className="guest-step-fields" hidden={review || step > detailsLastStep}>
      <VehicleFields t={t} includeName errors={validation.errors} onModelSelection={validation.onModelSelection} activeGroup={step === 0 ? "contact" : "vehicle"} direction={direction} remember={false} initialDetails={saved}/>
    </div>
    {!review&&servicesEnabled&&step===lastStep&&<ServiceChoices catalog={catalog} selection={selection} onChange={setSelection} t={t} disabled={busy}/>}
    {error && <p className="join-error" role="alert">{error}</p>}
    <div className="guest-step-actions">
      {(!review && step > 0 || onBack) && <button type="button" className="btn secondary" disabled={busy} onClick={() => { if (!review && step > 0) move(step - 1); else onBack?.(); }}>{t("Back", "رجوع")}</button>}
      <button className="btn primary" disabled={busy}>{busy ? t("Saving…", "بنحفظ…") : review ? t("Confirm details", "أكّد البيانات") : step < lastStep ? t("Continue", "كمّل") : submitLabel}</button>
    </div>

  </form>;
}
