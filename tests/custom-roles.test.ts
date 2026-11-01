import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {rolePresets} from "../lib/role-presets.ts";
import {emptyWorkspace} from "../lib/access.ts";
test("workspace roles preserve access, compose permissions and update commit authorization",async()=>{
 const db=new PGlite();try{
 await db.exec("create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
 for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
 const owner=crypto.randomUUID(),other=crypto.randomUUID(),staff=crypto.randomUUID();await db.query("insert into auth.users values($1),($2),($3)",[owner,other,staff]);
 for(const [id,email] of [[owner,'owner@example.test'],[other,'other@example.test']])await db.query("select public.ranna_provision_owner($1,$2,$3)",[id,email,JSON.stringify(emptyWorkspace())]);
 const roles=(await db.query<{id:string;permissions:string[]}>("select id,permissions from public.ranna_roles where workspace_id=$1",[owner])).rows;assert.equal(roles.length,3);
 const reception=roles.find(r=>r.permissions.includes('cashier'))!.id,service=roles.find(r=>r.permissions.includes('counter'))!.id;
 await db.query("insert into public.ranna_members(workspace_id,user_id,email,role,role_ids) values($1,$2,'staff@example.test','cashier',$3)",[owner,staff,[reception,service]]);
 const effective=async()=>(await db.query<{role:string}>("select role from public.ranna_members where user_id=$1",[staff])).rows[0].role;
 assert.equal(await effective(),'operator');
 await db.query("update public.ranna_roles set permissions=array['admin'] where id=$1",[reception]);assert.equal(await effective(),'admin');
 await db.query("update public.ranna_roles set permissions=array['counter'] where id=$1",[reception]);assert.equal(await effective(),'counter');
 await assert.rejects(db.query("delete from public.ranna_roles where id=$1",[reception]),/assigned/);
 const foreign=(await db.query<{id:string}>("select id from public.ranna_roles where workspace_id=$1 limit 1",[other])).rows[0].id;
 await assert.rejects(db.query("update public.ranna_members set role_ids=$1 where user_id=$2",[[foreign],staff]),/Invalid workspace role/);
 await assert.rejects(db.query("update public.ranna_members set role_ids='{}' where user_id=$1",[staff]),/at least one/);
 await assert.rejects(db.query("update public.ranna_members set role_ids=$1 where user_id=$2",[[service],owner]),/Owner role/);
 await assert.rejects(db.query("select public.ranna_commit($1,0,$2,$3,$4,'ticket.create',null)",[owner,JSON.stringify(emptyWorkspace()),crypto.randomUUID(),staff]),/insufficient role/);
 // The derived role cannot be overridden by writing the old role column.
 await db.query("update public.ranna_members set role='admin' where user_id=$1",[staff]);assert.equal(await effective(),'counter');
 await db.query("update public.ranna_members set role_ids=$1 where user_id=$2",[[service],staff]);await db.query("delete from public.ranna_roles where id=$1",[reception]);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select * from public.ranna_roles'),/permission denied/);await assert.rejects(db.query('select public.ranna_resolve_member_roles()'),/permission denied/);await db.exec('reset role');}
 await db.exec('set role service_role');assert.equal((await db.query('select * from public.ranna_roles where workspace_id=$1',[owner])).rows.length,2);
 // Preset insertion uses the API's conflict policy as the actual service role.
 await db.query("update public.ranna_roles set permissions=array['cashier'] where id=$1",[service]);
 for(let retry=0;retry<2;retry++)for(const preset of rolePresets)await db.query("insert into public.ranna_roles(workspace_id,name,permissions) values($1,$2,$3) on conflict(workspace_id,name) do nothing",[owner,preset.name,[...preset.permissions]]);
 assert.equal((await db.query('select * from public.ranna_roles where workspace_id=$1',[owner])).rows.length,4);
 assert.deepEqual((await db.query<{permissions:string[]}>('select permissions from public.ranna_roles where id=$1',[service])).rows[0].permissions,['cashier']);
 assert.equal((await db.query('select * from public.ranna_roles where workspace_id=$1',[other])).rows.length,3);

 }finally{await db.close();}
});
test("migration backfills existing staff without changing their effective access",async()=>{
 const db=new PGlite();try{
 await db.exec("create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
 const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
 for(const f of files.filter(f=>f!=='20261101005143_custom_team_roles.sql'))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
 const owner=crypto.randomUUID();await db.query('insert into auth.users values($1)',[owner]);await db.query("select public.ranna_provision_owner($1,'legacy@example.test',$2)",[owner,JSON.stringify({...emptyWorkspace(),registrationPlan:'growth'})]);
 for(const role of ['cashier','counter','operator','admin'])await db.query('insert into public.ranna_members(workspace_id,email,role) values($1,$2,$3)',[owner,role+'@example.test',role]);
 await db.exec(readFileSync('supabase/migrations/20261101005143_custom_team_roles.sql','utf8'));
 const members=(await db.query<{role:string;role_ids:string[]}>('select role,role_ids from public.ranna_members where workspace_id=$1',[owner])).rows;
 for(const m of members)assert.equal(m.role_ids.length,m.role==='owner'?0:m.role==='operator'?2:1);
 await db.query('update public.ranna_members set role_ids=role_ids where workspace_id=$1',[owner]);assert.deepEqual((await db.query<{role:string}>('select role from public.ranna_members where workspace_id=$1 order by role',[owner])).rows.map(r=>r.role),['admin','cashier','counter','operator','owner']);
 }finally{await db.close();}
});
