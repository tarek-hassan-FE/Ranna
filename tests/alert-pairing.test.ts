import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { emptyWorkspace } from '../lib/access.ts';
import { pairingToken, PAIR_PREFIX } from '../lib/alert-pairing.ts';

test('clipboard pairing accepts only its own opaque token format', () => {
  assert.equal(pairingToken(' ' + PAIR_PREFIX + 'a'.repeat(43) + '\n'), 'a'.repeat(43));
  for (const value of ['https://ranna.example/?access=secret', '482719', PAIR_PREFIX + 'a'.repeat(42), PAIR_PREFIX + 'a'.repeat(44), PAIR_PREFIX + '/'.repeat(43), 'evil:' + PAIR_PREFIX + 'a'.repeat(43)]) assert.equal(pairingToken(value), null);
});

test('private pairing serializes single-use codes, renews later visits and revokes enrollments', async () => {
  const db = new PGlite();
  const browser = 'b'.repeat(64), app = 'a'.repeat(64), offer = 'f'.repeat(64), wid = '00000000-0000-4000-8000-000000000001';
  const t1 = '00000000-0000-4000-8000-000000000002', t2 = '00000000-0000-4000-8000-000000000003';
  const subscription = { endpoint: 'https://web.push.apple.com/test', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } };
  const rpc = async (operation: string, params: { browser?: string; app?: string; offer?: string; token?: string; tid?: string; subscription?: unknown; exp?: number } = {}) => {
    const result = await db.query<{ result: Record<string, unknown> }>('select public.ranna_alert_pair($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) result', [operation, params.browser ?? null, params.app ?? null, params.offer ?? null, params.token ?? null, wid, 'ticket', params.tid ?? t1, params.subscription ? JSON.stringify(params.subscription) : null, 'ar', params.exp ?? 1000]);
    return result.rows[0].result;
  };
  const count = async () => (await db.query<{ n: number }>('select count(*)::int n from public.ranna_subscriptions')).rows[0].n;
  try {
    await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
    for (const file of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'));
    const workspace = emptyWorkspace();
    workspace.tickets = [t1, t2].map((id, i) => ({ id, number: i + 1, name: '', reference: '', note: '', status: 'preparing', createdAt: Date.now() }));
    await db.query('insert into auth.users(id) values($1)', [wid]);
    await db.query('insert into public.ranna_workspaces(id,data) values($1,$2)', [wid, JSON.stringify(workspace)]);
    assert.equal((await rpc('status', { browser: 'c'.repeat(64) })).paired, false);
    await rpc('offer', { browser, offer, token: 'ticket-one' });
    assert.equal((await rpc('enroll', { browser, token: 'ticket-one' })).enabled, false);
    const race = await Promise.all([rpc('connect', { app, offer }), rpc('connect', { app: 'd'.repeat(64), offer })]);
    assert.equal(race.filter(r => r.paired).length, 1); assert.equal(race.filter(r => r.invalid).length, 1);
    assert.equal((await rpc('status', { browser })).token, null, 'browser status cannot retrieve app ticket capability');
    assert.equal((await rpc('status', { app })).token, 'ticket-one');
    await rpc('register', { app, subscription });
    await db.query("insert into public.ranna_subscriptions(id,workspace_id,kind,target_id,subscription,language,token,expires_at,last_ready_at) values('legacy',$1,'ticket',$2,$3,'ar','t',now()+interval '1 day',123)", [wid, t1, JSON.stringify(subscription)]);
    assert.deepEqual(await rpc('enroll', { browser, token: 'ticket-one' }), { paired: true, enabled: true, fresh: true });
    assert.equal((await rpc('enroll', { browser, token: 'ticket-one' })).fresh, false);
    assert.equal(await count(), 1);
    assert.equal((await db.query<{ last_ready_at: number }>('select last_ready_at from public.ranna_subscriptions')).rows[0].last_ready_at, 123, 'existing installation enrollment transfers its accepted event');
    // Repeated camera scans enroll through the browser while the app is closed.
    assert.equal((await rpc('enroll', { browser, tid: t2, token: 'ticket-two', exp: 2000 })).enabled, true);
    await rpc('enroll', { browser, token: 'ticket-one', exp: 1000 });
    assert.equal((await rpc('status', { app })).token, 'ticket-two', 'an older tab must not replace the newer visit');
    await rpc('mute', { browser, tid: t2 });
    assert.equal((await rpc('enroll', { app, tid: t2, token: 'ticket-two' })).muted, true);
    assert.equal(await count(), 1);
    assert.equal((await rpc('enable', { app, tid: t2, token: 'ticket-two' })).enabled, true);
    assert.equal(await count(), 2);
    await rpc('register', { app, subscription: { ...subscription, endpoint: 'https://web.push.apple.com/new' } });
    const endpoints = await db.query<{ endpoint: string }>("select subscription->>'endpoint' endpoint from public.ranna_subscriptions");
    assert.ok(endpoints.rows.every(row => row.endpoint.endsWith('/new')));
    await rpc('register', { app });
    assert.equal(await count(), 0); assert.equal((await rpc('enroll', { browser, token: 'ticket-one' })).enabled, false);
    await rpc('register', { app, subscription });
    await rpc('enroll', { browser, token: 'ticket-one' });
    await rpc('disconnect', { browser });
    assert.equal(await count(), 0); assert.equal((await rpc('status', { app })).paired, false);
    assert.equal((await rpc('connect', { app, offer })).invalid, true);
    // Expired offers cannot connect; expiry cannot be renewed just by reusing cookies.
    await rpc('offer', { browser, offer, token: 'ticket-one' });
    await db.exec("update public.ranna_alert_pairs set offer_expires_at=now()-interval '1 second'");
    assert.equal((await rpc('connect', { app, offer })).invalid, true);
    await rpc('offer', { browser, offer, token: 'ticket-one' }); await rpc('connect', { app, offer });
    await rpc('register', { app, subscription });
    for (let i = 0; i < 5; i++) await db.query("insert into public.ranna_subscriptions(id,workspace_id,kind,target_id,subscription,language,token,expires_at) values($1,$2,'ticket',$3,$4,'ar','t',now()+interval '1 day')", ['existing-' + i, wid, t1, JSON.stringify({ ...subscription, endpoint: 'https://web.push.apple.com/other-' + i })]);
    assert.equal((await rpc('enroll', { browser, token: 'ticket-one' })).full, true);
    await db.exec('delete from public.ranna_subscriptions'); await rpc('enroll', { browser, token: 'ticket-one' });
    await db.exec("update public.ranna_alert_pairs set expires_at=now()+interval '1 minute'");
    await rpc('enroll', { browser, token: 'ticket-one' });
    assert.equal((await db.query<{ bounded: boolean }>("select expires_at<now()+interval '2 minutes' bounded from public.ranna_subscriptions")).rows[0].bounded, true);
    await db.exec("update public.ranna_alert_pairs set expires_at=now()-interval '1 second'");
    assert.equal((await rpc('status', { app })).paired, false);
    await rpc('offer', { browser: 'c'.repeat(64), offer: 'e'.repeat(64), token: 'new' });
    assert.equal(await count(), 0, 'expiry cleanup removes managed subscriptions');
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(rpc('status', { browser }), /permission denied/);
      for (const table of ['ranna_alert_pairs', 'ranna_alert_pair_visits']) await assert.rejects(db.query('select * from public.' + table), /permission denied/);
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});
