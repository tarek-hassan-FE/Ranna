import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand, effectiveCommand, type Command } from "../lib/model.ts";
import { defaultStationConfig, setMvpStations, PICKUP, RECEPTION, WASH } from "../lib/stations.ts";

// Most tests here cover the middle-station flow, which MVP_STATIONS hides (not deletes).
// The MVP tests at the end of the file switch it back on.
setMvpStations(false);

// Real SQL (PGlite): the hosted commit checks must accept station moves by service staff and
// live paired phones, and reject revoked phones. The server passes the effective action name.
test("station moves commit for service staff and paired phones only", async t => {
  const db = new PGlite();
  await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
  for (const migration of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort()) await db.exec(await readFile("supabase/migrations/" + migration, "utf8"));
  const owner = crypto.randomUUID(), counter = crypto.randomUUID();
  for (const id of [owner, counter]) await db.query("insert into auth.users values ($1)", [id]);
  let current = emptyWorkspace("car_wash"); current.business.configured = true; let version = 0;
  await db.query("select public.ranna_provision_owner($1,$2,$3)", [owner, "owner@example.test", JSON.stringify(current)]);
  await db.query("update public.ranna_business_plans set selected_plan='growth' where workspace_id=$1", [owner]);
  await db.query("insert into public.ranna_members(workspace_id,user_id,email,role) values($1,$2,'service@example.test','counter')", [owner, counter]);
  const save = async (command: Command, actor = owner) => {
    const rid = crypto.randomUUID(), next = applyCommand(current, command, rid);
    const effective = effectiveCommand(current, command), action = effective.action;
    // As lib/mutations.ts does: the verified actor received the keys.
    if (effective.action === "guest.keysReceived") next.guests.find(g => g.id === effective.id)!.keysReceivedBy = actor;
    const result = await db.query<{ ranna_commit: boolean }>("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [owner, version, JSON.stringify(next), rid, actor, action, null]);
    assert.equal(result.rows[0].ranna_commit, true); current = next; version++;
  };
  const tryActor = (command: Command, actor: string) => {
    const rid = crypto.randomUUID(), next = applyCommand(current, command, rid);
    return db.query("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [owner, version, JSON.stringify(next), rid, actor, effectiveCommand(current, command).action, null]);
  };
  await save({ action: "stations.configure", config: { ...defaultStationConfig(), sections: [...defaultStationConfig().sections, { id: "trucks", ar: "نقل", en: "Trucks" }] } });
  const checkIn = async (phone: string) => {
    await save({ action: "guest.create", name: "", size: 1, phone, carModel: "Corolla", plate: phone.slice(-4), note: "", reference: "" });
    const id = current.guests.at(-1)!.id; await save({ action: "guest.keysReceived", id }); return id;
  };
  const normal = await checkIn("01012345600"), vip = await checkIn("01012345601");

  await t.test("reception can start a later car in the same queue", async () => {
    const later = await checkIn("01012345602");
    await save({ action: "station.advance", kind: "guest", id: later, from: RECEPTION }, counter);
    assert.equal(current.guests.find(g => g.id === later)!.status, "in_service");
    assert.equal(current.guests.find(g => g.id === normal)!.status, "waiting");
  });
  await t.test("a truck starts ahead of a waiting car in the other line (one line per section)", async () => {
    await save({ action: "visit.section", kind: "guest", id: vip, sectionId: "trucks" }, counter);
    await save({ action: "station.advance", kind: "guest", id: vip, from: RECEPTION }, counter);
    assert.equal(current.guests.find(g => g.id === vip)!.status, "in_service");
  });
  await t.test("service staff move a car between stations", async () => {
    const ticket = current.tickets.find(x => x.guestId === vip)!.id;
    await save({ action: "station.advance", kind: "ticket", id: ticket, from: "interior" }, counter);
    await save({ action: "station.back", id: ticket, from: "exterior" }, counter);
    assert.equal(current.tickets.find(x => x.id === ticket)!.stationId, "interior");
  });
  await t.test("a paired phone moves cars until it is unpaired", async () => {
    const id = crypto.randomUUID();
    await save({ action: "device.create", id, station: RECEPTION, label: "Reception phone", kind: "phone", expiresAt: Date.now() + 86400000, codeHash: "a".repeat(43) });
    await save({ action: "device.pair", id }, "device:" + id);
    await save({ action: "station.advance", kind: "guest", id: normal, from: RECEPTION }, "device:" + id);
    await assert.rejects(tryActor({ action: "employee.create", name: "Sneaky", shiftIds: [] }, "device:" + id), /not paired/);
    // A reception phone registers a car like reception staff.
    await save({ action: "guest.create", name: "", size: 1, phone: "01012345609", carModel: "Rio", plate: "NEW9", note: "", reference: "" }, "device:" + id);
    await save({ action: "device.revoke", id });
    const ticket = current.tickets.find(x => x.guestId === normal)!.id;
    await assert.rejects(tryActor({ action: "station.advance", kind: "ticket", id: ticket, from: "interior" }, "device:" + id), /not paired/);
    await assert.rejects(tryActor({ action: "station.advance", kind: "ticket", id: ticket, from: "interior" }, "device:" + crypto.randomUUID()), /not paired/);
  });
  await t.test("station stays reach the reporting ledger", async () => {
    const ticket = current.tickets.find(x => x.guestId === vip)!;
    await db.query("select public.ranna_capture_report_item($1,'ticket',$2)", [owner, JSON.stringify(ticket)]);
    const row = await db.query<{ data: { stations?: unknown[]; sectionId?: string } }>("select data from public.ranna_report_sources where id=$1", [ticket.id]);
    assert.equal(row.rows[0].data.sectionId, "trucks");
    assert.ok(row.rows[0].data.stations?.length);
  });
});

// MVP (no migration needed): a reception phone registers a car and starts its wash; a pickup
// phone marks it ready, can undo that, and hands it off. Checked as guest.start / ticket.status.
test("MVP: reception and pickup phones commit the two-station flow", async () => {
  setMvpStations(true);
  try {
    const db = new PGlite();
    await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
    for (const migration of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort()) await db.exec(await readFile("supabase/migrations/" + migration, "utf8"));
    const owner = crypto.randomUUID();
    await db.query("insert into auth.users values ($1)", [owner]);
    let current = emptyWorkspace("car_wash"); current.business.configured = true; let version = 0;
    await db.query("select public.ranna_provision_owner($1,$2,$3)", [owner, "owner@example.test", JSON.stringify(current)]);
    const save = async (command: Command, actor = owner) => {
      const rid = crypto.randomUUID(), next = applyCommand(current, command, rid);
      const result = await db.query<{ ranna_commit: boolean }>("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [owner, version, JSON.stringify(next), rid, actor, effectiveCommand(current, command).action, null]);
      assert.equal(result.rows[0].ranna_commit, true); current = next; version++;
    };
    await save({ action: "stations.configure", config: { ...defaultStationConfig(), stations: [] } });
    const reception = crypto.randomUUID(), pickup = crypto.randomUUID();
    for (const [id, station] of [[reception, RECEPTION], [pickup, PICKUP]]) {
      await save({ action: "device.create", id, station, label: station, kind: "phone", expiresAt: Date.now() + 86400000, codeHash: "a".repeat(43) });
      await save({ action: "device.pair", id }, "device:" + id);
    }
    await save({ action: "guest.create", name: "", size: 1, phone: "01012345688", carModel: "Rio", plate: "MVP8", note: "", reference: "" }, "device:" + reception);
    const guest = current.guests.at(-1)!.id;
    await save({ action: "station.advance", kind: "guest", id: guest, from: RECEPTION }, "device:" + reception);
    const ticket = current.tickets.find(x => x.guestId === guest)!.id;
    assert.equal(current.tickets.find(x => x.id === ticket)!.stationId, WASH);
    await save({ action: "station.advance", kind: "ticket", id: ticket, from: WASH }, "device:" + pickup);
    await save({ action: "ticket.status", id: ticket, status: "preparing" }, "device:" + pickup);
    await save({ action: "station.advance", kind: "ticket", id: ticket, from: WASH }, "device:" + pickup);
    assert.equal(current.tickets.find(x => x.id === ticket)!.status, "ready");
    await save({ action: "station.advance", kind: "ticket", id: ticket, from: PICKUP }, "device:" + pickup);
    assert.equal(current.tickets.find(x => x.id === ticket)!.status, "collected");
  } finally { setMvpStations(false); }
});
