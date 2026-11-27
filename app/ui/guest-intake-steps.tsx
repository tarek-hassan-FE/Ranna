"use client";
import { ServiceChoices } from "./service-packages";
import type { ServiceCatalog, ServiceRequest } from "../../lib/service-packages";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { joinSchema } from "../../lib/vehicle";
import { guestVehicleDetailsSchema } from "../../lib/guest-vehicle";
import { savedCatalogVehicle } from "../../lib/vehicle-catalog";
import { CarFront, Phone, UserRound, RectangleEllipsis } from "lucide-react";
import { recalledGuest, type GuestDetails } from "../../lib/guest-memory";
import { VehicleFields, KeyChoice, useGuestValidation, type GuestField } from "./guest-fields";
import "./guest-intake-steps.css";

type T = (en: string, ar: string) => string;
const contact: readonly GuestField[] = ["phone", "name"];
const vehicle: readonly GuestField[] = ["carModel", "plate"];
const keys: readonly GuestField[] = ["keys"];
const all: readonly GuestField[] = [...contact, ...vehicle, ...keys];

export function GuestStepProgress({ step, withKeys, withServices=false, t }: { step: number; withKeys: boolean; withServices?:boolean; t: T }) {
  const labels = [t("Your details", "بياناتك"), t("Your vehicle", "عربيتك"), ...(withKeys ? [t("Keys", "المفتاح")] : []), ...(withServices ? [t("Services", "الخدمات")] : []), t("Notifications", "التنبيهات")];
  return <nav className="guest-step-progress" aria-label={t("Check-in progress", "خطوات التسجيل")}>
    <span className="guest-step-counter" aria-hidden="true">{step + 1} / {labels.length}</span>
    <ol>{labels.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
      <span className="guest-sr-only">{label}{index === labels.length - 1 ? t(" (optional)", " (اختياري)") : ""}</span>
    </li>)}</ol>
  </nav>;
}

