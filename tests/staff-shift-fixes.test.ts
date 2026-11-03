import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand, type Workspace, type Command } from "../lib/model.ts";
import { canStartVisit } from "../lib/vehicle.ts";
import { workspaceForPlan, preservePlanData } from "../lib/entitlements.ts";
import { abilities } from "../lib/shift-board.ts";

const guest = { name: "Guest", size: 1, phone: "01012345678", carModel: "Corolla", plate: "ABC123" } as const;

test("calling or resuming a car drops a reserved worker who is no longer free", () => {
  let s = emptyWorkspace("car_wash");
  const run = (c: Command) => { s = applyCommand(s, c, crypto.randomUUID()); };
  run({ action: "employee.create", name: "Ali" });
  const ali = s.employees![0];
  run({ action: "guest.create", ...guest });
  const g = s.guests[0];
  run({ action: "employee.assign", kind: "guest", id: g.id, employeeId: ali.id });
  run({ action: "employee.update", id: ali.id, name: ali.name, availability: "break" });
  run({ action: "guest.status", id: g.id, status: "called" });
  assert.equal(s.guests[0].employeeId, undefined);

  run({ action: "employee.update", id: ali.id, name: ali.name, availability: "available" });
  run({ action: "employee.assign", kind: "guest", id: g.id, employeeId: ali.id });
  run({ action: "guest.start", id: g.id });
  const ticket = s.tickets[0];
  run({ action: "ticket.status", id: ticket.id, status: "ready" });
  run({ action: "employee.update", id: ali.id, name: ali.name, availability: "off_duty" });
  run({ action: "ticket.status", id: ticket.id, status: "preparing" });
  assert.equal(s.tickets[0].employeeId, undefined);
  assert.equal(s.guests[0].employeeId, undefined);
});

test("a Starter roster never blocks service start and assignment follows employee_assign", () => {
  let s = emptyWorkspace("car_wash");
  s = applyCommand(s, { action: "employee.create", name: "Saved worker" }, crypto.randomUUID());
  s = applyCommand(s, { action: "guest.create", ...guest }, crypto.randomUUID());
  s = applyCommand(s, { action: "employee.status", id: s.employees![0].id, availability: "break" }, crypto.randomUUID());
  assert.equal(canStartVisit(s, s.guests[0].id), false);
  const starter = workspaceForPlan(s, "starter");
  assert.equal(canStartVisit(starter, s.guests[0].id), true);
  assert.deepEqual(workspaceForPlan(s, "growth").employees, s.employees);
  assert.equal(s.employees!.length, 1, "masking never mutates the saved roster");
  assert.equal(abilities("counter", ["counter", "employee_assign"]).assign, true);
  assert.equal(abilities("counter", ["counter"]).assign, false);
});

test("database accepts an unassigned service start while a saved roster exists", async () => {
  const db = new PGlite();
  try {
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
    for (const f of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort()) await db.exec(await readFile("supabase/migrations/" + f, "utf8"));
    const owner = crypto.randomUUID();
    await db.query("insert into auth.users values ($1)", [owner]);
    let current = emptyWorkspace("car_wash"); current.business.configured = true; let version = 0;
    await db.query("select public.ranna_provision_owner($1,$2,$3)", [owner, "owner@example.test", JSON.stringify(current)]);
    const save = async (next: Workspace, action: string) => {
      const res = await db.query<{ ranna_commit: boolean }>("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [owner, version, JSON.stringify(next), crypto.randomUUID(), owner, action, null]);
      assert.equal(res.rows[0].ranna_commit, true); current = next; version++;
    };
    const apply = (c: Command) => applyCommand(current, c, crypto.randomUUID());
    await save(apply({ action: "employee.create", name: "Saved worker" }), "employee.create");
    await save(apply({ action: "guest.create", ...guest }), "guest.create");
    // Mirrors lib/mutations.ts for Starter: apply against a masked roster, keep the saved one.
    const command:Command = { action: "guest.start", id: current.guests[0].id };
    const next = preservePlanData(applyCommand(workspaceForPlan(current, "starter"), command, crypto.randomUUID()), current, "starter", command);
    await save(next, "guest.start");
    assert.equal(current.tickets[0].status, "preparing");
    assert.equal(current.tickets[0].employeeId, undefined);

    // Assigned workers are still capacity-checked.
    const busy = structuredClone(current);
    busy.employees![0].availability = "break";
    busy.tickets[0].employeeId = busy.employees![0].id;
    await assert.rejects(save(busy, "employee.assign"), /Employee busy or unavailable/);
  } finally { await db.close(); }
});
