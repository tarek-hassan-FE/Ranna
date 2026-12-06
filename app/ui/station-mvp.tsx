"use client";
// MVP station mode: two stations only. Reception registers a car and its wash starts at once;
// Pickup has one list (ready cars first, then cars in the wash), each a big card with one button.
// "Ready" and "handed off" are two taps on purpose: ready, acknowledged and collected stay separate.
import "./station-mode.css";
import "./my-shift.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Bubbles, CarFront, CheckCheck, CheckCircle2, Clock3, Phone, QrCode, Search, TriangleAlert, Undo2, X } from "lucide-react";
import QuickRegister, { type CarLookup, type GuestLookup } from "./quick-register";
import { TrackingCard } from "./my-shift";
import { carRef } from "./car-identity";
import { PlateNumber } from "./plate-number";
import type { Command, Workspace } from "../../lib/model";
import Elapsed from "./elapsed";
import { serviceSince } from "../../lib/operations";
import { shiftVisits } from "../../lib/shift-board";
import { pickupNumber, searchPickup, sortPickup, type PickupCar } from "../../lib/pickup-list";
import { telHref } from "../../lib/vehicle";
import { savedCatalogVehicle, vehicleLogoSource, vehicleMakes, vehicleName, vehicleQuery } from "../../lib/vehicle-catalog";
import { servicePrice } from "../../lib/service-packages";
import { allStations, stationOf, PICKUP, RECEPTION, WASH } from "../../lib/stations";

type T = (en: string, ar: string) => string;
type Run = (cmd: Command, success?: string) => Promise<Workspace | null>;
type Undo = { label: string; command: Command };
type Props = { state: Workspace;
  /** Piastres to collect at handover, by ticket id; null = check with reception (pass coverage unknown). */
  amounts?: Record<string, number | null>; t: T; run: Run; busy: boolean; role?: string; phone?: { station: string; top?: ReactNode };
  registration?: { link: (guestId: string) => string | undefined; lookup?: GuestLookup; findCar?: CarLookup } };

function StationCarIdentity({ car, number, t }: { car: PickupCar; number: string; t: T }) {
  const StatusIcon = car.at === PICKUP ? CheckCheck : car.at === WASH ? Bubbles : Clock3;
  const status = car.at === PICKUP ? t("Ready for pickup", "جاهزة للتسليم")
    : car.at === WASH ? t("In the wash", "في الغسيل") : t("Not started yet", "لم تبدأ بعد");
  const model = car.carModel || "";
  const canonical = savedCatalogVehicle(model) || model;
  const query = vehicleQuery(canonical);
  const make = vehicleMakes.find(({ make, makeArabic }) =>
    [make, makeArabic].some(name => query === vehicleQuery(name) || query.startsWith(vehicleQuery(name) + " ")));
  const logo = make?.logo && vehicleLogoSource(make.logo, true);
  const href = telHref(car.phone);

  return <div className="station-car-identity">
    <div className="station-car-top">
      <span className="car-number">{t("Ticket", "تذكرة")} <bdi dir="ltr">{number}</bdi></span>
      <span className="mvp-status"><StatusIcon size={14} aria-hidden/>{status}</span>
      <PlateNumber plate={car.plate}/>
    </div>
    <p className="car-title">
      {logo ? <img src={logo} width={20} height={20} alt=""/> : null}
      <bdi dir="auto">{vehicleName(model, t("en", "ar") === "ar") || t("No car details", "من غير بيانات عربية")}</bdi>
    </p>
    <div className="car-phone">
      {href ? <a className="car-phone-link" href={href}><bdi dir="ltr">{car.phone}</bdi><Phone size="1em" aria-hidden/></a>
        : car.phone ? <bdi dir="ltr">{car.phone}</bdi> : <span>{t("No mobile", "من غير موبايل")}</span>}
    </div>
  </div>;
}

