import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { applyCommand } from '../lib/model.ts';
import { emptyWorkspace } from '../lib/access.ts';

test('creator manual payments: service-role writes, audit, idempotence, stale checks, dates and private listing', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
    for (const file of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const creator = crypto.randomUUID(); const owner = crypto.randomUUID();
    await db.query('insert into auth.users(id) values($1),($2)', [creator, owner]);
    for (let i = 0; i < 14; i++) {
      const id = i === 0 ? owner : crypto.randomUUID();
      if (i) await db.query('insert into auth.users(id) values($1)', [id]);
      const s = emptyWorkspace('car_wash'); s.business.nameAr = 'Place ' + String(i).padStart(2, '0');
      await db.query('select public.ranna_provision_owner($1,$2,$3)', [id, `place${i}@example.test`, JSON.stringify(s)]);
      if (i === 13) await db.query("insert into public.ranna_internal_workspaces values($1,'demo')", [id]);
    }
    const before = (await db.query<{trial_ends_at:Date;selected_plan:string}>('select * from public.ranna_business_plans where workspace_id=$1', [owner])).rows[0];
    // These functions must work with the actual server role, without Auth table access.
    await db.exec('set role service_role');
    const list = async (search = '', page = 1, demos = false) => (await db.query<{ value: any }>('select public.ranna_creator_places($1,$2,$3) value', [search, page, demos])).rows[0].value;
    const record = async (id: string, previous: string | null = null, paidOn = '2026-01-02', plan = 'growth', note = 'Cash receipt') => (await db.query<{ value: any }>('select public.ranna_record_manual_payment($1,$2,$3,$4,$5,$6,$7,$8) value', [id, owner, creator, plan, 'monthly', paidOn, previous, note])).rows[0].value;
    const first = await list(); assert.equal(first.total, 13); assert.equal(first.places.length, 12); assert.equal(first.pages, 2);
    assert.equal((await list('', 999)).page, 2); assert.equal((await list('', 2)).places.length, 1); assert.equal((await list('', 1, true)).total, 14);
    assert.equal((await list('PLACE0@EXAMPLE')).total, 1); assert.equal((await list('not here')).pages, 1);
    assert.equal(first.places[0].last_paid_on, null);
    const id = crypto.randomUUID(); const receipt = await record(id);
    assert.equal(receipt.recorded_by, creator); assert.equal(receipt.workspace_id, owner); assert.equal(receipt.selected_plan, 'growth');
    assert.deepEqual(await record(id), receipt);
    await assert.rejects(record(id, null, '2026-01-01'), /Payment retry mismatch/);
    await assert.rejects(record(crypto.randomUUID()), /Payment state changed/);
    await assert.rejects(record(crypto.randomUUID(), id, '2026-01-03', 'starter'), /Payment state changed/);
    await assert.rejects(record(crypto.randomUUID(), id, '2999-01-01'), /Invalid payment date/);
    await assert.rejects(record(crypto.randomUUID(), id, '1999-01-01'), /Invalid payment date/);
    await assert.rejects(record(crypto.randomUUID(), id, '2026-01-03', 'growth', 'x'.repeat(301)), /check constraint/);
    const next = crypto.randomUUID(); await record(next, id, '2026-01-01');
    const place = (await list('place0@example')).places[0];
    assert.equal(place.last_paid_on, '2026-01-02'); assert.equal(place.recent_receipt_id, next); assert.equal(place.last_payment_note, 'Cash receipt');
    assert.equal((await db.query('select * from public.ranna_manual_payments')).rows.length, 2);
    // Each receipt extends paid access; the trial and package are untouched.
    const { paid_until: paidUntil, ...plan } = (await db.query<{trial_ends_at:Date;selected_plan:string;paid_until:Date|null}>('select * from public.ranna_business_plans where workspace_id=$1', [owner])).rows[0];
    const { paid_until: unpaid, ...trialPlan } = before as typeof before & { paid_until: Date | null };
    assert.equal(unpaid, null); assert.deepEqual(plan, trialPlan);
    // 2 Jan covers through 2 Feb (Cairo); the 1 Jan receipt, recorded while that runs, stacks a second month.
    assert.equal(paidUntil?.toISOString(), '2026-03-02T22:00:00.000Z');
    assert.equal(place.paid_until, '2026-03-02T22:00:00+00:00');
    await assert.rejects(db.query('select * from auth.users'), /permission denied/);
    const access = async (enabled: boolean, version: number) => (await db.query<{ value: any }>('select public.ranna_set_place_access($1,$2,$3,$4) value', [owner, creator, enabled, version])).rows[0].value;
    const current = (await db.query<{ data: any }>('select data from public.ranna_workspaces where id=$1', [owner])).rows[0].data;
    const rid = crypto.randomUUID(), nextState = applyCommand(current, {action:'guest.create',name:'',size:1,phone:'01012345678',carModel:'Corolla',plate:'ABC123'}, rid);
    const commit = () => db.query('select public.ranna_commit($1,0,$2,$3,$4,$5,null)', [owner, JSON.stringify(nextState), rid, owner, 'guest.create']);
    await db.query("update public.ranna_workspaces set data=jsonb_set(data,'{guests}',$2) where id=$1", [owner,JSON.stringify([{id:crypto.randomUUID(),status:'called',skipMode:'auto',deadlineAt:1}])]);
    await db.query("insert into public.ranna_push_jobs(workspace_id,kind,target_id,ready_at) values($1,'ticket',$2,1)", [owner,crypto.randomUUID()]);
    assert.equal((await db.query('select * from public.ranna_due_queues()')).rows.length,1);
    assert.deepEqual(await access(false,0), {enabled:false,version:1});
    assert.deepEqual(await access(false,0), {enabled:false,version:1});
    assert.equal((await list('place0@example')).places[0].access_enabled,false);
    await assert.rejects(commit(), /Business access disabled/);
    assert.equal((await db.query<{version:number}>('select version from public.ranna_workspaces where id=$1',[owner])).rows[0].version,0);
    assert.equal((await db.query('select * from public.ranna_claim_jobs($1)',[owner])).rows.length,0);
    assert.equal((await db.query('select * from public.ranna_due_queues()')).rows.length,0);
    await assert.rejects(db.query("insert into public.ranna_subscriptions(id,workspace_id,kind,target_id,subscription,language,token,expires_at) values('s',$1,'ticket',$2,'{}','ar','private',now()+interval '1 day')",[owner,crypto.randomUUID()]), /Business access disabled/);
    await assert.rejects(access(true,0), /Access state changed/);
    // The creator can still list the disabled client and record its offline payment.
    await record(crypto.randomUUID(),next,'2026-01-04');
    assert.deepEqual(await access(true,1), {enabled:true,version:2});
    assert.equal((await db.query('select * from public.ranna_claim_jobs($1)',[owner])).rows.length,1);
    await commit();
    const events = (await db.query<{changed_by:string;enabled:boolean}>('select * from public.ranna_access_events order by version')).rows;
    assert.equal(events.length,2);assert.equal(events[0].changed_by,creator);assert.equal(events[0].enabled,false);assert.equal(events[1].enabled,true);
    const after=(await db.query<{trial_ends_at:Date;selected_plan:string}>('select * from public.ranna_business_plans where workspace_id=$1',[owner])).rows[0];
    assert.deepEqual(after.trial_ends_at,before.trial_ends_at);assert.equal(after.selected_plan,before.selected_plan);

    await db.exec('reset role');
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from public.ranna_manual_payments'), /permission denied/);
      await assert.rejects(db.query('select public.ranna_creator_places()'), /permission denied/);
      await assert.rejects(record(crypto.randomUUID(), next), /permission denied/);
      await assert.rejects(access(false,2), /permission denied/);
      await assert.rejects(db.query('select * from public.ranna_access_events'), /permission denied/);
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});