export default function GuestIntakeSteps({ t, withKeys = false, returnEnabled = true, busy, error, submitLabel, onSubmit, servicesEnabled=false, catalog }: {
  t: T; servicesEnabled?:boolean; catalog?:ServiceCatalog; withKeys?: boolean; returnEnabled?: boolean; busy: boolean; error?: string; submitLabel: string;
  onSubmit: (details: GuestDetails & {name: string}, handedOver: boolean, services?:ServiceRequest) => Promise<void>;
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
        setReview(!parsed.data.carModel || Boolean(carModel));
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
  const [choice, setChoice] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const validation = useGuestValidation(withKeys, step === 0 ? contact : step === 1 ? vehicle : keys);
  const detailsLastStep = withKeys ? 2 : 1;
  const lastStep=detailsLastStep+(servicesEnabled?1:0);
  const [selection,setSelection]=useState<ServiceRequest>({revision:catalog?.revision??0,ids:[],note:""});
  const titles = [t("Your mobile number.", "رقم موبايلك."), t("Your vehicle.", "عربيتك."), t("Who has your keys?", "المفتاح مع مين؟")];

  function focusStep(next: number) {
    if(servicesEnabled && next===lastStep){const heading=form.current?.querySelector<HTMLElement>(".service-choice h1");heading?.focus({preventScroll:true});heading?.scrollIntoView({block:"center",behavior:"instant"});return;}
    const panel = form.current?.querySelector<HTMLElement>(`[data-step-panel="${next}"]`);
    const input = panel?.querySelector<HTMLInputElement>('input:checked, input:not([type="radio"])') || panel?.querySelector<HTMLInputElement>("input");
    const filled = next === 0 ? Boolean(panel?.querySelector<HTMLInputElement>('[name="phone"]')?.value) : next === 1 ? Array.from(panel?.querySelectorAll<HTMLInputElement>("input") || []).some(field => Boolean(field.value)) : Boolean(panel?.querySelector<HTMLInputElement>("input:checked"));
    const target = filled ? form.current?.querySelector<HTMLElement>("h1") : input;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", behavior: "instant" });
  }
  // Initial navigation has no tap to preserve; focus is still useful with hardware keyboards.
  useLayoutEffect(() => { if (loaded && !review) focusStep(0); }, [loaded, saved]);
  function move(next: number) {
    flushSync(() => { setDirection(next < step ? "back" : "forward"); setStep(next); });
    // Keep this synchronous with Next/Back, before any animation or async work.
    focusStep(next);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (review && withKeys) { flushSync(() => setReview(false)); move(2); return; }
    if (!review && step<=detailsLastStep && !validation.check(event.currentTarget)) return;
    if (!review && step < lastStep) { move(step + 1); return; }
    if (!validation.check(event.currentTarget, withKeys ? all : [...contact, ...vehicle], field => setStep(contact.includes(field) ? 0 : vehicle.includes(field) ? 1 : 2))) return;
    const fields = new FormData(event.currentTarget);
    const parsed = guestVehicleDetailsSchema.safeParse(Object.fromEntries(["name", "phone", "carModel", "plate"].map(key => [key, fields.get(key) || ""])));
    if (parsed.success && review && servicesEnabled) { flushSync(()=>setReview(false));move(lastStep);return; }
    if (parsed.success) await onSubmit(parsed.data, choice === "yes",servicesEnabled?selection:undefined);
  }
  if (!loaded) return <p role="status">{t("Loading your details…", "بنجهز بياناتك…")}</p>;
  return <form ref={form} className="join-form guest-intake-form guest-stepped-form" noValidate onPointerDownCapture={validation.onPointerDownCapture} onPointerCancel={validation.onPointerCancel} onClickCapture={validation.onClickCapture} onKeyDownCapture={validation.onKeyDownCapture} onSubmit={submit} onBlur={validation.onBlur} onChange={validation.onChange}>
    {review && saved ? <section className="guest-confirm-card" aria-labelledby="guest-confirm-title">
      <span className="guest-confirm-icon"><CarFront size={26} aria-hidden="true"/></span>
      <h1 id="guest-confirm-title">{t("Welcome back.", "أهلاً برجوعك.")}</h1>
      <p>{t("Same details for this visit?", "نستخدم نفس البيانات للزيارة دي؟")}</p>
      <dl>{saved.name && <div><dt><UserRound size={17}/><span className="guest-sr-only">{t("Name", "الاسم")}</span></dt><dd>{saved.name}</dd></div>}
      <div><dt><Phone size={17}/><span className="guest-sr-only">{t("Mobile number", "رقم الموبايل")}</span></dt><dd><bdi dir="ltr">{saved.phone}</bdi></dd></div>
      {saved.carModel && <div><dt><CarFront size={17}/><span className="guest-sr-only">{t("Car model", "موديل العربية")}</span></dt><dd>{saved.carModel}</dd></div>}
      {saved.plate && <div><dt><RectangleEllipsis size={17}/><span className="guest-sr-only">{t("License plate", "رقم اللوحة")}</span></dt><dd>{saved.plate}</dd></div>}</dl>
      <button type="button" className="text-link" disabled={busy} onClick={() => { flushSync(() => setReview(false)); move(0); }}>{t("Change details", "غيّر البيانات")}</button>
    </section> : <><GuestStepProgress step={step} withKeys={withKeys} withServices={servicesEnabled} t={t}/>
    {step<=detailsLastStep&&<div className="guest-step-heading"><h1 tabIndex={-1}>{titles[step]}</h1></div>}</>}
    <div className="guest-step-fields" hidden={review}>
      <VehicleFields t={t} includeName errors={validation.errors} onModelSelection={validation.onModelSelection} activeGroup={step>detailsLastStep?"keys":step === 0 ? "contact" : step === 1 ? "vehicle" : "keys"} direction={direction} remember={false} initialDetails={saved}/>
      {withKeys && <div className="guest-step-panel" data-step-panel="2" data-direction={direction} hidden={step !== 2}>
        <KeyChoice value={choice} onChange={setChoice} returnEnabled={returnEnabled} error={validation.errors.keys} t={t}/>
      </div>}
    </div>
    {!review&&servicesEnabled&&step===lastStep&&<ServiceChoices catalog={catalog} selection={selection} onChange={setSelection} t={t} disabled={busy}/>}
    {error && <p className="join-error" role="alert">{error}</p>}
    <div className="guest-step-actions">
      {!review && step > 0 && <button type="button" className="btn secondary" disabled={busy} onClick={() => move(step - 1)}>{t("Back", "رجوع")}</button>}
      <button className="btn primary" disabled={busy}>{busy ? t("Saving…", "بنحفظ…") : review ? t("Confirm details", "أكّد البيانات") : step < lastStep ? t("Continue", "كمّل") : submitLabel}</button>
    </div>

  </form>;
}
