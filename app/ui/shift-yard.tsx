"use client";

import { Loader2, X } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Command, Workspace } from "../../lib/model";
import { nextAction, type Abilities, type Stage, type Visit } from "../../lib/shift-board";
import { StartService } from "./shift-team";
import {
  initialYardRows, spotKey, YardScene, YardVehicle, yardAisleOffset, yardCapacity, yardDefaultHeight,
  yardExit, yardHeight, yardPoint, yardSpine, yardWidth, yardZones,
  type Spot, type YardPoint, type YardRows, type YardZone,
} from "./shift-yard-scene";
import "./shift-yard.css";

type Translate = (en: string, ar: string) => string;
type Parked = { visit: Visit; spot: Spot };
type Layout = { signature: string; parked: Map<string, Parked>; rows: YardRows; leaving: Parked[] };

// The yard mirrors the board's three columns: called cars wait at the front of the Waiting zone.
const zoneOf = ({ stage }: Visit): YardZone => stage === "ready" ? "ready" : stage === "in_service" ? "wash" : "waiting";

/**
 * Places every active visit in its stage's zone. Cars keep their slot until the server confirms a new stage,
 * then take the first free slot in the new zone. A car that leaves the Ready zone because it was handed over
 * (here, on the board or on another device) drives out through the exit instead of vanishing.
 */
function layoutVisits(previous: Layout, visits: Visit[], signature: string): Layout {
  const parked = new Map<string, Parked>();
  const taken = new Set<string>();
  const rows = { ...initialYardRows };
  for (const visit of visits) {
    const spot = previous.parked.get(visit.id)?.spot;
    if (spot?.zone !== zoneOf(visit)) continue;
    parked.set(visit.id, { visit, spot });
    taken.add(spotKey(spot));
  }
  // Called cars take the front of the Waiting zone, like the board's Waiting column.
  const arriving = [...visits].sort((a, b) => Number(b.stage === "called") - Number(a.stage === "called"));
  for (const visit of arriving) {
    if (parked.has(visit.id)) continue;
    const spot = { zone: zoneOf(visit), index: 0 };
    while (taken.has(spotKey(spot))) spot.index++;
    parked.set(visit.id, { visit, spot });
    taken.add(spotKey(spot));
  }
  const gone = [...previous.parked.values()].filter(car => car.spot.zone === "ready" && !parked.has(car.visit.id));
  const leaving = [...previous.leaving.filter(car => !parked.has(car.visit.id)), ...gone];
  for (const { spot } of [...parked.values(), ...leaving]) {
    rows[spot.zone] = Math.max(rows[spot.zone], Math.floor(spot.index / yardCapacity(spot.zone)) + 1);
  }
  return { signature, parked, rows, leaving };
}

function position(point: YardPoint, height: number) {
  return { left: `${point.x / yardWidth * 100}%`, top: `${point.y / height * 100}%` };
}

function route(from: YardPoint, to: YardPoint, exit: boolean) {
  const sourceLane = from.y + yardAisleOffset;
  const targetLane = exit ? to.y : to.y + yardAisleOffset;
  return [
    from, { x: from.x, y: sourceLane }, { x: yardSpine, y: sourceLane },
    { x: yardSpine, y: targetLane }, { x: to.x, y: targetLane }, to,
  ].filter((point, i, all) => i === 0 || point.x !== all[i-1].x || point.y !== all[i-1].y);
}

