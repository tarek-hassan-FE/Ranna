"use client";
import { useDialogs } from "./confirm-dialog";
import "./station-mode.css";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CarFront, Clock3, Loader2, Search, Undo2, UserRound } from "lucide-react";
import QuickRegister, { type CarLookup, type GuestLookup } from "./quick-register";
import MvpStations from "./station-mvp";
import type { TrackingSource } from "./tracking-dialog";
import { TrackingCard } from "./my-shift";
import { CallCustomer, CarName, carRef } from "./car-identity";
import type { Command, Workspace } from "../../lib/model";
import { shiftVisits, searchVisits, type Visit } from "../../lib/shift-board";
import { activeEmployees, canStartVisit, employeeOnShift } from "../../lib/vehicle";
import { allStations, defaultStationConfig, nextStation, previousStation, sectionOf, sectionsOf, stationOf, stationSince, stationsOn, MVP_STATIONS, PICKUP, RECEPTION, type StationLabel } from "../../lib/stations";

type T = (en: string, ar: string) => string;
type Run = (cmd: Command, success?: string) => Promise<Workspace | null>;
// `phone`: a paired station phone. It is locked to one station and the server records the worker.
type Props = { state: Workspace; amounts?: Record<string, number | null>; t: T; run: Run; busy: boolean; role?: string; go?: (view: "settings-stations") => void; phone?: { station: string; top?: ReactNode };
  /** Reception registers new cars here with the same flow as My shift. `link` is the guest's tracking link. */
  registration?: { link: (guestId: string) => string | undefined; lookup?: GuestLookup; findCar?: CarLookup };
  tracking?: TrackingSource };
type Undo = { label: string; command: Command };

// Device preferences: a phone mounted at one station stays on it between visits.
const keys = { station: "ranna:station", section: "ranna:station-section", worker: "ranna:station-worker" };
const remember = (key: string, value: string) => { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* private mode */ } };
const recall = (key: string) => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } };
const minutes = (since: number) => Math.max(0, Math.floor((Date.now() - since) / 60000));

type Car = Visit & { station: string; section?: string };

