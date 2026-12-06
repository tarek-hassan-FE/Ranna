import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { accessState, annualPrice, trialState, validPlan, type BusinessPlan } from "../lib/plans.ts";
import { emptyWorkspace } from "../lib/access.ts";
import { applyCommand } from "../lib/model.ts";

test("plan prices, safe preferences and exact seven-day expiry", () => {
  assert.equal(annualPrice(1499), 16189);
  assert.equal(validPlan("business"), "business");
  assert.equal(validPlan("admin"), "growth");
  const plan: BusinessPlan = { selected_plan: "growth", billing_cycle: "monthly", access_mode: "trial", trial_started_at: "2026-10-01T10:00:00Z", trial_ends_at: "2026-10-08T10:00:00Z" };
  const end = Date.parse(plan.trial_ends_at!);
  assert.deepEqual(trialState(plan, end - 1), { expired: false, daysLeft: 1 });
  assert.equal(trialState(plan, end).expired, true);
  assert.equal(trialState({ ...plan, trial_ends_at: "invalid" }, end).expired, true);
  assert.deepEqual(trialState({ ...plan, access_mode: "pilot" }, end), { expired: false, daysLeft: null });
});

test("database trials preserve existing pilots, reject expired intake atomically and cannot be reset by sign-in", async () => {
  const db = new PGlite();
  try {
    await db.exec("create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
    const files = readdirSync("supabase/migrations").filter(file => file.endsWith(".sql")).sort();
    for (const file of files.filter(file => file < "20261030154738_pricing_trials.sql")) await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
    const legacy = crypto.randomUUID(), owner = crypto.randomUUID();
    await db.query("insert into auth.users values ($1),($2)", [legacy, owner]);
    const state = emptyWorkspace();
    await db.query("select public.ranna_provision_owner($1,'old@example.test',$2)", [legacy, JSON.stringify(state)]);
    await db.exec(readFileSync("supabase/migrations/" + "20261030154738_pricing_trials.sql", "utf8"));
    const provision = (plan = "business") => db.query("select public.ranna_provision_owner($1,'new@example.test',$2)", [owner, JSON.stringify({ ...state, registrationPlan: plan, registrationCycle: "annual" })]);
    await provision();
    const getPlan = async (id = owner) => (await db.query<BusinessPlan>("select * from public.ranna_business_plans where workspace_id=$1", [id])).rows[0];
    const original = await getPlan();
    assert.equal(original.selected_plan, "business");
    assert.equal(original.billing_cycle, "annual");
    assert.equal(original.access_mode, "trial");
    assert.equal(Number((await db.query<{ seconds: number }>("select extract(epoch from trial_ends_at-trial_started_at)::int seconds from public.ranna_business_plans where workspace_id=$1", [owner])).rows[0].seconds), 604800);
    assert.equal((await getPlan(legacy)).access_mode, "pilot");
    await provision("starter");
    assert.deepEqual(await getPlan(), original);
    const rid = crypto.randomUUID();
    const created = applyCommand(state, { action: "ticket.create" }, rid);
    const commit = (version: number, next: unknown, request: string, action: string, actor = owner) => db.query("select public.ranna_commit($1,$2,$3,$4,$5,$6,null)", [owner, version, JSON.stringify(next), request, actor, action]);
    await commit(0, created, rid, "ticket.create");
    await db.query("update public.ranna_business_plans set trial_started_at=now()-interval '8 days',trial_ends_at=now()-interval '1 day' where workspace_id=$1", [owner]);
    for (const action of ["ticket.create", "guest.create", "guest.join"]) {
      await assert.rejects(commit(1, created, crypto.randomUUID(), action), /Business trial expired/);
    }
    assert.equal((await db.query<{ version: number }>("select version from public.ranna_workspaces where id=$1", [owner])).rows[0].version, 1);
    assert.equal((await db.query<{ count: number }>("select count(*)::int count from public.ranna_commands where workspace_id=$1", [owner])).rows[0].count, 1);
    await commit(0, created, rid, "ticket.create"); // Already-accepted retries remain idempotent after expiry.
    const nextId = crypto.randomUUID();
    const ready = applyCommand(created, { action: "ticket.status", id: created.tickets[0].id, status: "ready" }, nextId);
    await commit(1, ready, nextId, "ticket.status");
    const expired = await getPlan();
    await provision();
    assert.deepEqual(await getPlan(), expired);
    await db.query("update public.ranna_business_plans set selected_plan='starter',billing_cycle='monthly' where workspace_id=$1", [owner]);
    await assert.rejects(commit(2, ready, crypto.randomUUID(), "ticket.create"), /Business trial expired/);
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(db.query("select * from public.ranna_business_plans"), /permission denied/);
      await assert.rejects(db.query("update public.ranna_business_plans set access_mode='pilot'"), /permission denied/);
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});

test("paid access keeps an ended trial open until paid_until, then asks to renew", () => {
  const plan: BusinessPlan = { selected_plan: "growth", billing_cycle: "monthly", access_mode: "trial", trial_started_at: "2026-10-01T10:00:00Z", trial_ends_at: "2026-10-08T10:00:00Z" };
  const now = Date.parse("2026-12-06T10:00:00Z");
  assert.deepEqual(accessState(plan, now), { kind: "trial", expired: true, daysLeft: 0, endsAt: plan.trial_ends_at });
  const paid = { ...plan, paid_until: "2027-01-06T22:00:00Z" };
  assert.deepEqual(accessState(paid, now), { kind: "paid", expired: false, daysLeft: 32, endsAt: paid.paid_until });
  assert.deepEqual(accessState(paid, Date.parse(paid.paid_until)), { kind: "paid", expired: true, daysLeft: 0, endsAt: paid.paid_until });
  assert.equal(accessState({ ...paid, access_mode: "pilot", trial_started_at: null, trial_ends_at: null }, now).kind, "pilot");
});