test('recorded payment reopens check-ins after an expired trial until the paid date', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
    for (const file of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const creator = crypto.randomUUID(); const owner = crypto.randomUUID();
    await db.query('insert into auth.users(id) values($1),($2)', [creator, owner]);
    await db.query('select public.ranna_provision_owner($1,$2,$3)', [owner, 'paid@example.test', JSON.stringify(emptyWorkspace('car_wash'))]);
    await db.query("update public.ranna_business_plans set trial_started_at=now()-interval '8 days',trial_ends_at=now()-interval '1 day' where workspace_id=$1", [owner]);
    await db.exec('set role service_role');
    const plan = async () => (await db.query<{ paid_until: Date | null; billing_cycle: string }>('select paid_until,billing_cycle from public.ranna_business_plans where workspace_id=$1', [owner])).rows[0];
    const today = (await db.query<{ d: string }>("select ((clock_timestamp() at time zone 'Africa/Cairo')::date)::text d")).rows[0].d;
    let visits = 0;
    const create = async () => {
      const row = (await db.query<{ data: any; version: number }>('select data,version from public.ranna_workspaces where id=$1', [owner])).rows[0];
      const rid = crypto.randomUUID();
      const next = applyCommand(row.data, { action: 'guest.create', name: '', size: 1, phone: '0101234567' + visits, carModel: 'Corolla', plate: 'ABC10' + visits++ }, rid);
      await db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)', [owner, row.version, JSON.stringify(next), rid, owner, 'guest.create']);
    };
    await assert.rejects(create(), /Business trial expired/);
    const receipt = (await db.query<{ value: any }>('select public.ranna_record_manual_payment($1,$2,$3,$4,$5,$6,null,$7) value', [crypto.randomUUID(), owner, creator, 'growth', (await plan()).billing_cycle, today, ''])).rows[0].value;
    const until = (await plan()).paid_until!;
    assert.equal(new Date(receipt.paid_until).getTime(), until.getTime());
    const days = (until.getTime() - Date.now()) / 86400000;
    assert.ok(days > 27 && days < 33, `monthly payment covers about a month, got ${days}`);
    await create();
    // Lapsed paid access pauses intake again, with its own renewal error.
    await db.exec('reset role');
    await db.query("update public.ranna_business_plans set paid_until=now()-interval '1 minute' where workspace_id=$1", [owner]);
    await assert.rejects(create(), /Business paid access expired/);
    // An annual receipt after a lapse starts from the payment day and covers a year.
    await db.query("update public.ranna_business_plans set billing_cycle='annual' where workspace_id=$1", [owner]);
    await db.exec('set role service_role');
    const prev = (await db.query<{ id: string }>('select id from public.ranna_manual_payments where workspace_id=$1', [owner])).rows[0].id;
    await db.query('select public.ranna_record_manual_payment($1,$2,$3,$4,$5,$6,$7,$8)', [crypto.randomUUID(), owner, creator, 'growth', 'annual', today, prev, '']);
    const year = ((await plan()).paid_until!.getTime() - Date.now()) / 86400000;
    assert.ok(year > 363 && year < 368, `annual payment covers about a year, got ${year}`);
    await create();
  } finally { await db.close(); }
});

