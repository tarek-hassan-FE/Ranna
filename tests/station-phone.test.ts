import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, staffWorkspace, canCommand } from "../lib/access.ts";
import { applyCommand, type Command, type Workspace } from "../lib/model.ts";
import { defaultStationConfig, setMvpStations, RECEPTION, PICKUP, WASH } from "../lib/stations.ts";
import { amountDue } from "../lib/wash-passes.ts";
import { liveDevice, pairingEnd, phoneAmounts, phoneCommand, phoneTrackingGuest, phoneWorkspace, shiftEnd } from "../lib/station-phone.ts";

// Most tests here cover the middle-station flow, which MVP_STATIONS hides (not deletes).
// The MVP tests at the end of the file switch it back on.
setMvpStations(false);

const now = 1_800_000_000_000;
const run = (s: Workspace, command: Command, time = now) => applyCommand(s, command, crypto.randomUUID(), time);
const hash = "h".repeat(43);
function setup() {
  let s = emptyWorkspace("car_wash"); s.business.configured = true;
  s = run(s, { action: "stations.configure", config: defaultStationConfig() });
  s = run(s, { action: "employee.create", name: "Mostafa", shiftIds: [] });
  s = run(s, { action: "guest.create", name: "Private Name", size: 1, phone: "01012345678", carModel: "Corolla", plate: "ABC1", note: "Secret note", reference: "" });
  const first = s.guests[0].id;
  s = run(s, { action: "guest.keysReceived", id: first });
  s = run(s, { action: "station.advance", kind: "guest", id: first, from: RECEPTION });
  s = run(s, { action: "guest.create", name: "Other", size: 1, phone: "01198765432", carModel: "Rio", plate: "XYZ9", note: "", reference: "" });
  const id = crypto.randomUUID();
  s = run(s, { action: "device.create", id, station: "interior", label: "Interior phone", kind: "phone", expiresAt: now + 3600000, codeHash: hash });
  return { s, device: s.stationDevices![0], ticket: s.tickets[0], waiting: s.guests[1] };
}

test("a phone sees only its station's cars and no private details", () => {
  const { s, device, ticket } = setup();
  const view = phoneWorkspace(s, device);
  assert.deepEqual(view.tickets.map(t => t.id), [ticket.id]);
  assert.equal(view.guests.length, 2, "the linked guest and the reception line this station starts from");
  const text = JSON.stringify(view);
  for (const secret of ["Private Name", "Secret note", "01012345678", "+201012345678", hash]) assert.ok(!text.includes(secret), secret);
  assert.equal(view.tickets[0].phone, "•••678");
  assert.equal(view.members.length, 0);
});

test("a phone can only move cars at its own station, and the server picks the worker", () => {
  const { s, device, ticket, waiting } = setup();
  const worker = s.employees![0].id;
  const move = phoneCommand(s, device, { action: "station.advance", kind: "ticket", id: ticket.id, from: "interior", by: "someone-else" }, worker);
  assert.equal(move.action === "station.advance" && move.by, worker);
  // Interior is the first station, so it starts cars waiting at reception; Exterior can't.
  assert.doesNotThrow(() => phoneCommand(s, device, { action: "station.advance", kind: "guest", id: waiting.id, from: RECEPTION }));
  assert.doesNotThrow(() => phoneCommand(s, device, { action: "guest.keysReceived", id: waiting.id }));
  const exterior = { ...device, station: "exterior" };
  assert.throws(() => phoneCommand(s, exterior, { action: "station.advance", kind: "guest", id: waiting.id, from: RECEPTION }), /not at your station/);
  assert.throws(() => phoneCommand(s, device, { action: "ticket.status", id: ticket.id, status: "collected" }), /not at your station/);
  assert.throws(() => phoneCommand(s, device, { action: "employee.create", name: "X", shiftIds: [] }), /only move cars/);
  const moved = run(s, move);
  // Undo from the next station is allowed back to this one.
  assert.doesNotThrow(() => phoneCommand(moved, device, { action: "station.back", id: ticket.id, from: "exterior" }));
});

