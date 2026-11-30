// Owner weekly summary, computed from the private reporting ledger (one row per visit).
// Pure: the route fetches visits, this file turns them into what the owner reads.
import { cairoBoundary, cairoDate } from "./cairo-time.ts";
import type { Visit } from "./reports.ts";

// Station mode keeps the service stations a car passed through (Reception and Pickup map to
// Waiting and Ready) and the car's section. When any visit in the week has stations, stage
// timings use them in place of the single "In service" stage. `by` is the worker who finished it.
export type StationSpan = { id: string; name: string; startedAt: number; endedAt?: number; by?: string };
export type InsightVisit = Visit & {
  services?: { items?: { id: string; title: string }[] } | null;
  stations?: StationSpan[] | null;
  sectionId?: string | null;
};
export type SectionLabel = { id: string; ar: string; en: string };
// Branch context the ledger doesn't hold: section labels and current employee names.
export type InsightContext = { sections?: SectionLabel[]; employees?: { id: string; name: string }[] };
export type Week = "current" | "previous";
export type StageId = "waiting" | "in_service" | "ready";

const DAY = 86400000;
// Durations past this are almost always a visit nobody closed, not real work.
export const MAX_STAGE_MINUTES = 12 * 60;

const addDays = (date: string, days: number) => new Date(Date.parse(date + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);

// Egyptian work week: Saturday to Friday, Cairo calendar days.
export function weekWindow(which: Week, now = Date.now()) {
  const today = cairoDate(now);
  const sinceSaturday = (new Date(today + "T00:00:00Z").getUTCDay() + 1) % 7;
  const start = addDays(today, -sinceSaturday - (which === "previous" ? 7 : 0));
  const end = addDays(start, 6);
  const from = cairoBoundary(start);
  const to = which === "previous" ? cairoBoundary(end, true) : now;
  // Compare with the same stretch of the week before, so a Tuesday isn't measured against a full week.
  const compareFrom = cairoBoundary(addDays(start, -7));
  const compareTo = which === "previous" ? cairoBoundary(addDays(start, -1), true) : compareFrom + (now - from);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  // Months the route has to read from the ledger (a two-week span touches at most two).
  const months = [...new Set([compareFrom, to].map(n => cairoDate(n).slice(0, 7)))];
  return { which, start, end, from, to, compareFrom, compareTo, days, months, complete: which === "previous" };
}
export type WeekWindow = ReturnType<typeof weekWindow>;

const span = (a?: number | null, b?: number | null) => {
  if (typeof a !== "number" || typeof b !== "number" || b < a) return null;
  const m = Math.round((b - a) / 60000);
  return m <= MAX_STAGE_MINUTES ? m : null;
};
const median = (values: number[]) => {
  if (!values.length) return null;
  const a = [...values].sort((x, y) => x - y);
  return Math.round((a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2);
};
const done = (v: Visit) => ["completed", "collected", "seated"].includes(v.status);
const handedOverAt = (v: Visit) => v.collectedAt ?? v.completedAt;
const hourOf = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", hourCycle: "h23" });

export function maskPhone(phone: string) {
  return phone.length <= 6 ? "•••" : phone.slice(0, 4) + "•••" + phone.slice(-3);
}

type Stage = { id: string; stage?: StageId; name?: string; minutes: number[]; longest: { minutes: number; number: number } | null };

export function weeklyInsights(all: InsightVisit[], w: WeekWindow, ctx: InsightContext = {}) {
  // Same rule as monthly reports: a visit counts once the guest's phone is confirmed.
  const inRange = (v: Visit, a: number, b: number) => v.createdAt >= a && v.createdAt <= b;
  const visits = all.filter(v => v.phone && inRange(v, w.from, w.to));
  const before = all.filter(v => v.phone && inRange(v, w.compareFrom, w.compareTo));
  const dayIndex = (n: number) => w.days.indexOf(cairoDate(n));

  const days = w.days.map(date => ({ date, cars: 0, handedOver: 0 }));
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, cars: 0 }));
  for (const v of visits) {
    const d = dayIndex(v.createdAt);
    if (d >= 0) { days[d].cars++; if (done(v)) days[d].handedOver++; }
    hours[Number(hourOf.format(v.createdAt))].cars++;
  }
  const busiest = <T extends { cars: number }>(list: T[]) => list.reduce<T | null>((a, b) => b.cars > (a?.cars ?? 0) ? b : a, null);

  // Time at each stage. Stations, when recorded, replace the single "in service" stage.
  const withStations = visits.some(v => v.stations?.length);
  const stages = new Map<string, Stage>();
  const add = (key: string, meta: Omit<Stage, "minutes" | "longest">, minutes: number | null, number: number) => {
    const s = stages.get(key) ?? { ...meta, minutes: [], longest: null };
    stages.set(key, s);
    if (minutes === null) return;
    s.minutes.push(minutes);
    if (!s.longest || minutes > s.longest.minutes) s.longest = { minutes, number };
  };
  add("waiting", { id: "waiting", stage: "waiting" }, null, 0);
  if (!withStations) add("in_service", { id: "in_service", stage: "in_service" }, null, 0);
  add("ready", { id: "ready", stage: "ready" }, null, 0);
  for (const v of visits) {
    if (v.kind === "guest") add("waiting", { id: "waiting", stage: "waiting" }, span(v.createdAt, v.serviceStartedAt), v.number);
    if (withStations) for (const st of v.stations ?? []) add("station:" + st.id, { id: st.id, name: st.name }, span(st.startedAt, st.endedAt), v.number);
    else add("in_service", { id: "in_service", stage: "in_service" }, span(v.serviceStartedAt, v.readyAt), v.number);
    add("ready", { id: "ready", stage: "ready" }, span(v.readyAt, handedOverAt(v)), v.number);
  }
  // Keep journey order: waiting first, stations in between, pickup last.
  const stageItems = [...stages.values()]
    .sort((a, b) => (a.stage === "waiting" ? -1 : a.stage === "ready" ? 1 : 0) - (b.stage === "waiting" ? -1 : b.stage === "ready" ? 1 : 0))
    .map(({ minutes, ...s }) => ({ ...s, median: median(minutes), samples: minutes.length }));
  const slowest = stageItems.filter(s => s.median !== null).reduce<typeof stageItems[number] | null>((a, b) => (b.median ?? 0) > (a?.median ?? -1) ? b : a, null);

  // Cars per day, grouped two ways: by the branch's section (station mode) and by requested service.
  type Row = { id: string; name: string; ar?: string; en?: string; cars: number; days: number[] };
  const tally = (pick: (v: InsightVisit) => { id: string; name: string }[]) => {
    const rows = new Map<string, Row>();
    for (const v of visits) {
      const d = dayIndex(v.createdAt);
      for (const e of new Map(pick(v).map(e => [e.id, e])).values()) {
        const r = rows.get(e.id) ?? { id: e.id, name: e.name, cars: 0, days: Array(7).fill(0) };
        r.name = e.name; r.cars++; if (d >= 0) r.days[d]++;
        rows.set(e.id, r);
      }
    }
    return [...rows.values()].sort((a, b) => b.cars - a.cars);
  };
  const labels = ctx.sections ?? [];
  const hasSections = visits.some(v => v.sectionId);
  // Same rule as station mode: a missing or removed section counts as the first one.
  const sectionFor = (v: InsightVisit) => labels.find(l => l.id === v.sectionId) ?? labels[0] ?? { id: v.sectionId!, ar: v.sectionId!, en: v.sectionId! };
  const sections = hasSections ? tally(v => { const l = sectionFor(v); return [{ id: l.id, name: l.ar }]; })
    .map(r => { const l = labels.find(x => x.id === r.id); return { ...r, ar: l?.ar ?? r.name, en: l?.en || l?.ar || r.name }; }) : [];
  const services = tally(v => (v.services?.items ?? []).map(i => ({ id: i.id, name: i.title })));

  // Who handled which car: the assigned employee, plus anyone who finished a station on it.
  const names = new Map((ctx.employees ?? []).map(e => [e.id, e.name]));
  const team = new Map<string, { id: string; name: string; cars: number; handedOver: number; stations: number; service: number[] }>();
  const member = (id: string, name?: string) => {
    const e = team.get(id) ?? { id, name: names.get(id) || name || "—", cars: 0, handedOver: 0, stations: 0, service: [] };
    if (name && !names.has(id)) e.name = name;
    team.set(id, e); return e;
  };
  for (const v of visits) {
    const worked = new Set<string>();
    if (v.employeeId) {
      const e = member(v.employeeId, v.employeeName); worked.add(e.id);
      if (done(v)) e.handedOver++;
      const m = span(v.serviceStartedAt, v.readyAt); if (m !== null) e.service.push(m);
    }
    for (const st of v.stations ?? []) if (st.by && st.endedAt !== undefined) { member(st.by).stations++; worked.add(st.by); }
    for (const id of worked) team.get(id)!.cars++;
  }

  // Repeat customers by phone. "Returning" means an earlier visit exists in the ledger, in any week.
  const phones = new Map<string, { name: string; visits: number; returning: boolean; last: number }>();
  for (const v of visits) {
    const c = phones.get(v.phone!) ?? { name: "", visits: 0, returning: false, last: 0 };
    c.visits++;
    c.returning ||= Boolean(v.returning);
    if (v.createdAt >= c.last) { c.last = v.createdAt; c.name = v.name || c.name; }
    phones.set(v.phone!, c);
  }
  const customers = [...phones.entries()].map(([phone, c]) => ({ phone, ...c, returning: c.returning || c.visits > 1 }));
  const returning = customers.filter(c => c.returning);

  const cars = visits.length, previousCars = before.length;
  return {
    week: { which: w.which, start: w.start, end: w.end, days: w.days, complete: w.complete },
    totals: {
      cars, handedOver: visits.filter(done).length,
      noShows: visits.filter(v => v.status === "no_show").length,
      cancelled: visits.filter(v => v.status === "cancelled").length,
      previousCars, change: previousCars ? Math.round((cars - previousCars) / previousCars * 100) : null,
    },
    days, hours,
    busiestDay: busiest(days), peakHour: busiest(hours),
    stages: { source: withStations ? "stations" as const : "stages" as const, items: stageItems, slowest: slowest?.id ?? null },
    sections, services,
    team: [...team.values()].map(({ service, ...e }) => ({ ...e, medianService: median(service) })).sort((a, b) => b.cars - a.cars || a.name.localeCompare(b.name)),
    unassigned: visits.filter(v => !v.employeeId && !v.stations?.some(st => st.by)).length,
    customers: {
      unique: customers.length, returning: returning.length, new: customers.length - returning.length,
      // Owner-only, but masked anyway: this list is read on a phone at the counter.
      regulars: returning.sort((a, b) => b.visits - a.visits || b.last - a.last).slice(0, 5)
        .map(c => ({ name: c.name, phone: maskPhone(c.phone), visits: c.visits })),
    },
  };
}
export type WeeklyInsights = ReturnType<typeof weeklyInsights>;

