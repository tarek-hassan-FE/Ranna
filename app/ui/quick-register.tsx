"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CarFront, Check, ClipboardCheck, Crown, Loader2, Phone, Plus, Repeat2, Sparkles, UserCheck, UserPlus, Zap } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { activeGuest, joinSchema, noPhoneVisitSchema, phoneSchema } from "../../lib/vehicle";
import { savedCatalogVehicle, vehicleName } from "../../lib/vehicle-catalog";
import { publicCatalog, servicePrice, type ServiceRequest } from "../../lib/service-packages";
import { stationsOn } from "../../lib/stations";
import { lastVisit, popularBundles } from "../../lib/quick-register";
import { GuestCarModel } from "./guest-car-model";
import { ServiceChoices, ServiceIcon } from "./service-packages";
import { branchFetch } from "./branch-navigation";
import BrandedQR from "./branded-qr";
import "./guest-fields.css";
import "./quick-register.css";

type T = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;
type Car = { carModel: string; plate: string };
type Lookup = { state: "idle" | "loading" | "new" | "returning" | "error"; name?: string; visits?: number; cars: Car[] };
type Step = "phone" | "car" | "section" | "services" | "confirm";

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id));
const sameCar = (a: Car, b: Car) => a.plate === b.plate && a.carModel === b.carModel;

/**
 * Reception registers every car, so registration is one big question per screen:
 * mobile → car → section (station mode only) → services (menu only) → confirm.
 * A returning guest can be checked in "like last time" straight from the first screen.
 */
export type GuestLookup = (phone: string) => Promise<{ guest: null | { name: string; visits: number; cars: Car[] } } | null>;
const staffLookup: GuestLookup = async phone => {
  const response = await branchFetch("/api/guests/lookup?phone=" + encodeURIComponent(phone), { cache: "no-store" });
  return response.ok ? await response.json() : null;
};

