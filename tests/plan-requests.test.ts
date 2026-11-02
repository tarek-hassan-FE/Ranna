import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { emptyWorkspace } from '../lib/access.ts';

test('plan requests preserve entitlements until creator review, audit decisions, serialize retries and deny browser roles', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
    for (const file of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const owner = crypto.randomUUID(), creator = crypto.randomUUID(), other = crypto.randomUUID();
    await db.query('insert into auth.users(id) values($1),($2),($3)', [owner, creator, other]);
    await db.query('select public.ranna_provision_owner($1,$2,$3)', [owner, 'plan@example.test', JSON.stringify(emptyWorkspace('car_wash'))]);
    await db.exec('set role service_role');
    const current = async () => (await db.query<any>('select * from public.ranna_business_plans where workspace_id=$1', [owner])).rows[0];
    const security = (await db.query<any>("select relrowsecurity from pg_class where oid='public.ranna_plan_requests'::regclass")).rows[0];
    assert.equal(security.relrowsecurity, true);
    const functions = (await db.query<any>("select prosecdef from pg_proc where proname in ('ranna_request_plan_change','ranna_review_plan_change')")).rows;
    assert.equal(functions.length, 2); assert.ok(functions.every(row => !row.prosecdef));
    const before = await current();
    const submit = async (id: string, plan = 'business', cycle = 'annual', actor = owner) => (await db.query<any>('select public.ranna_request_plan_change($1,$2,$3,$4,$5) value', [id, owner, actor, plan, cycle])).rows[0].value;
    const review = async (id: string, decision = 'approved', workspace = owner) => (await db.query<any>('select public.ranna_review_plan_change($1,$2,$3,$4) value', [id, workspace, creator, decision])).rows[0].value;
    const list = async () => (await db.query<any>("select public.ranna_creator_places('plan@example.test') value")).rows[0].value.places[0];
    await assert.rejects(submit(crypto.randomUUID(), 'business', 'annual', other), /Owner access required/);
    await assert.rejects(submit(crypto.randomUUID(), 'growth', 'monthly'), /Plan already selected/);
    const id = crypto.randomUUID(), pending = await submit(id);
    assert.equal(pending.status, 'pending'); assert.deepEqual(await submit(id), pending);
    assert.deepEqual(await current(), before);
    assert.equal((await list()).plan_request.id, id); assert.equal((await list()).selected_plan, 'growth');
    await assert.rejects(submit(id, 'starter'), /retry mismatch/);
    await assert.rejects(submit(crypto.randomUUID()), /Plan request pending/);
    await assert.rejects(review(crypto.randomUUID()), /Plan request changed/);
    const approved = await review(id);
    assert.equal(approved.status, 'approved'); assert.equal(approved.reviewed_by, creator); assert.ok(approved.reviewed_at);
    assert.deepEqual(await review(id), approved);
    await assert.rejects(review(id, 'rejected'), /Plan request changed/);
    assert.equal((await current()).selected_plan, 'business'); assert.equal((await current()).billing_cycle, 'annual');
    assert.equal((await current()).trial_ends_at.getTime(), before.trial_ends_at.getTime());
    assert.equal((await current()).access_version, before.access_version);
    assert.equal((await list()).plan_request, null);
    assert.equal((await db.query('select * from public.ranna_manual_payments')).rows.length, 0);
    const rejectedId = crypto.randomUUID(); await submit(rejectedId, 'starter', 'monthly');
    const rejected = await review(rejectedId, 'rejected'); assert.deepEqual(await review(rejectedId, 'rejected'), rejected);
    assert.equal((await current()).selected_plan, 'business');
    // A late network retry cannot reopen a rejected request or replace a newer one.
    const newer = crypto.randomUUID(); await submit(newer, 'growth', 'monthly');
    assert.equal((await submit(rejectedId, 'starter', 'monthly')).status, 'rejected');
    assert.equal((await list()).plan_request.id, newer);
    await assert.rejects(review(rejectedId), /Plan request changed/);
    // Out-of-band plan changes invalidate approval instead of applying a stale request.
    await db.query("update public.ranna_business_plans set billing_cycle='monthly' where workspace_id=$1", [owner]);
    await assert.rejects(review(newer), /Plan request changed/);
    await review(newer, 'rejected');
    await db.query("update public.ranna_members set revoked_at=now() where workspace_id=$1", [owner]);
    await assert.rejects(submit(crypto.randomUUID(), 'starter'), /Owner access required/);
    await assert.rejects(db.query('select * from auth.users'), /permission denied/);
    await db.exec('reset role');
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from public.ranna_plan_requests'), /permission denied/);
      await assert.rejects(submit(crypto.randomUUID()), /permission denied/);
      await assert.rejects(review(id), /permission denied/);
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});