function YardCar({ visit, spot, rows, selected, dimmed, leaving, label, t, onSelect, onExit }: Parked & {
  rows: YardRows; selected: boolean; dimmed: boolean; leaving: boolean; label: string; t: Translate;
  onSelect: (visit: Visit) => void; onExit: (id: string) => void;
}) {
  const element = useRef<HTMLButtonElement>(null);
  const previous = useRef(spot);
  const height = yardHeight(rows);
  const point = leaving ? yardExit : yardPoint(spot, rows);
  const {x, y} = point;
  const {id} = visit;

  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = spot;
    const node = element.current;
    if (!node || (old.zone === spot.zone && !leaving)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || typeof node.animate !== "function") {
      if (leaving) onExit(id);
      return;
    }

    const paths = route(yardPoint(old, rows), {x, y}, leaving);
    const distance = paths.map((p, index) => index ? Math.hypot(p.x - paths[index-1].x, p.y - paths[index-1].y) : 0);
    const length = distance.reduce((a, b) => a + b, 0) || 1;
    let travelled = 0;
    const offsets = distance.map(d => (travelled += d) / length);
    const options = { duration: Math.min(2200, Math.max(700, length * 1.85)), easing: "ease-in-out" };
    const drive = node.animate(paths.map((p, index) => ({
      ...position(p, height), offset: offsets[index], opacity: leaving && index === paths.length - 1 ? 0 : 1,
    })), options);
    const turns = [{ offset: 0, transform: "rotate(0deg)" }];
    let facing = 0;
    for (let i = 1; i < paths.length - 1; i++) {
      const a = paths[i], b = paths[i+1];
      const heading = Math.atan2(b.x-a.x, a.y-b.y) * 180 / Math.PI;
      turns.push({offset: Math.max(turns.at(-1)!.offset, offsets[i]-.045), transform: `rotate(${facing}deg)`});
      facing += (heading - facing + 540) % 360 - 180;
      turns.push({offset: offsets[i], transform: `rotate(${facing}deg)`});
    }
    turns.push({offset:1, transform: `rotate(${facing}deg)`});
    const turn = node.querySelector(".yard-vehicle-art")?.animate(turns, options);
    if (leaving) drive.onfinish = () => onExit(id);
    return () => { drive.cancel(); turn?.cancel(); };
  }, [id, leaving, height, onExit, rows, spot, x, y]);

  const model = visit.carModel || t("Car", "عربية");
  const plate = visit.plate || "";
  return <button ref={element} type="button" className="yard-car" data-zone={spot.zone} data-stage={visit.stage}
    data-dimmed={dimmed || undefined} data-leaving={leaving || undefined} aria-pressed={selected}
    aria-hidden={leaving || undefined} tabIndex={leaving ? -1 : undefined}
    aria-label={[visit.number, model, plate, label].filter(Boolean).join(" · ")} style={position(point,height)}
    onClick={() => onSelect(visit)}>
    <YardVehicle />
    <span className="yard-car-tag" aria-hidden><bdi dir="ltr">{visit.number}</bdi><bdi>{plate || model}</bdi></span>
  </button>;
}

