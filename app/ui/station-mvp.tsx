"use client";
// MVP station mode: two stations only. Reception registers a car and its wash starts at once;
// Pickup has one list (ready cars first, then cars in the wash), each a big card with one button.
// "Ready" and "handed off" are two taps on purpose: ready, acknowledged and collected stay separate.
import "./station-mode.css";
import "./my-shift.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bubbles, CarFront, CheckCheck, CheckCircle2, Clock3, MessageSquare, Phone, Play, Search, Ticket, TriangleAlert, Undo2, X } from "lucide-react";
import QuickRegister, { type CarLookup, type GuestLookup } from "./quick-register";
import { TrackingCard } from "./my-shift";
import { CallCustomer, carRef } from "./car-identity";
import { PlateNumber } from "./plate-number";
import { savedCatalogVehicle, vehicleLogoSource, vehicleMakes, vehicleName, vehicleQuery } from "../../lib/vehicle-catalog";
import TrackingLink, { type TrackingSource } from "./tracking-dialog";
import type { Command, Workspace } from "../../lib/model";
import Elapsed from "./elapsed";
import { serviceSince } from "../../lib/operations";
import { shiftVisits } from "../../lib/shift-board";
import { pickupNumber, searchPickup, sortPickup, type PickupCar } from "../../lib/pickup-list";
import { telHref } from "../../lib/vehicle";
import { servicePrice } from "../../lib/service-packages";
import { allStations, stationOf, PICKUP, RECEPTION, WASH } from "../../lib/stations";

type T = (en: string, ar: string) => string;
type Run = (cmd: Command, success?: string) => Promise<Workspace | null>;
type Undo = { label: string; command: Command };
type Props = { state: Workspace;
  /** Piastres to collect at handover, by ticket id; null = check with reception (pass coverage unknown). */
  amounts?: Record<string, number | null>; t: T; run: Run; busy: boolean; role?: string; phone?: { station: string; top?: ReactNode };
  registration?: { link: (guestId: string) => string | undefined; lookup?: GuestLookup; findCar?: CarLookup };
  /** Paired phones ask the server for a car's link; signed-in staff already have it. */
  tracking?: TrackingSource };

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

