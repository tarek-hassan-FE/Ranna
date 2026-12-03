"use client";
// MVP station mode: two stations only. Reception registers a car and its wash starts at once;
// Pickup has one list (ready cars first, then cars in the wash), each a big card with one button.
// "Ready" and "handed off" are two taps on purpose: ready, acknowledged and collected stay separate.
import "./station-mode.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CarFront, CheckCircle2, Clock3, Undo2 } from "lucide-react";
import QuickRegister, { type GuestLookup } from "./quick-register";
import { TrackingCard } from "./my-shift";
import type { Command, Workspace } from "../../lib/model";
import Elapsed from "./elapsed";
import { serviceSince } from "../../lib/operations";
import { shiftVisits, type Visit } from "../../lib/shift-board";
import { vehicleName } from "../../lib/vehicle-catalog";
import { canStartVisit } from "../../lib/vehicle";
import { servicePrice } from "../../lib/service-packages";
import { allStations, stationOf, stationSince, PICKUP, RECEPTION, WASH } from "../../lib/stations";

type T = (en: string, ar: string) => string;
type Run = (cmd: Command, success?: string) => Promise<Workspace | null>;
type Car = Visit & { at: string };
type Undo = { label: string; command: Command };
type Props = { state: Workspace;
  /** Piastres to collect at handover, by ticket id; null = check with reception (pass coverage unknown). */
  amounts?: Record<string, number | null>; t: T; run: Run; busy: boolean; role?: string; phone?: { station: string; top?: ReactNode };
  registration?: { link: (guestId: string) => string | undefined; lookup?: GuestLookup } };

const masked = (phone?: string) => phone ? "•••" + phone.slice(-3) : "";

