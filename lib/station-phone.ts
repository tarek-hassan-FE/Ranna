// Paired station phones: what a phone may see and do. Pure, so it is unit tested;
// tokens and hashing live in lib/station-phone-server.ts.
import type { Command, Guest, Ticket, Workspace } from "./model.ts";
import { activeEmployees, employeeOnShift } from "./vehicle.ts";
import { publicCatalog } from "./service-packages.ts";
import { amountDue, type VisitCoverage } from "./wash-passes.ts";
import { cairoBoundary, cairoDate, cairoMinutes } from "./cairo-time.ts";
import { allStations, deviceLive, nextStation, previousStation, stationOf, stationsServedBy, MVP_STATIONS, PICKUP, worksAt, RECEPTION, WASH, type StationDevice } from "./stations.ts";

export type PhoneSession = { workspace: string; device: string; exp: number; worker?: string; workerExp?: number };
/** A station QR stays scannable (and its pairing alive) for at least this long. */
export const PAIR_HOURS = 12;

/** End of the active shift when there is one, otherwise the end of the Cairo day. */
export function shiftEnd(s: Workspace, now = Date.now()) {
  const shift = s.shifts?.find(x => x.id === s.business.rotation?.shiftId && !x.archivedAt);
  if (shift) {
    const end = Number(shift.end.slice(0, 2)) * 60 + Number(shift.end.slice(3, 5));
    const left = (end - cairoMinutes(now) + 1440) % 1440 || 1440;
    return Math.floor(now / 60000) * 60000 + left * 60000;
  }
  return cairoBoundary(cairoDate(now), true);
}
export const pairingEnd = (s: Workspace, choice: "shift" | "7" | "30", now = Date.now()) =>
  Math.max(choice === "shift" ? shiftEnd(s, now) : now + Number(choice) * 86400000, now + PAIR_HOURS * 3600000);

export function liveDevice(s: Workspace, id: string, now = Date.now()) {
  const device = s.stationDevices?.find(d => d.id === id);
  // A phone paired to a station that is hidden now (a middle station under MVP_STATIONS) stops working.
  return deviceLive(device, now) && s.business.stations?.enabled && allStations(s).some(x => x.id === device.station) ? device : undefined;
}
/** Workers a phone can sign in as: on the active shift, not archived. */
export const phoneWorkers = (s: Workspace) => activeEmployees(s).filter(e => employeeOnShift(s, e));

const linked = (s: Workspace, g?: Guest, t?: Ticket) => ({
  guest: g ?? (t ? s.guests.find(x => x.ticketId === t.id) : undefined),
  ticket: t ?? (g?.ticketId ? s.tickets.find(x => x.id === g.ticketId) : undefined),
});
const masked = (phone?: string) => phone ? "•••" + phone.slice(-3) : undefined;
// The services chosen for a car. Prices and the guest's instructions are kept only where a card shows them.
const services = (x: Ticket["services"], priced: boolean, noted = false) => x ? { items: x.items.map(i => ({ id: i.id, title: i.title, icon: i.icon, price: priced ? i.price : 0 })), total: priced ? x.total : 0, currency: x.currency, note: noted ? x.note : "" } : undefined;
const policy = (x: { policyRequired?: boolean; policyReceipt?: unknown }) => x.policyRequired && !x.policyReceipt ? { policyRequired: true } : {};

/**
 * Only the cars at this phone's station: no names or members. Once a worker is signed in, the pickup phone
 * (which hands cars over and collects payment) gets full mobiles and service prices, and the reception phone
 * gets the service prices and notes of the cars still waiting to start.
 */
