import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace, canCommand } from "../lib/access.ts";
import { applyCommand, type Workspace, type Command } from "../lib/model.ts";
import { canStartVisit, employeeOnShift, employeeQueue, suggestedEmployee } from "../lib/vehicle.ts";
import { dueShift } from "../lib/cairo-time.ts";

const guest = (n: number) => ({ action: "guest.create", name: "Guest " + n, size: 1, phone: "0101234567" + n, carModel: "Corolla", plate: "ABC" + n } as const);
function setup() {
  let s = emptyWorkspace("car_wash");
  const run = (c: Command) => { s = applyCommand(s, c, crypto.randomUUID()); return s; };
  return { get s() { return s; }, run };
}

test("service start assigns the next free worker just in time and rotates them", () => {
  const w = setup();
  for (const name of ["Ali", "Mona", "Karim"]) w.run({ action: "employee.create", name });
  const [ali, mona] = w.s.employees!;
  w.run(guest(1)); w.run(guest(2));
  assert.equal(w.s.guests[0].employeeId, undefined, "waiting cars reserve nobody");
  w.run({ action: "guest.start", id: w.s.guests[0].id });
  assert.equal(w.s.tickets[0].employeeId, ali.id);
  assert.equal(employeeQueue(w.s).at(-1)!.id, ali.id, "Ali moved to the back");
  // Out-of-turn choice needs a reason; the suggestion does not.
  assert.equal(suggestedEmployee(w.s, w.s.guests[1].id)!.id, mona.id);
  const karim = w.s.employees![2];
  assert.throws(() => w.run({ action: "guest.start", id: w.s.guests[1].id, employeeId: karim.id }), /reason/);
  w.run({ action: "guest.start", id: w.s.guests[1].id, employeeId: karim.id, reason: "Detailing specialist" });
  assert.equal(w.s.tickets[1].assignments!.at(-1)!.reason, "Detailing specialist");
});

test("no free worker blocks start; a legacy reservation is still honoured", () => {
  const w = setup();
  w.run({ action: "employee.create", name: "Solo" });
  const solo = w.s.employees![0];
  w.run(guest(1)); w.run(guest(2));
  w.run({ action: "employee.assign", kind: "guest", id: w.s.guests[0].id, employeeId: solo.id });
  w.run({ action: "guest.start", id: w.s.guests[0].id });
  assert.equal(w.s.tickets[0].employeeId, solo.id);
  assert.equal(canStartVisit(w.s, w.s.guests[1].id), false);
  assert.throws(() => w.run({ action: "guest.start", id: w.s.guests[1].id }), /No free employee/);
});

test("cancelling or reassigning before service gives the worker their turn back", () => {
  const w = setup();
  for (const name of ["Ali", "Mona"]) w.run({ action: "employee.create", name });
  const [ali, mona] = w.s.employees!;
  w.run(guest(1));
  w.run({ action: "guest.start", id: w.s.guests[0].id });
  assert.deepEqual(employeeQueue(w.s).map(e => e.id), [mona.id, ali.id]);
  w.run({ action: "employee.assign", kind: "ticket", id: w.s.tickets[0].id, employeeId: mona.id, reason: "Ali needed elsewhere" });
  assert.deepEqual(employeeQueue(w.s).map(e => e.id), [ali.id, mona.id], "Ali restored, Mona to the back");
  w.run({ action: "ticket.status", id: w.s.tickets[0].id, status: "cancelled" });
  assert.equal(w.s.employees!.find(e => e.id === mona.id)!.order, 2, "Mona's turn restored on cancel");
});

test("floaters work every shift; archive, reorder, status and link rules", () => {
  const w = setup();
  w.run({ action: "shift.create", name: "Morning", start: "08:00", end: "16:00" });
  w.run({ action: "shift.create", name: "Night", start: "20:00", end: "04:00" });
  const [morning, night] = w.s.shifts!;
  w.run({ action: "employee.create", name: "Floater" });
  w.run({ action: "employee.create", name: "Morning worker", shiftIds: [morning.id] });
  w.run({ action: "shift.activate", shiftId: night.id });
  const [floater, early] = w.s.employees!;
  assert.equal(employeeOnShift(w.s, floater), true);
  assert.equal(employeeOnShift(w.s, early), false);
  assert.equal(w.s.business.rotation?.mode, "round_robin");
  w.run({ action: "rotation.mode", mode: "manual" });
  assert.equal(w.s.business.rotation?.shiftId, night.id, "mode change keeps the active shift");
  assert.throws(() => w.run({ action: "shift.archive", id: night.id, archived: true }), /active shift/);
  w.run({ action: "shift.archive", id: morning.id, archived: true });

  w.run({ action: "employee.reorder", id: early.id, to: "front" });
  assert.equal(employeeQueue(w.s)[0].id, early.id);
  w.run({ action: "employee.status", id: floater.id, availability: "break" });
  assert.equal(w.s.employees![0].availability, "break");

  const member = crypto.randomUUID();
  w.run({ action: "employee.link", id: floater.id, memberId: member });
  assert.throws(() => w.run({ action: "employee.link", id: early.id, memberId: member }), /already linked/);
  w.run({ action: "employee.archive", id: floater.id, archived: true });
  assert.equal(w.s.employees![0].memberId, undefined);
  assert.equal(employeeQueue(w.s).some(e => e.id === floater.id), false);
  for (let i = 0; i < 49; i++) w.run({ action: "employee.create", name: "W" + i });
  assert.throws(() => w.run({ action: "employee.create", name: "Over" }), /limit is 50/);
  assert.throws(() => w.run({ action: "employee.archive", id: floater.id, archived: false }), /limit is 50/);

  assert.equal(canCommand("counter", { action: "employee.status", id: "x", availability: "break" }), true);
  assert.equal(canCommand("cashier", { action: "employee.status", id: "x", availability: "break" }, ["cashier"]), false);
  assert.equal(canCommand("cashier", { action: "employee.status", id: "x", availability: "break" }, ["cashier", "employee_assign"]), true);
  assert.equal(canCommand("admin", { action: "employee.link", id: "x", memberId: null }), false);
  assert.equal(canCommand("owner", { action: "employee.link", id: "x", memberId: null }), true);
  assert.equal(canCommand("counter", { action: "guest.start", id: "g", reason: "" }, ["counter"]), true);
  assert.equal(canCommand("counter", { action: "guest.start", id: "g", employeeId: "e", reason: "" }, ["counter"]), false);
  assert.equal(canCommand("counter", { action: "guest.start", id: "g", employeeId: "e", reason: "" }, ["counter", "employee_assign"]), true);
});

