import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyWorkspace, staffWorkspace, canCommand } from "../lib/access.ts";
import { applyCommand, type Command, type Workspace } from "../lib/model.ts";
import { defaultStationConfig, RECEPTION, PICKUP } from "../lib/stations.ts";
import { liveDevice, pairingEnd, phoneCommand, phoneWorkspace, shiftEnd } from "../lib/station-phone.ts";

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