export default function MvpStations({ state, t, run, busy, role, phone, registration, amounts }: Props) {
  const [chosen, setChosen] = useState(RECEPTION);
  const station = phone?.station ?? chosen;
  const [issued, setIssued] = useState<string>();
  const [undo, setUndo] = useState<Undo>();
  useEffect(() => { if (phone) return; try { const saved = localStorage.getItem("ranna:station"); if (saved === PICKUP) setChosen(PICKUP); } catch { /* private mode */ } }, [phone]);
  useEffect(() => { if (!undo) return; const id = window.setTimeout(() => setUndo(undefined), 10000); return () => window.clearTimeout(id); }, [undo]);

  const cars: Car[] = useMemo(() => shiftVisits(state).flatMap(v => {
    const at = stationOf(state, v.guest, v.ticket);
    return at ? [{ ...v, at }] : [];
  }), [state]);
  const since = (c: Car) => stationSince(c.guest, c.ticket, c.at);
  const atReception = cars.filter(c => c.at === RECEPTION);
  // Ready cars first (the customer may be waiting), then the wash; oldest first in each.
  const atPickup = cars.filter(c => c.at === PICKUP || c.at === WASH).sort((a, b) => Number(b.at === PICKUP) - Number(a.at === PICKUP) || since(a) - since(b));
  const label = (id: string) => { const x = allStations(state).find(s => s.id === id); return x ? t(x.en, x.ar) : ""; };
  const choose = (id: string) => { setChosen(id); setUndo(undefined); try { localStorage.setItem("ranna:station", id); } catch { /* private mode */ } };

  const tap = async (c: Car, command: Command, done: string, back?: Undo) => {
    if (await run(command, done)) setUndo(back);
  };
  const card = (c: Car) => {
    const g = c.guest, ticket = c.ticket, ready = c.at === PICKUP, washing = c.at === WASH;
    let button: { text: string; tone: string; onClick?: () => void; hint?: string };
    if (washing && ticket) {
      const blocked = ticket.policyRequired && !ticket.policyReceipt ? t("Waiting for the center policy to be confirmed.", "مستنية تأكيد سياسة المركز.")
        : !ticket.phone && !ticket.guestId ? t("The customer still needs to scan the QR.", "العميل لسه محتاج يسجّل من الكود.") : undefined;
      button = { text: t("Ready for pickup", "جاهزة للاستلام"), tone: "lime", hint: blocked, onClick: blocked ? undefined : () => void tap(c,
        { action: "station.advance", kind: "ticket", id: ticket.id, from: WASH }, t(`${c.number} is ready`, `${c.number} جاهزة`),
        { label: t(`Undo: ${c.number} back to the wash`, `تراجع: ${c.number} ترجع للغسيل`), command: { action: "ticket.status", id: ticket.id, status: "preparing" } }) };
    } else if (ready && ticket) {
      button = { text: t("Handed off", "اتسلّمت"), tone: "primary", onClick: () => void tap(c,
        { action: "station.advance", kind: "ticket", id: ticket.id, from: PICKUP }, t(`${c.number} handed off`, `${c.number} اتسلّمت`)) };
    } else if (g) {
      // Reception: cars that were not started at registration (a QR check-in, or a center policy still to confirm).
      const hint = g.keysHandedOver === false ? t("The customer still has the car and keys.", "العربية والمفتاح لسه مع العميل.")
        : g.policyRequired && !g.policyReceipt ? t("The customer confirms the center policy on their phone first.", "العميل يأكّد سياسة المركز من موبايله الأول.")
        : !canStartVisit(state, g.id) ? t("Start the car ahead first.", "ابدأ العربية اللي قبلها الأول.") : undefined;
      button = { text: t("Start the wash", "ابدأ الغسيل"), tone: "primary", hint, onClick: hint ? undefined : () => void tap(c,
        { action: "station.advance", kind: "guest", id: g.id, from: RECEPTION }, t(`${c.number} is in the wash`, `${c.number} دخلت الغسيل`)) };
    } else return null;
    const status = ready ? t("Ready", "جاهزة") : washing ? t("In the wash", "في الغسيل") : t("Waiting to start", "مستنية تبدأ");
    const due = ticket && (ready || washing) ? amounts?.[ticket.id] : undefined;
    return <li key={c.id} className={`mvp-car is-${ready ? "ready" : washing ? "wash" : "waiting"}`}>
      <div className="mvp-car-head">
        <span className="station-car-id" dir="ltr">{c.number}</span>
        <span className="mvp-status">{status}</span>
      </div>
      <div className="station-car-vehicle">
        {c.plate && <b className="station-plate" dir="auto">{c.plate}</b>}
        {c.carModel && <span>{vehicleName(c.carModel, t("en", "ar") === "ar")}</span>}
        {c.phone && <bdi className="mvp-phone" dir="ltr">{masked(c.phone)}</bdi>}
      </div>
      {due !== undefined && <div className="mvp-due">
        <span>{t("To collect", "المطلوب تحصيله")}</span>
        {due === null ? <b className="mvp-due-check">{t("Check the amount with reception", "أكّد المبلغ مع الاستقبال")}</b>
          : <strong><bdi>{servicePrice(due)}</bdi> {t("EGP", "ج.م")}</strong>}
      </div>}
      {washing && ticket && (ticket.phone || ticket.guestId) && <p className="mvp-elapsed"><Clock3 size={16} aria-hidden /> <Elapsed since={serviceSince(ticket)} t={t} /></p>}
      {ready && ticket?.acknowledgedAt && <p className="mvp-ack"><CheckCircle2 size={16} aria-hidden /> {t("Customer saw the alert", "العميل شاف التنبيه")}</p>}
      {button.hint && <p className="station-hint">{button.hint}</p>}
      <button type="button" className={`btn ${button.tone} station-go`} disabled={busy || !button.onClick} onClick={button.onClick}
        aria-label={`${button.text} ${c.number}`}>{button.text}</button>
    </li>;
  };

  const canRegister = station === RECEPTION && Boolean(registration) && (Boolean(phone) || ["owner", "admin", "cashier", "operator"].includes(role ?? ""));
  const issuedCar = issued ? cars.find(c => c.guest?.id === issued) : undefined;
  const issuedUrl = issued ? registration?.link(issued) : undefined;
  const list = station === RECEPTION ? atReception : atPickup;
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
      : canRegister ? <QuickRegister key={issued ?? "new"} state={state} t={t} run={run} busy={busy} lookup={registration?.lookup} onQueued={async id => {
          // Registering at reception starts the wash. With a center policy the customer confirms it
          // on their phone first, so that car waits in the list below until then.
          if (!state.business.placePolicy) await run({ action: "station.advance", kind: "guest", id, from: RECEPTION }, t("Registered. The wash has started.", "اتسجّلت. الغسيل بدأ."));
          setIssued(id);
        }} />
      : <p className="station-muted">{t("Cars are registered at reception.", "العربيات بتتسجّل من الاستقبال.")}</p>)}
    {station === PICKUP && list.length === 0 && <div className="station-empty"><CarFront size={40} aria-hidden /><p>{t("No cars in the wash or ready.", "مفيش عربيات في الغسيل أو جاهزة دلوقتي.")}</p></div>}
    {list.length > 0 && !(station === RECEPTION && issuedCar && issuedUrl) && <ul className="mvp-list" role="list" aria-label={station === RECEPTION ? t("Waiting to start", "مستنية تبدأ") : t("Cars", "العربيات")}>{list.map(card)}</ul>}
  </section>;
}
