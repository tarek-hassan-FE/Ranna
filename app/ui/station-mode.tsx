"use client";
import { vehicleName } from "../../lib/vehicle-catalog";
import "./station-mode.css";
import { useEffect, useMemo, useState } from "react";
import { CarFront, Clock3, Loader2, Search, Undo2, UserRound } from "lucide-react";
import type { Command, Workspace } from "../../lib/model";
import { SettingsTitle } from "./settings-help";
import { shiftVisits, searchVisits, type Visit } from "../../lib/shift-board";
import { activeEmployees, canStartVisit, employeeOnShift } from "../../lib/vehicle";
import { allStations, defaultStationConfig, nextStation, previousStation, sectionOf, stationOf, stationSince, stationsOn, PICKUP, RECEPTION, type StationLabel } from "../../lib/stations";

type T = (en: string, ar: string) => string;
type Run = (cmd: Command, success?: string) => Promise<Workspace | null>;
type Props = { state: Workspace; t: T; run: Run; busy: boolean; role?: string; go?: (view: "settings-stations") => void };
type Undo = { label: string; command: Command };

// Device preferences: a phone mounted at one station stays on it between visits.
const keys = { station: "ranna:station", section: "ranna:station-section", worker: "ranna:station-worker" };
const remember = (key: string, value: string) => { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* private mode */ } };
const recall = (key: string) => { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } };
const minutes = (since: number) => Math.max(0, Math.floor((Date.now() - since) / 60000));

type Car = Visit & { station: string; section?: string };