export function phoneWorkspace(s: Workspace, device: StationDevice, signedIn = true): Workspace {
  const guests: Guest[] = [], tickets: Ticket[] = [];
  const counter = signedIn && worksAt(device.station, PICKUP);
  const mobile = (phone?: string) => counter ? phone : masked(phone);
  const add = (g?: Guest, t?: Ticket) => {
    // A car still in the reception line is a card on the reception phone.
    const desk = Boolean(g && signedIn && worksAt(device.station, RECEPTION) && stationOf(s, g, t) === RECEPTION);
    if (g && !guests.some(x => x.id === g.id)) guests.push({
      id: g.id, number: g.number, name: "", size: 1, status: g.status, createdAt: g.createdAt, calledAt: g.calledAt, queueOrder: g.queueOrder,
      keysHandedOver: g.keysHandedOver, ticketId: g.ticketId, sectionId: g.sectionId, carModel: g.carModel, plate: g.plate,
      phone: mobile(g.phone), services: services(g.services, counter || desk, desk), ...(desk && g.note ? { note: g.note } : {}), readyAt: g.readyAt, ...policy(g),
    });
    if (t && !tickets.some(x => x.id === t.id)) tickets.push({
      id: t.id, number: t.number, name: "", reference: "", note: "", status: t.status, createdAt: t.createdAt, detailsConfirmedAt: t.detailsConfirmedAt, readyAt: t.readyAt, guestId: t.guestId,
      sectionId: t.sectionId, stationId: t.stationId, stations: t.stations?.map(({ by: _by, ...x }) => x), carModel: t.carModel, plate: t.plate,
      phone: mobile(t.phone), services: services(t.services, counter), acknowledgedAt: t.acknowledgedAt, ...policy(t),
    });
  };
  // Registered cars wait at reception; service stations see that line because the first
  // station of a car's route starts it (and needs the line order to follow the queue).
  const served = stationsServedBy(device.station);
  // MVP: the reception phone also gets the cars in the wash, read only, so it can still show the
  // tracking QR of a car it just registered (registering starts the wash at once).
  const sees = (at?: string) => Boolean(at && (served.includes(at)
    || (!MVP_STATIONS && at === RECEPTION && !worksAt(device.station, PICKUP))
    || (MVP_STATIONS && at === WASH && worksAt(device.station, RECEPTION))));
  for (const g of s.guests) { const { ticket } = linked(s, g); if (sees(stationOf(s, g, ticket))) add(g, ticket); }
  for (const t of s.tickets) if (!t.guestId && sees(stationOf(s, undefined, t))) add(undefined, t);
  return {
    business: {
      type: s.business.type, name: s.business.name, nameAr: s.business.nameAr, branch: s.business.branch, pickup: "", waitlist: true, loyalty: false, target: 0, configured: true, stations: s.business.stations,
      // Reception phones register cars, so they get the public menu guests already see at check-in.
      ...(worksAt(device.station, RECEPTION) && s.business.servicesEnabled ? { servicesEnabled: true, services: publicCatalog(s.business.services) } : {}),
      // The guest confirms a center policy before the wash can start; reception only needs to know there is one.
      ...(worksAt(device.station, RECEPTION) && s.business.placePolicy ? { placePolicy: s.business.placePolicy } : {}),
    },
    employees: phoneWorkers(s).map(e => ({ id: e.id, name: e.name, order: e.order, availability: "available" as const, ...(e.pinHash ? { hasPin: true } : {}) })),
    tickets, guests, members: [], activities: [], requests: [], nextTicket: 0, nextGuest: 0,
  };
}

/** Only a reception phone may reopen a private tracking link, and only for a car it can already see. */
export function phoneTrackingGuest(s: Workspace, device: StationDevice, id: string): Guest {
  const guest = worksAt(device.station, RECEPTION) && phoneWorkspace(s, device).guests.some(g => g.id === id) ? s.guests.find(g => g.id === id) : undefined;
  if (!guest) throw new Error("This car is not at your station. العربية دي مش في محطتك.");
  return guest;
}

/** The amount to collect per car (piastres), for the pickup phone alone: it can't see wash pass coverage itself. */
export function phoneAmounts(s: Workspace, device: StationDevice, coverage: Record<string, VisitCoverage> = {}): Record<string, number | null> {
  if (!worksAt(device.station, PICKUP)) return {};
  const seen = new Set(phoneWorkspace(s, device).tickets.map(t => t.id));
  return Object.fromEntries(s.tickets.flatMap(t => {
    const due = seen.has(t.id) ? amountDue(t, coverage[t.id]) : undefined;
    return due === undefined ? [] : [[t.id, due]];
  }));
}

/**
 * The command a phone may send, with the signed-in worker filled in by the server.
 * Throws when the car is not at this phone's station.
 */
export function phoneCommand(s: Workspace, device: StationDevice, command: Command, worker?: string): Command {
  const at = (g?: Guest, t?: Ticket) => { const l = linked(s, g, t); return stationOf(s, l.guest, l.ticket); };
  const deny = () => { throw new Error("This car is not at your station. العربية دي مش في محطتك."); };
  switch (command.action) {
    case "station.advance": {
      const g0 = command.kind === "guest" ? s.guests.find(x => x.id === command.id) : undefined;
      // The first station of a car's route starts it from the reception line.
      const starts = command.from === RECEPTION && g0 && nextStation(s, g0, RECEPTION) === device.station;
      if (!stationsServedBy(device.station).includes(command.from) && !starts) deny();
      const g = command.kind === "guest" ? s.guests.find(x => x.id === command.id) : undefined;
      const t = command.kind === "ticket" ? s.tickets.find(x => x.id === command.id) : undefined;
      if (at(g, t) !== command.from) deny();
      const { by: _ignored, ...rest } = command;
      return { ...rest, ...(worker ? { by: worker } : {}) };
    }
    case "station.back": {
      const t = s.tickets.find(x => x.id === command.id);
      if (!t || previousStation(s, t, command.from) !== device.station) deny();
      return command;
    }
    case "ticket.status": {
      // Undo of "ready" from the last service station returns the car to this station.
      // MVP: the pickup phone undoes its own "ready" tap, wherever the car was washed.
      const t = s.tickets.find(x => x.id === command.id);
      if (command.status !== "preparing" || t?.status !== "ready" || !(MVP_STATIONS ? worksAt(device.station, PICKUP) : t.stationId === device.station)) deny();
      return command;
    }
    case "guest.create": {
      // Reception phones register cars exactly like reception staff do in My shift.
      if (!worksAt(device.station, RECEPTION)) deny();
      return command;
    }
    case "guest.keysReceived": {
      const g = s.guests.find(x => x.id === command.id);
      if (!g || at(g) !== RECEPTION || (!worksAt(device.station, RECEPTION) && nextStation(s, g, RECEPTION) !== device.station)) deny();
      return command;
    }
    default: throw new Error("Station phones can only move cars. موبايل المحطة بينقل العربيات بس.");
  }
}