export default function MvpStations({ state, t, run, busy, role, phone, registration, amounts, tracking }: Props) {
  const [chosen, setChosen] = useState(RECEPTION);
  const station = phone?.station ?? chosen;
  const [issued, setIssued] = useState<string>();
  const [undo, setUndo] = useState<Undo>();
  const [query, setQuery] = useState("");
  useEffect(() => { if (phone) return; try { const saved = localStorage.getItem("ranna:station"); if (saved === PICKUP) setChosen(PICKUP); } catch { /* private mode */ } }, [phone]);
  useEffect(() => { if (!undo) return; const id = window.setTimeout(() => setUndo(undefined), 10000); return () => window.clearTimeout(id); }, [undo]);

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
    let button: { text: string; tone: string; onClick?: () => void; hint?: string };
    if (washing && ticket) {
      const blocked = !ticket.phone && !ticket.guestId ? t("The customer still needs to scan the QR.", "العميل لسه محتاج يسجّل من الكود.") : undefined;
      button = { text: t("Confirm service completion", "أكّد انتهاء الخدمة"), tone: "primary", hint: blocked, onClick: blocked ? undefined : () => void tap(c,
        { action: "station.advance", kind: "ticket", id: ticket.id, from: WASH }, t(`${car} is ready`, `${car} جاهزة`),
        { label: t(`Undo: ${car} back to the wash`, `تراجع: ${car} ترجع للغسيل`), command: { action: "ticket.status", id: ticket.id, status: "preparing" } }) };
    } else if (ready && ticket) {
      button = { text: t("Confirm handover", "أكّد التسليم للعميل"), tone: "primary", onClick: () => void tap(c,
        { action: "station.advance", kind: "ticket", id: ticket.id, from: PICKUP }, t(`${car} handed off`, `${car} اتسلّمت`)).then(handed => { if (handed) setQuery(""); }) };
    } else if (g) {
      // Reception: cars that were not started at registration (a QR check-in, or keys still with the customer).
      const hint = g.keysHandedOver === false ? t("The customer still has the car and keys.", "العربية والمفتاح لسه مع العميل.") : undefined;
      button = { text: t("Start the wash", "ابدأ الغسيل"), tone: "primary", hint, onClick: hint ? undefined : () => void tap(c,
        { action: "station.advance", kind: "guest", id: g.id, from: RECEPTION }, t(`${car} is in the wash`, `${car} دخلت الغسيل`)) };
    } else return null;
    const status = ready ? t("Ready", "جاهزة") : washing ? t("In the wash", "في الغسيل") : t("Waiting to start", "مستنية تبدأ");
    // The chosen services and what is left to collect. An amount missing from a priced car means a wash pass covers it all.
    const quote = ticket && (ready || washing) && amounts && ticket.services?.items.length && ticket.services.total > 0 ? ticket.services : undefined;
    const due = quote && ticket ? (amounts?.[ticket.id] === undefined ? 0 : amounts[ticket.id]) : undefined;
    const source = tracking ?? registration?.link;
    // Reception checks what was ordered, and any notes, before starting the wash.
    const ordered = c.at === RECEPTION ? g?.services : undefined;
    const notes = c.at === RECEPTION ? [
      { id: "guest", label: t("Guest instructions", "تعليمات العميل"), text: ordered?.note, icon: <MessageSquare size={16} aria-hidden /> },
      { id: "staff", label: t("Staff notes", "ملاحظات الفريق"), text: g?.note, icon: <TriangleAlert size={16} aria-hidden /> },
    ].filter(note => note.text) : [];
    const money = (piastres: number) => <bdi>{servicePrice(piastres)} {t("EGP", "ج.م")}</bdi>;
    // Only reception shows the tracking QR again, as an icon beside the main button.
    const reception = c.at === RECEPTION;
    const qr = reception && g && source ? <TrackingLink t={t} guestId={g.id} car={car} source={source} /> : null;
    const go = <button type="button" className={`btn ${button.tone} station-go`} disabled={busy || !button.onClick} onClick={button.onClick}
      aria-label={`${button.text} ${car}`}>{reception && <Play size={18} aria-hidden />}{button.text}</button>;
    const model = vehicleName(c.carModel, t("en", "ar") === "ar");
    const count = ordered?.items.length ?? 0;
    return <li key={c.id} className={`mvp-car is-${ready ? "ready" : washing ? "wash" : "waiting"}${reception ? " is-reception" : " is-delivery-card"}`}>
      {reception
        ? <>
          {/* Reception recognises the car first: the model leads, the plate sits under it, the call button beside them. */}
          <div className="mvp-top"><p className="car-number"><Ticket size={16} aria-hidden /> {t("Ticket", "تذكرة")} <bdi dir="ltr">{number}</bdi></p><span className="mvp-status">{status}</span></div>
          <div className="mvp-vehicle">
            <div className="mvp-vehicle-id">
              {model && <p className="mvp-model" dir="auto">{model}</p>}
              <PlateNumber plate={c.plate} />
              {!model && !c.plate && <p className="mvp-model">{t("No car details", "من غير بيانات عربية")}</p>}
            </div>
            <CallCustomer t={t} phone={c.phone} car={car} />
          </div>
          {count > 0 && <p className="mvp-services-head"><span>{t("Selected services", "الخدمات المطلوبة")}</span>
            <span>{count === 1 ? t("1 service", "خدمة واحدة") : count === 2 ? t("2 services", "خدمتان") : t(`${count} services`, count <= 10 ? `${count} خدمات` : `${count} خدمة`)}</span></p>}
        </>
        : <StationCarIdentity car={c} number={number} t={t}/>}
      {Boolean(ordered?.items.length) && <div className="mvp-due">
        <ul className="mvp-items" aria-label={t("Selected services", "الخدمات المختارة")}>
          {ordered!.items.map(item => <li key={item.id}><span dir="auto">{item.title}</span>{ordered!.total > 0 && money(item.price)}</li>)}
        </ul>
        {ordered!.total > 0 && <><span>{t("Total", "الإجمالي")}</span><strong>{money(ordered!.total)}</strong></>}
      </div>}
      {notes.length > 0 && <dl className="mvp-notes">{notes.map(note => <div key={note.id} className={`mvp-note-${note.id}`}><dt>{note.icon}{note.label}</dt><dd dir="auto">{note.text}</dd></div>)}</dl>}
      {quote && due !== undefined && <div className="mvp-due">
        {/* With an unknown amount, list the services without prices so the full price is never collected by mistake. */}
        <ul className="mvp-items" aria-label={t("Selected services", "الخدمات المختارة")}>
          {quote.items.map(item => <li key={item.id}><span dir="auto">{item.title}</span>{due !== null && money(item.price)}</li>)}
          {due !== null && due < quote.total && <li className="mvp-covered"><span>{t("Covered by wash pass", "الاشتراك بيغطّي")}</span><bdi>−{servicePrice(quote.total - due)} {t("EGP", "ج.م")}</bdi></li>}
        </ul>
        <span>{t("Amount to collect", "مبلغ التحصيل")}</span>
        {due === null ? <b className="mvp-due-check">{t("Check the amount with reception", "أكّد المبلغ مع الاستقبال")}</b>
          : <strong><bdi>{servicePrice(due)}</bdi> {t("EGP", "ج.م")}</strong>}
      </div>}
      {washing && ticket && (ticket.phone || ticket.guestId) && <p className="mvp-elapsed"><Clock3 size={16} aria-hidden /> <Elapsed since={serviceSince(ticket)} t={t} /></p>}
      {ready && ticket?.acknowledgedAt && <p className="mvp-ack"><CheckCircle2 size={16} aria-hidden /> {t("Customer saw the alert", "العميل شاف التنبيه")}</p>}
      {button.hint && <p className="station-hint">{button.hint}</p>}
      {reception ? <div className="mvp-actions">{go}{qr}</div> : go}
    </li>;
  };

  const canRegister = station === RECEPTION && Boolean(registration) && (Boolean(phone) || ["owner", "admin", "cashier", "operator"].includes(role ?? ""));
  const issuedCar = issued ? cars.find(c => c.guest?.id === issued) : undefined;
  const issuedUrl = issued ? registration?.link(issued) : undefined;
  const list = station === RECEPTION ? atReception : searchPickup(atPickup, query);
  const noMatch = station === PICKUP && atPickup.length > 0 && list.length === 0;
  const clear = t("Clear search", "امسح البحث"), find = t("Find a car", "دوّر على عربية");
  return <section className="station-mode is-mvp" aria-label={t("Station mode", "وضع المحطات")}>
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
  </section>;
}