export default function StationMode({ state, t, run, busy, role, go, phone, registration, amounts, tracking }: Props) {
  const { ask } = useDialogs();
  const manager = role === "owner" || role === "admin";
  const [chosenStation, setStation] = useState(RECEPTION);
  const station = phone?.station ?? chosenStation;
  const [section, setSection] = useState("");
  const [worker, setWorker] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [undo, setUndo] = useState<Undo>();
  const [issued, setIssued] = useState<string>();
  useEffect(() => { if (phone) return; setStation(recall(keys.station) || RECEPTION); setSection(recall(keys.section)); setWorker(recall(keys.worker)); }, [phone]);
  useEffect(() => { if (!undo) return; const id = window.setTimeout(() => setUndo(undefined), 10000); return () => window.clearTimeout(id); }, [undo]);

  const name = (x: StationLabel | undefined) => x ? t(x.en || x.ar, x.ar) : "";
  const stations = allStations(state);
  const label = (id: string | undefined) => name(stations.find(x => x.id === id));
  const sections = sectionsOf(state);
  const team = activeEmployees(state).filter(e => employeeOnShift(state, e));
  const cars: Car[] = useMemo(() => shiftVisits(state).flatMap(v => {
    const at = stationOf(state, v.guest, v.ticket);
    return at ? [{ ...v, station: at, section: sectionOf(state, v.guest ?? v.ticket ?? {}) }] : [];
  }), [state]);

  if (!stationsOn(state)) return <section className="station-mode station-setup">
    <h1>{t("Station mode", "وضع المحطات")}</h1>
    <p>{MVP_STATIONS ? t("Two phones: Reception registers a car and its wash starts. Pickup marks it ready, then handed off, with one big button.",
      "موبايلين: الاستقبال يسجّل العربية والغسيل يبدأ على طول. التسليم يعلّمها جاهزة وبعدين اتسلّمت، بزرار واحد كبير.")
      : t("Set a phone to one station: Reception, Interior, Exterior or Pickup. It shows only the cars at that station with one big button to move each car on.",
      "خلّي كل موبايل على محطة: الاستقبال أو الداخلي أو الخارجي أو التسليم. يظهر عليه بس العربيات اللي عنده، وزرار واحد كبير ينقل العربية للمحطة اللي بعدها.")}</p>
    {manager ? <div className="station-setup-actions">
      <button type="button" className="btn primary" disabled={busy} onClick={() => void run({ action: "stations.configure", config: { ...defaultStationConfig(), ...state.business.stations, enabled: true } }, t("Station mode is on", "وضع المحطات اشتغل"))}>{MVP_STATIONS ? t("Turn on station mode", "شغّل وضع المحطات") : t("Turn on with Interior and Exterior", "شغّله بالداخلي والخارجي")}</button>
      {go && !MVP_STATIONS && <button type="button" className="btn secondary" onClick={() => go("settings-stations")}>{t("Customize stations", "عدّل المحطات")}</button>}
    </div> : <p className="station-muted">{t("Ask the manager to turn on station mode.", "اطلب من المدير يشغّل وضع المحطات.")}</p>}
  </section>;

  // MVP: Reception and Pickup only, each a simple list of big cards with one button.
  if (MVP_STATIONS) return <MvpStations state={state} t={t} run={run} busy={busy} role={role} phone={phone} registration={registration} amounts={amounts} tracking={tracking} />;
  // A remembered filter for a section that is gone or hidden (an old VIP one) shows every car.
  const inSection = (c: Car) => sections.length < 2 || !sections.some(x => x.id === section) || c.section === section;
  // Reception only registers cars. A registered car waits on the first station of its route,
  // and that station starts it.
  const waitingFor = (c: Car) => c.station === RECEPTION && c.guest ? nextStation(state, c.guest, RECEPTION) : undefined;
  const atStation = (c: Car, id: string) => id !== RECEPTION && (c.station === id || waitingFor(c) === id);
  const here = searchVisits(cars.filter(c => atStation(c, station) && inSection(c)), query) as Car[];
  const current = here.find(c => c.id === selected) ?? here[0];
  const chooseStation = (id: string) => { setStation(id); remember(keys.station, id); setSelected(""); setUndo(undefined); };
  const by = team.some(e => e.id === worker) ? worker : undefined;

  const plan = (c: Car): { text: string; command?: Command; done?: string; hint?: string; undo?: (next: Workspace) => Undo | undefined } => {
    const g = c.guest, ticket = c.ticket, car = carRef(t, c);
    if (c.station === RECEPTION && g) {
      if (g.keysHandedOver !== true) return { text: t("Car received", "استلمت العربية"), command: { action: "guest.keysReceived", id: g.id }, done: t("Car received", "اتسجّل استلام العربية") };
      if (g.policyRequired && !g.policyReceipt) return { text: t("Waiting for policy", "مستني تأكيد السياسة"), hint: t("Confirm the center policy from My shift first.", "أكّد سياسة المركز من ورديتي الأول.") };
      if (!canStartVisit(state, g.id)) return { text: t("Waiting for turn", "مستني دوره"), hint: t("Start the car ahead in this section first.", "ابدأ العربية اللي قبلها في القسم ده الأول.") };
      return { text: t("Start here", "ابدأ هنا"), command: { action: "station.advance", kind: "guest", id: g.id, from: RECEPTION, ...(by ? { by } : {}) }, done: t(`${car} started`, `${car} بدأت`) };
    }
    if (!ticket) return { text: "" };
    const kind = { kind: "ticket" as const, id: ticket.id };
    if (c.station === PICKUP) return { text: t("Hand over to customer", "سلّم العربية للعميل"), command: { action: "station.advance", ...kind, from: PICKUP, ...(by ? { by } : {}) }, done: t("Handed over", "العربية اتسلّمت") };
    if (!ticket.phone && !ticket.guestId) return { text: t("Waiting for car details", "مستنية بيانات العربية"), hint: t("The customer still needs to scan the QR.", "العميل لسه محتاج يسجّل من الكود.") };
    const to = nextStation(state, ticket, c.station);
    if (to === PICKUP && ticket.policyRequired && !ticket.policyReceipt) return { text: t("Waiting for policy", "مستني تأكيد السياسة"), hint: t("Confirm the center policy from My shift first.", "أكّد سياسة المركز من ورديتي الأول.") };
    return {
      text: to === PICKUP ? t("Done → Ready for pickup", "خلصت ← جاهزة للتسليم") : t(`Done → ${label(to)}`, `خلصت ← ${label(to)}`),
      command: { action: "station.advance", ...kind, from: c.station, ...(by ? { by } : {}) },
      done: t(`${car} moved to ${label(to)}`, `${car} راحت ${label(to)}`),
      undo: () => to === PICKUP
        ? { label: t(`Return ${car} to ${label(c.station)}`, `رجّع ${car} ${label(c.station)}`), command: { action: "ticket.status", id: ticket.id, status: "preparing" } }
        : previousStation(state, ticket, to!) === c.station ? { label: t(`Return ${car} to ${label(c.station)}`, `رجّع ${car} ${label(c.station)}`), command: { action: "station.back", id: ticket.id, from: to! } } : undefined,
    };
  };
  const action = current ? plan(current) : undefined;
  const move = async () => {
    if (!current || !action?.command) return;
    if (action.command.action === "guest.keysReceived" && !await ask({ t, title: t("Confirm you physically received this car and its keys.", "أكّد إنك استلمت العربية والمفتاح فعلاً."), action: t("Yes, received", "أيوه، استلمتها") })) return;
    const next = await run(action.command, action.done);
    if (next) { setUndo(action.undo?.(next)); setSelected(""); }
  };

  // Same reception roles as My shift's check-in; a paired reception phone always can.
  const canRegister = station === RECEPTION && Boolean(registration) && (Boolean(phone) || ["owner", "admin", "cashier", "operator"].includes(role ?? ""));
  const issuedCar = issued ? cars.find(c => c.guest?.id === issued) : undefined;
  const issuedUrl = issued ? registration?.link(issued) : undefined;
  const reception = station === RECEPTION;
  return <section className={`station-mode${reception ? " is-reception" : ""}`} aria-label={t("Station mode", "وضع المحطات")}>
    <header className="station-head">
      <h1>{label(station)}</h1>
      {!reception && <p className="station-muted">{t(`${here.length} cars here`, `${here.length} عربية هنا`)}</p>}
    </header>
    {phone?.top}
    {reception && (issuedCar && issuedUrl
      ? <TrackingCard visit={issuedCar} url={issuedUrl} t={t} done={() => setIssued(undefined)} />
      : canRegister ? <QuickRegister key={issued ?? "new"} state={state} t={t} run={run} busy={busy} lookup={registration?.lookup} findCar={registration?.findCar} onQueued={async id => {
          // Reception registers the car in person, so it has the car and keys: the first station can start it.
          await run({ action: "guest.keysReceived", id });
          setIssued(id);
        }} />
      : <p className="station-muted">{t("Cars are registered at reception. Pick another station.", "العربيات بتتسجّل من الاستقبال. اختار محطة تانية.")}</p>)}
    {!phone && <nav className="station-tabs" aria-label={t("Choose this phone's station", "اختار محطة الموبايل ده")}>
      {stations.map(x => {
        const count = cars.filter(c => atStation(c, x.id) && inSection(c)).length;
        return <button key={x.id} type="button" aria-pressed={x.id === station} onClick={() => chooseStation(x.id)}>
          <span>{name(x)}</span><b>{count}</b>
        </button>;
      })}
    </nav>}
    <div className="station-filters">
      {sections.length > 1 && <label>{t("Section", "القسم")}
        <select value={sections.some(x => x.id === section) ? section : ""} onChange={e => { setSection(e.target.value); remember(keys.section, e.target.value); setSelected(""); }}>
          <option value="">{t("All sections", "كل الأقسام")}</option>
          {sections.map(x => <option key={x.id} value={x.id}>{name(x)}</option>)}
        </select>
      </label>}
      {!phone && team.length > 0 && <label><span><UserRound size={14} aria-hidden /> {t("Who is working here?", "مين شغال هنا؟")}</span>
        <select value={by ?? ""} onChange={e => { setWorker(e.target.value); remember(keys.worker, e.target.value); }}>
          <option value="">{t("Not recorded", "من غير اسم")}</option>
          {team.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>}
      <label className="station-search"><Search size={18} aria-hidden />
        <input type="search" inputMode="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t("Ticket, plate or phone", "رقم التذكرة أو اللوحة أو الموبايل")} aria-label={t("Find a car", "دوّر على عربية")} />
      </label>
    </div>

    {here.length === 0 ? <div className="station-empty"><CarFront size={40} aria-hidden /><p>{query ? t("No car matches.", "مفيش عربية بالبيانات دي.") : t("No cars at this station.", "مفيش عربيات في المحطة دي دلوقتي.")}</p></div>
      : <ul className="station-list" role="list">
        {here.map(c => {
          const chosen = c.id === current?.id, mins = minutes(stationSince(c.guest, c.ticket, c.station));
          const waiting = waitingFor(c) === station;
          const next = c.station === PICKUP || waiting ? undefined : nextStation(state, c.ticket ?? c.guest ?? {}, c.station);
          return <li key={c.id}>
            <div className="station-car-row"><button type="button" className="station-car" aria-pressed={chosen} onClick={() => setSelected(c.id)}>
              <b className="car-title"><CarName t={t} carModel={c.carModel} plate={c.plate} /></b>
              {c.phone && <bdi className="car-phone" dir="ltr">{c.phone}</bdi>}
              <small className="car-number">{t("Ticket", "تذكرة")} <bdi dir="ltr">{c.number}</bdi></small>
              <span className="station-car-meta">
                <span><Clock3 size={14} aria-hidden /> {t(`${mins} min here`, `${mins} د هنا`)}</span>
                {sections.length > 1 && c.section && <span className={`station-section is-${c.section}`}>{name(sections.find(x => x.id === c.section))}</span>}
                {waiting && <span className="station-waiting">{t("Waiting to start", "مستنية تبدأ")}</span>}
                {next && <span>{t(`Next: ${label(next)}`, `بعدها: ${label(next)}`)}</span>}
              </span>
              {c.ticket?.services?.items.length || c.guest?.services?.items.length ? <span className="station-services">{(c.ticket?.services ?? c.guest?.services)!.items.map(i => i.title).join(" · ")}</span> : null}
            </button><CallCustomer t={t} phone={c.phone} car={carRef(t, c)} /></div>
            {!phone && chosen && c.section && sections.length > 1 && (manager || role === "cashier" || role === "counter" || role === "operator") && c.station !== PICKUP &&
        <div className="station-section-switch" role="group" aria-label={t("Section for this car", "قسم العربية دي")}>
          {sections.map(x => <button key={x.id} type="button" aria-pressed={c.section === x.id} disabled={busy || c.section === x.id}
            onClick={() => void run({ action: "visit.section", kind: c.guest ? "guest" : "ticket", id: c.guest?.id ?? c.ticket!.id, sectionId: x.id }, t(`Moved to ${name(x)}`, `اتنقلت ${name(x)}`))}>{name(x)}</button>)}
        </div>}
          </li>;
        })}
      </ul>}

    {current && action && <div className="station-dock">
      {undo && <button type="button" className="station-undo" disabled={busy} onClick={async () => { if (await run(undo.command, t("Returned", "رجعت"))) setUndo(undefined); }}><Undo2 size={16} aria-hidden /> {undo.label}</button>}
      {action.hint && <p className="station-hint">{action.hint}</p>}
      <button type="button" className="btn primary station-go" disabled={busy || !action.command} onClick={() => void move()}>
        {busy ? <Loader2 className="spin" size={22} aria-hidden /> : null}
        <span className="station-go-id" dir="auto">{carRef(t, current)}</span>
        <span>{action.text}</span>
      </button>
    </div>}
  </section>;
}
