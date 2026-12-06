"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, ArrowRight, CarFront, Check, Crown, Loader2, Plus, Sparkles, UserCheck, UserPlus, UserRound } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { activeGuest, joinSchema, noPhoneVisitSchema, phoneSchema } from "../../lib/vehicle";
import { savedCatalogVehicle, vehicleName } from "../../lib/vehicle-catalog";
import { publicCatalog, type ServiceRequest } from "../../lib/service-packages";
import { sectionsOf, stationsOn } from "../../lib/stations";
import { plateKey, plateSearchable, samePlate } from "../../lib/plate";
import { lastVisit } from "../../lib/quick-register";
import { GuestCarModel } from "./guest-car-model";
import { ServiceChoices } from "./service-packages";
import { PlateField } from "./plate-field";
import { PlateNumber } from "./plate-number";
import { branchFetch } from "./branch-navigation";
import { cycleDialogFocus } from "./dialog-focus";
import BrandedQR from "./branded-qr";
import "./guest-fields.css";
import "./quick-register.css";

type T = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;
type Car = { carModel: string; plate: string };
type Lookup = { state: "idle" | "loading" | "new" | "returning" | "error"; name?: string; visits?: number; cars: Car[] };
type Step = "car" | "section" | "services" | "contact";

const sameCar = (a: Car, b: Car) => samePlate(a.plate, b.plate) && a.carModel === b.carModel;

/**
 * Reception registers every car, so registration is one big question per screen:
 * car (plate and make/model, both required) → section (station mode only) → services (required) → mobile and name
 * (both optional), where the car is registered. A returning car is offered by its plate on the first screen, in a
 * dialog once the plate is finished; using it fills the car and customer, so only the services are left to choose.
 * Services always start empty and nothing from earlier visits is suggested: each visit is chosen fresh.
 * Screens move on by themselves after a fresh answer (a catalog model with its plate, a section tile);
 * arriving at a screen by going back never moves on, so editing an earlier answer stays on that screen.
 */
export type GuestLookup = (phone: string) => Promise<{ guest: null | { name: string; visits: number; cars: Car[] } } | null>;
export type KnownCar = Car & { name: string; phone?: string };
/** The car with this exact plate at this branch. Paired phones get no mobile. */
export type CarLookup = (plate: string) => Promise<KnownCar | null>;
const staffCarLookup: CarLookup = async plate => {
  const response = await branchFetch("/api/guests/lookup?plate=" + encodeURIComponent(plate), { cache: "no-store" });
  return response.ok ? (await response.json()).car ?? null : null;
};
const staffLookup: GuestLookup = async phone => {
  const response = await branchFetch("/api/guests/lookup?phone=" + encodeURIComponent(phone), { cache: "no-store" });
  return response.ok ? await response.json() : null;
};

