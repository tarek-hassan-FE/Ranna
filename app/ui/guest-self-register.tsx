"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, ArrowRight, CarFront, Check, Plus, Sparkles, UserRound } from "lucide-react";
import { joinSchema, phoneSchema } from "../../lib/vehicle";
import { savedCatalogVehicle, vehicleName } from "../../lib/vehicle-catalog";
import { guestVehicleDetailsSchema } from "../../lib/guest-vehicle";
import { publicCatalog, type ServiceCatalog, type ServiceRequest } from "../../lib/service-packages";
import { recalledGuest, type GuestDetails } from "../../lib/guest-memory";
import { GuestCarModel } from "./guest-car-model";
import { ServiceChoices } from "./service-packages";
import { PlateField } from "./plate-field";
import { PlateNumber } from "./plate-number";
import "./guest-fields.css";
import "./quick-register.css";

type T = (en: string, ar: string) => string;
type Car = { carModel: string; plate: string };
type Step = "car" | "services" | "contact";

/**
 * The guest's own check-in from the entrance QR, in reception's order and look:
 * car (plate and make/model) → services (when the branch has a menu) → mobile and name.
 * Differences from reception: the mobile is required (the ticket and loyalty follow it), there is no
 * section, staff notes or plate lookup (a guest never sees another guest's car), and no QR at the end:
 * the guest goes straight to their own ticket.
 */
