"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, CarFront, Check, Crown, Loader2, PenLine, Phone, Plus, Sparkles, UserCheck, UserPlus, Zap } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { activeGuest, joinSchema, noPhoneVisitSchema, phoneSchema } from "../../lib/vehicle";
import { savedCatalogVehicle, vehicleName } from "../../lib/vehicle-catalog";
import { publicCatalog, type ServiceRequest } from "../../lib/service-packages";
import { sectionsOf, stationsOn } from "../../lib/stations";
import { plateKey, plateSearchable, samePlate } from "../../lib/plate";
import { lastVisit, popularBundles } from "../../lib/quick-register";
import { GuestCarModel } from "./guest-car-model";
import { ServiceChoices } from "./service-packages";
import { PlateField } from "./plate-field";
import { PlateNumber } from "./plate-number";
import { ConfirmGuestDialog } from "./confirm-guest-dialog";
import { branchFetch } from "./branch-navigation";
import BrandedQR from "./branded-qr";
import "./guest-fields.css";
import "./quick-register.css";

type T = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;
type Car = { carModel: string; plate: string };
type Lookup = { state: "idle" | "loading" | "new" | "returning" | "error"; name?: string; visits?: number; cars: Car[] };
type Step = "phone" | "car" | "section" | "services";

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id));
const sameCar = (a: Car, b: Car) => samePlate(a.plate, b.plate) && a.carModel === b.carModel;