export default function StationMode({ state, t, run, busy, role, go }: Props) {
  const manager = role === "owner" || role === "admin";
  const [station, setStation] = useState(RECEPTION);
  const [section, setSection] = useState("");
  const [worker, setWorker] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [undo, setUndo] = useState<Undo>();
  useEffect(() => { setStation(recall(keys.station) || RECEPTION); setSection(recall(keys.section)); setWorker(recall(keys.worker)); }, []);
  useEffect(() => { if (!undo) return; const id = window.setTimeout(() => setUndo(undefined), 10000); return () => window.clearTimeout(id); }, [undo]);

  const name = (x: StationLabel | undefined) => x ? t(x.en || x.ar, x.ar) : "";
  const stations = allStations(state);
  const label = (id: string | undefined) => name(stations.find(x => x.id === id));
  const sections = state.business.stations?.sections ?? [];
  const team = activeEmployees(state).filter(e => employeeOnShift(state, e));
  const cars: Car[] = useMemo(() => shiftVisits(state).flatMap(v => {
    const at = stationOf(state, v.guest, v.ticket);
    return at ? [{ ...v, station: at, section: sectionOf(state, v.guest ?? v.ticket ?? {}) }] : [];
  }), [state]);

  if (!stationsOn(state)) return <section className="station-mode station-setup">
    <h1>{t("Station mode", "وضع المحطات")}</h1>
    <p>{t("Set a phone to one station: Reception, Interior, Exterior or Pickup. It shows only the cars at that station with one big button to move each car on.",
      "خلّي كل موبايل على محطة: الاستقبال أو الداخلي أو الخارجي أو التسليم. يظهر عليه بس العربيات اللي عنده، وزرار واحد كبير ينقل العربية للمحطة اللي بعدها.")}</p>
    {manager ? <div className="station-setup-actions">
      <button type="button" className="btn primary" disabled={busy} onClick={() => void run({ action: "stations.configure", config: { ...defaultStationConfig(), ...state.business.stations, enabled: true } }, t("Station mode is on", "وضع المحطات اشتغل"))}>{t("Turn on with Interior and Exterior", "شغّله بالداخلي والخارجي")}</button>
      {go && <button type="button" className="btn secondary" onClick={() => go("settings-stations")}>{t("Customize stations", "عدّل المحطات")}</button>}
    </div> : <p className="station-muted">{t("Ask the manager to turn on station mode.", "اطلب من المدير يشغّل وضع المحطات.")}</p>}
  </section>;

  const inSection = (c: Car) => !section || c.section === section;
  const here = searchVisits(cars.filter(c => c.station === station && inSection(c)), query) as Car[];
  const current = here.find(c => c.id === selected) ?? here[0];
  const chooseStation = (id: string) => { setStation(id); remember(keys.station, id); setSelected(""); setUndo(undefined); };
  const by = team.some(e => e.id === worker) ? worker : undefined;

  const plan = (c: Car): { text: string; command?: Command; done?: string; hint?: string; undo?: (next: Workspace) => Undo | undefined } => {
    const g = c.guest, ticket = c.ticket;
    if (c.station === RECEPTION && g) {
      if (g.keysHandedOver !== true) return { text: t("Car received", "استلمت العربية"), command: { action: "guest.keysReceived", id: g.id }, done: t("Car received", "اتسجّل استلام العربية") };
      if (g.policyRequired && !g.policyReceipt) return { text: t("Waiting for policy", "مستني تأكيد السياسة"), hint: t("Confirm the center policy from My shift first.", "أكّد سياسة المركز من ورديتي الأول.") };
      if (!canStartVisit(state, g.id)) return { text: t("Waiting for turn", "مستني دوره"), hint: t("Start the car ahead in this section first.", "ابدأ العربية اللي قبلها في القسم ده الأول.") };
      const to = nextStation(state, g, RECEPTION);
      return { text: t(`Start → ${label(to)}`, `ابدأ ← ${label(to)}`), command: { action: "station.advance", kind: "guest", id: g.id, from: RECEPTION, ...(by ? { by } : {}) }, done: t(`Sent to ${label(to)}`, `راحت ${label(to)}`) };
    }
    if (!ticket) return { text: "" };
    const kind = { kind: "ticket" as const, id: ticket.id };
    if (c.station === PICKUP) return { text: t("Hand over to customer", "سلّم العربية للعميل"), command: { action: "station.advance", ...kind, from: PICKUP, ...(by ? { by } : {}) }, done: t("Handed over", "العربية اتسلّمت") };
    if (!ticket.phone) return { text: t("Waiting for car details", "مستنية بيانات العربية"), hint: t("The customer still needs to scan the QR.", "العميل لسه محتاج يسجّل من الكود.") };
    const to = nextStation(state, ticket, c.station);
    if (to === PICKUP && ticket.policyRequired && !ticket.policyReceipt) return { text: t("Waiting for policy", "مستني تأكيد السياسة"), hint: t("Confirm the center policy from My shift first.", "أكّد سياسة المركز من ورديتي الأول.") };
    return {
      text: to === PICKUP ? t("Done → Ready for pickup", "خلصت ← جاهزة للتسليم") : t(`Done → ${label(to)}`, `خلصت ← ${label(to)}`),
      command: { action: "station.advance", ...kind, from: c.station, ...(by ? { by } : {}) },
      done: t(`${c.number} moved to ${label(to)}`, `${c.number} راحت ${label(to)}`),
      undo: () => to === PICKUP
        ? { label: t(`Return ${c.number} to ${label(c.station)}`, `رجّع ${c.number} ${label(c.station)}`), command: { action: "ticket.status", id: ticket.id, status: "preparing" } }
        : previousStation(state, ticket, to!) === c.station ? { label: t(`Return ${c.number} to ${label(c.station)}`, `رجّع ${c.number} ${label(c.station)}`), command: { action: "station.back", id: ticket.id, from: to! } } : undefined,
    };
  };
  const action = current ? plan(current) : undefined;
  const move = async () => {
    if (!current || !action?.command) return;
    if (action.command.action === "guest.keysReceived" && !confirm(t("Confirm you physically received this car and its keys.", "أكّد إنك استلمت العربية والمفتاح فعلاً."))) return;
    const next = await run(action.command, action.done);
    if (next) { setUndo(action.undo?.(next)); setSelected(""); }
  };

  return <section className="station-mode" aria-label={t("Station mode", "وضع المحطات")}>
    <header className="station-head">
      <h1>{label(station)}</h1>
      <p className="station-muted">{t(`${here.length} cars here`, `${here.length} عربية هنا`)}</p>
    </header>
    <nav className="station-tabs" aria-label={t("Choose this phone's station", "اختار محطة الموبايل ده")}>
      {stations.map(x => {
        const count = cars.filter(c => c.station === x.id && inSection(c)).length;
        return <button key={x.id} type="button" aria-pressed={x.id === station} onClick={() => chooseStation(x.id)}>
          <span>{name(x)}</span><b>{count}</b>
        </button>;
      })}
    </nav>
    <div className="station-filters">
      {sections.length > 1 && <label>{t("Section", "القسم")}
        <select value={section} onChange={e => { setSection(e.target.value); remember(keys.section, e.target.value); setSelected(""); }}>
          <option value="">{t("All sections", "كل الأقسام")}</option>
          {sections.map(x => <option key={x.id} value={x.id}>{name(x)}</option>)}
        </select>
      </label>}
      {team.length > 0 && <label><span><UserRound size={14} aria-hidden /> {t("Who is working here?", "مين شغال هنا؟")}</span>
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
          const next = c.station === PICKUP ? undefined : nextStation(state, c.ticket ?? c.guest ?? {}, c.station);
          return <li key={c.id}>
            <button type="button" className="station-car" aria-pressed={chosen} onClick={() => setSelected(c.id)}>
              <span className="station-car-id" dir="ltr">{c.number}</span>
              <span className="station-car-vehicle">{c.plate && <b className="station-plate" dir="auto">{c.plate}</b>}{c.carModel && <span>{vehicleName(c.carModel, t("en", "ar") === "ar")}</span>}</span>
              <span className="station-car-meta">
                <span><Clock3 size={14} aria-hidden /> {t(`${mins} min here`, `${mins} د هنا`)}</span>
                {sections.length > 1 && c.section && <span className={`station-section is-${c.section}`}>{name(sections.find(x => x.id === c.section))}</span>}
                {next && <span>{t(`Next: ${label(next)}`, `بعدها: ${label(next)}`)}</span>}
              </span>
              {c.ticket?.services?.items.length || c.guest?.services?.items.length ? <span className="station-services">{(c.ticket?.services ?? c.guest?.services)!.items.map(i => i.title).join(" · ")}</span> : null}
            </button>
            {chosen && c.section && sections.length > 1 && (manager || role === "cashier" || role === "counter" || role === "operator") && c.station !== PICKUP &&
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
        <span className="station-go-id" dir="ltr">{current.number}</span>
        <span>{action.text}</span>
      </button>
    </div>}
  </section>;
}

type Draft = { enabled: boolean; sections: StationLabel[]; stations: StationLabel[]; routes: Record<string, string[]> };
const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;

/** Owner/admin settings: sections, the middle stations and which stations each service needs. */
export function StationSettings({ state, t, run, busy }: Omit<Props, "go" | "role">) {
  const saved = state.business.stations;
  const [draft, setDraft] = useState<Draft>(() => structuredClone(saved ?? { ...defaultStationConfig(), enabled: false }));
  const services = state.business.services?.items.filter(i => i.active) ?? [];
  const edit = (change: (d: Draft) => void) => setDraft(d => { const next = structuredClone(d); change(next); return next; });
  const list = (key: "sections" | "stations", title: string, placeholder: [string, string]) => <fieldset>
    <legend>{title}</legend>
    {key === "stations" && <p className="station-fixed">{t("Reception is always first and Pickup always last.", "الاستقبال دايماً أول محطة والتسليم دايماً آخر محطة.")}</p>}
    {draft[key].map((x, i) => <div className="station-row" key={x.id}>
      <label>{t("Arabic name", "الاسم بالعربي")}<input required maxLength={30} value={x.ar} placeholder={placeholder[1]} onChange={e => edit(d => { d[key][i].ar = e.target.value; })} /></label>
      <label>{t("English name", "الاسم بالإنجليزي")}<input maxLength={30} dir="ltr" value={x.en} placeholder={placeholder[0]} onChange={e => edit(d => { d[key][i].en = e.target.value; })} /></label>
      <div className="station-row-actions">
        {key === "stations" && <button type="button" className="btn secondary" disabled={i === 0} aria-label={t(`Move ${x.en || x.ar} earlier`, `قدّم ${x.ar}`)} onClick={() => edit(d => { [d.stations[i - 1], d.stations[i]] = [d.stations[i], d.stations[i - 1]]; })}>↑</button>}
        <button type="button" className="btn secondary" disabled={draft[key].length === 1} onClick={() => edit(d => {
          const [removed] = d[key].splice(i, 1);
          if (key === "stations") for (const id of Object.keys(d.routes)) { d.routes[id] = d.routes[id].filter(s => s !== removed.id); if (!d.routes[id].length) delete d.routes[id]; }
        })}>{t("Remove", "شيل")}</button>
      </div>
    </div>)}
    {draft[key].length < 6 && <button type="button" className="btn secondary" onClick={() => edit(d => { d[key].push({ id: newId(key === "stations" ? "st" : "sec"), ar: "", en: "" }); })}>{key === "stations" ? t("Add a station", "ضيف محطة") : t("Add a section", "ضيف قسم")}</button>}
  </fieldset>;
  const save = () => run({ action: "stations.configure", config: { ...draft, routes: Object.fromEntries(Object.entries(draft.routes).filter(([id]) => services.some(s => s.id === id))) } }, t("Stations saved", "اتحفظت المحطات"));
  return <form className="station-settings" onSubmit={e => { e.preventDefault(); void save(); }}>
    <SettingsTitle title={t("Station mode", "وضع المحطات")} topic="stations" t={t} />
    <label className="station-enable"><input type="checkbox" checked={draft.enabled} onChange={e => edit(d => { d.enabled = e.target.checked; })} />
      <span><b>{t("Use station mode", "شغّل وضع المحطات")}</b><br /><small>{t("Each phone is set to one station and moves cars on with one button. My shift keeps working as before.", "كل موبايل على محطة وبينقل العربيات بزرار واحد. ورديتي بتفضل شغالة زي ما هي.")}</small></span>
    </label>
    {list("sections", t("Sections", "الأقسام"), ["VIP", "VIP"])}
    {list("stations", t("Service stations", "محطات الخدمة"), ["Interior", "الداخلي"])}
    {services.length > 0 && <fieldset>
      <legend>{t("Which stations does each service need?", "كل خدمة بتعدّي على أنهي محطات؟")}</legend>
      <p className="station-fixed">{t("A car follows the stations its services need. If a service is not set, the car goes through every station.", "العربية بتمشي على المحطات اللي خدماتها محتاجاها. لو الخدمة مش متحددة، العربية بتعدّي على كل المحطات.")}</p>
      <div className="station-routes">{services.map(service => {
        const route = draft.routes[service.id] ?? draft.stations.map(x => x.id);
        return <div className="station-route" key={service.id}><b>{service.title}</b><div>{draft.stations.map(x =>
          <label key={x.id}><input type="checkbox" checked={route.includes(x.id)} disabled={route.length === 1 && route.includes(x.id)} onChange={e => edit(d => {
            const next = e.target.checked ? [...route, x.id] : route.filter(id => id !== x.id);
            if (next.length === d.stations.length) delete d.routes[service.id]; else d.routes[service.id] = d.stations.map(s => s.id).filter(id => next.includes(id));
          })} />{x.ar || x.en || t("New station", "محطة جديدة")}</label>)}</div></div>;
      })}</div>
    </fieldset>}
    <div><button type="submit" className="btn primary" disabled={busy}>{t("Save stations", "احفظ المحطات")}</button></div>
  </form>;
}