test("handover suggestion follows Cairo reference hours across midnight", () => {
  const shifts = [{ id: "m", start: "08:00", end: "16:00" }, { id: "e", start: "16:00", end: "00:00" }, { id: "n", start: "22:00", end: "06:00" }];
  // Cairo is UTC+2 in November 2026 (no DST).
  const at = (h: number, m = 0) => Date.UTC(2026, 10, 1, h - 2, m);
  assert.equal(dueShift(shifts, "m", at(9))?.id, undefined);
  assert.equal(dueShift(shifts, "m", at(16, 5))?.id, "e");
  assert.equal(dueShift(shifts, "e", at(23))?.id, "n", "latest started overlapping shift wins");
  assert.equal(dueShift(shifts, "e", at(25, 30))?.id, "n", "after midnight");
  assert.equal(dueShift(shifts, null, at(7))?.id, undefined, "no shift covers 07:00");
  assert.equal(dueShift([{ ...shifts[0], archivedAt: 1 }], null, at(9)), undefined);
});

test("database: linked workers change only their own availability; floaters and archive recheck", async () => {
  const db = new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
    for (const f of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort()) await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
    const owner = crypto.randomUUID(), worker = crypto.randomUUID();
    await db.query("insert into auth.users values ($1),($2)", [owner, worker]);
    let current: Workspace = emptyWorkspace("car_wash"); current.business.configured = true; let version = 0;
    await db.query("select public.ranna_provision_owner($1,$2,$3)", [owner, "owner@example.test", JSON.stringify(current)]);
    const { rows: [{ workspace_id: wid }] } = await db.query<{ workspace_id: string }>("select workspace_id from public.ranna_members where user_id=$1", [owner]);
    const { rows: [{ id: cashierRole }] } = await db.query<{ id: string }>("select id from public.ranna_roles where workspace_id=$1 and permissions=array['cashier']::text[] limit 1", [wid]);
    const { rows: [{ id: memberId }] } = await db.query<{ id: string }>("insert into public.ranna_members(workspace_id,email,role,role_ids,user_id) values($1,'worker@example.test','cashier',array[$2::uuid],$3) returning id", [wid, cashierRole, worker]);
    const commit = (next: Workspace, actor: string, action: string) => db.query<{ ranna_commit: boolean }>("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [wid, version, JSON.stringify(next), crypto.randomUUID(), actor, action, null]);
    const save = async (c: Command, actor = owner) => { const next = applyCommand(current, c, crypto.randomUUID()); assert.equal((await commit(next, actor, c.action)).rows[0].ranna_commit, true); current = next; version++; };

    await save({ action: "shift.create", name: "Night", start: "20:00", end: "04:00" });
    await save({ action: "employee.create", name: "Linked" });
    await save({ action: "employee.create", name: "Other", shiftIds: [current.shifts![0].id] });
    const [linked, other] = current.employees!;
    await save({ action: "employee.link", id: linked.id, memberId });
    await save({ action: "employee.status", id: linked.id, availability: "break" }, worker);
    assert.equal((await db.query<{ actor: string }>("select data #>> '{activities,0,actor}' as actor from public.ranna_workspaces where id=$1", [wid])).rows[0].actor, worker);
    await assert.rejects(commit(applyCommand(current, { action: "employee.status", id: other.id, availability: "break" }, crypto.randomUUID()), worker, "employee.status"), /insufficient role/);
    const sneaky = applyCommand(current, { action: "employee.status", id: linked.id, availability: "available" }, crypto.randomUUID());
    sneaky.employees![0].order = 99;
    await assert.rejects(commit(sneaky, worker, "employee.status"), /insufficient role/);
    await save({ action: "employee.status", id: linked.id, availability: "available" }, worker);

    // Floater (no shifts) is on any active shift and can be assigned at start.
    await save({ action: "shift.activate", shiftId: current.shifts![0].id });
    await save(guest(1));
    await save({ action: "guest.start", id: current.guests[0].id, employeeId: linked.id, reason: "" });
    assert.equal(current.tickets[0].employeeId, linked.id);

    // An archived worker fails the database recheck even if the app were bypassed.
    const archived = structuredClone(current);
    archived.employees![1].archivedAt = Date.now();
    archived.tickets[0].employeeId = archived.employees![1].id;
    await assert.rejects(commit(archived, owner, "employee.assign"), /Employee busy or unavailable/);
  } finally { await db.close(); }
});
