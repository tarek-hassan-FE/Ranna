import { z } from "./validation.ts";
import type { Guest, Ticket, Workspace } from "./model.ts";

// Station mode: a car moves Reception -> service stations (route) -> Pickup.
// Reception and Pickup are fixed ends that map onto the existing stages
// (waiting/called and ready). Only the middle stations are configured.
// Without a saved, enabled config the workspace behaves exactly as before.
export const RECEPTION = "reception";
export const PICKUP = "pickup";
/** One paired phone that does both jobs: registers cars at reception and hands them over at pickup. */
export const BOTH = "both";
/** True when a phone set to `station` works the fixed end `end` (reception or pickup). */
export const worksAt = (station: string | undefined, end: string) => station === end || station === BOTH;
/** The one implicit step between reception and pickup while MVP_STATIONS is on: the car is in the wash. */
export const WASH = "wash";
/**
 * MVP: only Reception and Pickup are offered. Reception registers a car and its wash starts at once;
 * the Pickup phone marks it ready, then handed off. Middle (service) stations and per-service routes
 * are hidden, not deleted: saved configs keep them and they come back when this is set to false.
 */
export let MVP_STATIONS = true;
/** Tests only: exercises the hidden middle-station flow. */
export function setMvpStations(on: boolean) { MVP_STATIONS = on; }
const stationId = z.string().regex(/^[a-z0-9-]{1,40}$/).refine(id => id !== RECEPTION && id !== PICKUP && id !== WASH && id !== BOTH, "Reserved station id");
const label = { ar: z.string().trim().min(1).max(30), en: z.string().trim().max(30) };
const unique = (items: { id: string }[]) => new Set(items.map(i => i.id)).size === items.length;

export const stationConfigSchema = z.strictObject({
  enabled: z.boolean(),
  sections: z.array(z.strictObject({ id: stationId, ...label })).min(1).max(6).refine(unique, "Duplicate section"),
  // May be empty: with MVP_STATIONS only the fixed ends are used.
  stations: z.array(z.strictObject({ id: stationId, ...label })).min(0).max(6).refine(unique, "Duplicate station"),
  // Service id -> the service stations it needs. Services not listed use every station.
  routes: z.record(z.string().uuid(), z.array(stationId).min(1).max(6)).default({}),
}).refine(c => Object.values(c.routes).every(r => r.every(id => c.stations.some(x => x.id === id))), "A route uses a station that does not exist");
export type StationConfig = z.output<typeof stationConfigSchema>;
export type StationLabel = { id: string; ar: string; en: string };
// One stay at a service station, kept on the ticket and copied into visit history
// for owner insights. `name` is the Arabic name at the time, so renaming later does not
// rewrite history. `by` is the worker who finished the station, when the phone recorded one.
export type StationSpan = { id: string; name: string; startedAt: number; endedAt?: number; by?: string };
export function enterStation(s: Workspace, ticket: Ticket, id: string, now: number) {
  const name = id === WASH ? fixedStations.wash.ar : s.business.stations?.stations.find(x => x.id === id)?.ar ?? id;
  ticket.stationId = id;
  ticket.stations = [...(ticket.stations ?? []), { id, name, startedAt: now }].slice(-30);
}
export function leaveStation(ticket: Ticket, now: number, by?: string) {
  const open = ticket.stations?.findLast(x => x.endedAt === undefined);
  if (open) { open.endedAt = now; if (by) open.by = by; }
}

// A phone paired to one station by QR. Only hashes of pairing codes are stored.
// "phone" codes work once within 10 minutes; "wall" codes are printed and need a worker PIN.
export type StationDevice = { id: string; station: string; label: string; kind: "phone" | "wall"; createdAt: number; expiresAt: number; codeHash?: string; codeExpiresAt?: number; passwordHash?: string; pairedAt?: number; revokedAt?: number };
export const deviceLive = (d: StationDevice | undefined, now = Date.now()): d is StationDevice => Boolean(d && !d.revokedAt && d.expiresAt > now);
const hash = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const deviceCreateSchema = { id: z.string().uuid(), station: z.string().max(40), label: z.string().trim().min(1).max(40), kind: z.enum(["phone", "wall"]), expiresAt: z.number().int().positive(), codeHash: hash, codeExpiresAt: z.number().int().positive().optional(), passwordHash: hash.optional() };
export const pinHashSchema = hash;

export const defaultStationConfig = (): StationConfig => ({
  enabled: true,
  sections: [{ id: "normal", ar: "عادي", en: "Normal" }],
  stations: [{ id: "interior", ar: "الداخلي", en: "Interior" }, { id: "exterior", ar: "الخارجي", en: "Exterior" }],
  routes: {},
});

export const stationsOn = (s: Workspace) => Boolean(s.business.stations?.enabled && isVehicle(s));
const isVehicle = (s: Workspace) => s.business.type === "car_wash" || s.business.type === "car_detailing";
export const fixedStations = { reception: { id: RECEPTION, ar: "الاستقبال", en: "Reception" }, wash: { id: WASH, ar: "في الغسيل", en: "In the wash" }, pickup: { id: PICKUP, ar: "التسليم", en: "Pickup" }, both: { id: BOTH, ar: "الاستقبال والتسليم", en: "Reception + Pickup" } };

