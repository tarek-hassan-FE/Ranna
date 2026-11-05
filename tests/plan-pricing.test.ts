import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { defaultPricing, planQuote, pricingUpdateSchema } from '../lib/plan-pricing.ts';

test('quotes compound plan and annual discounts with one EGP rounding step', () => {
  assert.equal(planQuote(defaultPricing, 'growth', 'annual').amount, 16189);
  const pricing = { ...defaultPricing, growth_discount: 20, annual_discount: 15 };
  assert.deepEqual(planQuote(pricing, 'growth', 'monthly'), { base: 1499, amount: 1199, discount: 20, annual: 0 });
  assert.equal(planQuote(pricing, 'growth', 'annual').amount, 12232);
  assert.equal(planQuote({ ...pricing, annual_discount: 0 }, 'growth', 'annual').amount, 14390);
  assert.equal(planQuote({ ...pricing, growth_discount: 100 }, 'growth', 'annual').amount, 0);
  for (const patch of [{growth_price:0},{growth_price:1.2},{annual_discount:101},{growth_discount:-1},{growth_price:1000001},{version:-1},{other:1}])
    assert.equal(pricingUpdateSchema.safeParse({ ...defaultPricing, ...patch }).success, false);
});

test('pricing migration enforces service-only access, atomic history, stale saves and safe retries', async () => {
  const db = new PGlite();
  try {
    await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to service_role,anon,authenticated;');
    await db.exec(readFileSync('supabase/migrations/20261105123642_creator_plan_pricing.sql', 'utf8'));
    const actor = crypto.randomUUID();
    await db.query('insert into auth.users values($1)', [actor]);
    const { version, ...values } = defaultPricing;
    const write = (v = version, input: object = { ...values, growth_price: 1999 }, who = actor) => db.query<{result: any}>("select public.ranna_update_plan_pricing($1,$2,$3)->'pricing' result", [v, JSON.stringify(input), who]);
    await db.exec('set role service_role');
    const first = (await write()).rows[0].result;
    assert.equal(first.growth_price, 1999); assert.equal(first.version, 1);
    assert.deepEqual((await write()).rows[0].result, first);
    await assert.rejects(write(0, values), /Pricing state changed/);
    await assert.rejects(write(1, {...values, business_price:-1}), /check constraint/);
    await assert.rejects(write(1, {...values, annual_discount:0.5}), /Invalid pricing/);
    await assert.rejects(write(1, {...values, unexpected:1}), /Invalid pricing/);
    const missing = {...values} as Partial<typeof values>; delete missing.starter_price;
    await assert.rejects(write(1, missing), /Invalid pricing/);
    await assert.rejects(write(1, values, crypto.randomUUID()), /foreign key/);
    assert.equal((await db.query<{version:number}>('select version from public.ranna_plan_pricing')).rows[0].version, 1);
    assert.equal((await db.query('select * from public.ranna_plan_pricing_history')).rows.length, 1);
    await write(1, { ...values, annual_discount:0 });
    assert.equal((await db.query('select * from public.ranna_plan_pricing_history')).rows.length, 2);
    await db.exec('reset role');
    assert.equal((await db.query<{count:number}>("select count(*)::int count from pg_tables where tablename in ('ranna_plan_pricing','ranna_plan_pricing_history') and rowsecurity")).rows[0].count, 2);
    for (const role of ['anon', 'authenticated']) {
      await db.exec('set role ' + role);
      await assert.rejects(db.query('select * from public.ranna_plan_pricing'), /permission denied/);
      await assert.rejects(db.query('select * from public.ranna_plan_pricing_history'), /permission denied/);
      await assert.rejects(write(2), /permission denied/);
      await assert.rejects(db.query('update public.ranna_plan_pricing set growth_price=1'), /permission denied/);
      await db.exec('reset role');
    }
  } finally { await db.close(); }
});
