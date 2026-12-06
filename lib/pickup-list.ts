// The Pickup screen's order and car search. Pure, so it is unit tested.
import { code } from "./model.ts";
import { serviceSince } from "./operations.ts";
import { searchVisits, type Visit } from "./shift-board.ts";
import { PICKUP } from "./stations.ts";
import { digits } from "./vehicle.ts";
import { vehicleName, vehicleQuery } from "./vehicle-catalog.ts";

export type PickupCar = Visit & { at: string };

/** The number on the customer's phone. A started car always has a ticket. */
export const pickupNumber = (car: PickupCar) => car.ticket ? code(car.ticket.number) : car.number;

/**
 * Ready cars first, then cars in the wash; first come, first served in each, by the clock the card
 * timer shows. Moving a ready car back to the wash does not change that clock, so it keeps its place.
 */
export function sortPickup(cars: readonly PickupCar[]) {
  const since = (c: PickupCar) => c.ticket ? serviceSince(c.ticket) : c.since;
  return [...cars].sort((a, b) => Number(b.at === PICKUP) - Number(a.at === PICKUP)
    || since(a) - since(b) || (a.ticket?.number ?? 0) - (b.ticket?.number ?? 0));
}

/** What a customer at the counter can tell: their number, mobile, plate, car or name. Order is kept. */
export function searchPickup(cars: readonly PickupCar[], query: string) {
  if (!query.trim()) return [...cars];
  // Without the guest row only the number shown on the card matches, never the reception W- number.
  const found = new Set(searchVisits(cars.map(c => ({ ...c, guest: undefined, number: pickupNumber(c) })), query).map(v => v.id));
  // Models are stored in English and shown in Arabic; both are searched, spelling marks ignored.
  const model = vehicleQuery(query);
  // A masked mobile (a paired phone that isn't the signed-in pickup phone) has only the last 3 digits ("•••877"), so a whole mobile is matched by its end.
  const typed = digits(query).replace(/[\s\-()+]/g, ""), mobile = /^\d{10,}$/.test(typed);
  return cars.filter(c => found.has(c.id) || (mobile && c.phone?.startsWith("•") && typed.endsWith(c.phone.slice(-3))) || (model.length >= 2
    && [c.carModel, vehicleName(c.carModel, true)].some(name => name && vehicleQuery(name).includes(model))));
}