test('migration backfills paid access from receipts recorded before it', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
    const files = readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort();
    const paid = files.indexOf('20261206120000_paid_access_until.sql'); assert.ok(paid > 0);
    for (const file of files.slice(0, paid)) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const creator = crypto.randomUUID(), owner = crypto.randomUUID(), other = crypto.randomUUID();
    await db.query('insert into auth.users(id) values($1),($2),($3)', [creator, owner, other]);
    for (const [id, email] of [[owner, 'a@example.test'], [other, 'b@example.test']]) await db.query('select public.ranna_provision_owner($1,$2,$3)', [id, email, JSON.stringify(emptyWorkspace('car_wash'))]);
    const receipt = (wid: string, paidOn: string, cycle: string, at: string) => db.query('insert into public.ranna_manual_payments(id,workspace_id,selected_plan,billing_cycle,paid_on,recorded_by,recorded_at) values($1,$2,$3,$4,$5,$6,$7)', [crypto.randomUUID(), wid, 'growth', cycle, paidOn, creator, at]);
    // Two monthly receipts: the second, recorded while the first runs, stacks.
    await receipt(owner, '2026-11-20', 'monthly', '2026-11-20T10:00:00Z');
    await receipt(owner, '2026-12-05', 'monthly', '2026-12-05T10:00:00Z');
    await receipt(other, '2026-12-01', 'annual', '2026-12-01T10:00:00Z');
    for (const file of files.slice(paid)) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const until = async (wid: string) => (await db.query<{ paid_until: Date }>('select paid_until from public.ranna_business_plans where workspace_id=$1', [wid])).rows[0].paid_until.toISOString();
    assert.equal(await until(owner), '2027-01-20T22:00:00.000Z');
    assert.equal(await until(other), '2027-12-01T22:00:00.000Z');
  } finally { await db.close(); }
});