/** Every station a phone can be set to, in walking order, including the fixed ends. With MVP_STATIONS, only the ends. */
export function allStations(s: Workspace): StationLabel[] {
  return [fixedStations.reception, ...(MVP_STATIONS ? [] : s.business.stations?.stations ?? []), fixedStations.pickup, ...(MVP_STATIONS ? [fixedStations.both] : [])];
}
/**
 * Where a phone set to `station` works. With MVP_STATIONS the Pickup phone also has the cars in
 * the wash (it marks them ready); every other phone works only its own station.
 */
export const stationsServedBy = (station: string) => MVP_STATIONS && station === PICKUP ? [WASH, PICKUP] : MVP_STATIONS && station === BOTH ? [RECEPTION, WASH, PICKUP] : [station];
// VIP is run as its own branch, so a VIP section (the old default) is never offered or shown.
// Saved configs and visits keep it; visits in it simply count as the first section.
const vipSection = (x: StationLabel) => x.id === "vip" || /\bvip\b/i.test(`${x.ar} ${x.en}`);
export const visibleSections = (sections: readonly StationLabel[] = []) => sections.filter(x => !vipSection(x));
/** Sections reception can choose and staff see. Fewer than two means sections are not shown at all. */
export const sectionsOf = (s: Workspace) => visibleSections(s.business.stations?.sections);
/** Section for a visit; unknown, hidden or missing ids fall back to the first section. */
export function sectionOf(s: Workspace, entry: { sectionId?: string }) {
  const sections = sectionsOf(s);
  return sections.find(x => x.id === entry.sectionId)?.id ?? sections[0]?.id;
}
/** Service stations this visit passes through, in configured order. */
export function routeOf(s: Workspace, entry: Pick<Ticket, "services"> | Pick<Guest, "services">): string[] {
  // MVP: no configured service stations; a started car is simply in the wash until pickup.
  if (MVP_STATIONS) return [WASH];
  const config = s.business.stations;
  if (!config) return [];
  const all = config.stations.map(x => x.id);
  const items = entry.services?.items ?? [];
  if (!items.length || items.some(i => !config.routes[i.id])) return all;
  const needed = new Set(items.flatMap(i => config.routes[i.id]));
  const route = all.filter(id => needed.has(id));
  return route.length ? route : all;
}
/** Where an active vehicle visit is now, or undefined when it is not in a station. */
export function stationOf(s: Workspace, guest: Guest | undefined, ticket: Ticket | undefined): string | undefined {
  if (guest && (guest.status === "waiting" || guest.status === "called")) return RECEPTION;
  if (!ticket) return undefined;
  if (ticket.status === "ready") return PICKUP;
  if (ticket.status !== "preparing") return undefined;
  const route = routeOf(s, ticket);
  return route.includes(ticket.stationId ?? "") ? ticket.stationId : route[0];
}
/** The station after `from` for this visit. */
export function nextStation(s: Workspace, ticketOrGuest: Pick<Ticket, "services">, from: string): string | undefined {
  const path = [RECEPTION, ...routeOf(s, ticketOrGuest), PICKUP];
  const at = path.indexOf(from);
  return at < 0 ? undefined : path[at + 1];
}
export function previousStation(s: Workspace, ticket: Pick<Ticket, "services">, from: string): string | undefined {
  const route = routeOf(s, ticket), at = route.indexOf(from);
  return at > 0 ? route[at - 1] : undefined;
}
export const stationName = (s: Workspace, id: string | undefined, language: string) => {
  const found = [...allStations(s), fixedStations.wash].find(x => x.id === id);
  return found ? (language === "ar" ? found.ar : found.en || found.ar) : "";
};
export const sectionName = (s: Workspace, id: string | undefined, language: string) => {
  const found = sectionsOf(s).find(x => x.id === id);
  return found ? (language === "ar" ? found.ar : found.en || found.ar) : "";
};
/** When the visit arrived at its current station. */
export function stationSince(guest: Guest | undefined, ticket: Ticket | undefined, station: string): number {
  if (station === RECEPTION) return guest?.createdAt ?? ticket?.createdAt ?? 0;
  if (station === PICKUP) return ticket?.readyAt ?? ticket?.createdAt ?? 0;
  const arrived = ticket?.stations?.findLast(m => m.id === station)?.startedAt;
  return arrived ?? ticket?.createdAt ?? 0;
}
export function validateStationConfig(s: Workspace, config: StationConfig) {
  const services = new Set(s.business.services?.items.map(i => i.id) ?? []);
  const unknown = Object.keys(config.routes).filter(id => !services.has(id));
  if (unknown.length) throw new Error("A route uses a service that is no longer on the menu. حدّث الخدمات الأول.");
}
