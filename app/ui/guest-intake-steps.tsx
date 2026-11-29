"use client";
import { ServiceChoices } from "./service-packages";
import type { ServiceCatalog, ServiceRequest } from "../../lib/service-packages";

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { entranceVehicleDetailsSchema, guestVehicleDetailsSchema } from "../../lib/guest-vehicle";
import { CarFront, Phone, UserRound, RectangleEllipsis } from "lucide-react";
import { recalledGuest, type GuestDetails } from "../../lib/guest-memory";
import { VehicleFields, useGuestValidation, type GuestField } from "./guest-fields";
import "./guest-intake-steps.css";

type T = (en: string, ar: string) => string;
const contact: readonly GuestField[] = ["phone", "name"];
const vehicle: readonly GuestField[] = ["carModel", "plate"];
const all: readonly GuestField[] = [...contact, ...vehicle];

type IntakeStep = "vehicle" | "services" | "contact";
function intakeSteps(entrance: boolean, services: boolean): IntakeStep[] {
  const menu: IntakeStep[] = services ? ["services"] : [];
  return entrance ? ["vehicle", ...menu, "contact"] : ["contact", "vehicle", ...menu];
}

export function GuestStepProgress({ step, withKeys, withServices=false, t }: { step: number; withKeys: boolean; withServices?:boolean; t: T }) {
  const names = {
    contact: withKeys ? t("Mobile number (optional)", "رقم الموبايل (اختياري)") : t("Your details", "بياناتك"),
    vehicle: t("Your vehicle", "عربيتك"),
    services: t("Services", "الخدمات"),
  };
  const labels = [...(withKeys ? [t("Keys", "المفتاح")] : []), ...intakeSteps(withKeys, withServices).map(step => names[step]), ...(withKeys ? [] : [t("Notifications (optional)", "التنبيهات (اختياري)")])];
  return <nav className="guest-step-progress" aria-label={t("Check-in progress", "خطوات التسجيل")}>
    <span className="guest-step-counter" aria-hidden="true">{step + 1} / {labels.length}</span>
    <ol>{labels.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} data-complete={index < step}>
      <span className="guest-sr-only">{label}</span>
    </li>)}</ol>
  </nav>;
}