export function ShiftYard({visits, matches, state, can, busy, t, labels, act, openTicket}: {
  visits: Visit[]; matches: Set<string> | null; state: Workspace; can: Abilities; busy: boolean; t: Translate;
  labels: Record<Stage, string>;
  act: (visit: Visit, command: Command, success: string) => Promise<boolean>;
  openTicket: (visit: Visit) => void;
}) {
  const [selection, setSelection] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const saveLock = useRef(false);
  const panel = useRef<HTMLElement>(null);
  const signature = JSON.stringify(visits.map(visit => [visit.id,zoneOf(visit)]));
  const [previous, setLayout] = useState<Layout>(() => layoutVisits({signature:"",parked:new Map(),rows:initialYardRows,leaving:[]}, visits, signature));
  const layout = previous.signature === signature ? previous : layoutVisits(previous, visits, signature);
  if (layout !== previous) setLayout(layout);

  const selected = visits.find(visit => visit.id === selection);
  const action = selected ? nextAction(state, selected, can) : "none";
  const entry = selected?.guest ?? selected?.ticket;
  const pendingPolicy = Boolean(entry?.policyRequired && !entry.policyReceipt) && (action === "start" || action === "ready");
  const rows = layout.rows;
  const height = yardHeight(rows);
  const zones: Record<YardZone, Stage> = { ready: "ready", wash: "in_service", waiting: "waiting" };
  const count = (zone: YardZone) => visits.filter(visit => zoneOf(visit) === zone).length;

  const finishExit = useCallback((id: string) => setLayout(value => value.leaving.some(car => car.visit.id === id)
    ? {...value, leaving: value.leaving.filter(car => car.visit.id !== id)} : value), []);

  function select(visit: Visit) {
    if (saving) return;
    const again = visit.id === selection;
    setSelection(again ? undefined : visit.id);
    setMessage("");
    if (!again) requestAnimationFrame(() => panel.current?.focus({preventScroll:true}));
  }

  async function submit(command: Command, success: string) {
    if (!selected || busy || saveLock.current) return false;
    saveLock.current = true;
    setSaving(true);
    setMessage("");
    try {
      const saved = await act(selected, command, success);
      if (saved) setSelection(undefined);
      else setMessage(t("Not saved · check and retry", "ماتحفظش · راجع وجرّب تاني"));
      return saved;
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  const primary = (text: string, command: Command, success: string) => <button type="button" className="btn primary shift-primary"
    disabled={busy || saving} onClick={() => void submit(command, success)}>
    {saving ? <><Loader2 className="spin" size={17} aria-hidden/>{t("Saving…","بنحفظ…")}</> : text}
  </button>;
  const note = (text: string) => <p className="shift-waiting-note">{text}</p>;

  const selectedSpot = selected && layout.parked.get(selected.id)?.spot;
  // Keep the sheet clear of the car it is about: cars low in the yard get the sheet at the top.
  const sheetPlace = selectedSpot && yardPoint(selectedSpot, rows).y > height / 2 ? "top" : "bottom";
  const cars = [...visits.map(visit => ({visit,spot:layout.parked.get(visit.id)!.spot})), ...layout.leaving];
  return <section className="shift-yard" aria-label={t("Car wash yard", "ساحة المغسلة")}>
    <div className="shift-yard-scroll">
      <div className="shift-yard-scene" dir="ltr" style={{aspectRatio:`${yardWidth} / ${height}`, "--yard-base-ratio":yardWidth/yardDefaultHeight} as CSSProperties}>
        <YardScene rows={rows}/>
        {yardZones.map(zone => {
          const first = yardPoint({zone,index:0},rows);
          return <h2 key={zone} className={`yard-zone-name stage-${zones[zone]}`} dir="auto"
            style={position({x:283, y:first.y-107},height)}><span>{labels[zones[zone]]}</span><b>{count(zone)}</b></h2>;
        })}
        {cars.map(car => <YardCar key={car.visit.id} {...car} rows={rows} t={t} label={labels[car.visit.stage]}
          selected={car.visit.id === selection} dimmed={Boolean(matches && !matches.has(car.visit.id))}
          leaving={layout.leaving.some(gone => gone.visit.id === car.visit.id)} onSelect={select} onExit={finishExit}/>)}
      </div>
    </div>
    {!visits.length && <p className="yard-empty">{t("No cars on the yard","مفيش عربيات في الساحة")}</p>}
    {selected && <section className={`yard-sheet stage-${selected.stage}`} data-place={sheetPlace} ref={panel} tabIndex={-1} aria-labelledby="yard-sheet-title">
      <div className="yard-sheet-heading">
        <h3 id="yard-sheet-title"><bdi dir="ltr">{selected.number}</bdi><span>{labels[selected.stage]}</span></h3>
        <button type="button" className="icon-button" aria-label={t("Close","اقفل")} disabled={saving}
          onClick={() => {setSelection(undefined);setMessage("");}}><X size={18} aria-hidden/></button>
      </div>
      <p className="yard-sheet-car">{selected.carModel && <b dir="auto">{selected.carModel}</b>}<span className="shift-plate" dir="auto">{selected.plate || t("No plate","بدون لوحة")}</span></p>
      {pendingPolicy ? note(t("Guest must acknowledge policy first","العميل لازم يأكّد قراءة السياسة الأول"))
        : action === "call" && selected.guest ? primary(t("Call","نادي"),{action:"guest.status",id:selected.guest.id,status:"called"},t("Customer called","اتنادى العميل"))
        : action === "start" && selected.guest ? <StartService state={state} t={t} guest={selected.guest} can={can} busy={busy || saving} working={saving} act={submit}/>
        : action === "ready" && selected.ticket ? primary(t("Mark ready","جاهزة"),{action:"ticket.status",id:selected.ticket.id,status:"ready"},t("Marked ready","العربية جاهزة"))
        : action === "handover" && selected.ticket ? primary(t("Hand over","سلّم"),{action:"ticket.status",id:selected.ticket.id,status:"collected"},t("Handed over","العربية اتسلّمت"))
        : action === "await_turn" ? note(t("Earlier cars first","العربيات اللي قبله الأول"))
        : action === "await_return" ? note(t("Waiting for guest’s keys","مستني العميل يسلّم المفتاح"))
        : action === "await_assignment" ? note(t("Waiting for a free worker","مستني موظف يفضى"))
        : action === "await_details" ? note(t("Awaiting customer details","مستنيين بيانات العميل"))
        : selected.stage === "ready" ? note(t("Ask a colleague to hand over","اطلب من زميل يسلّمها")) : null}
      {message && <p className="shift-failed" role="alert">{message}</p>}
      <button type="button" className="btn secondary" onClick={() => openTicket(selected)}>{t("Open ticket","افتح التذكرة")}</button>
    </section>}
  </section>;
}