test("pairings expire, can be unpaired, and phone codes work once", () => {
  let { s, device } = setup();
  assert.ok(liveDevice(s, device.id, now));
  assert.equal(liveDevice(s, device.id, now + 3600001), undefined);
  s = run(s, { action: "device.pair", id: device.id });
  assert.equal(s.stationDevices![0].codeHash, undefined);
  assert.throws(() => run(s, { action: "device.pair", id: device.id }), /expired or was used/);
  s = run(s, { action: "device.revoke", id: device.id });
  assert.equal(liveDevice(s, device.id, now), undefined);
  assert.throws(() => run(s, { action: "device.create", id: crypto.randomUUID(), station: "nowhere", label: "x", kind: "phone", expiresAt: now + 1000, codeHash: hash }), /pick a station/);
});

test("PIN and code hashes never reach staff screens; only the server creates pairings", () => {
  let { s } = setup();
  s = run(s, { action: "employee.pin", id: s.employees![0].id, pinHash: hash });
  for (const role of ["owner", "admin", "counter"] as const) {
    const view = staffWorkspace(s, role);
    assert.ok(!JSON.stringify(view).includes(hash), role);
    assert.equal(view.employees![0].hasPin, true);
  }
  assert.equal(staffWorkspace(s, "counter").stationDevices, undefined);
  assert.equal(staffWorkspace(s, "owner").stationDevices!.length, 1);
  for (const role of ["owner", "admin"] as const) {
    assert.equal(canCommand(role, { action: "device.create", id: crypto.randomUUID(), station: PICKUP, label: "x", kind: "wall", expiresAt: now, codeHash: hash }), false);
    assert.equal(canCommand(role, { action: "employee.pin", id: "x", pinHash: hash }), false);
    assert.equal(canCommand(role, { action: "device.revoke", id: crypto.randomUUID() }), true);
  }
  assert.equal(canCommand("counter", { action: "device.revoke", id: crypto.randomUUID() }), false);
});

test("a pairing lasts to the end of the active shift or the Cairo day", () => {
  let { s } = setup();
  const end = shiftEnd(s, now);
  assert.ok(end > now && end - now <= 86400000);
  s = run(s, { action: "shift.create", name: "Morning", start: "08:00", end: "16:00" });
  s = run(s, { action: "shift.activate", shiftId: s.shifts![0].id });
  const until = shiftEnd(s, now);
  assert.ok(until > now && until - now <= 86400000);
  assert.equal(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(until), "16:00");
  assert.equal(pairingEnd(s, "7", now), now + 7 * 86400000);
});

test("only a reception phone registers cars, and it sees the public menu", () => {
  const { s, device } = setup();
  const create: Command = { action: "guest.create", name: "", size: 1, phone: "01055556666", carModel: "Rio", plate: "NEW1", note: "", reference: "" };
  assert.throws(() => phoneCommand(s, device, create), /not at your station/);
  const reception = { ...device, station: RECEPTION };
  assert.deepEqual(phoneCommand(s, reception, create), create);
  assert.equal(phoneWorkspace(s, device).business.services, undefined);
});

// MVP: a Reception phone and a Pickup phone. The pickup phone has the cars in the wash and the ready ones.
const mvp = (name: string, fn: () => void) => test(`MVP: ${name}`, () => { setMvpStations(true); try { fn(); } finally { setMvpStations(false); } });
function mvpSetup() {
  let s = emptyWorkspace("car_wash"); s.business.configured = true;
  s = run(s, { action: "stations.configure", config: defaultStationConfig() });
  const car = (phone: string) => { s = run(s, { action: "guest.create", name: "Private Name", size: 1, phone, carModel: "Corolla", plate: phone.slice(-4), note: "Secret", reference: "" }); return s.guests.at(-1)!.id; };
  const washing = car("01012345671"), ready = car("01012345672"), waiting = car("01012345673");
  s = run(s, { action: "station.advance", kind: "guest", id: washing, from: RECEPTION });
  s = run(s, { action: "station.advance", kind: "guest", id: ready, from: RECEPTION });
  const readyTicket = s.tickets.find(t => t.guestId === ready)!.id;
  s = run(s, { action: "station.advance", kind: "ticket", id: readyTicket, from: WASH });
  for (const station of [RECEPTION, PICKUP, "both"]) s = run(s, { action: "device.create", id: crypto.randomUUID(), station, label: station, kind: "phone", expiresAt: now + 3600000, codeHash: hash });
  const [reception, pickup, both] = s.stationDevices!;
  return { s, reception, pickup, both, washing: s.tickets.find(t => t.guestId === washing)!, ready: s.tickets.find(t => t.id === readyTicket)!, waiting };
}

