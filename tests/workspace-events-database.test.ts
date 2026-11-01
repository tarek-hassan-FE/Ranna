import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
test('committed invalidations are private, payload-free and scoped; rollback and broadcaster failure are safe',async()=>{
 const db=new PGlite();try{
  await db.exec(`create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;
   grant usage on schema public to anon,authenticated,service_role;
   create schema realtime;create table realtime.messages(payload jsonb,event text,topic text,private boolean);
   create function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language sql as 'insert into realtime.messages values($1,$2,$3,$4)';
   grant usage on schema realtime to service_role;grant all on realtime.messages to service_role;`);
  for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
  const owner=crypto.randomUUID(),other=crypto.randomUUID(),ticket=crypto.randomUUID(),unchanged=crypto.randomUUID(),guest=crypto.randomUUID();
  await db.query('insert into auth.users values($1),($2)',[owner,other]);
  const workspace=emptyWorkspace('car_wash');workspace.business.configured=true;
  workspace.tickets=[{id:ticket,number:1,name:'Private name',reference:'Private reference',note:'Private note',status:'preparing',createdAt:Date.now()},{id:unchanged,number:2,name:'Other',reference:'',note:'',status:'preparing',createdAt:Date.now()}];workspace.guests=[{id:guest,number:1,name:'Secret guest',size:1,status:'waiting',createdAt:Date.now()}];
  for(const id of [owner,other])await db.query('select public.ranna_provision_owner($1,$2,$3)',[id,id+'@example.test',JSON.stringify(workspace)]);
  await db.query("insert into public.ranna_members(workspace_id,email,role) values($1,'staff@example.test','counter')",[owner]);
  await db.exec('delete from realtime.messages;set role service_role');
  workspace.tickets[0].note='Changed private note';
  await db.query('update public.ranna_workspaces set data=$2,version=version+1 where id=$1',[owner,JSON.stringify(workspace)]);
  const messages=(await db.query<{payload:object;event:string;topic:string;private:boolean}>('select * from realtime.messages')).rows;
  assert.deepEqual(messages.map(m=>m.topic).sort(),[`ranna:${owner}`,`ranna:${owner}:ticket:${ticket}`,`ranna:${owner}:guest:${guest}`].sort());
  for(const m of messages){assert.deepEqual(m.payload,{});assert.equal(m.private,true);assert.equal(m.event,'changed');}
  const count=async()=>(await db.query<{n:number}>('select count(*)::int n from realtime.messages')).rows[0].n;
  const before=await count();await db.exec('begin');await db.query('update public.ranna_workspaces set version=version+1 where id=$1',[owner]);await db.exec('rollback');assert.equal(await count(),before);
  await db.query("update public.ranna_members set revoked_at=now() where email='staff@example.test'");
  assert.equal((await db.query<{topic:string}>('select topic from realtime.messages')).rows.at(-1)?.topic,`ranna:${owner}:access`);
  await db.exec('reset role');
  assert.equal((await db.query<{allowed:boolean}>("select has_function_privilege('anon','ranna_private.publish_invalidation()','execute') allowed")).rows[0].allowed,false);
  assert.equal((await db.query<{allowed:boolean}>("select has_function_privilege('authenticated','ranna_private.publish_invalidation()','execute') allowed")).rows[0].allowed,false);
  await db.exec("create or replace function realtime.send(payload jsonb,event text,topic text,private boolean) returns void language plpgsql as $$begin raise exception 'offline';end $$;set role service_role");
  await db.query('update public.ranna_workspaces set version=version+1 where id=$1',[owner]);
  assert.equal(await count(),before+1); // A notification outage never rolls back a business write.
 }finally{await db.close();}
});