export default function MvpStations({ state, t, run, busy, role, phone, registration, amounts }: Props) {
  const [chosen, setChosen] = useState(RECEPTION);
  const station = phone?.station ?? chosen;
  const [issued, setIssued] = useState<string>();
  const [tracking, setTracking] = useState<{ car: PickupCar; url: string }>();
  const trackingDialog = useRef<HTMLDialogElement>(null);
  const [undo, setUndo] = useState<Undo>();
  const [query, setQuery] = useState("");
  useEffect(() => { if (phone) return; try { const saved = localStorage.getItem("ranna:station"); if (saved === PICKUP) setChosen(PICKUP); } catch { /* private mode */ } }, [phone]);
  useEffect(() => { if (!undo) return; const id = window.setTimeout(() => setUndo(undefined), 10000); return () => window.clearTimeout(id); }, [undo]);
  useEffect(() => { if (tracking) trackingDialog.current?.showModal(); }, [tracking]);

  const cars: PickupCar[] = useMemo(() => shiftVisits(state).flatMap(v => {
    const at = stationOf(state, v.guest, v.ticket);
    return at ? [{ ...v, at }] : [];
  }), [state]);
  const atReception = cars.filter(c => c.at === RECEPTION);
  const atPickup = sortPickup(cars.filter(c => c.at === PICKUP || c.at === WASH));
  const label = (id: string) => { const x = allStations(state).find(s => s.id === id); return x ? t(x.en, x.ar) : ""; };
  const choose = (id: string) => { setChosen(id); setUndo(undefined); setQuery(""); try { localStorage.setItem("ranna:station", id); } catch { /* private mode */ } };

  const tap = async (c: PickupCar, command: Command, done: string, back?: Undo) => {
    if (!await run(command, done)) return false;
    setUndo(back);
    return true;
  };
  const card = (c: PickupCar) => {
    const g = c.guest, ticket = c.ticket, ready = c.at === PICKUP, washing = c.at === WASH;
    // Pickup shows the number on the customer's phone.
    const number = station === PICKUP ? pickupNumber(c) : c.number, car = carRef(t, { ...c, number });
    const reception = c.at === RECEPTION;
    let button: { text: string; tone: string; onClick?: () => void; hint?: string };
    if (washing && ticket) {
      const blocked = ticket.policyRequired && !ticket.policyReceipt ? t("Waiting for the center policy to be confirmed.", "مستنية تأكيد سياسة المركز.")
        : !ticket.phone && !ticket.guestId ? t("The customer still needs to scan the QR.", "العميل لسه محتاج يسجّل من الكود.") : undefined;
      button = { text: t("Confirm service completion", "أكّد انتهاء الخدمة"), tone: "primary", hint: blocked, onClick: blocked ? undefined : () => void tap(c,
        { action: "station.advance", kind: "ticket", id: ticket.id, from: WASH }, t(`${car} is ready`, `${car} جاهزة`),
        { label: t(`Undo: ${car} back to the wash`, `تراجع: ${car} ترجع للغسيل`), command: { action: "ticket.status", id: ticket.id, status: "preparing" } }) };
    } else if (ready && ticket) {
      button = { text: t("Confirm handover", "أكّد التسليم للعميل"), tone: "primary", onClick: () => void tap(c,
        { action: "station.advance", kind: "ticket", id: ticket.id, from: PICKUP }, t(`${car} handed off`, `${car} اتسلّمت`)).then(handed => { if (handed) setQuery(""); }) };
    } else if (g) {
      // Reception: cars that were not started at registration (a QR check-in, or a center policy still to confirm).
      const hint = g.keysHandedOver === false ? t("The customer still has the car and keys.", "العربية والمفتاح لسه مع العميل.")
        : g.policyRequired && !g.policyReceipt ? t("The customer must confirm the center policy on their phone first.", "العميل لازم يأكّد سياسة المركز من موبايله الأول.") : undefined;
      button = { text: t("Start the wash", "ابدأ الغسيل"), tone: "primary", hint, onClick: hint ? undefined : () => void tap(c,
        { action: "station.advance", kind: "guest", id: g.id, from: RECEPTION }, t(`${car} is in the wash`, `${car} دخلت الغسيل`)) };
    } else return null;
    const due = ticket && (ready || washing) ? amounts?.[ticket.id] : undefined;
    const action = <button type="button" className={`btn ${button.tone} station-go`} disabled={busy || !button.onClick} onClick={button.onClick}
      aria-label={`${button.text} ${car}`}>{button.text}</button>;
    if (reception) {
      const url = g && registration?.link(g.id);
      const showCode = t("Show code", "اظهر الكود");
      return <li key={c.id} className="mvp-car is-reception-card">
        <StationCarIdentity car={c} number={number} t={t}/>
        <div className="reception-car-action">
          {button.hint && <p className="station-hint"><TriangleAlert size={16} aria-hidden/>{button.hint}</p>}
          <div className="reception-car-buttons">
            {action}
            {url && <button type="button" className="btn secondary reception-show-code" aria-haspopup="dialog"
              aria-label={`${showCode} · ${car}`} onClick={() => setTracking({ car: c, url })}>
              <QrCode size={20} aria-hidden/>{showCode}
            </button>}
          </div>
        </div>
      </li>;
    }
    const services = ticket?.services?.items ?? [];
    const money = (price: number) => <bdi dir="ltr">{servicePrice(price)} {t("EGP", "ج.م")}</bdi>;
    return <li key={c.id} className={`mvp-car is-delivery-card is-${ready ? "ready" : "wash"}`}>
      <StationCarIdentity car={c} number={number} t={t}/>
      <div className="delivery-car-body">
        {services.length > 0 && <ul className="delivery-car-services" aria-label={t("Services", "الخدمات")}>
          {services.map(service => <li key={service.id}><span dir="auto">{service.title}</span>{!phone && money(service.price)}</li>)}
        </ul>}
        {due !== undefined && <div className="mvp-due">
          <span>{t("Amount to collect", "مبلغ التحصيل")}</span>
          {due === null ? <b className="mvp-due-check">{t("Check the amount with reception", "أكّد المبلغ مع الاستقبال")}</b>
            : <strong>{money(due)}</strong>}
        </div>}
        {washing && ticket && (ticket.phone || ticket.guestId) && <p className="mvp-elapsed"><Clock3 size={14} aria-hidden /> <Elapsed since={serviceSince(ticket)} t={t} /></p>}
        {ready && ticket?.acknowledgedAt && <p className="mvp-ack"><CheckCircle2 size={14} aria-hidden /> {t("Customer saw the alert", "العميل شاف التنبيه")}</p>}
        {button.hint && <p className="station-hint">{button.hint}</p>}
        {action}
      </div>
    </li>;
  };

  const canRegister = station === RECEPTION && Boolean(registration) && (Boolean(phone) || ["owner", "admin", "cashier", "operator"].includes(role ?? ""));
  const issuedCar = issued ? cars.find(c => c.guest?.id === issued) : undefined;
  const issuedUrl = issued ? registration?.link(issued) : undefined;
  const list = station === RECEPTION ? atReception : searchPickup(atPickup, query);
  const noMatch = station === PICKUP && atPickup.length > 0 && list.length === 0;
  const clear = t("Clear search", "امسح البحث"), find = t("Find a car", "دوّر على عربية");
  return <section className="station-mode is-mvp" data-station={station} aria-label={t("Station mode", "وضع المحطات")}>
    <header className="station-head">
      <h1>{label(station)}</h1>
      {station === PICKUP && <p className="station-muted">{t(`${atPickup.filter(c => c.at === PICKUP).length} ready · ${atPickup.filter(c => c.at === WASH).length} in the wash`,
        `${atPickup.filter(c => c.at === PICKUP).length} جاهزة · ${atPickup.filter(c => c.at === WASH).length} في الغسيل`)}</p>}
    </header>
    {phone?.top}
    {!phone && <nav className="station-tabs" aria-label={t("Choose this phone's station", "اختار محطة الموبايل ده")}>
      {[RECEPTION, PICKUP].map(id => <button key={id} type="button" aria-pressed={id === station} onClick={() => choose(id)}>
        <span>{label(id)}</span><b>{id === RECEPTION ? atReception.length : atPickup.length}</b>
      </button>)}
    </nav>}
    {undo && <button type="button" className="station-undo" disabled={busy} onClick={async () => { if (await run(undo.command, t("Back in the wash", "رجعت للغسيل"))) setUndo(undefined); }}><Undo2 size={16} aria-hidden /> {undo.label}</button>}
    {station === RECEPTION && (issuedCar && issuedUrl
      ? <TrackingCard visit={issuedCar} url={issuedUrl} t={t} done={() => setIssued(undefined)} />
      : canRegister ? <QuickRegister stationLayout key={issued ?? "new"} state={state} t={t} run={run} busy={busy} lookup={registration?.lookup} findCar={registration?.findCar} onQueued={async id => {
          // Registering at reception starts the wash. With a center policy the customer confirms it
          // on their phone first, so that car waits in the list below until then.
          if (!state.business.placePolicy) await run({ action: "station.advance", kind: "guest", id, from: RECEPTION }, t("Registered. The wash has started.", "اتسجّلت. الغسيل بدأ."));
          setIssued(id);
        }} />
      : <p className="station-muted">{t("Cars are registered at reception.", "العربيات بتتسجّل من الاستقبال.")}</p>)}
    {station === PICKUP && atPickup.length > 0 && <label className="my-shift-search"><span className="sr-only">{find}</span><Search size={18} aria-hidden />
      <input type="search" enterKeyHint="search" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} aria-label={find} placeholder={t("Ticket, mobile or car", "رقم التذكرة أو الموبايل أو العربية")} />
      {query && <button type="button" className="icon-button" aria-label={clear} onClick={() => setQuery("")}><X size={16} /></button>}</label>}
    {station === PICKUP && atPickup.length === 0 && <div className="station-empty"><CarFront size={40} aria-hidden /><p>{t("No cars in the wash or ready.", "مفيش عربيات في الغسيل أو جاهزة دلوقتي.")}</p></div>}
    {noMatch && <div className="station-empty" role="status"><Search size={40} aria-hidden /><p>{t("No car matches", "مفيش عربية مطابقة")}</p>
      <button type="button" className="btn secondary" onClick={() => setQuery("")}>{clear}</button></div>}
    {list.length > 0 && !(station === RECEPTION && issuedCar && issuedUrl) && <ul className="mvp-list" role="list" aria-label={station === RECEPTION ? t("Waiting to start", "مستنية تبدأ") : t("Cars", "العربيات")}>{list.map(card)}</ul>}
    <dialog ref={trackingDialog} className="confirm-dialog reception-tracking-dialog" aria-label={t("Customer tracking code", "كود متابعة العميل")} onClose={() => setTracking(undefined)}>
      {tracking && <TrackingCard visit={tracking.car} url={tracking.url} t={t}
        title={t("Customer tracking code", "كود متابعة العميل")} done={() => trackingDialog.current?.close()} />}
    </dialog>
  </section>;
}