mvp("the pickup phone sees cars in the wash and ready ones; reception sees its line and, read only, the wash", () => {
  const { s, reception, pickup, washing, ready, waiting } = mvpSetup();
  assert.deepEqual(phoneWorkspace(s, pickup).tickets.map(t => t.id).sort(), [washing.id, ready.id].sort());
  assert.ok(!phoneWorkspace(s, pickup).guests.some(g => g.id === waiting), "no reception line on the pickup phone");
  assert.ok(phoneWorkspace(s, reception).guests.some(g => g.id === waiting));
  assert.ok(!phoneWorkspace(s, reception).tickets.some(t => t.id === ready.id), "ready cars are pickup's");
  // The pickup phone calls the customer; reception phones and a phone with no worker signed in stay masked.
  assert.equal(phoneWorkspace(s, pickup).tickets.find(t => t.id === ready.id)!.phone, "+201012345672");
  assert.equal(phoneWorkspace(s, reception).guests.find(g => g.id === waiting)!.phone, "•••673");
  assert.ok(!JSON.stringify(phoneWorkspace(s, reception)).includes("+2010"));
  const signedOut = JSON.stringify(phoneWorkspace(s, pickup, false));
  assert.ok(!signedOut.includes("+2010") && signedOut.includes("•••672"));
});

mvp("the pickup phone may only mark ready, hand off and undo ready; reception only registers and starts", () => {
  const { s, reception, pickup, washing, ready, waiting } = mvpSetup();
  const worker = "w1";
  assert.equal((phoneCommand(s, pickup, { action: "station.advance", kind: "ticket", id: washing.id, from: WASH }, worker) as { by?: string }).by, worker);
  assert.doesNotThrow(() => phoneCommand(s, pickup, { action: "station.advance", kind: "ticket", id: ready.id, from: PICKUP }));
  assert.doesNotThrow(() => phoneCommand(s, pickup, { action: "ticket.status", id: ready.id, status: "preparing" }));
  assert.throws(() => phoneCommand(s, pickup, { action: "station.advance", kind: "guest", id: waiting, from: RECEPTION }), /not at your station/);
  assert.throws(() => phoneCommand(s, pickup, { action: "guest.create", name: "", size: 1, carModel: "Rio", plate: "X", note: "", reference: "" }), /not at your station/);
  assert.throws(() => phoneCommand(s, pickup, { action: "ticket.status", id: washing.id, status: "ready" }), /not at your station/);
  // Wrong `from` for where the car is (a stale tap) is denied too.
  assert.throws(() => phoneCommand(s, pickup, { action: "station.advance", kind: "ticket", id: washing.id, from: PICKUP }), /not at your station/);
  assert.doesNotThrow(() => phoneCommand(s, reception, { action: "station.advance", kind: "guest", id: waiting, from: RECEPTION }));
  assert.throws(() => phoneCommand(s, reception, { action: "station.advance", kind: "ticket", id: washing.id, from: WASH }), /not at your station/);
  assert.throws(() => phoneCommand(s, reception, { action: "station.advance", kind: "ticket", id: ready.id, from: PICKUP }), /not at your station/);
});

