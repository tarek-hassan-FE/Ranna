"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { CarFront, History, Loader2, Repeat2, UserCheck, UserPlus, Zap } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { activeGuest, joinSchema, phoneSchema } from "../../lib/vehicle";
import { savedCatalogVehicle } from "../../lib/vehicle-catalog";
import { publicCatalog, type ServiceRequest } from "../../lib/service-packages";
import { stationsOn } from "../../lib/stations";
import { lastVisit, popularBundles } from "../../lib/quick-register";
import { GuestCarModel } from "./guest-car-model";
import { ServiceChoices } from "./service-packages";
import { branchFetch } from "./branch-navigation";
import BrandedQR from "./branded-qr";
import "./guest-fields.css";
import "./quick-register.css";

type T = (en: string, ar: string) => string;
type Run = (command: Command, message?: string) => Promise<Workspace | null>;
type Car = { carModel: string; plate: string };
type Lookup = { state: "idle" | "loading" | "new" | "returning" | "error"; name?: string; visits?: number; cars: Car[] };

const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id));

/**
 * Reception registers every car, so this form is built for one phone in one hand:
 * mobile number first (returning guests prefill name and car), plate and model,
 * one-tap service bundles, an optional section, then a single "Check in guest".
 */
export default function QuickRegister({ state: s, t, run, busy, link, onQueued }: {
  state: Workspace; t: T; run: Run; busy: boolean; link?: (id: string, kind?: string) => string; onQueued?: (id: string) => void;
}) {
  const id = useId();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [car, setCar] = useState<Car & { selected: string }>({ carModel: "", plate: "", selected: "" });
  const [sectionId, setSectionId] = useState<string>();
  const [selection, setSelection] = useState<ServiceRequest>();
  const [lookup, setLookup] = useState<Lookup>({ state: "idle", cars: [] });
  const [errors, setErrors] = useState<{ phone?: boolean; car?: boolean }>({});
  const [error, setError] = useState("");
  const [direct, setDirect] = useState("");
  const edited = useRef({ name: false, car: false, services: false, section: false });

  const catalog = s.business.servicesEnabled ? s.business.services : undefined;
  const menu = publicCatalog(catalog);
  const menuIds = useMemo(() => menu.items.map(item => item.id), [menu]);
  const hasServices = menu.items.length > 0;
  const hasSelection = Boolean(selection?.ids.length);
  const needsReview = Boolean(hasSelection && (!hasServices || selection?.revision !== menu.revision));
  const sections = stationsOn(s) ? s.business.stations?.sections ?? [] : [];
  const normalized = phoneSchema.safeParse(phone);
  const fullPhone = normalized.success ? normalized.data : "";
  const previous = useMemo(() => fullPhone ? lastVisit(s, fullPhone) : undefined, [s, fullPhone]);
  const active = fullPhone ? s.guests.find(g => g.phone === fullPhone && activeGuest(g.status)) : undefined;
  const repeatIds = previous?.serviceIds.filter(x => menuIds.includes(x)) ?? [];
  const bundles = useMemo(() => popularBundles(s, menuIds).filter(ids => !sameIds(ids, repeatIds)), [s, menuIds, repeatIds.join(",")]);
  const title = (ids: string[]) => ids.map(x => menu.items.find(item => item.id === x)?.title).filter(Boolean).join(" + ");

  // Look the number up once it is complete; fill only what reception hasn't typed yet.
  useEffect(() => {
    // A different number: drop what the previous lookup filled in, keep what reception typed.
    if (!edited.current.name) setName("");
    if (!edited.current.car) setCar({ carModel: "", plate: "", selected: "" });
    if (!edited.current.section) setSectionId(undefined);
    if (!fullPhone) { setLookup({ state: "idle", cars: [] }); return; }
    let cancelled = false;
    setLookup({ state: "loading", cars: [] });
    const timer = window.setTimeout(async () => {
      try {
        const response = await branchFetch("/api/guests/lookup?phone=" + encodeURIComponent(fullPhone), { cache: "no-store" });
        const data = response.ok ? await response.json() as { guest: null | { name: string; visits: number; cars: Car[] } } : null;
        if (cancelled) return;
        if (!data) { setLookup({ state: "error", cars: [] }); return; }
        setLookup(data.guest ? { state: "returning", name: data.guest.name, visits: data.guest.visits, cars: data.guest.cars } : { state: "new", cars: [] });
      } catch { if (!cancelled) setLookup({ state: "error", cars: [] }); }
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [fullPhone]);

  // Known cars: the server profile and garage first, then the last visit in this snapshot.
  const cars = useMemo(() => {
    const list = [...lookup.cars];
    if (previous && (previous.carModel || previous.plate) && !list.some(c => c.plate === previous.plate && c.carModel === previous.carModel))
      list.push({ carModel: previous.carModel, plate: previous.plate });
    return list.filter(c => c.carModel || c.plate).slice(0, 6);
  }, [lookup.cars, previous]);
  const knownName = lookup.name || previous?.name || "";

  useEffect(() => {
    if (!edited.current.name && knownName) setName(knownName);
    if (!edited.current.car && cars[0]) pickCar(cars[0], false);
    if (!edited.current.section && previous?.sectionId && sections.some(x => x.id === previous.sectionId)) setSectionId(previous.sectionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prefill when the lookup result changes only.
  }, [knownName, cars, previous?.sectionId]);

  function pickCar(next: Car, byHand = true) {
    if (byHand) edited.current.car = true;
    const selected = savedCatalogVehicle(next.carModel) || "";
    setCar({ carModel: selected || next.carModel, plate: next.plate, selected });
    setErrors(e => ({ ...e, car: false }));
  }
  function chooseServices(ids: string[]) {
    edited.current.services = true;
    setSelection({ revision: menu.revision, ids, note: "" });
  }
  function reviewMenu() {
    const ids = selection?.ids.filter(x => menu.items.some(item => item.id === x)) ?? [];
    setSelection({ revision: menu.revision, ids, note: "" });
  }
  function reset() {
    setPhone(""); setName(""); setCar({ carModel: "", plate: "", selected: "" }); setSectionId(undefined); setSelection(undefined);
    setErrors({}); setError(""); edited.current = { name: false, car: false, services: false, section: false };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (needsReview) return;
    const form = event.currentTarget;
    const details = joinSchema.safeParse({ name, phone, carModel: car.carModel, plate: car.plate });
    if (!details.success) {
      const fields = new Set(details.error.issues.map(issue => issue.path[0]));
      setErrors({ phone: fields.has("phone"), car: fields.has("carModel") || fields.has("plate") });
      setError(t("Enter a valid mobile number and the plate or car model.", "اكتب رقم موبايل صحيح ورقم اللوحة أو موديل العربية."));
      form.querySelector<HTMLInputElement>(fields.has("phone") ? "[name=phone]" : "[name=plate]")?.focus();
      return;
    }
    setErrors({}); setError("");
    const data = new FormData(form);
    const next = await run({
      action: "guest.create", ...details.data, size: 1, note: String(data.get("note") || ""), reference: String(data.get("reference") || ""),
      services: hasSelection ? selection : undefined, ...(sections.length > 1 ? { sectionId: sectionId ?? sections[0].id } : {}),
    }, t("Guest checked in", "اتسجّل العميل"));
    if (!next) return;
    const visit = next.guests.find(guest => guest.phone === details.data.phone && activeGuest(guest.status));
    reset();
    if (visit) onQueued?.(visit.id);
  }

  return <section className="panel form-panel quick-register" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{t("Register a car", "سجّل عربية")}</h2>
    <form onSubmit={submit} noValidate>
      <div className="guest-field quick-phone">
        <label htmlFor={`${id}-phone`}>{t("Guest mobile", "موبايل العميل")}</label>
        <input id={`${id}-phone`} name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="off" autoFocus required maxLength={40}
          placeholder="010 1234 5678" value={phone} disabled={busy} aria-invalid={errors.phone || undefined} aria-describedby={`${id}-who`}
          onChange={e => { setPhone(e.target.value); setErrors(x => ({ ...x, phone: false })); }}/>
        <p className={`quick-who quick-who-${lookup.state}`} id={`${id}-who`} role="status">
          {active ? <><History size={16} aria-hidden/>{t("This number already has a car in the queue.", "الرقم ده عنده عربية في الطابور دلوقتي.")}</>
            : lookup.state === "loading" ? <><Loader2 size={16} className="spin" aria-hidden/>{t("Checking the number…", "بنشوف الرقم…")}</>
            : lookup.state === "returning" ? <><UserCheck size={16} aria-hidden/>{t(`Returning guest · ${lookup.visits} visits`, `عميل راجع · ${lookup.visits} زيارات`)}</>
            : lookup.state === "new" ? <><UserPlus size={16} aria-hidden/>{t("New guest", "عميل جديد")}</>
            : t("Returning guests fill in by themselves.", "بيانات العميل الراجع بتتملى لوحدها.")}
        </p>
      </div>

      {cars.length > 0 && <div className="quick-chips" role="group" aria-label={t("Known cars", "عربيات العميل")}>
        {cars.map(c => { const on = c.plate === car.plate && c.carModel === car.carModel; return <button key={c.plate + c.carModel} type="button"
          className="quick-chip" aria-pressed={on} disabled={busy} onClick={() => pickCar(c)}>
          <CarFront size={16} aria-hidden/><span>{c.carModel || t("Car", "عربية")}</span>{c.plate && <bdi dir="ltr">{c.plate}</bdi>}</button>; })}
      </div>}

      <div className="form-row quick-car">
        <div className="guest-field">
          <label htmlFor={`${id}-plate`}>{t("Plate number", "رقم اللوحة")}</label>
          <input id={`${id}-plate`} name="plate" dir="ltr" autoComplete="off" autoCapitalize="characters" maxLength={24} value={car.plate} disabled={busy}
            aria-invalid={errors.car || undefined} onChange={e => { edited.current.car = true; setCar({ ...car, plate: e.target.value }); setErrors(x => ({ ...x, car: false })); }}/>
        </div>
        <GuestCarModel id={`${id}-model`} helpId={`${id}-who`} t={t} value={car.carModel} selected={car.selected}
          error={errors.car ? t("Enter the plate or the car model.", "اكتب رقم اللوحة أو موديل العربية.") : ""}
          onEdit={value => { edited.current.car = true; setCar({ ...car, carModel: value, selected: "" }); setErrors(x => ({ ...x, car: false })); }}
          onSelect={value => { edited.current.car = true; setCar({ ...car, carModel: value, selected: value }); }}/>
      </div>

      <div className="guest-field">
        <label htmlFor={`${id}-name`}>{t("Name (optional)", "الاسم (اختياري)")}</label>
        <input id={`${id}-name`} name="name" autoComplete="off" maxLength={50} value={name} disabled={busy}
          onChange={e => { edited.current.name = true; setName(e.target.value); }}/>
      </div>

      {sections.length > 1 && <fieldset className="quick-sections">
        <legend>{t("Section", "القسم")}</legend>
        <div className="quick-chips">{sections.map(x => <button key={x.id} type="button" className="quick-chip" aria-pressed={(sectionId ?? sections[0].id) === x.id}
          disabled={busy} onClick={() => { edited.current.section = true; setSectionId(x.id); }}>{t(x.en || x.ar, x.ar)}</button>)}</div>
      </fieldset>}

      {hasServices && (repeatIds.length > 0 || bundles.length > 0) && <div className="quick-bundles">
        <p className="quick-label"><Zap size={16} aria-hidden/>{t("One tap", "بضغطة واحدة")}</p>
        <div className="quick-chips">
          {repeatIds.length > 0 && <button type="button" className="quick-chip quick-repeat" aria-pressed={sameIds(selection?.ids ?? [], repeatIds)} disabled={busy || needsReview}
            onClick={() => chooseServices(repeatIds)}><Repeat2 size={16} aria-hidden/><span>{t("Same as last time", "زي آخر مرة")}: {title(repeatIds)}</span></button>}
          {bundles.map(ids => <button key={ids.join()} type="button" className="quick-chip" aria-pressed={sameIds(selection?.ids ?? [], ids)} disabled={busy || needsReview}
            onClick={() => chooseServices(ids)}><span>{title(ids)}</span></button>)}
        </div>
      </div>}

      {needsReview && <div className="reception-quote-review">
        <p role="status">{hasServices
          ? t("Services or prices changed. Review the updated quote before saving.", "الخدمات أو الأسعار اتغيّرت. راجع السعر الجديد قبل الحفظ.")
          : t("The service menu is unavailable. You can still check in without a quote.", "قائمة الخدمات مش متاحة. تقدر تسجّل العميل من غير سعر.")}</p>
        <button type="button" className="btn secondary" disabled={busy} onClick={reviewMenu}>{hasServices
          ? t("Review updated quote", "راجع السعر الجديد") : t("Clear quote", "امسح السعر")}</button>
      </div>}
      {hasServices && <ServiceChoices catalog={catalog} receptionBranch={s.business.branch} t={t}
        selection={hasSelection && selection ? selection : { revision: menu.revision, ids: [], note: "" }}
        onChange={next => { edited.current.services = true; setSelection(next); }} disabled={busy || needsReview}/>}

      <details className="quick-more">
        <summary>{t("Notes and reference", "ملاحظات ومرجع")}</summary>
        <label>{t("Staff notes", "ملاحظات الفريق")}<input name="note" maxLength={160} disabled={busy}/></label>
        <label>{t("Reference (optional)", "مرجع (اختياري)")}<input name="reference" maxLength={40} disabled={busy}/></label>
      </details>

      {error && <p role="alert" className="quick-error">{error}</p>}
      <button className="btn primary full large quick-submit" disabled={busy || needsReview}>{t("Check in guest", "سجّل العميل")}</button>
    </form>

    {s.business.pickupEnabled !== false && link && <details className="quick-more"><summary>{t("Create a direct pickup ticket", "إنشاء تذكرة استلام مباشرة")}</summary>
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
