import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {garageCommand,garageLimit,readGarage,updateGarage,type GarageVehicle} from '../lib/garage.ts';

test('garage cars need a type and plate; Arabic digits are normalised',()=>{
  assert.equal(garageCommand.safeParse({action:'add',carModel:'',plate:'123'}).success,false);
  assert.equal(garageCommand.safeParse({action:'add',carModel:'Corolla',plate:' '}).success,false);
  assert.equal(garageCommand.safeParse({action:'add',carModel:'Corolla',plate:'123',extra:1}).success,false);
  const parsed=garageCommand.parse({action:'add',carModel:'Kia Cerato',plate:'ق ر ٤٥٦'});
  assert.equal(parsed.action==='add'&&parsed.plate,'ق ر 456');
});

test('the garage rejects duplicate plates and keeps at most five cars',()=>{
  let cars:GarageVehicle[]=[];
  cars=updateGarage(cars,{action:'add',carModel:'Corolla',plate:'ABC 123'},'00000000-0000-4000-8000-000000000001');
  assert.throws(()=>updateGarage(cars,{action:'add',carModel:'Other',plate:'abc-123'}),/already in your garage/);
  for(let i=2;i<=garageLimit;i++)cars=updateGarage(cars,{action:'add',carModel:'Car '+i,plate:'P'+i});
  assert.equal(cars.length,garageLimit);
  assert.throws(()=>updateGarage(cars,{action:'add',carModel:'Sixth',plate:'P6'}),/up to 5 cars/);
  cars=updateGarage(cars,{action:'remove',id:'00000000-0000-4000-8000-000000000001'});
  assert.equal(cars.length,garageLimit-1);
  assert.deepEqual(readGarage([{id:'x',carModel:'A',plate:'1'},{id:1},null,'bad']),[{id:'x',carModel:'A',plate:'1'}]);
  assert.deepEqual(readGarage(undefined),[]);
});

test('the database keeps garages private and caps them at five cars',async()=>{
  const db=new PGlite();
  try{
    await db.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;');
    for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
    const id=crypto.randomUUID();await db.query('insert into auth.users values ($1)',[id]);
    await db.query("insert into public.ranna_customer_accounts(id,name,email,phone,consent_at) values($1,'Guest','g@example.test','',now())",[id]);
    assert.deepEqual((await db.query<{vehicles:unknown}>('select vehicles from public.ranna_customer_accounts where id=$1',[id])).rows[0].vehicles,[]);
    const six=JSON.stringify(Array.from({length:6},(_,i)=>({id:String(i),carModel:'C',plate:'P'+i})));
    await assert.rejects(db.query('update public.ranna_customer_accounts set vehicles=$2 where id=$1',[id,six]),/check/);
    await assert.rejects(db.query(`update public.ranna_customer_accounts set vehicles='{}'::jsonb where id=$1`,[id]),/check/);
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select vehicles from public.ranna_customer_accounts'),/permission denied/);
  }finally{await db.close();}
});
