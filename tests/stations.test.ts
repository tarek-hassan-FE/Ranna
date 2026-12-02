import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, canCommand } from "../lib/access.ts";
import { applyCommand, type Command, type Workspace } from "../lib/model.ts";
import { defaultStationConfig, routeOf, sectionName, sectionOf, sectionsOf, stationOf, stationSince, PICKUP, RECEPTION } from "../lib/stations.ts";
import { canStartVisit } from "../lib/vehicle.ts";

const now = 1_800_000_000_000;
const run = (s: Workspace, command: Command, time = now) => applyCommand(s, command, crypto.randomUUID(), time);
const outside = crypto.randomUUID(), full = crypto.randomUUID();
function workspace(stations = true) {
  let s = emptyWorkspace("car_wash"); s.business.configured = true;
  s = run(s, { action: "feature.toggle", feature: "services", enabled: true });
  s = run(s, { action: "services.configure", items: [
    { id: outside, title: "Outside wash", icon: "wash", price: 15000, active: true },
    { id: full, title: "Full service", icon: "full", price: 30000, active: true },
  ] });
  if (stations) s = run(s, { action: "stations.configure", config: { ...defaultStationConfig(), sections: [...defaultStationConfig().sections, { id: "trucks", ar: "نقل", en: "Trucks" }], routes: { [outside]: ["exterior"] } } });
  return s;
}
const checkIn = (s: Workspace, phone: string, ids: string[]) => {
  s = run(s, { action: "guest.create", name: "", size: 1, phone, carModel: "Corolla", plate: phone.slice(-4), note: "", reference: "", services: { revision: s.business.services!.revision, ids, note: "" } });
  const g = s.guests.at(-1)!;
  return { s: run(s, { action: "guest.keysReceived", id: g.id }), id: g.id };
};
const where = (s: Workspace, guestId: string) => {
  const g = s.guests.find(x => x.id === guestId)!; const t = s.tickets.find(x => x.guestId === guestId);
  return stationOf(s, g, t);
};

test("a full-service car walks reception -> interior -> exterior -> pickup -> handed over", () => {
  let { s, id } = checkIn(workspace(), "01012345678", [full]);
  assert.equal(where(s, id), RECEPTION);
  s = run(s, { action: "station.advance", kind: "guest", id, from: RECEPTION }, now + 60_000);
  assert.equal(where(s, id), "interior");
  s = run(s, { action: "station.advance", kind: "guest", id, from: "interior" }, now + 600_000);
  assert.equal(where(s, id), "exterior");
  const ticket = s.tickets.find(t => t.guestId === id)!;
  assert.equal(stationSince(s.guests[0], ticket, "exterior"), now + 600_000);
  s = run(s, { action: "station.advance", kind: "ticket", id: ticket.id, from: "exterior" }, now + 900_000);
  assert.equal(where(s, id), PICKUP);
  assert.equal(s.tickets.find(t => t.id === ticket.id)!.status, "ready", "pickup is the existing ready stage");
  s = run(s, { action: "station.advance", kind: "guest", id, from: PICKUP }, now + 1_000_000);
  const done = s.tickets.find(t => t.id === ticket.id)!;
  assert.equal(done.status, "collected");
  assert.deepEqual(done.stations, [
    { id: "interior", name: "الداخلي", startedAt: now + 60_000, endedAt: now + 600_000 },
    { id: "exterior", name: "الخارجي", startedAt: now + 600_000, endedAt: now + 900_000 },
  ], "history keeps each stay for owner insights");
});

test("an outside-only wash skips the interior station", () => {
  let { s, id } = checkIn(workspace(), "01012345678", [outside]);
  assert.deepEqual(routeOf(s, s.guests[0]), ["exterior"]);
  s = run(s, { action: "station.advance", kind: "guest", id, from: RECEPTION });
  assert.equal(where(s, id), "exterior");
  s = run(s, { action: "station.advance", kind: "guest", id, from: "exterior" });
  assert.equal(where(s, id), PICKUP);
});

test("a stale double tap is rejected instead of skipping a station", () => {
  let { s, id } = checkIn(workspace(), "01012345678", [full]);
  s = run(s, { action: "station.advance", kind: "guest", id, from: RECEPTION });
  s = run(s, { action: "station.advance", kind: "guest", id, from: "interior" });
  assert.throws(() => run(s, { action: "station.advance", kind: "guest", id, from: "interior" }), /already moved/);
  s = run(s, { action: "station.back", id: s.tickets[0].id, from: "exterior" });
  assert.equal(where(s, id), "interior", "a mistaken tap can be undone");
});

