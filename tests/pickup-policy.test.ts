import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { canCommand, customerWorkspace, emptyWorkspace } from "../lib/access.ts";
import { applyCommand, commandSchema, type Command, type Workspace } from "../lib/model.ts";
import { pickupPolicySchema, pickupPolicyText } from "../lib/pickup-policy.ts";
import { defaultStationConfig, PICKUP } from "../lib/stations.ts";
import { phoneWorkspace } from "../lib/station-phone.ts";

const run = (s: Workspace, command: Command) => applyCommand(s, command, crypto.randomUUID());
const configure = (ar: string, en = ""): Command => ({ action: "pickupPolicy.configure", policy: { ar, en } });

test("pickup policy text is trimmed, capped at 500 characters, and empty means none", () => {
  assert.deepEqual(pickupPolicySchema.parse({ ar: "  الاستلام لحد 11 بالليل  " }), { ar: "الاستلام لحد 11 بالليل", en: "" });
  assert.ok(pickupPolicySchema.safeParse({ ar: "a".repeat(500), en: "" }).success);
  assert.ok(!pickupPolicySchema.safeParse({ ar: "a".repeat(501), en: "" }).success);
  assert.ok(!commandSchema.safeParse({ action: "pickupPolicy.configure", policy: { ar: "x", en: "", html: "<b>" } }).success, "no extra fields");
  let s = emptyWorkspace("car_wash");
  s = run(s, configure("الاستلام لحد 11 بالليل", "Collect by 11 pm"));
  assert.deepEqual(s.business.pickupPolicy, { ar: "الاستلام لحد 11 بالليل", en: "Collect by 11 pm" });
  assert.equal(pickupPolicyText(s.business.pickupPolicy, false), "Collect by 11 pm");
  s = run(s, configure("   ", ""));
  assert.equal(s.business.pickupPolicy, undefined);
  assert.equal(pickupPolicyText({ ar: "بالعربي", en: "" }, false), "بالعربي", "English falls back to Arabic");
});

test("only the owner and managers can edit the pickup policy", () => {
  const command = configure("x");
  assert.equal(canCommand("owner", command), true);
  assert.equal(canCommand("admin", command), true);
  for (const role of ["cashier", "counter", "operator", "display", "handover"] as const) assert.equal(canCommand(role, command), false, role);
});

test("the guest ticket gets only the policy text; station phones get none", () => {
  let s = emptyWorkspace("car_wash"); s.business.configured = true;
  s = run(s, { action: "stations.configure", config: defaultStationConfig() });
  s = run(s, configure("الاستلام لحد 11 بالليل"));
  s = run(s, { action: "ticket.create", name: "", reference: "", note: "", phone: "+201012345678", carModel: "Rio", plate: "PP1" });
  const view = customerWorkspace(s, { kind: "ticket", id: s.tickets[0].id, workspace: "w", exp: Date.now() + 60000 });
  assert.deepEqual(view.business.pickupPolicy, { ar: "الاستلام لحد 11 بالليل", en: "" });
  s = run(s, { action: "device.create", id: crypto.randomUUID(), station: PICKUP, label: "Pickup", kind: "phone", expiresAt: Date.now() + 3600000, codeHash: "h".repeat(43) });
  assert.equal(phoneWorkspace(s, s.stationDevices![0]).business.pickupPolicy, undefined);
});

// Real SQL: no migration is needed; the existing owner/admin rules accept it and other roles are refused.
test("the hosted commit accepts the pickup policy from owners and managers only", async () => {
  const db = new PGlite();
  await db.exec("create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;");
  for (const migration of (await readdir("supabase/migrations")).filter(f => f.endsWith(".sql")).sort()) await db.exec(await readFile("supabase/migrations/" + migration, "utf8"));
  const owner = crypto.randomUUID(), admin = crypto.randomUUID(), counter = crypto.randomUUID();
  for (const id of [owner, admin, counter]) await db.query("insert into auth.users values ($1)", [id]);
  let current = emptyWorkspace("car_wash"); current.business.configured = true; let version = 0;
  await db.query("select public.ranna_provision_owner($1,$2,$3)", [owner, "owner@example.test", JSON.stringify(current)]);
  await db.query("insert into public.ranna_members(workspace_id,user_id,email,role) values($1,$2,'admin@example.test','admin'),($1,$3,'service@example.test','counter')", [owner, admin, counter]);
  const commit = async (command: Command, actor: string) => {
    const rid = crypto.randomUUID(), next = applyCommand(current, command, rid);
    const result = await db.query<{ ranna_commit: boolean }>("select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)", [owner, version, JSON.stringify(next), rid, actor, command.action, null]);
    assert.equal(result.rows[0].ranna_commit, true); current = next; version++;
  };
  await commit(configure("الاستلام لحد 11 بالليل"), owner);
  await commit(configure("الاستلام لحد 12 بالليل", "Collect by midnight"), admin);
  assert.equal(current.business.pickupPolicy?.en, "Collect by midnight");
  await assert.rejects(commit(configure("سيبها"), counter), /insufficient role/);
});
