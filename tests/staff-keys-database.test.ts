import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand,type Command,type Workspace} from '../lib/model.ts';
test('database scopes staff keys receipt and rechecks active membership, actor and visit state',async()=>{
 const db=new PGlite();
 try{
 await db.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;');
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 const owner=crypto.randomUUID(),staff=crypto.randomUUID(),display=crypto.randomUUID();
 for(const id of [owner,staff,display])await db.query('insert into auth.users values ($1)',[id]);
 let state=emptyWorkspace('car_wash');Object.assign(state.business,{configured:true,joinEnabled:true});
 for(const phone of ['01012345678','01012345679'])state=applyCommand(state,{action:'guest.join',id:crypto.randomUUID(),keysHandedOver:false,name:'Guest',phone,carModel:'Car',plate:'TEST'},crypto.randomUUID());
 const id=state.guests[0].id;state=applyCommand(state,{action:'guest.status',id,status:'called'},crypto.randomUUID());
 await db.query('select public.ranna_provision_owner($1,$2,$3)',[owner,'owner@example.test',JSON.stringify(state)]);
 for(const [user,role] of [[staff,'cashier']])await db.query('insert into public.ranna_members(workspace_id,user_id,email,role) values($1,$2,$3,$4)',[owner,user,user+'@example.test',role]);
 await db.exec('grant select,insert,update,delete on all tables in schema public to service_role; set role service_role;');
 const next=applyCommand(state,{action:'guest.keysReceived',id},crypto.randomUUID());next.guests[0].keysReceivedBy=staff;
 const commit=(data:Workspace,actor=staff,action='guest.keysReceived',version=0)=>db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[owner,version,JSON.stringify(data),crypto.randomUUID(),actor,action]);
 await assert.rejects(commit(next,display),/insufficient role/);
 await assert.rejects(commit(next,'ticket:'+id),/Invalid customer action/);
 const stolen=structuredClone(next);stolen.guests[0].keysReceivedBy=owner;await assert.rejects(commit(stolen),/Invalid staff keys update/);
 const moved=structuredClone(next);moved.guests[0].queueOrder=999;await assert.rejects(commit(moved),/Invalid staff keys update/);
 const changed=structuredClone(next);changed.guests[1].phone='+201011111111';await assert.rejects(commit(changed),/Invalid staff keys/);
 const duplicate=structuredClone(next);duplicate.guests=[next.guests[0],next.guests[0]];await assert.rejects(commit(duplicate),/Invalid staff keys/);
 const omitted=structuredClone(next);omitted.guests.pop();await assert.rejects(commit(omitted),/Invalid staff keys/);
 const advanced=structuredClone(next);advanced.guests[0].status='in_service';await assert.rejects(commit(advanced),/Invalid staff keys/);
 const outside=structuredClone(next);outside.business.name='Changed';await assert.rejects(commit(outside),/Invalid staff keys/);
 await db.query('update public.ranna_members set revoked_at=now() where user_id=$1',[staff]);await assert.rejects(commit(next),/insufficient role/);
 await db.query('update public.ranna_members set revoked_at=null where user_id=$1',[staff]);
 const profileCounts=await db.query("select phone,visits from public.ranna_guest_profiles where workspace_id=$1 order by phone",[owner]);
 await commit(next);
 assert.deepEqual((await db.query("select phone,visits from public.ranna_guest_profiles where workspace_id=$1 order by phone",[owner])).rows,profileCounts.rows,"receiving keys must not count another check-in");
 const saved=(await db.query<{data:Workspace}>('select data from public.ranna_workspaces where id=$1',[owner])).rows[0].data;
 assert.equal(saved.guests[0].keysReceivedBy,staff);assert.equal(saved.guests[0].deadlineAt,undefined);assert.equal(saved.guests[0].queueOrder,state.guests[0].queueOrder);assert.equal(saved.activities[0].actor,staff);
 await assert.rejects(commit(next,staff,'guest.keysReceived',1),/Invalid staff keys/);
 for(const role of ['anon','authenticated']){await db.exec('reset role; set role '+role);await assert.rejects(commit(next),/permission denied/);}
 }finally{await db.close();}
});