mvp("a phone paired to a hidden middle station stops working and none can be created", () => {
  setMvpStations(false);
  let { s } = setup();
  const interior = s.stationDevices![0];
  assert.ok(liveDevice(s, interior.id, now));
  setMvpStations(true);
  assert.equal(liveDevice(s, interior.id, now), undefined);
  assert.throws(() => run(s, { action: "device.create", id: crypto.randomUUID(), station: "interior", label: "x", kind: "phone", expiresAt: now + 1000, codeHash: hash }), /pick a station/);
  s = run(s, { action: "device.create", id: crypto.randomUUID(), station: PICKUP, label: "Pickup", kind: "phone", expiresAt: now + 3600000, codeHash: hash });
  assert.ok(liveDevice(s, s.stationDevices!.at(-1)!.id, now));
});

test("amount due is the quote minus pass coverage, and never the full price when coverage is unknown", () => {
  const services = { items: [{}], total: 35000 };
  assert.equal(amountDue({ services }), 35000);
  assert.equal(amountDue({ services, washPassId: "p" }), null);
  assert.equal(amountDue({ services, loyaltyRedeem: { at: 1 } }), null, "a reward was used: never ask for the full price");
  assert.equal(amountDue({ services, washPassId: "p" }, { coveredPrice: 20000, state: "reserved" }), 15000);
  assert.equal(amountDue({ services, washPassId: "p" }, { coveredPrice: 20000, state: "released" }), 35000);
  assert.equal(amountDue({ services, washPassId: "p" }, { coveredPrice: 35000, state: "redeemed" }), undefined, "fully covered");
  assert.equal(amountDue({}), undefined);
  assert.equal(amountDue({ services: { items: [], total: 0 } }), undefined);
});

mvp("only the pickup phone gets the amount and the prices of the selected services", () => {
  const { s, reception, pickup, ready, washing } = mvpSetup();
  const services = () => ({ items: [{ id: crypto.randomUUID(), title: "Full wash", icon: "wash" as const, price: 22222 }, { id: crypto.randomUUID(), title: "Wax", icon: "polish" as const, price: 11111 }], total: 33333, currency: "EGP" as const, note: "Secret note" });
  ready.services = services();
  washing.services = services();
  s.business.services = { revision: 1, items: [{ id: crypto.randomUUID(), title: "Not chosen", icon: "wash", price: 99999, cost: 44444, active: true }] };
  assert.deepEqual(phoneAmounts(s, pickup), { [ready.id]: 33333, [washing.id]: 33333 });
  assert.deepEqual(phoneAmounts(s, reception), {});
  const seen = phoneWorkspace(s, pickup).tickets.find(t => t.id === ready.id)!.services!;
  assert.deepEqual(seen.items.map(i => i.price), [22222, 11111]);
  assert.equal(seen.total, 33333);
  const atPickup = JSON.stringify(phoneWorkspace(s, pickup));
  for (const secret of ["99999", "44444", "Secret note"]) assert.ok(!atPickup.includes(secret), secret);
  // Reception does not collect payment, so it still gets no prices for a car.
  const atReception = JSON.stringify(phoneWorkspace(s, reception).tickets);
  for (const price of ["22222", "11111", "33333"]) assert.ok(!atReception.includes(price), price);
});

mvp("only the reception phone can reopen a tracking link, and only for a car it can see", () => {
  const { s, reception, pickup, ready, washing, waiting } = mvpSetup();
  assert.equal(phoneTrackingGuest(s, reception, waiting).id, waiting);
  assert.equal(phoneTrackingGuest(s, reception, washing.guestId!).id, washing.guestId);
  assert.throws(() => phoneTrackingGuest(s, reception, ready.guestId!), /not at your station/);
  assert.throws(() => phoneTrackingGuest(s, reception, "unknown"), /not at your station/);
  for (const id of [ready.guestId!, washing.guestId!]) assert.throws(() => phoneTrackingGuest(s, pickup, id), /not at your station/);
});