type T = (en: string, ar: string) => string;
// Plain lines for the top of the summary and for sharing. Never includes phone numbers or customer names.
export function weeklyHeadlines(i: WeeklyInsights, t: T, stageName: (id: string) => string) {
  const n = (v: number) => v.toLocaleString("en-GB");
  const weekday = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString(t("en-GB", "ar-EG-u-nu-latn"), { weekday: "long", timeZone: "UTC" });
  const hh = (h: number) => String(h).padStart(2, "0") + ":00";
  const lines: string[] = [];
  const { cars, handedOver, change } = i.totals;
  if (!cars) return [t("No confirmed visits yet this week.", "مفيش زيارات مؤكدة لسه الأسبوع ده.")];
  const vs = change === null ? "" : t(` (${change >= 0 ? "+" : ""}${n(change)}% vs the same days last week)`, ` (${change >= 0 ? "+" : ""}${n(change)}% عن نفس الأيام الأسبوع اللي فات)`);
  lines.push(t(`${n(cars)} cars, ${n(handedOver)} handed over${vs}.`, `${n(cars)} عربية، اتسلّم منهم ${n(handedOver)}${vs}.`));
  if (i.busiestDay && i.peakHour) lines.push(t(`Busiest day ${weekday(i.busiestDay.date)} (${n(i.busiestDay.cars)}), busiest hour ${hh(i.peakHour.hour)}–${hh((i.peakHour.hour + 1) % 24)}.`, `أزحم يوم ${weekday(i.busiestDay.date)} (${n(i.busiestDay.cars)})، وأزحم ساعة ${hh(i.peakHour.hour)}–${hh((i.peakHour.hour + 1) % 24)}.`));
  const slow = i.stages.items.find(s => s.id === i.stages.slowest);
  if (slow?.median != null) lines.push(t(`Cars spend longest in ${stageName(slow.id)}: median ${n(slow.median)} min.`, `أطول وقت العربية بتقضيه في «${stageName(slow.id)}»: وسيط ${n(slow.median)} د.`));
  if (i.sections.length > 1) lines.push(t("By section: ", "حسب القسم: ") + i.sections.map(s => `${t(s.en ?? s.name, s.ar ?? s.name)} ${n(s.cars)}`).join(t(", ", "، ")) + ".");
  const top = i.services[0];
  if (top) lines.push(t(`Most requested service: ${top.name} (${n(top.cars)}).`, `أكتر خدمة اتطلبت: ${top.name} (${n(top.cars)}).`));
  const lead = i.team[0];
  if (lead) lines.push(t(`Most cars handled: ${lead.name} (${n(lead.cars)}).`, `أكتر حد اشتغل على عربيات: ${lead.name} (${n(lead.cars)}).`));
  lines.push(t(`${n(i.customers.returning)} of ${n(i.customers.unique)} customers came back.`, `${n(i.customers.returning)} من ${n(i.customers.unique)} عميل رجعوا تاني.`));
  return lines;
}