export default function QuickRegister({ state: s, t, run, busy, link, onQueued, lookup: find = staffLookup }: {
  state: Workspace; t: T; run: Run; busy: boolean; link?: (id: string, kind?: string) => string; onQueued?: (id: string) => void;
  /** Paired reception phones look guests up through their own endpoint. */
  lookup?: GuestLookup;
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
  const edited = useRef({ name: false, car: false, section: false, services: false });
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const catalog = s.business.servicesEnabled ? s.business.services : undefined;
  const menu = publicCatalog(catalog);
  const menuIds = useMemo(() => menu.items.map(item => item.id), [menu]);
  const hasServices = menu.items.length > 0;
  const hasSelection = Boolean(selection?.ids.length);
  const needsReview = Boolean(hasSelection && (!hasServices || selection?.revision !== menu.revision));
  const sections = stationsOn(s) ? s.business.stations?.sections ?? [] : [];
  const steps: Step[] = ["phone", "car", ...(sections.length > 1 ? ["section" as const] : []), ...(hasServices ? ["services" as const] : []), "confirm"];
  const at = Math.max(0, steps.indexOf(step));
  const parsedPhone = phoneSchema.safeParse(phone);
  const fullPhone = parsedPhone.success ? parsedPhone.data : "";
  const previous = useMemo(() => fullPhone ? lastVisit(s, fullPhone) : undefined, [s, fullPhone]);
  const queued = fullPhone ? s.guests.some(g => g.phone === fullPhone && activeGuest(g.status)) : false;
  const repeatIds = previous?.serviceIds.filter(x => menuIds.includes(x)) ?? [];
  const bundles = useMemo(() => popularBundles(s, menuIds).filter(ids => !sameIds(ids, repeatIds)), [s, menuIds, repeatIds.join(",")]);
  const chosen = menu.items.filter(item => selection?.ids.includes(item.id));
  const total = chosen.reduce((sum, item) => sum + item.price, 0);
  const sectionOf = (x?: string) => sections.find(v => v.id === (x ?? sections[0]?.id));
  const carLabel = (c: Car) => vehicleName(c.carModel, arabic);
  const serviceTitles = (ids: string[]) => ids.map(x => menu.items.find(item => item.id === x)?.title).filter(Boolean).join(" + ");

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
  const knownName = lookup.name || previous?.name || "";
  const returning = lookup.state === "returning" || Boolean(previous);

  useEffect(() => {
    if (!edited.current.name && knownName) setName(knownName);
    if (!edited.current.car && cars[0]) pickCar(cars[0], false);
    if (!edited.current.section && previous?.sectionId && sections.some(x => x.id === previous.sectionId)) setSectionId(previous.sectionId);
    // Services change every visit, so they are never prefilled: "Same as last time" stays one tap away.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prefill when the lookup result changes only.
  }, [knownName, cars, previous?.sectionId]);

  // Each new screen announces itself; the first screen keeps focus in the number field.
  useEffect(() => {
    if (!moved.current) return;
    const field = step === "car" && (otherCar || !cars.length) ? `#${CSS.escape(id)}-plate` : step === "phone" ? `#${CSS.escape(id)}-phone` : "";
    const target = field ? document.querySelector<HTMLElement>(field) : heading.current;
    target?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run on screen change only.
  }, [step]);

  function go(next: Step) { moved.current = true; setError(""); setStep(next); }
  function forward() {
    if (step === "phone" && !fullPhone) { setError(phone.trim() ? t("Enter an 11-digit mobile starting with 010, 011, 012 or 015, or + and the country code.", "اكتب موبايل 11 رقم يبدأ بـ 010 أو 011 أو 012 أو 015، أو + وكود البلد.") : t("Type the mobile, or tap Skip.", "اكتب الموبايل، أو اضغط تخطّي.")); return; }
    if (step === "car" && !car.plate.trim() && !car.carModel.trim()) { setError(t("Enter the plate or the car model.", "اكتب رقم اللوحة أو موديل العربية.")); return; }
    go(steps[Math.min(at + 1, steps.length - 1)]);
  }
  function pickCar(next: Car, byHand = true) {
    if (byHand) { edited.current.car = true; setOtherCar(false); }
    const selected = savedCatalogVehicle(next.carModel) || "";
    setCar({ carModel: selected || next.carModel, plate: next.plate, selected });
  }
  function chooseServices(ids: string[]) { edited.current.services = true; setSelection({ revision: menu.revision, ids, note: "" }); }
  function reviewMenu() {
    const ids = selection?.ids.filter(x => menu.items.some(item => item.id === x)) ?? [];
    setSelection({ revision: menu.revision, ids, note: "" });
  }
  function reset() {
    setPhone(""); setName(""); setCar({ carModel: "", plate: "", selected: "" }); setOtherCar(false); setSectionId(undefined); setSelection(undefined);
    setError(""); edited.current = { name: false, car: false, section: false, services: false }; moved.current = false; setStep("phone");
  }

  async function register(override?: { services?: ServiceRequest }) {
    if (needsReview && !override) return;
    const vehicle = { name, carModel: savedCatalogVehicle(car.carModel) || car.carModel, plate: car.plate };
    // The mobile is optional: without it the guest still gets a tracking QR, but no lookup or loyalty.
    const details = phone.trim() ? joinSchema.safeParse({ ...vehicle, phone }) : noPhoneVisitSchema.safeParse(vehicle);
    if (!details.success) { setError(t("Check the mobile number and the car.", "راجع رقم الموبايل وبيانات العربية.")); return; }
    setError("");
    const services = override?.services ?? (hasSelection ? selection : undefined);
    const form = document.getElementById(`${id}-notes`) as HTMLFormElement | null;
    const data = form ? new FormData(form) : undefined;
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
  // A returning guest with a known car and last services: one tap checks them in like last time.
  const fastLane = Boolean(returning && cars[0] && !queued && !needsReview);
  // Their car and section are already filled in, so reception goes straight on to this visit's services.
  const pickServices = fastLane && hasServices;
  function likeLastTime() {
    if (!cars[0]) return;
    void register({ services: repeatIds.length ? { revision: menu.revision, ids: repeatIds, note: "" } : undefined });
  }

  const screen = (icon: ReactNode, title: string, body: ReactNode) => <div className="qr-screen" data-step={step}>
    <span className="qr-art" aria-hidden>{icon}</span>
    <h3 ref={heading} tabIndex={-1}>{title}</h3>
    {body}
  </div>;
  const Back = t("ltr", "rtl") === "rtl" ? ArrowRight : ArrowLeft;
  const Next = t("ltr", "rtl") === "rtl" ? ArrowLeft : ArrowRight;

  return <section className="panel form-panel quick-register" aria-labelledby={`${id}-title`}>
    <header className="qr-head">
      {at > 0 ? <button type="button" className="icon-button qr-back" aria-label={t("Back", "رجوع")} disabled={busy} onClick={() => go(steps[at - 1])}><Back size={20}/></button> : <span className="qr-back"/>}
      <h2 id={`${id}-title`}>{t("Register a car", "سجّل عربية")}</h2>
      <ol className="qr-dots" aria-label={t(`Step ${at + 1} of ${steps.length}`, `خطوة ${at + 1} من ${steps.length}`)}>{steps.map((x, i) => <li key={x} data-done={i < at || undefined} data-on={i === at || undefined}/>)}</ol>
    </header>

    <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (step === "confirm") void register(); else forward(); }} noValidate>
      {step === "phone" && screen(<Phone size={36}/>, t("Guest mobile (optional)", "موبايل العميل (اختياري)"), <>
        <input id={`${id}-phone`} name="phone" className="qr-big-input" type="tel" inputMode="tel" dir="ltr" autoComplete="off" autoFocus maxLength={40}
          aria-label={t("Guest mobile", "موبايل العميل")} placeholder="010 1234 5678" value={phone} disabled={busy}
          onChange={e => { setPhone(e.target.value); setError(""); }}/>
        <p className={`qr-who qr-who-${queued ? "queued" : lookup.state}`} role="status">
          {queued ? <>{t("Already in the queue", "موجود في الطابور")}</>
            : lookup.state === "loading" ? <><Loader2 size={18} className="spin" aria-hidden/>{t("Checking…", "بنشوف…")}</>
            : lookup.state === "returning" ? <><UserCheck size={18} aria-hidden/>{t(`Returning · ${lookup.visits} visits`, `عميل راجع · ${lookup.visits} زيارات`)}</>
            : lookup.state === "new" ? <><UserPlus size={18} aria-hidden/>{t("New guest", "عميل جديد")}</> : null}
        </p>
        {fastLane && <div className="qr-fast">
          <p><b>{name || t("Returning guest", "عميل راجع")}</b><span><CarFront size={16} aria-hidden/>{carLabel(cars[0])} <bdi dir="ltr">{cars[0].plate}</bdi></span>
            {repeatIds.length > 0 && <span><Sparkles size={16} aria-hidden/>{serviceTitles(repeatIds)}</span>}
            {sectionOf(previous?.sectionId) && sections.length > 1 && <span><Crown size={16} aria-hidden/>{t(sectionOf(previous?.sectionId)!.en || sectionOf(previous?.sectionId)!.ar, sectionOf(previous?.sectionId)!.ar)}</span>}</p>
          {pickServices && <button type="button" className="btn primary full large" disabled={busy} onClick={() => go("services")}><Sparkles size={18} aria-hidden/>{t("Choose this visit's services", "اختار خدمات الزيارة دي")}</button>}
          <button type="button" className={`btn ${pickServices ? "secondary" : "primary"} full large`} disabled={busy} onClick={likeLastTime}><Repeat2 size={18} aria-hidden/>{t("Check in like last time", "سجّل زي آخر مرة")}</button>
        </div>}
      </>)}

      {step === "car" && screen(<CarFront size={36}/>, t("Which car?", "أنهي عربية؟"), <>
        {cars.length > 0 && <div className="qr-tiles" role="group" aria-label={t("Known cars", "عربيات العميل")}>
          {cars.map(c => <button key={c.plate + c.carModel} type="button" className="qr-tile" aria-pressed={!otherCar && sameCar(c, { carModel: car.selected || car.carModel, plate: car.plate })}
            disabled={busy} onClick={() => { pickCar(c); go(steps[at + 1]); }}>
            <CarFront size={28} aria-hidden/><b>{carLabel(c) || t("Car", "عربية")}</b>{c.plate && <bdi dir="ltr">{c.plate}</bdi>}</button>)}
          <button type="button" className="qr-tile qr-tile-add" aria-pressed={otherCar} disabled={busy}
            onClick={() => { edited.current.car = true; setOtherCar(true); setCar({ carModel: "", plate: "", selected: "" }); window.setTimeout(() => document.getElementById(`${id}-plate`)?.focus()); }}>
            <Plus size={28} aria-hidden/><b>{t("Another car", "عربية تانية")}</b></button>
        </div>}
        {(otherCar || !cars.length) && <div className="qr-car-fields">
          <input id={`${id}-plate`} name="plate" className="qr-big-input qr-plate" dir="ltr" autoComplete="off" autoCapitalize="characters" maxLength={24}
            aria-label={t("Plate number", "رقم اللوحة")} placeholder={t("Plate", "اللوحة")} value={car.plate} disabled={busy}
            onChange={e => { edited.current.car = true; setCar({ ...car, plate: e.target.value }); setError(""); }}/>
          <GuestCarModel id={`${id}-model`} helpId={`${id}-title`} t={t} value={car.carModel} selected={car.selected} error=""
            onEdit={value => { edited.current.car = true; setCar({ ...car, carModel: value, selected: "" }); setError(""); }}
            onSelect={value => { edited.current.car = true; setCar({ ...car, carModel: value, selected: value }); }}/>
        </div>}
      </>)}

      {step === "section" && screen(<Crown size={36}/>, t("Section", "القسم"), <div className="qr-tiles qr-tiles-two" role="group" aria-label={t("Section", "القسم")}>
        {sections.map((x, i) => <button key={x.id} type="button" className="qr-tile" aria-pressed={(sectionId ?? sections[0].id) === x.id} disabled={busy}
          onClick={() => { edited.current.section = true; setSectionId(x.id); go(steps[at + 1]); }}>
          {i === 0 ? <CarFront size={32} aria-hidden/> : <Crown size={32} aria-hidden/>}<b>{t(x.en || x.ar, x.ar)}</b></button>)}
      </div>)}

      {step === "services" && screen(<Sparkles size={36}/>, t("Services", "الخدمات"), <>
        {(repeatIds.length > 0 || bundles.length > 0) && <div className="qr-chips" role="group" aria-label={t("One tap", "بضغطة واحدة")}>
          {repeatIds.length > 0 && <button type="button" className="qr-chip" aria-pressed={sameIds(selection?.ids ?? [], repeatIds)} disabled={busy || needsReview}
            onClick={() => chooseServices(repeatIds)}><Repeat2 size={16} aria-hidden/><span>{t("Same as last time", "زي آخر مرة")}: {serviceTitles(repeatIds)}</span></button>}
          {bundles.map(ids => <button key={ids.join()} type="button" className="qr-chip" aria-pressed={sameIds(selection?.ids ?? [], ids)} disabled={busy || needsReview}
            onClick={() => chooseServices(ids)}><Zap size={16} aria-hidden/><span>{serviceTitles(ids)}</span></button>)}
        </div>}
        <ServiceChoices catalog={catalog} receptionBranch={s.business.branch} t={t}
          selection={hasSelection && selection ? selection : { revision: menu.revision, ids: [], note: "" }}
          onChange={next => { edited.current.services = true; setSelection(next); }} disabled={busy || needsReview}/>
      </>)}

      {step === "confirm" && screen(<ClipboardCheck size={36}/>, t("Check and register", "راجع وسجّل"), <>
        <ul className="qr-summary">
          <li><Phone size={18} aria-hidden/>{phone.trim() ? <bdi dir="ltr">{phone}</bdi> : t("No mobile", "من غير موبايل")}</li>
          <li><CarFront size={18} aria-hidden/><span>{carLabel(car) || "—"}</span>{car.plate && <bdi dir="ltr">{car.plate}</bdi>}</li>
          {sections.length > 1 && <li><Crown size={18} aria-hidden/><span>{t(sectionOf(sectionId)!.en || sectionOf(sectionId)!.ar, sectionOf(sectionId)!.ar)}</span></li>}
          {hasServices && <li className="qr-summary-services">{chosen.length ? chosen.map(item => <span key={item.id} className="qr-service"><ServiceIcon icon={item.icon}/>{item.title}</span>) : <span>{t("No services yet", "لسه مفيش خدمات")}</span>}</li>}
        </ul>
        {hasServices && <p className="service-total qr-total">{chosen.length ? <><span>{t("Total", "الإجمالي")}</span><strong><bdi>{servicePrice(total)}</bdi> {t("EGP", "ج.م")}</strong></> : null}</p>}
        <label className="qr-name">{t("Name (optional)", "الاسم (اختياري)")}<input name="name" autoComplete="off" maxLength={50} value={name} disabled={busy}
          onChange={e => { edited.current.name = true; setName(e.target.value); }}/></label>
      </>)}

      {needsReview && <div className="reception-quote-review">
        <p role="status">{hasServices
          ? t("Services or prices changed. Review the updated quote before saving.", "الخدمات أو الأسعار اتغيّرت. راجع السعر الجديد قبل الحفظ.")
          : t("The service menu is unavailable. You can still check in without a quote.", "قائمة الخدمات مش متاحة. تقدر تسجّل العميل من غير سعر.")}</p>
        <button type="button" className="btn secondary" disabled={busy} onClick={reviewMenu}>{hasServices ? t("Review updated quote", "راجع السعر الجديد") : t("Clear quote", "امسح السعر")}</button>
      </div>}
      {error && <p role="alert" className="qr-error">{error}</p>}
      {step === "confirm"
        ? <button className="btn primary full large qr-go" disabled={busy || needsReview}><Check size={20} aria-hidden/>{t("Check in guest", "سجّل العميل")}</button>
        : step === "phone" && pickServices ? null
        : <button className="btn primary full large qr-go" disabled={busy}>{t("Next", "التالي")}<Next size={20} aria-hidden/></button>}
      {step === "phone" && !fullPhone && <button type="button" className="btn secondary full large qr-skip" disabled={busy} onClick={() => { setPhone(""); go("car"); }}>{t("Skip, no mobile", "تخطّي من غير موبايل")}</button>}
    </form>

    {step === "confirm" && <details className="qr-more"><summary>{t("Notes and reference", "ملاحظات ومرجع")}</summary>
      <form id={`${id}-notes`} onSubmit={e => e.preventDefault()}>
        <label>{t("Staff notes", "ملاحظات الفريق")}<input name="note" maxLength={160} disabled={busy}/></label>
        <label>{t("Reference (optional)", "مرجع (اختياري)")}<input name="reference" maxLength={40} disabled={busy}/></label>
      </form>
    </details>}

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
  </section>;
}