export default function GuestSelfRegister({ t, catalog, servicesEnabled, visible = true, busy, error, submitLabel, onBack, onSubmit }: {
  t: T; catalog?: ServiceCatalog; servicesEnabled: boolean; busy: boolean;
  /** False while the keys question is shown again; answers are kept and focus returns when it comes back. */
  visible?: boolean; error?: string; submitLabel: string;
  /** Back from the first screen: the keys question. */
  onBack?: () => void;
  onSubmit: (details: GuestDetails & { name: string }, services?: ServiceRequest) => Promise<void>;
}) {
  const id = useId();
  const arabic = t("en", "ar") === "ar";
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<GuestDetails>();
  const [step, setStep] = useState<Step>("car");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [car, setCar] = useState<Car & { selected: string }>({ carModel: "", plate: "", selected: "" });
  const [otherCar, setOtherCar] = useState(false);
  const [selection, setSelection] = useState<ServiceRequest>({ revision: catalog?.revision ?? 0, ids: [], note: "" });
  const [problem, setProblem] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const menu = publicCatalog(servicesEnabled ? catalog : undefined);
  const hasServices = menu.items.length > 0;
  const steps: Step[] = ["car", ...(hasServices ? ["services" as const] : []), "contact"];
  const at = Math.max(0, steps.indexOf(step));
  const savedCar = saved && (saved.carModel || saved.plate) ? { carModel: saved.carModel, plate: saved.plate } : undefined;
  const typing = otherCar || !savedCar;

  // The guest's own details from this phone (or their Ranna account) offer their car and fill the last screen.
  useEffect(() => {
    let cancelled = false;
    function restore(details?: GuestDetails) {
      if (cancelled) return;
      const parsed = joinSchema.safeParse(details && { name: details.name || "", phone: details.phone, carModel: details.carModel, plate: details.plate });
      if (parsed.success) {
        const carModel = savedCatalogVehicle(parsed.data.carModel) || parsed.data.carModel;
        setSaved({ ...parsed.data, carModel });
        setPhone(parsed.data.phone); setName(parsed.data.name);
      }
      setLoaded(true);
    }
    const local = recalledGuest();
    if (local) restore(local);
    else fetch("/api/customer/profile", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(data => restore(data?.profile)).catch(() => restore());
    return () => { cancelled = true; };
  }, []);

  // Each new screen announces itself; typing screens start in their first field.
  function focusScreen() {
    const field = step === "car" && typing ? `#${CSS.escape(id)}-plate` : step === "contact" ? `#${CSS.escape(id)}-phone` : "";
    const target = field ? document.querySelector<HTMLElement>(field) : heading.current;
    target?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run on screen change only.
  useEffect(() => { if (moved.current) focusScreen(); }, [step]);
  // Arriving from the keys question (first time or again) lands on the current screen.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run when shown.
  useEffect(() => { if (loaded && visible) focusScreen(); }, [loaded, visible]);

  function go(next: Step) { moved.current = true; setProblem(""); setStep(next); }
  const focusField = (field: "plate" | "model" | "phone") => document.getElementById(`${id}-${field}`)?.focus();
  // The car screen moves on by itself once a catalog model and a plate are both in.
  function carDone(next: Car & { selected: string }) {
    if (step === "car" && next.selected && next.plate.trim()) go(steps[at + 1]);
  }
  function pickCar(next: Car) {
    const selected = savedCatalogVehicle(next.carModel) || "";
    setOtherCar(false);
    setCar({ carModel: selected || next.carModel, plate: next.plate, selected });
  }
  function forward() {
    if (step === "car" && !car.plate.trim()) { setProblem(t("Enter the plate number.", "اكتب رقم اللوحة.")); focusField("plate"); return; }
    if (step === "car" && !car.carModel.trim()) { setProblem(t("Enter the car make and model.", "اكتب ماركة وموديل العربية.")); focusField("model"); return; }
    if (step === "services" && !selection.ids.length) { setProblem(t("Choose at least one service.", "اختار خدمة واحدة على الأقل.")); return; }
    go(steps[Math.min(at + 1, steps.length - 1)]);
  }
  async function register() {
    if (busy) return;
    if (!car.plate.trim() || !car.carModel.trim()) { setProblem(t("Check the plate and the car make/model.", "راجع رقم اللوحة وماركة وموديل العربية.")); go("car"); return; }
    if (hasServices && !selection.ids.length) { go("services"); setProblem(t("Choose at least one service.", "اختار خدمة واحدة على الأقل.")); return; }
    if (!phoneSchema.safeParse(phone).success) {
      setProblem(t("Enter an 11-digit mobile starting with 010, 011, 012 or 015. For another country, include +country code.", "اكتب موبايل من 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015. لرقم من بلد تانية، اكتب + وكود البلد."));
      focusField("phone"); return;
    }
    const details = guestVehicleDetailsSchema.safeParse({ name, phone, carModel: car.carModel, plate: car.plate });
    if (!details.success) { setProblem(t("Check your mobile number and car.", "راجع رقم الموبايل وبيانات العربية.")); return; }
    setProblem("");
    await onSubmit(details.data, hasServices ? selection : undefined);
  }

  const screen = (icon: ReactNode, title: string, body: ReactNode) => <div className="qr-screen" data-step={step}>
    <span className="qr-art" aria-hidden>{icon}</span>
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {body}
  </div>;
  const Back = arabic ? ArrowRight : ArrowLeft;
  const Next = arabic ? ArrowLeft : ArrowRight;
  const stepName: Record<Step, string> = { car: t("Your car", "عربيتك"), services: t("Services", "الخدمات"), contact: t("Your information", "بياناتك") };
  const shown = problem || error;

  if (!loaded) return <p role="status">{t("Loading your details…", "بنجهز بياناتك…")}</p>;
  return <section className="quick-register guest-self-register" aria-labelledby={`${id}-title`}>
    <header className="qr-head">
      {at > 0 || onBack
        ? <button type="button" className="icon-button qr-back" aria-label={t("Back", "رجوع")} disabled={busy} onClick={() => at > 0 ? go(steps[at - 1]) : onBack?.()}><Back size={20}/></button>
        : <span className="qr-back"/>}
      <h2 id={`${id}-title`}>{t("Check in", "سجّل وصولك")}</h2>
      <ol className="qr-dots" aria-label={t(`Step ${at + 1} of ${steps.length}`, `خطوة ${at + 1} من ${steps.length}`)}>{steps.map((x, i) => <li key={x} data-done={i < at || undefined} data-on={i === at || undefined}>
        {i < at ? <button type="button" className="qr-dot" disabled={busy} aria-label={t(`Step ${i + 1}: ${stepName[x]}`, `خطوة ${i + 1}: ${stepName[x]}`)} onClick={() => go(x)}><span/></button>
          : <span className="qr-dot" aria-current={i === at ? "step" : undefined}><span/></span>}
      </li>)}</ol>
    </header>

    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (step === "contact") void register(); else forward(); }} noValidate>
      {step === "car" && screen(<CarFront size={36}/>, t("Which car?", "أنهي عربية؟"), <>
        {savedCar && <div className="qr-tiles" role="group" aria-label={t("Your cars", "عربياتك")}>
          <button type="button" className="qr-tile" aria-pressed={!otherCar && car.plate === savedCar.plate && car.carModel === (savedCatalogVehicle(savedCar.carModel) || savedCar.carModel)} disabled={busy}
            onClick={() => {
              pickCar(savedCar);
              if (savedCar.plate.trim() && savedCar.carModel.trim()) go(steps[at + 1]);
              else { setOtherCar(true); setProblem(""); }
            }}>
            <CarFront size={28} aria-hidden/><b>{vehicleName(savedCar.carModel, arabic) || t("Car", "عربية")}</b><PlateNumber plate={savedCar.plate}/></button>
          <button type="button" className="qr-tile qr-tile-add" aria-pressed={otherCar} disabled={busy}
            // Focus during the tap itself, or phones leave the keyboard closed.
            onClick={() => { flushSync(() => { setOtherCar(true); setCar({ carModel: "", plate: "", selected: "" }); }); focusField("plate"); }}>
            <Plus size={28} aria-hidden/><b>{t("Another car", "عربية تانية")}</b></button>
        </div>}
        {typing && <div className="qr-car-fields">
          <PlateField id={`${id}-plate`} t={t} value={car.plate} disabled={busy} onComplete={() => { if (car.carModel.trim()) return false; focusField("model"); return true; }}
            onChange={plate => { setOtherCar(true); setCar({ ...car, plate }); setProblem(""); }}/>
          <GuestCarModel id={`${id}-model`} helpId={`${id}-title`} t={t} value={car.carModel} selected={car.selected} error=""
            onEdit={value => { setOtherCar(true); setCar({ ...car, carModel: value, selected: "" }); setProblem(""); }}
            onSelect={value => { setOtherCar(true); const next = { ...car, carModel: value, selected: value }; setCar(next); carDone(next); }}/>
        </div>}
      </>)}

      {step === "services" && screen(<Sparkles size={36}/>, t("Services", "الخدمات"),
        <ServiceChoices catalog={catalog} t={t} tiles selection={selection} onChange={next => { setSelection(next); setProblem(""); }} disabled={busy}/>)}

      {step === "contact" && screen(<UserRound size={36}/>, t("Your information", "بياناتك"), <>
        <label className="qr-field">{t("Mobile", "الموبايل")}<input id={`${id}-phone`} name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" required maxLength={40}
          placeholder="010 1234 5678" value={phone} disabled={busy} aria-describedby={`${id}-phone-help`} onChange={e => { setPhone(e.target.value); setProblem(""); }}/></label>
        <small className="guest-field-hint" id={`${id}-phone-help`}>{t("Your ticket and loyalty follow this number. Outside Egypt? Include +country code.", "تذكرتك ونقاطك مربوطة بالرقم ده. خارج مصر؟ اكتب + وكود البلد.")}</small>
        <label className="qr-field qr-name">{t("Name (optional)", "الاسم (اختياري)")}<input name="name" autoComplete="name" maxLength={50} value={name} disabled={busy} onChange={e => setName(e.target.value)}/></label>
      </>)}

      {shown && <p role="alert" className="qr-error join-error">{shown}</p>}
      {step === "contact"
        ? <button key="register" className="btn primary full large qr-go" disabled={busy}><Check size={20} aria-hidden/>{busy ? t("Saving…", "بنحفظ…") : submitLabel}</button>
        : <button key="next" className="btn primary full large qr-go" disabled={busy}>{t("Next", "التالي")}<Next size={20} aria-hidden/></button>}
    </form>
  </section>;
}
