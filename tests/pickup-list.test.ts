import { test } from "node:test";
import assert from "node:assert/strict";
import { pickupNumber, searchPickup, sortPickup, type PickupCar } from "../lib/pickup-list.ts";
import type { Ticket } from "../lib/model.ts";

const car = (n: number, at: "wash" | "pickup", started: number, extra: Partial<PickupCar> = {}, ticket: Partial<Ticket> = {}): PickupCar => ({
  id: `c${n}`, stage: at === "pickup" ? "ready" : "in_service", at, number: `W-0${n + 4}`, since: started,
  ticket: { id: `t${n}`, number: n, name: "", reference: "", note: "", status: at === "pickup" ? "ready" : "preparing", createdAt: started, ...ticket },
  ...extra,
});
const ids = (cars: PickupCar[]) => cars.map(c => c.id);

test("ready cars first, then each group by wash start", () => {
  const cars = [car(1, "wash", 300), car(2, "pickup", 200, {}, { readyAt: 900 }), car(3, "wash", 100), car(4, "pickup", 50, {}, { readyAt: 950 })];
  assert.deepEqual(ids(sortPickup(cars)), ["c4", "c2", "c3", "c1"]);
});

test("undoing ready keeps the car's place; late details count from when they were entered", () => {
  const undone = car(1, "wash", 100, {}, { stations: [{ id: "wash", name: "", startedAt: 5000 }] });
  assert.deepEqual(ids(sortPickup([car(2, "wash", 200), undone])), ["c1", "c2"]);
  const late = car(3, "wash", 50, {}, { detailsConfirmedAt: 250 });
  assert.deepEqual(ids(sortPickup([late, car(2, "wash", 200)])), ["c2", "c3"]);
});

test("search by the customer's number, mobile, plate, model and name", () => {
  const cars = [
    car(3, "wash", 1, { phone: "+201012345567", plate: "س ص ع 4821", carModel: "Kia Cerato", name: "Mona" }, { guestId: "g1" }),
    car(8, "pickup", 2, { phone: "•••877", plate: "RDY222", carModel: "Hyundai Elantra" }),
  ];
  for (const q of ["A-003", "a3", "3", "٠٠٣", "567", "٤٨٢١", "س ص ع", "cerato", "كيا", "mona"])
    assert.deepEqual(ids(searchPickup(cars, q)), ["c3"], q);
  for (const q of ["877", "rdy", "هيونداي", "هيونداى"]) assert.deepEqual(ids(searchPickup(cars, q)), ["c8"], q);
  assert.deepEqual(searchPickup(cars, "W-07"), [], "the W number is not shown or matched on Pickup");
  assert.deepEqual(ids(searchPickup(cars, "  ")), ["c3", "c8"]);
  assert.equal(pickupNumber(cars[0]), "A-003");
});

test("a paired phone finds a car when the customer reads out the whole mobile", () => {
  const cars = [car(8, "pickup", 2, { phone: "•••877" }), car(9, "wash", 3, { phone: "•••112" })];
  for (const q of ["01012345877", "010 1234 5877", "+201012345877", "٠١٠١٢٣٤٥٨٧٧"]) assert.deepEqual(ids(searchPickup(cars, q)), ["c8"], q);
  // A plate-length number is not a mobile, even when it ends the same way.
  assert.deepEqual(searchPickup(cars, "1877"), []);
});
