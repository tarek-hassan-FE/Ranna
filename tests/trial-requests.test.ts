import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';

test('trial approvals bind identity, require confirmation, preserve decisions and start only at first access',async()=>{
 const db=new PGlite();
 try{
 await db.exec('create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 const creator=crypto.randomUUID(),owner=crypto.randomUUID(),rejected=crypto.randomUUID(),imposter=crypto.randomUUID();
 await db.query("insert into auth.users values($1,'creator@example.test',now()),($2,'owner@example.test',null),($3,'rejected@example.test',now()),($4,'imposter@example.test',now())",[creator,owner,rejected,imposter]);
 const request=async(id:string,email:string,plan='business')=>(await db.query<{ok:boolean}>("select public.ranna_request_trial($1,$2,'car_wash',$3,'monthly') ok",[id,email,plan])).rows[0].ok;
 const provision=async(id:string,email:string)=>(await db.query<{ok:boolean}>('select public.ranna_provision_trial_owner($1,$2,$3) ok',[id,email,JSON.stringify(emptyWorkspace('car_wash'))])).rows[0].ok;
 assert.equal(await request(imposter,'owner@example.test'),false);
 assert.equal(await request(crypto.randomUUID(),'owner@example.test'),false);
 assert.equal(await request(owner,'OWNER@example.test'),true);
 assert.equal(await request(owner,'owner@example.test','starter'),true);
 assert.equal((await db.query<{n:number}>('select count(*)::int n from public.ranna_trial_requests')).rows[0].n,1);
 const row=(await db.query<{id:string;selected_plan:string;status:string}>('select * from public.ranna_trial_requests where user_id=$1',[owner])).rows[0];
 assert.equal(row.selected_plan,'business');
 assert.equal(await provision(owner,'owner@example.test'),false);
 assert.equal((await db.query('select * from public.ranna_business_plans')).rows.length,0);
 await assert.rejects(db.query("select public.ranna_review_trial($1,$2,'approved')",[row.id,creator]),/Confirm email/);
 await db.query('update auth.users set email_confirmed_at=now() where id=$1',[owner]);
 const decisions=await Promise.all([db.query<{ok:boolean}>("select public.ranna_review_trial($1,$2,'approved') ok",[row.id,creator]),db.query<{ok:boolean}>("select public.ranna_review_trial($1,$2,'rejected') ok",[row.id,creator])]);
 assert.deepEqual(decisions.map(d=>d.rows[0].ok),[true,false]);
 assert.equal((await db.query('select * from public.ranna_business_plans')).rows.length,0,'approval does not start the clock');
 await request(owner,'owner@example.test');
 assert.equal((await db.query<{status:string}>('select status from public.ranna_trial_requests where id=$1',[row.id])).rows[0].status,'approved');
 assert.equal(await provision(imposter,'owner@example.test'),false);
 await db.query("update auth.users set email='changed@example.test' where id=$1",[owner]);
 assert.equal(await provision(owner,'owner@example.test'),false);
 await db.query("update auth.users set email='owner@example.test' where id=$1",[owner]);
 assert.equal(await provision(owner,'owner@example.test'),true);
 const plan=(await db.query<{selected_plan:string;hours:number}>('select selected_plan,extract(epoch from trial_ends_at-trial_started_at)/3600 as hours from public.ranna_business_plans where workspace_id=$1',[owner])).rows[0];
 assert.equal(plan.selected_plan,'business');assert.equal(Number(plan.hours),168);
 assert.equal(await provision(owner,'owner@example.test'),false,'repeated access cannot restart trial');
 await db.query('update public.ranna_members set revoked_at=now() where user_id=$1',[owner]);
 assert.equal(await provision(owner,'owner@example.test'),false,'approval cannot undo revocation');
 await request(rejected,'rejected@example.test');
 const rejectId=(await db.query<{id:string}>('select id from public.ranna_trial_requests where user_id=$1',[rejected])).rows[0].id;
 await db.query("select public.ranna_review_trial($1,$2,'rejected')",[rejectId,creator]);
 assert.equal(await provision(rejected,'rejected@example.test'),false);
 await request(rejected,'rejected@example.test');
 assert.equal((await db.query<{status:string}>('select status from public.ranna_trial_requests where id=$1',[rejectId])).rows[0].status,'rejected');
 const listed=(await db.query<{data:any}>("select public.ranna_list_trial_requests('all',1,'owner@') data")).rows[0].data;
 assert.equal(listed.total,1);assert.equal(listed.requests[0].email_verified,true);assert.equal(listed.requests[0].decided_by,creator);
 for(let i=0;i<13;i++){const id=crypto.randomUUID(),email=`new${i}@example.test`;await db.query('insert into auth.users values($1,$2,now())',[id,email]);await request(id,email);}
 assert.equal((await db.query<{data:any}>("select public.ranna_list_trial_requests('pending',2,'') data")).rows[0].data.requests.length,1);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);for(const sql of ["select * from public.ranna_trial_requests","select public.ranna_list_trial_requests()",`select public.ranna_review_trial('${row.id}','${creator}','approved')`,`select public.ranna_request_trial('${owner}','owner@example.test','car_wash','growth','monthly')`,`select public.ranna_provision_trial_owner('${owner}','owner@example.test','{}')`])await assert.rejects(db.query(sql),/permission denied/);await db.exec('reset role');}
 }finally{await db.close();}
});

test('server-role trial workflow works without SELECT on protected auth.users',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;grant usage on schema auth to service_role;');
  for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
  const owner=crypto.randomUUID(),creator=crypto.randomUUID();
  await db.query("insert into auth.users values($1,'owner@example.test',now()),($2,'creator@example.test',now())",[owner,creator]);
  await db.exec('set role service_role');
  await assert.rejects(db.query('select * from auth.users'),/permission denied/);
  assert.equal((await db.query<{ok:boolean}>("select public.ranna_request_trial($1,'owner@example.test','car_wash','business','monthly') ok",[owner])).rows[0].ok,true);
  const listed=(await db.query<{data:any}>("select public.ranna_list_trial_requests('pending',1,'') data")).rows[0].data;
  assert.equal(listed.total,1);assert.equal(listed.requests[0].email_verified,true);
  assert.equal((await db.query<{ok:boolean}>("select public.ranna_review_trial($1,$2,'approved') ok",[listed.requests[0].id,creator])).rows[0].ok,true);
  assert.equal((await db.query<{ok:boolean}>("select public.ranna_provision_trial_owner($1,'owner@example.test',$2) ok",[owner,JSON.stringify(emptyWorkspace('car_wash'))])).rows[0].ok,true);
  await db.exec('reset role');
  for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query("select ranna_private.trial_identity_matches($1,'owner@example.test',true)",[owner]),/permission denied/);await db.exec('reset role');}
  assert.equal((await db.query<{n:number}>("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('ranna_request_trial','ranna_review_trial','ranna_provision_trial_owner','ranna_list_trial_requests') and p.prosecdef")).rows[0].n,0);
 }finally{await db.close();}
});