export default function QuickRegister({ state: s, t, run, busy, link, onQueued, stationLayout = false, lookup: find = staffLookup, findCar = staffCarLookup }: {
  state: Workspace; t: T; run: Run; busy: boolean; link?: (id: string, kind?: string) => string; stationLayout?: boolean; onQueued?: (id: string) => void;
  /** Paired reception phones look guests up through their own endpoint. */
  lookup?: GuestLookup;
  findCar?: CarLookup;
}) {
  const id = useId();
  const arabic = t("en", "ar") === "ar";
  const [step, setStep] = useState<Step>("car");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [car, setCar] = useState<Car & { selected: string }>({ carModel: "", plate: "", selected: "" });
  const [otherCar, setOtherCar] = useState(false);
  const [sectionId, setSectionId] = useState<string>();
  const [selection, setSelection] = useState<ServiceRequest>();
  const [lookup, setLookup] = useState<Lookup>({ state: "idle", cars: [] });
  const [error, setError] = useState("");
  const [direct, setDirect] = useState("");
  // A car already known by the plate being typed. It is only offered; staff use it or dismiss it.
  const [knownCar, setKnownCar] = useState<KnownCar & { key: string }>();
  const dismissed = useRef("");
  // The plate is finished (left, or completed with Enter or its last digit), so a match may interrupt with a dialog.
  const [plateSettled, setPlateSettled] = useState(false);
  // The plate whose saved car and customer were used: the customer screen is skipped while the plate stays the same.
  const [usedKey, setUsedKey] = useState("");
  // The name in the field came from a mobile lookup, so it goes when the mobile changes.
  const lookupName = useRef(false);
  const edited = useRef({ name: false, car: false, section: false, services: false });
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // Set by changing the plate on the car screen; the plate's blur moves on only after a fresh change.
  const plateChanged = useRef(false);
  // When a tap inside the form (Next, Back, a dot) took focus from the plate; Safari blurs without a related target.
  const pressedAt = useRef(0);
  const root = useRef<HTMLElement>(null);

  const catalog = s.business.servicesEnabled ? s.business.services : undefined;
  const menu = publicCatalog(catalog);
  const hasServices = menu.items.length > 0;
  const hasSelection = Boolean(selection?.ids.length);
  const needsReview = Boolean(hasSelection && (!hasServices || selection?.revision !== menu.revision));
  const sections = stationsOn(s) ? sectionsOf(s) : [];
  // Contact is the last screen, even without a mobile, so every car is registered from the same place. A car whose
  // saved customer was just used already has them, so it is registered from the services screen.
  const known = Boolean(usedKey) && plateKey(car.plate) === usedKey;
  const steps: Step[] = ["car", ...(sections.length > 1 ? ["section" as const] : []), "services", ...(known ? [] : ["contact" as const])];
  const last = steps[steps.length - 1];
  const at = Math.max(0, steps.indexOf(step));
  const parsedPhone = phoneSchema.safeParse(phone);
  const fullPhone = parsedPhone.success ? parsedPhone.data : "";
  const previous = useMemo(() => fullPhone ? lastVisit(s, fullPhone) : undefined, [s, fullPhone]);
  const queued = fullPhone ? s.guests.some(g => g.phone === fullPhone && activeGuest(g.status)) : false;
  // A returning guest's name is still on its way: checking in now would save them without it.
  const naming = Boolean(fullPhone) && lookup.state === "loading" && !name.trim();
  const carLabel = (c: Car) => vehicleName(c.carModel, arabic);

  // A complete number is looked up once, on the last screen. It fills a returning guest's name
  // only when staff have not typed one, and never clears the car or services already chosen.
  useEffect(() => {
    if (lookupName.current) { lookupName.current = false; setName(""); }
    if (!fullPhone) { setLookup({ state: "idle", cars: [] }); return; }
    let cancelled = false;
    setLookup({ state: "loading", cars: [] });
    const timer = window.setTimeout(async () => {
      try {
        const data = await find(fullPhone);
        if (cancelled) return;
        if (!data) { setLookup({ state: "error", cars: [] }); return; }
        if (data.guest?.name && !edited.current.name) { lookupName.current = true; setName(data.guest.name); }
        setLookup(data.guest ? { state: "returning", name: data.guest.name, visits: data.guest.visits, cars: data.guest.cars } : { state: "new", cars: [] });
      } catch { if (!cancelled) setLookup({ state: "error", cars: [] }); }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [fullPhone]);

  const cars = useMemo(() => {
    const list = [...lookup.cars];
    if (previous && (previous.carModel || previous.plate) && !list.some(c => sameCar(c, previous))) list.push({ carModel: previous.carModel, plate: previous.plate });
    return list.filter(c => c.carModel || c.plate).slice(0, 6);
  }, [lookup.cars, previous]);
  const typing = step === "car" && (otherCar || !cars.length);
  const typedPlate = typing && plateSearchable(car.plate) ? plateKey(car.plate) : "";
  useEffect(() => {
    setKnownCar(undefined);
    if (!typedPlate || dismissed.current === typedPlate) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const found = await findCar(typedPlate);
        if (!cancelled && found) setKnownCar({ ...found, key: typedPlate });
      } catch { /* Only a shortcut: registration continues without it. */ }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- look up once per plate.
  }, [typedPlate]);
  // Nothing to offer once the form already says the same.
  const offer = knownCar && (knownCar.carModel && (savedCatalogVehicle(knownCar.carModel) || knownCar.carModel) !== car.carModel || knownCar.name && !name.trim() || knownCar.phone && !phone.trim()) ? knownCar : undefined;

  // Each new screen announces itself; the first screen keeps focus in the plate field.
  useEffect(() => {
    if (!moved.current) return;
    const field = step === "car" && (otherCar || !cars.length) ? `#${CSS.escape(id)}-plate` : step === "contact" ? `#${CSS.escape(id)}-phone` : "";
    const target = field ? document.querySelector<HTMLElement>(field) : heading.current;
    target?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on screen change only.
  }, [step]);

  function go(next: Step) {
    moved.current = true; plateChanged.current = false;
    setError(""); setStep(next);
  }
  // The car screen moves on by itself once a catalog model and a plate are both in.
  function carDone(next: Car & { selected: string }) {
    if (!stationLayout && step === "car" && next.selected && next.plate.trim()) go(steps[at + 1]);
  }
  const focusField = (field: "plate" | "model") => document.getElementById(`${id}-${field}`)?.focus();
  // A finished plate moves on to the model while it is still empty; a filled one is never taken over.
  function plateDone() {
    setPlateSettled(true);
    if (car.carModel.trim()) return false;
    focusField("model");
    return true;
  }
  function forward() {
    if (step === "car" && !car.plate.trim()) { setError(t("Enter the plate number.", "اكتب رقم اللوحة.")); focusField("plate"); return; }
    if (step === "car" && !car.carModel.trim()) { setError(t("Enter the car make and model.", "اكتب ماركة وموديل العربية.")); focusField("model"); return; }
    if (step === "services" && needsReview) return;
    if (step === "services" && hasServices && !hasSelection) { setError(t("Choose at least one service.", "اختار خدمة واحدة على الأقل.")); return; }
    go(steps[Math.min(at + 1, steps.length - 1)]);
  }
  function pickCar(next: Car, byHand = true) {
    if (byHand) { edited.current.car = true; setOtherCar(false); }
    const selected = savedCatalogVehicle(next.carModel) || "";
    setCar({ carModel: selected || next.carModel, plate: next.plate, selected });
  }
  // "Use": the car's model, plus the name and mobile only where those are still empty. With a saved mobile the
  // customer is known, so only the services are left; without one (paired phones) the customer screen stays.
  function acceptCar(found: KnownCar & { key: string }) {
    const selected = savedCatalogVehicle(found.carModel) || "";
    const next = found.carModel ? { ...car, carModel: selected || found.carModel, selected } : car;
    edited.current.car = true; dismissed.current = found.key;
    setOtherCar(true); setCar(next); setKnownCar(undefined);
    if (found.name && !name.trim()) { edited.current.name = true; setName(found.name); }
    if (found.phone && !phone.trim()) setPhone(found.phone);
    if (found.phone || phone.trim()) setUsedKey(found.key);
    if (next.plate.trim() && next.carModel.trim()) go(steps[at + 1]);
    else focusField("model");
  }
  function ignoreCar(found: KnownCar & { key: string }) {
    dismissed.current = found.key; setKnownCar(undefined);
  }
  function reviewMenu() {
    const ids = selection?.ids.filter(x => menu.items.some(item => item.id === x)) ?? [];
    setSelection({ revision: menu.revision, ids, note: "" });
    // A changed quote is reviewed on the services screen, then the flow continues to the contact screen.
    if (hasServices && (step === "services" || step === "contact")) go("services");
  }
  function reset() {
    setPhone(""); setName(""); setNote(""); lookupName.current = false; setCar({ carModel: "", plate: "", selected: "" }); setOtherCar(false); setSectionId(undefined); setSelection(undefined);
    setError(""); setKnownCar(undefined); dismissed.current = ""; setPlateSettled(false); setUsedKey(""); edited.current = { name: false, car: false, section: false, services: false }; moved.current = false; setStep("car");
  }

  async function register() {
    if (needsReview || naming) return;
    if (!car.plate.trim() || !car.carModel.trim()) { setError(t("Check the plate and the car make/model.", "راجع رقم اللوحة وماركة وموديل العربية.")); return; }
    if (hasServices && !hasSelection) { setError(t("Choose at least one service.", "اختار خدمة واحدة على الأقل.")); return; }
    const vehicle = { name, carModel: savedCatalogVehicle(car.carModel) || car.carModel, plate: car.plate };
    // The mobile and name are optional: without them the guest still gets a tracking QR, but no lookup or loyalty.
    const details = phone.trim() ? joinSchema.safeParse({ ...vehicle, phone }) : noPhoneVisitSchema.safeParse(vehicle);
    if (!details.success) { setError(t("Check the mobile number and the car.", "راجع رقم الموبايل وبيانات العربية.")); return; }
    setError("");
    const services = hasSelection ? selection : undefined;
    const before = new Set(s.guests.map(guest => guest.id));
    const next = await run({
      action: "guest.create", ...details.data, size: 1, note,
      services, ...(sections.length > 1 ? { sectionId: sectionId ?? sections[0].id } : {}),
    }, t("Guest checked in", "اتسجّل العميل"));
    if (!next) return;
    // The new visit is the one that was not there before (paired phones only see masked numbers).
    const visit = next.guests.find(guest => !before.has(guest.id) && activeGuest(guest.status))
      ?? (fullPhone ? next.guests.find(guest => guest.phone === fullPhone && activeGuest(guest.status)) : undefined);
    reset();
    if (visit) onQueued?.(visit.id);
  }
  const screen = (icon: ReactNode, title: string, body: ReactNode) => <div className="qr-screen" data-step={step}>
    {icon && <span className="qr-art" aria-hidden>{icon}</span>}
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {body}
  </div>;
  const Back = t("ltr", "rtl") === "rtl" ? ArrowRight : ArrowLeft;
  const Next = t("ltr", "rtl") === "rtl" ? ArrowLeft : ArrowRight;
  const back = steps[at - 1];
  const stepName: Record<Step, string> = { car: t("Car", "العربية"), section: t("Section", "القسم"), services: t("Services", "الخدمات"), contact: t("Customer", "العميل") };

  return <section ref={root} className="panel form-panel quick-register" data-station-vehicle={stationLayout && step === "car" || undefined} aria-labelledby={`${id}-title`} onPointerDownCapture={() => { pressedAt.current = Date.now(); }}>
    <header className="qr-head">
      {at > 0 ? <button type="button" className="icon-button qr-back" aria-label={t("Back", "رجوع")} disabled={busy} onClick={() => go(back)}><Back size={20}/></button> : !stationLayout && <span className="qr-back"/>}
      <h2 id={`${id}-title`}>{stationLayout && step === "car" ? t("Register a new car", "سجّل سيارة جديدة") : t("Register a car", "سجّل عربية")}</h2>
      <ol className="qr-dots" aria-label={t(`Step ${at + 1} of ${steps.length}`, `خطوة ${at + 1} من ${steps.length}`)}>{steps.map((x, i) => <li key={x} data-done={i < at || undefined} data-on={i === at || undefined}>
        {/* Earlier screens are one tap away; every answer is kept. */}
        {i < at ? <button type="button" className="qr-dot" disabled={busy} aria-label={t(`Step ${i + 1}: ${stepName[x]}`, `خطوة ${i + 1}: ${stepName[x]}`)} onClick={() => go(x)}><span/></button>
          : <span className="qr-dot" aria-current={i === at ? "step" : undefined}><span/></span>}
      </li>)}</ol>
    </header>

    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (step === last) void register(); else forward(); }} noValidate>
      {step === "contact" && screen(<UserRound size={36}/>, t("Customer information", "بيانات العميل"), <>
        <div className="qr-field">
          <label>{t("Mobile (optional)", "الموبايل (اختياري)")}<input id={`${id}-phone`} name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="off" autoFocus maxLength={40}
            placeholder="010 1234 5678" value={phone} disabled={busy} onChange={e => { setPhone(e.target.value); setError(""); }}/></label>
          <p className={`qr-who qr-who-${queued ? "queued" : lookup.state}`} role="status">
            {queued ? <>{t("Already in the queue", "موجود في الطابور")}</>
              : lookup.state === "loading" ? <><Loader2 size={18} className="spin" aria-hidden/>{t("Checking…", "بنشوف…")}</>
              : lookup.state === "returning" ? <><UserCheck size={18} aria-hidden/>{t(`Returning · ${lookup.visits} visits`, `عميل راجع · ${lookup.visits} زيارات`)}</>
              : lookup.state === "new" ? <><UserPlus size={18} aria-hidden/>{t("New guest", "عميل جديد")}</> : null}
          </p>
        </div>
        <label className="qr-field qr-name">{t("Name (optional)", "الاسم (اختياري)")}<input name="name" autoComplete="off" maxLength={50} value={name} disabled={busy}
          onChange={e => { edited.current.name = true; lookupName.current = false; setName(e.target.value); }}/></label>
      </>)}

      {step === "car" && screen(stationLayout ? null : <CarFront size={36}/>, stationLayout ? t("Enter the plate number", "ادخل رقم العربية") : t("Which car?", "أنهي عربية؟"), <>
        {cars.length > 0 && <div className="qr-tiles" role="group" aria-label={t("Known cars", "عربيات العميل")}>
          {cars.map(c => <button key={c.plate + c.carModel} type="button" className="qr-tile" aria-pressed={!otherCar && sameCar(c, { carModel: car.selected || car.carModel, plate: car.plate })}
            disabled={busy} onClick={() => {
              pickCar(c);
              if (c.plate.trim() && c.carModel.trim()) {
                if (!stationLayout) go(steps[at + 1]);
              } else { setOtherCar(true); setError(""); }
            }}>
            <CarFront size={28} aria-hidden/><b>{carLabel(c) || t("Car", "عربية")}</b><PlateNumber plate={c.plate}/></button>)}
          <button type="button" className="qr-tile qr-tile-add" aria-pressed={otherCar} disabled={busy}
            // Focus during the tap itself, or phones leave the keyboard closed.
            onClick={() => { edited.current.car = true; flushSync(() => { setOtherCar(true); setCar({ carModel: "", plate: "", selected: "" }); }); focusField("plate"); }}>
            <Plus size={28} aria-hidden/><b>{t("Another car", "عربية تانية")}</b></button>
        </div>}
        {(otherCar || !cars.length) && <div className="qr-car-fields">
          <div onBlur={e => {
            // Leaving the plate boxes (not moving between them) finishes the plate.
            if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setPlateSettled(true);
            // Moving to another field (model, name, Next) stays here; leaving the form (keyboard closed) moves on.
            if (!plateChanged.current || (e.relatedTarget instanceof Node && root.current?.contains(e.relatedTarget)) || Date.now() - pressedAt.current < 600) return;
            plateChanged.current = false; carDone(car);
          }}>
            <PlateField id={`${id}-plate`} t={t} value={car.plate} disabled={busy} autoFocus={!stationLayout} onComplete={plateDone}
              onChange={plate => { edited.current.car = true; plateChanged.current = true; setPlateSettled(false); setOtherCar(true); setCar({ ...car, plate }); setError(""); }}/>
          </div>
          <GuestCarModel id={`${id}-model`} helpId={`${id}-title`} t={t} stationLayout={stationLayout} value={car.carModel} selected={car.selected} error=""
            onEdit={value => { edited.current.car = true; setOtherCar(true); setCar({ ...car, carModel: value, selected: "" }); setError(""); }}
            onSelect={value => { edited.current.car = true; setOtherCar(true); const next = { ...car, carModel: value, selected: value }; setCar(next); carDone(next); }}/>
        </div>}
      </>)}

      {step === "section" && screen(<Crown size={36}/>, t("Section", "القسم"), <div className="qr-tiles qr-tiles-two" role="group" aria-label={t("Section", "القسم")}>
        {sections.map((x, i) => <button key={x.id} type="button" className="qr-tile" aria-pressed={(sectionId ?? sections[0].id) === x.id} disabled={busy}
          onClick={() => { edited.current.section = true; setSectionId(x.id); go(steps[at + 1]); }}>
          {i === 0 ? <CarFront size={32} aria-hidden/> : <Crown size={32} aria-hidden/>}<b>{t(x.en || x.ar, x.ar)}</b></button>)}
      </div>)}

      {step === "services" && screen(<Sparkles size={36}/>, t("Services", "الخدمات"), <>
        {hasServices ? <>
          <ServiceChoices catalog={catalog} receptionBranch={s.business.branch} t={t} tiles
            selection={hasSelection && selection ? selection : { revision: menu.revision, ids: [], note: "" }}
            onChange={next => { edited.current.services = true; setSelection(next); }} disabled={busy || needsReview}/>
        </> : <p className="qr-no-menu">{t("No service menu. Check the guest in without services.", "مفيش قائمة خدمات. سجّل العميل من غير خدمات.")}</p>}
        {known && <p className={`qr-who qr-who-${queued ? "queued" : "returning"}`} role="status">
          {queued ? t("Already in the queue", "موجود في الطابور")
            : <><UserCheck size={18} aria-hidden/><bdi dir="auto">{name.trim() || t("Returning customer", "عميل راجع")}</bdi><bdi dir="ltr">{phone}</bdi></>}
        </p>}
        <label className="qr-field">{t("Staff notes (optional)", "ملاحظات الفريق (اختياري)")}<textarea name="note" rows={2} maxLength={160} value={note} disabled={busy} onChange={e => setNote(e.target.value)}/></label>
      </>)}

      {needsReview && <div className="reception-quote-review">
        <p role="status">{hasServices
          ? t("Services or prices changed. Review the updated quote before saving.", "الخدمات أو الأسعار اتغيّرت. راجع السعر الجديد قبل الحفظ.")
          : t("The service menu is unavailable. You can still check in without a quote.", "قائمة الخدمات مش متاحة. تقدر تسجّل العميل من غير سعر.")}</p>
        <button type="button" className="btn secondary" disabled={busy} onClick={reviewMenu}>{hasServices ? t("Review updated quote", "راجع السعر الجديد") : t("Clear quote", "امسح السعر")}</button>
      </div>}
      {error && <p role="alert" className="qr-error">{error}</p>}
      {step === last
        ? <button key="register" className="btn primary full large qr-go" disabled={busy || needsReview || naming} aria-busy={naming || undefined}><Check size={20} aria-hidden/>{t("Check in guest", "سجّل العميل")}</button>
        : <button key="next" className="btn primary full large qr-go" disabled={busy || (step === "services" && needsReview)}>{t("Next", "التالي")}<Next size={20} aria-hidden/></button>}
    </form>

    {step === "car" && s.business.pickupEnabled !== false && link && <details className="qr-more"><summary>{t("Create a direct pickup ticket", "إنشاء تذكرة استلام مباشرة")}</summary>
      <form onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form);
        const next = await run({ action: "ticket.create", name: String(data.get("name") || ""), note: String(data.get("note") || ""), reference: String(data.get("reference") || "") });
        if (next) { setDirect(next.tickets.at(-1)!.id); form.reset(); } }}>
        <p>{t("Creates a direct ticket outside the waiting queue. The guest scans it to enter their details.", "تذكرة مباشرة خارج طابور الانتظار. العميل يمسحها علشان يدخل بياناته.")}</p>
        <label>{t("Name (optional)", "الاسم (اختياري)")}<input name="name" maxLength={50}/></label>
        <label>{t("Staff notes", "ملاحظات الفريق")}<input name="note" maxLength={160}/></label>
        <label>{t("Reference (optional)", "مرجع (اختياري)")}<input name="reference" maxLength={40}/></label>
        <button className="btn primary" disabled={busy}>{t("Create ticket", "إنشاء التذكرة")}</button>
      </form>
      {direct && <><BrandedQR value={link(direct)} caption="CHECK IN" label={t("Scan to enter vehicle details", "امسح الكود لتسجيل بيانات العربية")} loading={t("Preparing QR…", "بنجهّز الكود…")} error={t("Use the ticket link", "استخدم رابط التذكرة")}/>
        <a href={link(direct)} target="_blank" rel="noopener noreferrer">{t("Open customer ticket", "افتح تذكرة العميل")}</a></>}
    </details>}
    {offer && plateSettled && step === "car" && <KnownCarDialog key={offer.key} car={offer} t={t} busy={busy} label={carLabel(offer)}
      onUse={() => acceptCar(offer)} onIgnore={() => ignoreCar(offer)}/>}
  </section>;
}

