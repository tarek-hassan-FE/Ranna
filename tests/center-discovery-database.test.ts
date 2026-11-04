import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
test('directory, account booking and verified ratings preserve isolation and atomic queue writes',async()=>{
 const db=new PGlite();try{
 await db.exec('create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 const owner=crypto.randomUUID(),customer=crypto.randomUUID(),other=crypto.randomUUID(),unverified=crypto.randomUUID(),demo=crypto.randomUUID(),disabled=crypto.randomUUID(),generic=crypto.randomUUID();
 for(const id of [owner,customer,other,unverified,demo,disabled,generic])await db.query('insert into auth.users values($1,$2,$3)',[id,id+'@example.test',id===unverified?null:new Date().toISOString()]);
 let s=emptyWorkspace('car_wash');Object.assign(s.business,{name:'Visible center',configured:true,joinEnabled:true,returnEnabled:true,assignmentEnabled:false});
 for(const id of [owner,demo,disabled,generic])await db.query('select public.ranna_provision_owner($1,$2,$3)',[id,id+'@example.test',JSON.stringify(id===generic?emptyWorkspace('generic'):s)]);
 await db.query("insert into public.ranna_internal_workspaces values($1,'demo')",[demo]);await db.query('update public.ranna_business_plans set access_enabled=false where workspace_id=$1',[disabled]);
 // Keep the test center in an active pilot. Other migration tests exercise trial gates.
 await db.query("update public.ranna_business_plans set access_mode='pilot',trial_started_at=null,trial_ends_at=null where workspace_id=$1",[owner]);
 await db.exec('set role service_role');
 const directory=async()=>{const r=await db.query<{v:{items:{id:string;rating:number|null;review_count:number}[]}}>('select public.ranna_discover_centers() v');return r.rows[0].v;};
 assert.deepEqual((await directory()).items.map(i=>i.id),[owner]);assert.equal((await directory()).items[0].rating,null);
 const id=crypto.randomUUID();const next=applyCommand(s,{action:'guest.join',id,name:'Guest',phone:'01012345678',carModel:'Car',plate:'',keysHandedOver:false},id);
 const book=(actor:string,rid=id,data=next,version=0)=>db.query<{v:{saved:boolean;existing?:boolean;guestId:string}}>("select public.ranna_book_queue($1,$2,$3,$4,$5,'guest.join',null,$6) v",[owner,version,JSON.stringify(data),rid,'join:'+owner+':0',actor]);
 await assert.rejects(book(unverified),/Verified customer/);assert.equal((await db.query('select * from public.ranna_queue_bookings')).rows.length,0);
 const first=(await book(customer)).rows[0].v;assert.equal(first.saved,true);assert.equal(first.guestId,id);
 assert.equal((await book(customer)).rows[0].v.existing,true);
 const again=crypto.randomUUID();assert.equal((await book(customer,again)).rows[0].v.guestId,id);
 assert.equal((await db.query('select * from public.ranna_commands where workspace_id=$1',[owner])).rows.length,1);
 const review=(who:string,visit=id,kind='guest',score=5)=>db.query('select public.ranna_save_center_review($1,$2,$3,$4,$5,$6)',[owner,who,kind,visit,score,'A clear visit']);
 await assert.rejects(review(customer),/Completed visit/);await assert.rejects(review(unverified),/Verified customer/);
 s=next;s.guests[0].status='completed';s.guests[0].completedAt=Date.now();await db.query('update public.ranna_workspaces set data=$2 where id=$1',[owner,JSON.stringify(s)]);
 await assert.rejects(review(other),/another account/);await assert.rejects(review(owner),/another account|Team cannot/);
 await review(customer);await review(customer,id,'guest',3);assert.equal((await directory()).items[0].rating,3);assert.equal((await directory()).items[0].review_count,1);
 // A linked service ticket cannot count the same physical visit twice.
 const ticket=crypto.randomUUID();s.tickets=[{id:ticket,guestId:id,number:1,status:'collected',name:'',reference:'',note:'',createdAt:Date.now(),collectedAt:Date.now()}];await db.query('update public.ranna_workspaces set data=$2 where id=$1',[owner,JSON.stringify(s)]);
 await assert.rejects(review(other,ticket,'ticket'),/another account/);
 // Invalid ratings fail at the DB boundary too.
 await assert.rejects(review(customer,id,'guest',6),/check constraint/);
 // Browser roles cannot read raw snapshots or execute any discovery/write RPC.
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(directory(),/permission denied/);await assert.rejects(db.query('select * from public.ranna_center_reviews'),/permission denied/);await assert.rejects(book(customer),/permission denied/);await assert.rejects(review(customer),/permission denied/);await db.exec('reset role');}
 }finally{await db.close();}
});