test("each section keeps its own line and the recorded worker must exist", () => {
  let first = checkIn(workspace(), "01012345678", [full]);
  const second = checkIn(first.s, "01198765432", [full]);
  let s = run(second.s, { action: "visit.section", kind: "guest", id: second.id, sectionId: "trucks" });
  assert.equal(canStartVisit(s, second.id), true, "a truck does not wait behind a car in the other line");
  s = run(s, { action: "employee.create", name: "Mostafa", shiftIds: [] });
  const worker = s.employees![0].id;
  s = run(s, { action: "station.advance", kind: "guest", id: second.id, from: RECEPTION, by: worker });
  const ticket = s.tickets.find(t => t.guestId === second.id)!;
  assert.equal(ticket.sectionId, "trucks");
  assert.equal(ticket.employeeId, undefined, "no per-car reservation in station mode");
  assert.equal(ticket.receivedBy, worker);
  s = run(s, { action: "station.advance", kind: "ticket", id: ticket.id, from: "interior", by: worker });
  assert.equal(s.tickets.find(t => t.id === ticket.id)!.stations![0].by, worker, "the worker who finished the station");
  assert.throws(() => run(s, { action: "station.advance", kind: "ticket", id: ticket.id, from: "exterior", by: "nobody" }), /Worker not found/);
});

test("without station mode the board behaves as before", () => {
  const { s, id } = checkIn(workspace(false), "01012345678", [full]);
  assert.throws(() => run(s, { action: "station.advance", kind: "guest", id, from: RECEPTION }), /Station mode is off/);
  const started = run(s, { action: "guest.start", id, reason: "" });
  assert.equal(started.tickets[0].stationId, undefined);
});

test("routes must use real stations and services", () => {
  const s = workspace();
  assert.throws(() => run(s, { action: "stations.configure", config: { ...defaultStationConfig(), routes: { [outside]: ["polish"] } } }));
  assert.throws(() => run(s, { action: "stations.configure", config: { ...defaultStationConfig(), routes: { [crypto.randomUUID()]: ["exterior"] } } }), /no longer on the menu/);
});

test("service and check-in roles can use station phones; only managers configure", () => {
  const advance: Command = { action: "station.advance", kind: "guest", id: "x", from: RECEPTION };
  assert.equal(canCommand("counter", advance), true);
  assert.equal(canCommand("operator", advance), true);
  assert.equal(canCommand("cashier", advance), false);
  assert.equal(canCommand("cashier", { action: "visit.section", kind: "guest", id: "x", sectionId: "trucks" }), true);
  assert.equal(canCommand("display", advance), false);
  const configure: Command = { action: "stations.configure", config: defaultStationConfig() };
  assert.equal(canCommand("counter", configure), false);
  assert.equal(canCommand("owner", configure), true);
});

test("reception can register a car without a mobile and it still moves to ready", () => {
  let s = workspace();
  s = run(s, { action: "guest.create", name: "", size: 1, carModel: "Corolla", plate: "NOPH1", note: "", reference: "" });
  const g = s.guests[0];
  assert.equal(g.phone, undefined);
  s = run(s, { action: "guest.keysReceived", id: g.id });
  s = run(s, { action: "station.advance", kind: "guest", id: g.id, from: RECEPTION });
  s = run(s, { action: "station.advance", kind: "guest", id: g.id, from: "interior" });
  s = run(s, { action: "station.advance", kind: "guest", id: g.id, from: "exterior" });
  assert.equal(s.tickets[0].status, "ready");
  assert.throws(() => run(s, { action: "guest.create", name: "", size: 1, carModel: "", plate: "", note: "", reference: "" }), /car model or plate/);
  assert.throws(() => run(s, { action: "guest.join", keysHandedOver: true, id: crypto.randomUUID(), name: "", carModel: "Rio", plate: "X1" }), /phone|unavailable/);
});

test("VIP is its own branch: the default has one section and an old VIP section is never offered or shown", () => {
  assert.deepEqual(defaultStationConfig().sections.map(x => x.id), ["normal"]);
  let s = workspace(false);
  s = run(s, { action: "stations.configure", config: { ...defaultStationConfig(), sections: [{ id: "normal", ar: "عادي", en: "Normal" }, { id: "vip", ar: "VIP", en: "VIP" }] } });
  assert.deepEqual(sectionsOf(s).map(x => x.id), ["normal"]);
  // Visits saved in the old VIP section keep their data and count as the first section.
  assert.equal(sectionOf(s, { sectionId: "vip" }), "normal");
  assert.equal(sectionName(s, "vip", "ar"), "");
  assert.throws(() => run(s, { action: "guest.create", name: "", size: 1, phone: "+201012345678", carModel: "", plate: "V1", note: "", reference: "", sectionId: "vip" }), /Section not found/);
  // A renamed VIP section is hidden too; other sections stay.
  s = run(s, { action: "stations.configure", config: { ...defaultStationConfig(), sections: [{ id: "normal", ar: "عادي", en: "Normal" }, { id: "sec-1", ar: "كبار VIP", en: "" }, { id: "trucks", ar: "نقل", en: "Trucks" }] } });
  assert.deepEqual(sectionsOf(s).map(x => x.id), ["normal", "trucks"]);
});
