import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';

test('PostgreSQL migration: access isolation, concurrency, deduplication, archive and outbox',async t=>{
 const db=new PGlite();
 await db.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;');
 for(const migration of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()) await db.exec(await readFile('supabase/migrations/'+migration,'utf8'));
 const owner=randomUUID(),other=randomUUID(),staff=randomUUID();
 await db.query('insert into auth.users values ($1),($2),($3)',[owner,other,staff]);
 for(const [id,email] of [[owner,'one@example.test'],[other,'two@example.test']])await db.query('select public.ranna_provision_owner($1,$2,$3)',[id,email,JSON.stringify(emptyWorkspace())]);
 const commit=(wid:string,version:number,data:unknown,rid:string,actor:string,action:string,event:unknown=null)=>db.query<{ranna_commit:boolean}>('select public.ranna_commit($1,$2,$3,$4,$5,$6,$7)',[wid,version,JSON.stringify(data),rid,actor,action,event?JSON.stringify(event):null]);
 let current=emptyWorkspace();let version=0;
 await t.test('browser roles cannot read tables or invoke privileged functions',async()=>{
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   await assert.rejects(db.query('select * from public.ranna_workspaces'),/permission denied/);
   await assert.rejects(db.query('select public.ranna_provision_owner($1,$2,$3)',[owner,'hacker@example.test','{}']),/permission denied/);
   await db.exec('reset role');
  }
 });
 await t.test('cross-business actor cannot write another workspace',async()=>{
  await assert.rejects(commit(owner,0,current,randomUUID(),other,'ticket.create'),/Membership revoked/);
 });
 await t.test('concurrent ticket writes only admit one version and deduplicate the request',async()=>{
  const r1=randomUUID(),r2=randomUUID();const a=applyCommand(current,{action:'ticket.create'},r1),b=applyCommand(current,{action:'ticket.create'},r2);
  const results=await Promise.all([commit(owner,0,a,r1,owner,'ticket.create'),commit(owner,0,b,r2,owner,'ticket.create')]);
  assert.deepEqual(results.map(r=>r.rows[0].ranna_commit),[true,false]);current=a;version=1;
  assert.equal((await commit(owner,version,a,r1,owner,'ticket.create')).rows[0].ranna_commit,false);
  const fresh=applyCommand(current,{action:'ticket.create'},r2);assert.equal((await commit(owner,version,fresh,r2,owner,'ticket.create')).rows[0].ranna_commit,true);current=fresh;version++;
  assert.deepEqual(current.tickets.map(t=>t.number),[1,2]);
 });
 await t.test('staff role and revocation checked again inside transaction',async()=>{
  await db.query("insert into public.ranna_members(workspace_id,email,user_id,role) values($1,'staff@example.test',$2,'cashier')",[owner,staff]);
  await assert.rejects(commit(owner,version,current,randomUUID(),staff,'ticket.status'),/insufficient role/);
  await db.query('update public.ranna_members set revoked_at=now() where user_id=$1',[staff]);
  await assert.rejects(commit(owner,version,current,randomUUID(),staff,'ticket.create'),/Membership revoked/);
 });
 await t.test('status commit atomically enqueues a job; lease excludes repeat claiming',async()=>{
  const rid=randomUUID();current=applyCommand(current,{action:'ticket.status',id:current.tickets[0].id,status:'ready'},rid);const event={kind:'ticket',id:current.tickets[0].id,readyAt:current.tickets[0].readyAt};
  assert.equal((await commit(owner,version,current,rid,owner,'ticket.status',event)).rows[0].ranna_commit,true);version++;
  assert.equal((await db.query('select * from public.ranna_claim_jobs($1)',[other])).rows.length,0);
  assert.equal((await db.query('select * from public.ranna_claim_jobs($1)',[owner])).rows.length,1);
  assert.equal((await db.query('select * from public.ranna_claim_jobs($1)',[owner])).rows.length,0);
 });
 await t.test('subscription cap is atomic and an existing subscription can refresh',async()=>{
  const subscribe=(id:string)=>db.query<{ranna_subscribe:boolean}>('select public.ranna_subscribe($1,$2,$3,$4,$5,$6,$7)',[id,owner,'ticket',current.tickets[0].id,'{}','en','test-token']);
  const results=await Promise.all(Array.from({length:6},(_,i)=>subscribe('device-'+i)));assert.equal(results.filter(r=>r.rows[0].ranna_subscribe).length,5);assert.equal((await subscribe('device-0')).rows[0].ranna_subscribe,true);
 });
 await t.test('collection archives a record and removes notification subscriptions',async()=>{
  const rid=randomUUID();current=applyCommand(current,{action:'ticket.status',id:current.tickets[0].id,status:'collected'},rid);
  assert.equal((await commit(owner,version,current,rid,owner,'ticket.status')).rows[0].ranna_commit,true);version++;
  const archive=await db.query<{data:{status:string}}>('select data from public.ranna_ticket_archive where workspace_id=$1',[owner]);assert.equal(archive.rows[0].data.status,'collected');
  assert.equal((await db.query('select * from public.ranna_subscriptions where workspace_id=$1',[owner])).rows.length,0);
 });
 await db.close();
});