export default function GuestIntakeSteps({ t, withKeys = false, visible = true, onBack, busy, error, submitLabel, onSubmit, servicesEnabled=false, catalog }: {
  t: T; servicesEnabled?:boolean; catalog?:ServiceCatalog; withKeys?: boolean; visible?: boolean; onBack?: () => void; busy: boolean; error?: string; submitLabel: string;
  onSubmit: (details: GuestDetails & {name: string}, services?:ServiceRequest) => Promise<void>;
}) {
  const schema = withKeys ? entranceVehicleDetailsSchema : guestVehicleDetailsSchema;
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<GuestDetails>();
  const [review, setReview] = useState(false);
  useEffect(() => {
    let cancelled = false;
    function restore(details?: GuestDetails) {
      if (cancelled) return;
      const parsed = schema.safeParse(details && {name:details.name || "", phone:details.phone, carModel:details.carModel, plate:details.plate});
      if (parsed.success) {
        setSaved(parsed.data);
        setReview(true);
      }
      setLoaded(true);
    }
    const local = recalledGuest();
    if (local) restore(local);
    else fetch("/api/customer/profile", {cache:"no-store"}).then(r => r.ok ? r.json() : null).then(data => restore(data?.profile)).catch(() => restore());
    return () => { cancelled = true; };
  }, [schema]);
  const [requestedStep, setStep] = useState(0);
  const [direction, setDirection] = useState("forward");
  const form = useRef<HTMLFormElement>(null);
  const steps = intakeSteps(withKeys, servicesEnabled);
  const lastStep = steps.length - 1;
  const step = Math.min(requestedStep, lastStep);
  const current = steps[step];
  const validation = useGuestValidation(current === "contact" ? contact : vehicle, withKeys);
  const [selection,setSelection]=useState<ServiceRequest>({revision:catalog?.revision??0,ids:[],note:""});
  const contactTitle = withKeys ? t("Mobile number (optional)", "رقم الموبايل (اختياري)") : t("Your mobile number.", "رقم موبايلك.");

  function focusStep(next: number) {
    const group = steps[next];
    if (group === "services") {
      const heading = form.current?.querySelector<HTMLElement>(".service-choice h1");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: "center", behavior: "instant" });
      return;
    }
    const panel = form.current?.querySelector<HTMLElement>(`[data-step-panel="${group === "contact" ? 0 : 1}"]`);
    const input = panel?.querySelector<HTMLInputElement>('input:checked, input:not([type="radio"])') || panel?.querySelector<HTMLInputElement>("input");
    const filled = group === "contact" ? Boolean(panel?.querySelector<HTMLInputElement>('[name="phone"]')?.value) : Array.from(panel?.querySelectorAll<HTMLInputElement>("input") || []).some(field => Boolean(field.value));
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
    if (review && (withKeys || servicesEnabled)) {
      flushSync(() => setReview(false));
      move(servicesEnabled ? steps.indexOf("services") : steps.indexOf("contact"));
      return;
    }
    if (!review && step < lastStep) {
      if (current === "services" || validation.check(event.currentTarget)) move(step + 1);
      return;
    }
    if (!validation.check(event.currentTarget, all, field => setStep(steps.indexOf(contact.includes(field) ? "contact" : "vehicle")))) return;
    const fields = new FormData(event.currentTarget);
    const parsed = schema.safeParse(Object.fromEntries(all.map(key => [key, fields.get(key) || ""])));
    if (parsed.success) await onSubmit(parsed.data, servicesEnabled ? selection : undefined);
  }
  if (!loaded) return <p role="status">{t("Loading your details…", "بنجهز بياناتك…")}</p>;
  return <form ref={form} className="join-form guest-intake-form guest-stepped-form" noValidate onPointerDownCapture={validation.onPointerDownCapture} onPointerCancel={validation.onPointerCancel} onClickCapture={validation.onClickCapture} onKeyDownCapture={validation.onKeyDownCapture} onSubmit={submit} onBlur={validation.onBlur} onChange={validation.onChange}>
    {review && saved ? <section className="guest-confirm-card" aria-labelledby="guest-confirm-title">
      <span className="guest-confirm-icon"><CarFront size={26} aria-hidden="true"/></span>
      <h1 id="guest-confirm-title" tabIndex={-1}>{t("Welcome back.", "أهلاً برجوعك.")}</h1>
      <p>{t("Same details for this visit?", "نستخدم نفس البيانات للزيارة دي؟")}</p>
      <dl>{saved.name && <div><dt><UserRound size={17}/><span className="guest-sr-only">{t("Name", "الاسم")}</span></dt><dd>{saved.name}</dd></div>}
      {!withKeys && saved.phone && <div><dt><Phone size={17}/><span className="guest-sr-only">{t("Mobile number", "رقم الموبايل")}</span></dt><dd><bdi dir="ltr">{saved.phone}</bdi></dd></div>}
      {saved.carModel && <div><dt><CarFront size={17}/><span className="guest-sr-only">{t("Car model", "موديل العربية")}</span></dt><dd>{saved.carModel}</dd></div>}
      {saved.plate && <div><dt><RectangleEllipsis size={17}/><span className="guest-sr-only">{t("License plate", "رقم اللوحة")}</span></dt><dd>{saved.plate}</dd></div>}</dl>
      <button type="button" className="text-link" disabled={busy} onClick={() => { flushSync(() => setReview(false)); move(0); }}>{t("Change details", "غيّر البيانات")}</button>
    </section> : <><GuestStepProgress step={step + Number(withKeys)} withKeys={withKeys} withServices={servicesEnabled} t={t}/>
    {current !== "services"&&<div className="guest-step-heading"><h1 tabIndex={-1}>{current === "contact" ? contactTitle : t("Your vehicle.", "عربيتك.")}</h1></div>}</>}
    <div className="guest-step-fields" hidden={review || current === "services"}>
      <VehicleFields t={t} includeName optionalPhone={withKeys} errors={validation.errors} onModelSelection={validation.onModelSelection} activeGroup={current === "contact" ? "contact" : "vehicle"} direction={direction} remember={false} initialDetails={saved}/>
    </div>
    {!review && current === "services"&&<ServiceChoices catalog={catalog} selection={selection} onChange={setSelection} t={t} disabled={busy}/>}
    {error && <p className="join-error" role="alert">{error}</p>}
    <div className="guest-step-actions">
      {(!review && step > 0 || onBack) && <button type="button" className="btn secondary" disabled={busy} onClick={() => { if (!review && step > 0) move(step - 1); else onBack?.(); }}>{t("Back", "رجوع")}</button>}
      <button className="btn primary" disabled={busy}>{busy ? t("Saving…", "بنحفظ…") : review ? t("Confirm details", "أكّد البيانات") : step < lastStep ? t("Continue", "كمّل") : submitLabel}</button>
    </div>

  </form>;
}