/** Asks before a returning car's saved details replace what reception typed. Esc and the backdrop ignore it. */
function KnownCarDialog({ car, label, t, busy, onUse, onIgnore }: { car: KnownCar; label: string; t: T; busy: boolean; onUse: () => void; onIgnore: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element?.showModal();
    // The heading takes focus, not a button, so a key still being typed never answers the question.
    element?.querySelector<HTMLElement>("h2")?.focus();
    return () => { element?.close(); document.body.style.overflow = overflow; };
  }, []);
  const rows: [string, ReactNode][] = [
    [t("Plate", "اللوحة"), <PlateNumber key="plate" plate={car.plate}/>],
    ...(label ? [[t("Car", "العربية"), <bdi key="car" dir="auto">{label}</bdi>] as [string, ReactNode]] : []),
    ...(car.name ? [[t("Name", "الاسم"), <bdi key="name" dir="auto">{car.name}</bdi>] as [string, ReactNode]] : []),
    ...(car.phone ? [[t("Mobile", "الموبايل"), <bdi key="phone" dir="ltr">{car.phone}</bdi>] as [string, ReactNode]] : []),
  ];
  return <dialog ref={dialog} className="confirm-dialog qr-known-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`}
    onKeyDown={cycleDialogFocus}
    onCancel={event => { event.preventDefault(); onIgnore(); }}
    onPointerDown={event => { pressedOutside.current = event.target === event.currentTarget; }}
    onClick={event => { if (pressedOutside.current && event.target === event.currentTarget) onIgnore(); }}>
    <div className="qr-known-body">
      <span className="qr-known-icon" aria-hidden><UserCheck size={24}/></span>
      <h2 id={`${id}-title`} tabIndex={-1}>{t("This car came before", "العربية دي جت قبل كده")}</h2>
      <p id={`${id}-text`}>{car.phone
        ? t("Use the saved details? Then only today's services are left.", "نستخدم البيانات المحفوظة؟ بعدها فاضل تختار خدمات النهارده بس.")
        : t("Use the saved details for this car?", "نستخدم البيانات المحفوظة للعربية دي؟")}</p>
      <dl className="qr-known-details">{rows.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
      <div className="confirm-dialog-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={onUse}><Check size={18} aria-hidden/>{t("Use these details", "استخدم البيانات")}</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onIgnore}>{t("Enter new details", "ادخل بيانات جديدة")}</button>
      </div>
    </div>
  </dialog>;
}