mvp("the signed-in reception phone sees the services, prices and notes of cars waiting to start, and no others", () => {
  const { s, reception, pickup, washing, waiting } = mvpSetup();
  const quote = (note: string) => ({ items: [{ id: crypto.randomUUID(), title: "Full wash", icon: "wash" as const, price: 22222 }], total: 22222, currency: "EGP" as const, note });
  const guest = s.guests.find(g => g.id === waiting)!;
  Object.assign(guest, { note: "Scratch on door", services: quote("No perfume") });
  const inWash = s.guests.find(g => g.id === washing.guestId)!;
  Object.assign(inWash, { note: "Washing note", services: quote("Washing instructions") });
  const seen = (signedIn = true) => phoneWorkspace(s, reception, signedIn).guests;
  const card = seen().find(g => g.id === waiting)!;
  assert.equal(card.note, "Scratch on door");
  assert.equal(card.services!.note, "No perfume");
  assert.equal(card.services!.items[0].price, 22222);
  assert.equal(card.services!.total, 22222);
  const other = JSON.stringify(seen().find(g => g.id === washing.guestId));
  for (const secret of ["Washing note", "Washing instructions", "22222"]) assert.ok(!other.includes(secret), secret);
  for (const view of [JSON.stringify(seen(false)), JSON.stringify(phoneWorkspace(s, pickup))])
    for (const secret of ["Scratch on door", "No perfume"]) assert.ok(!view.includes(secret), secret);
});

mvp("a combined Reception + Pickup phone registers, starts, sees wash and ready cars, and hands off", () => {
  const { s, both, washing, ready, waiting } = mvpSetup();
  const seen = phoneWorkspace(s, both);
  assert.ok(seen.guests.some(g => g.id === waiting), "reception line");
  assert.ok([washing.id, ready.id].every(id => seen.tickets.some(t => t.id === id)), "wash and ready cars");
  assert.equal(seen.tickets.find(t => t.id === ready.id)!.phone, "+201012345672");
  const create = { action: "guest.create", name: "", size: 1, phone: "01012345674", carModel: "Kia", plate: "1234", note: "", reference: "" } as const;
  assert.deepEqual(phoneCommand(s, both, create), create);
  assert.doesNotThrow(() => phoneCommand(s, both, { action: "station.advance", kind: "guest", id: waiting, from: RECEPTION }));
  assert.doesNotThrow(() => phoneCommand(s, both, { action: "station.advance", kind: "ticket", id: ready.id, from: PICKUP }));
});

test("a password-protected station QR stays reusable and keeps its hash server side", () => {
  let s = emptyWorkspace("car_wash"); s.business.configured = true;
  s = run(s, { action: "stations.configure", config: defaultStationConfig() });
  const id = crypto.randomUUID(), end = now + 12 * 3600000;
  s = run(s, { action: "device.create", id, station: "reception", label: "r", kind: "phone", expiresAt: end, codeExpiresAt: end, codeHash: hash, passwordHash: hash });
  s = run(s, { action: "device.pair", id });
  s = run(s, { action: "device.pair", id });
  assert.equal(s.stationDevices![0].codeHash, hash, "code survives pairing");
  assert.ok(!JSON.stringify(staffWorkspace(s, "owner")).includes(hash), "hashes never reach the browser");
});

test("a station password is saved per station, replaced on change, and shown to managers only as set", () => {
  let s = emptyWorkspace("car_wash"); s.business.configured = true;
  s = run(s, { action: "stations.configure", config: defaultStationConfig() });
  s = run(s, { action: "station.password", station: "reception", passwordHash: hash, sealed: "x" });
  assert.equal(s.stationPasswords!.reception, hash);
  assert.deepEqual(staffWorkspace(s, "owner").stationPasswords, { reception: "set" });
  assert.equal(staffWorkspace(s, "counter").stationPasswords, undefined);
  assert.throws(() => run(s, { action: "station.password", station: "nope", passwordHash: hash, sealed: "x" }), /Station not found/);
  assert.equal(canCommand("owner", { action: "station.password", station: "reception", passwordHash: hash, sealed: "x" }), false, "only the server route may send it");
});