/**
 * Reception registers every car, so registration is one big question per screen:
 * mobile → car (and name) → section (station mode only) → services, where the car is registered.
 * A known number opens a confirmation first; "Yes" fills in their car and section and goes straight to services.
 * Services always start empty: each visit is chosen fresh.
 * Screens move on by themselves after a fresh answer (a looked-up number, a catalog model with its plate, a tile);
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

export default function QuickRegister({ state: s, t, run, busy, link, onQueued, lookup: find = staffLookup, findCar = staffCarLookup }: {
  state: Workspace; t: T; run: Run; busy: boolean; link?: (id: string, kind?: string) => string; onQueued?: (id: string) => void;
  /** Paired reception phones look guests up through their own endpoint. */
  lookup?: GuestLookup;
  findCar?: CarLookup;
}) {
  const id = useId();
  const arabic = t("en", "ar") === "ar";
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [car, setCar] = useState<Car & { selected: string }>({ carModel: "", plate: "", selected: "" });
  const [otherCar, setOtherCar] = useState(false);
  const [sectionId, setSectionId] = useState<string>();
  const [selection, setSelection] = useState<ServiceRequest>();
  const [lookup, setLookup] = useState<Lookup>({ state: "idle", cars: [] });
  const [error, setError] = useState("");
  const [direct, setDirect] = useState("");
  const [confirming, setConfirming] = useState(false);
  // A car already known by the plate being typed. It is only offered; staff use it or dismiss it.
  const [knownCar, setKnownCar] = useState<KnownCar & { key: string }>();
  const dismissed = useRef("");
  const edited = useRef({ name: false, car: false, section: false, services: false });
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // Set by typing the number, so only a fresh number (never a return to this screen) moves on by itself.
  const armed = useRef(false);
  // Set by changing the plate on the car screen; the plate's blur moves on only after a fresh change.
  const plateChanged = useRef(false);
  // "Yes" skips the car (and section) screens, so Back from services returns to the car.
  const jumped = useRef(false);
  // When a tap inside the form (Next, Back, a dot) took focus from the plate; Safari blurs without a related target.
  const pressedAt = useRef(0);
  const nextButton = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const root = useRef<HTMLElement>(null);

  const catalog = s.business.servicesEnabled ? s.business.services : undefined;
  const menu = publicCatalog(catalog);
  const menuIds = useMemo(() => menu.items.map(item => item.id), [menu]);
  const hasServices = menu.items.length > 0;
  const hasSelection = Boolean(selection?.ids.length);
  const needsReview = Boolean(hasSelection && (!hasServices || selection?.revision !== menu.revision));
  const sections = stationsOn(s) ? sectionsOf(s) : [];
  // Services is always the last screen, even without a menu, so every car is registered from the same place.
  const steps: Step[] = ["phone", "car", ...(sections.length > 1 ? ["section" as const] : []), "services"];
  const at = Math.max(0, steps.indexOf(step));
  const parsedPhone = phoneSchema.safeParse(phone);
  const fullPhone = parsedPhone.success ? parsedPhone.data : "";
  const previous = useMemo(() => fullPhone ? lastVisit(s, fullPhone) : undefined, [s, fullPhone]);
  const queued = fullPhone ? s.guests.some(g => g.phone === fullPhone && activeGuest(g.status)) : false;
  const bundles = useMemo(() => popularBundles(s, menuIds), [s, menuIds]);
  const sectionOf = (x?: string) => sections.find(v => v.id === (x ?? sections[0]?.id));
  const carLabel = (c: Car) => vehicleName(c.carModel, arabic);
  const serviceTitles = (ids: string[]) => ids.map(x => menu.items.find(item => item.id === x)?.title).filter(Boolean).join(" + ");
  const sectionName = (x?: string) => { const v = sectionOf(x); return v ? t(v.en || v.ar, v.ar) : ""; };

  // A complete number is looked up once; a new number drops only what the last lookup filled in.
  useEffect(() => {
    if (!edited.current.name) setName("");
    if (!edited.current.car) setCar({ carModel: "", plate: "", selected: "" });
    if (!edited.current.section) setSectionId(undefined);
    if (!edited.current.services) setSelection(undefined);
    if (!fullPhone) { setLookup({ state: "idle", cars: [] }); return; }
    let cancelled = false;
    setLookup({ state: "loading", cars: [] });
    const timer = window.setTimeout(async () => {
      try {
        const data = await find(fullPhone);
        if (cancelled) return;
        if (!data) { setLookup({ state: "error", cars: [] }); return; }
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
  const knownName = lookup.name || previous?.name || "";
  const returning = lookup.state === "returning" || Boolean(previous);
  const lastSection = previous?.sectionId && sections.some(x => x.id === previous.sectionId) ? previous.sectionId : undefined;
  // A known guest with a known car, not already in the queue, is confirmed in a modal before anything is filled in.
  const known = Boolean(fullPhone && returning && cars[0] && !queued);
  const checking = step === "phone" && Boolean(fullPhone) && lookup.state === "loading";

  // A freshly typed number moves on once looked up: a known guest is confirmed in the modal,
  // anyone else goes to the car screen after a short beat so "New guest" is seen. A queued number stays.
  useEffect(() => {
    if (step !== "phone" || !armed.current || !fullPhone || queued || confirming || busy) return;
    if (lookup.state !== "new" && lookup.state !== "returning") return;
    if (known) { armed.current = false; setError(""); setConfirming(true); return; }
    const timer = window.setTimeout(() => { armed.current = false; go("car"); }, 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to the lookup result for this number only.
  }, [lookup.state, fullPhone, step, queued, known]);

  // Each new screen announces itself; the first screen keeps focus in the number field.
  useEffect(() => {
    if (!moved.current) return;
    const field = step === "car" && (otherCar || !cars.length) ? `#${CSS.escape(id)}-plate` : step === "phone" ? `#${CSS.escape(id)}-phone` : "";
    const target = field ? document.querySelector<HTMLElement>(field) : heading.current;
    target?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on screen change only.
  }, [step]);

  function go(next: Step) {
    moved.current = true; plateChanged.current = false;
    if (next !== "services") jumped.current = false;
    if (next !== "phone") armed.current = false;
    setError(""); setStep(next);
  }
  // The car screen moves on by itself once a catalog model and a plate are both in.
  function carDone(next: Car & { selected: string }) {
    if (step === "car" && next.selected && next.plate.trim()) go(steps[at + 1]);
  }
  function forward() {
    if (step === "phone" && !fullPhone) { setError(phone.trim() ? t("Enter an 11-digit mobile starting with 010, 011, 012 or 015, or + and the country code.", "اكتب موبايل 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015، أو + وكود البلد.") : t("Type the mobile, or tap Skip.", "اكتب الموبايل، أو اضغط تخطّي.")); return; }
    if (step === "phone" && checking) return;
    if (step === "phone" && known) { setError(""); setConfirming(true); return; }
    if (step === "car" && !car.plate.trim() && !car.carModel.trim()) { setError(t("Enter the plate or the car model.", "اكتب رقم اللوحة أو موديل العربية.")); return; }
    go(steps[Math.min(at + 1, steps.length - 1)]);
  }
  // "Yes": their usual details, straight on to this visit's services (never preselected).
  function confirmGuest() {
    if (!edited.current.name) setName(knownName);
    if (!edited.current.car && cars[0]) { setOtherCar(false); pickCar(cars[0], false); }
    if (!edited.current.section && lastSection) setSectionId(lastSection);
    setConfirming(false); go("services"); jumped.current = true;
  }
  // "No": collect the details as for a new guest; the name stays as a suggestion and known cars stay one tap away.
  function declineGuest() {
    if (!edited.current.name) setName(knownName);
    setConfirming(false); go("car");
  }
  function pickCar(next: Car, byHand = true) {
    if (byHand) { edited.current.car = true; setOtherCar(false); }
    const selected = savedCatalogVehicle(next.carModel) || "";
    setCar({ carModel: selected || next.carModel, plate: next.plate, selected });
  }
  // "Use": the car's model, plus the name and mobile only where those are still empty.
  function acceptCar(found: KnownCar & { key: string }) {
    const selected = savedCatalogVehicle(found.carModel) || "";
    const next = found.carModel ? { ...car, carModel: selected || found.carModel, selected } : car;
    edited.current.car = true; dismissed.current = found.key;
    setOtherCar(true); setCar(next); setKnownCar(undefined);
    if (found.name && !name.trim()) { edited.current.name = true; setName(found.name); }
    if (found.phone && !phone.trim()) setPhone(found.phone);
    carDone(next);
  }
  function chooseServices(ids: string[]) { edited.current.services = true; setSelection({ revision: menu.revision, ids, note: "" }); }
  function reviewMenu() {
    const ids = selection?.ids.filter(x => menu.items.some(item => item.id === x)) ?? [];
    setSelection({ revision: menu.revision, ids, note: "" });
  }
  function reset() {
    setPhone(""); setName(""); setCar({ carModel: "", plate: "", selected: "" }); setOtherCar(false); setSectionId(undefined); setSelection(undefined);
    setError(""); setConfirming(false); setKnownCar(undefined); dismissed.current = ""; edited.current = { name: false, car: false, section: false, services: false }; moved.current = false; armed.current = false; jumped.current = false; setStep("phone");
  }

  async function register() {
    if (needsReview) return;
    const vehicle = { name, carModel: savedCatalogVehicle(car.carModel) || car.carModel, plate: car.plate };
    // The mobile is optional: without it the guest still gets a tracking QR, but no lookup or loyalty.
    const details = phone.trim() ? joinSchema.safeParse({ ...vehicle, phone }) : noPhoneVisitSchema.safeParse(vehicle);
    if (!details.success) { setError(t("Check the mobile number and the car.", "راجع رقم الموبايل وبيانات العربية.")); return; }
    setError("");
    const services = hasSelection ? selection : undefined;
    const data = form.current ? new FormData(form.current) : undefined;
    const before = new Set(s.guests.map(guest => guest.id));
    const next = await run({
      action: "guest.create", ...details.data, size: 1, note: String(data?.get("note") || ""), reference: String(data?.get("reference") || ""),
      services, ...(sections.length > 1 ? { sectionId: sectionId ?? sections[0].id } : {}),
    }, t("Guest checked in", "اتسجّل العميل"));
    if (!next) return;
    // The new visit is the one that was not there before (paired phones only see masked numbers).
    const visit = next.guests.find(guest => !before.has(guest.id) && activeGuest(guest.status))
      ?? (fullPhone ? next.guests.find(guest => guest.phone === fullPhone && activeGuest(guest.status)) : undefined);
    reset();
    if (visit) onQueued?.(visit.id);
  }
  const screen = (icon: ReactNode, title: string, body: ReactNode, lead?: ReactNode) => <div className="qr-screen" data-step={step}>
    {lead}
    <span className="qr-art" aria-hidden>{icon}</span>
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {body}
  </div>;
  const Back = t("ltr", "rtl") === "rtl" ? ArrowRight : ArrowLeft;
  const Next = t("ltr", "rtl") === "rtl" ? ArrowLeft : ArrowRight;
  const back = step === "services" && jumped.current ? "car" : steps[at - 1];
  const stepName: Record<Step, string> = { phone: t("Mobile", "الموبايل"), car: t("Car", "العربية"), section: t("Section", "القسم"), services: t("Services", "الخدمات") };
  const who = [name.trim(), phone.trim()].filter(Boolean);

  return <section ref={root} className="panel form-panel quick-register" aria-labelledby={`${id}-title`} onPointerDownCapture={() => { pressedAt.current = Date.now(); }}>
    <header className="qr-head">
      {at > 0 ? <button type="button" className="icon-button qr-back" aria-label={t("Back", "رجوع")} disabled={busy} onClick={() => go(back)}><Back size={20}/></button> : <span className="qr-back"/>}
      <h2 id={`${id}-title`}>{t("Register a car", "سجّل عربية")}</h2>
      <ol className="qr-dots" aria-label={t(`Step ${at + 1} of ${steps.length}`, `خطوة ${at + 1} من ${steps.length}`)}>{steps.map((x, i) => <li key={x} data-done={i < at || undefined} data-on={i === at || undefined}>
        {/* Earlier screens are one tap away; every answer is kept. */}
        {i < at ? <button type="button" className="qr-dot" disabled={busy} aria-label={t(`Step ${i + 1}: ${stepName[x]}`, `خطوة ${i + 1}: ${stepName[x]}`)} onClick={() => go(x)}><span/></button>
          : <span className="qr-dot" aria-current={i === at ? "step" : undefined}><span/></span>}
      </li>)}</ol>
    </header>

    <form ref={form} onSubmit={(e: FormEvent) => { e.preventDefault(); if (step === "services") void register(); else forward(); }} noValidate>
      {step === "phone" && screen(<Phone size={36}/>, t("Guest mobile (optional)", "موبايل العميل (اختياري)"), <>
        <input id={`${id}-phone`} name="phone" className="qr-big-input" type="tel" inputMode="tel" dir="ltr" autoComplete="off" autoFocus maxLength={40}
          aria-label={t("Guest mobile", "موبايل العميل")} placeholder="010 1234 5678" value={phone} disabled={busy}
          onChange={e => { armed.current = true; setPhone(e.target.value); setError(""); }}/>
        <p className={`qr-who qr-who-${queued ? "queued" : lookup.state}`} role="status">
          {queued ? <>{t("Already in the queue", "موجود في الطابور")}</>
            : lookup.state === "loading" ? <><Loader2 size={18} className="spin" aria-hidden/>{t("Checking…", "بنشوف…")}</>
            : lookup.state === "returning" ? <><UserCheck size={18} aria-hidden/>{t(`Returning · ${lookup.visits} visits`, `عميل راجع · ${lookup.visits} زيارات`)}</>
            : lookup.state === "new" ? <><UserPlus size={18} aria-hidden/>{t("New guest", "عميل جديد")}</> : null}
        </p>
      </>)}

      {step === "car" && screen(<CarFront size={36}/>, t("Which car?", "أنهي عربية؟"), <>
        {cars.length > 0 && <div className="qr-tiles" role="group" aria-label={t("Known cars", "عربيات العميل")}>
          {cars.map(c => <button key={c.plate + c.carModel} type="button" className="qr-tile" aria-pressed={!otherCar && sameCar(c, { carModel: car.selected || car.carModel, plate: car.plate })}
            disabled={busy} onClick={() => { pickCar(c); go(steps[at + 1]); }}>
            <CarFront size={28} aria-hidden/><b>{carLabel(c) || t("Car", "عربية")}</b><PlateNumber plate={c.plate}/></button>)}
          <button type="button" className="qr-tile qr-tile-add" aria-pressed={otherCar} disabled={busy}
            onClick={() => { edited.current.car = true; setOtherCar(true); setCar({ carModel: "", plate: "", selected: "" }); window.setTimeout(() => document.getElementById(`${id}-plate`)?.focus()); }}>
            <Plus size={28} aria-hidden/><b>{t("Another car", "عربية تانية")}</b></button>
        </div>}
        {(otherCar || !cars.length) && <div className="qr-car-fields">
          <div onBlur={e => {
            // Moving to another field (model, name, Next) stays here; leaving the form (keyboard closed) moves on.
            if (!plateChanged.current || (e.relatedTarget instanceof Node && root.current?.contains(e.relatedTarget)) || Date.now() - pressedAt.current < 600) return;
            plateChanged.current = false; carDone(car);
          }}>
            <PlateField id={`${id}-plate`} t={t} value={car.plate} disabled={busy}
              onChange={plate => { edited.current.car = true; plateChanged.current = true; setCar({ ...car, plate }); setError(""); }}/>
          </div>
          <div role="status">{offer && <div className="qr-known">
            <p><UserCheck size={20} aria-hidden/><b>{t("This car came before", "العربية دي جت قبل كده")}</b></p>
            <p className="qr-known-who">{[carLabel(offer), offer.name, offer.phone].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && <i aria-hidden>· </i>}<bdi dir={x === offer.phone ? "ltr" : "auto"}>{x}</bdi></span>)}</p>
            <div>
              <button type="button" className="btn primary" disabled={busy} onClick={() => acceptCar(offer)}><Check size={18} aria-hidden/>{t("Use these details", "استخدم البيانات")}</button>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => { dismissed.current = offer.key; setKnownCar(undefined); }}>{t("Ignore", "تجاهل")}</button>
            </div>
          </div>}</div>
          <GuestCarModel id={`${id}-model`} helpId={`${id}-title`} t={t} value={car.carModel} selected={car.selected} error=""
            onEdit={value => { edited.current.car = true; setCar({ ...car, carModel: value, selected: "" }); setError(""); }}
            onSelect={value => { edited.current.car = true; const next = { ...car, carModel: value, selected: value }; setCar(next); carDone(next); }}/>
        </div>}
        <label className="qr-name">{t("Name (optional)", "الاسم (اختياري)")}<input name="name" autoComplete="off" maxLength={50} value={name} disabled={busy}
          onChange={e => { edited.current.name = true; setName(e.target.value); }}/></label>
      </>)}

      {step === "section" && screen(<Crown size={36}/>, t("Section", "القسم"), <div className="qr-tiles qr-tiles-two" role="group" aria-label={t("Section", "القسم")}>
        {sections.map((x, i) => <button key={x.id} type="button" className="qr-tile" aria-pressed={(sectionId ?? sections[0].id) === x.id} disabled={busy}
          onClick={() => { edited.current.section = true; setSectionId(x.id); go(steps[at + 1]); }}>
          {i === 0 ? <CarFront size={32} aria-hidden/> : <Crown size={32} aria-hidden/>}<b>{t(x.en || x.ar, x.ar)}</b></button>)}
      </div>)}

      {step === "services" && screen(<Sparkles size={36}/>, t("Services", "الخدمات"), <>
        {hasServices ? <>
          {bundles.length > 0 && <div className="qr-chips" role="group" aria-label={t("One tap", "بضغطة واحدة")}>
            {bundles.map(ids => <button key={ids.join()} type="button" className="qr-chip" aria-pressed={sameIds(selection?.ids ?? [], ids)} disabled={busy || needsReview}
              onClick={() => chooseServices(ids)}><Zap size={16} aria-hidden/><span>{serviceTitles(ids)}</span></button>)}
          </div>}
          <ServiceChoices catalog={catalog} receptionBranch={s.business.branch} t={t} tiles
            selection={hasSelection && selection ? selection : { revision: menu.revision, ids: [], note: "" }}
            onChange={next => { edited.current.services = true; setSelection(next); }} disabled={busy || needsReview}/>
        </> : <p className="qr-no-menu">{t("No service menu. Check the guest in without services.", "مفيش قائمة خدمات. سجّل العميل من غير خدمات.")}</p>}
        <details className="qr-more"><summary>{t("Notes and reference", "ملاحظات ومرجع")}</summary>
          <label>{t("Staff notes", "ملاحظات الفريق")}<input name="note" maxLength={160} disabled={busy}/></label>
          <label>{t("Reference (optional)", "مرجع (اختياري)")}<input name="reference" maxLength={40} disabled={busy}/></label>
        </details>
      </>,
      // One compact line for the car; tapping it goes back to the car screen to change it.
      <button type="button" className="qr-card" disabled={busy} onClick={() => go("car")}
        aria-label={t(`Change car: ${[carLabel(car), car.plate, sections.length > 1 ? sectionName(sectionId) : "", ...who].filter(Boolean).join(", ")}`,
          `غيّر العربية: ${[carLabel(car), car.plate, sections.length > 1 ? sectionName(sectionId) : "", ...who].filter(Boolean).join("، ")}`)}>
        <CarFront size={20} aria-hidden/>
        <b>{carLabel(car) || t("Car", "عربية")}</b>
        <PlateNumber plate={car.plate}/>
        {sections.length > 1 && <span className="qr-card-chip">{sectionName(sectionId)}</span>}
        <span className="qr-card-who">{who.length ? who.map((x, i) => <bdi key={i} dir={i === who.length - 1 && phone.trim() ? "ltr" : "auto"}>{x}</bdi>) : t("No mobile", "من غير موبايل")}</span>
        <PenLine size={18} aria-hidden className="qr-card-edit"/>
      </button>)}

      {needsReview && <div className="reception-quote-review">
        <p role="status">{hasServices
          ? t("Services or prices changed. Review the updated quote before saving.", "الخدمات أو الأسعار اتغيّرت. راجع السعر الجديد قبل الحفظ.")
          : t("The service menu is unavailable. You can still check in without a quote.", "قائمة الخدمات مش متاحة. تقدر تسجّل العميل من غير سعر.")}</p>
        <button type="button" className="btn secondary" disabled={busy} onClick={reviewMenu}>{hasServices ? t("Review updated quote", "راجع السعر الجديد") : t("Clear quote", "امسح السعر")}</button>
      </div>}
      {error && <p role="alert" className="qr-error">{error}</p>}
      {step === "services"
        ? <button key="register" className="btn primary full large qr-go" disabled={busy || needsReview}><Check size={20} aria-hidden/>{t("Check in guest", "سجّل العميل")}</button>
        : <button key="next" ref={nextButton} className="btn primary full large qr-go" disabled={busy || checking} aria-busy={checking || undefined}>{t("Next", "التالي")}<Next size={20} aria-hidden/></button>}
      {step === "phone" && !fullPhone && <button type="button" className="btn secondary full large qr-skip" disabled={busy} onClick={() => { setPhone(""); go("car"); }}>{t("Skip, no mobile", "تخطّي من غير موبايل")}</button>}
    </form>

    {step === "phone" && s.business.pickupEnabled !== false && link && <details className="qr-more"><summary>{t("Create a direct pickup ticket", "إنشاء تذكرة استلام مباشرة")}</summary>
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
    {/* The modal sits at the shell's level so no panel around the form can clip or cover it. */}
    {confirming && cars[0] && root.current && createPortal(<ConfirmGuestDialog t={t} name={knownName} visits={lookup.visits} car={carLabel(cars[0])} plate={cars[0].plate}
      section={sections.length > 1 && lastSection ? sectionName(lastSection) : undefined}
      onConfirm={confirmGuest} onDecline={declineGuest} returnFocus={nextButton}/>, root.current.closest(".app-shell") ?? document.body)}
  </section>;
}
