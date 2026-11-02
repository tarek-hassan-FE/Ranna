import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand,type Command,type Workspace} from '../lib/model.ts';
// Runs every migration and commits as service_role, so the loyalty rules hold even for a forged snapshot.
test('database allows loyalty stamps, links and rewards only through their verified paths',async()=>{
 const db=new PGlite();
 try{
 await db.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon,authenticated,service_role;');
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec(await readFile('supabase/migrations/'+file,'utf8'));
 const owner=crypto.randomUUID(),cashier=crypto.randomUUID(),admin=crypto.randomUUID(),customer=crypto.randomUUID(),other=crypto.randomUUID();
 for(const id of [owner,cashier,admin,customer,other])await db.query('insert into auth.users values ($1)',[id]);
 for(const id of [customer,other])await db.query("insert into public.ranna_customer_accounts(id,name,email,phone,consent_at) values($1,'Guest',$2,'',now())",[id,id+'@example.test']);
 let state=emptyWorkspace('generic');Object.assign(state.business,{configured:true,loyalty:true,target:2});
 for(const name of ['A','B'])state=applyCommand(state,{action:'ticket.create',name},crypto.randomUUID());
 const [a,b]=state.tickets.map(t=>t.id);
 state.members=[{id:crypto.randomUUID(),name:'Guest',stamps:2,redeemed:0,customerId:customer}];state.tickets[0].memberId=state.members[0].id;
 await db.query('select public.ranna_provision_owner($1,$2,$3)',[owner,'owner@example.test',JSON.stringify(state)]);
 for(const [user,role] of [[cashier,'operator'],[admin,'admin']])await db.query('insert into public.ranna_members(workspace_id,user_id,email,role) values($1,$2,$3,$4)',[owner,user,user+'@example.test',role]);
 await db.exec('grant select,insert,update,delete on all tables in schema public to service_role; set role service_role;');
 let version=0;
 const commit=(data:Workspace,actor:string,action:string)=>db.query<{ranna_commit:boolean}>('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[owner,version,JSON.stringify(data),crypto.randomUUID(),actor,action]);
 const accept=async(command:Command,actor:string,customerId?:string,edit=(x:Workspace)=>x)=>{const next=edit(applyCommand(state,command,crypto.randomUUID(),Date.now(),customerId));assert.equal((await commit(next,actor,command.action)).rows[0].ranna_commit,true);state=next;version++;};
 const forge=(edit:(x:Workspace)=>void)=>{const next=structuredClone(state);edit(next);return next;};

 // Staff can't link a visit to someone's card, create cards or edit balances.
 await assert.rejects(commit(forge(x=>{x.tickets[1].memberId=x.members[0].id;}),cashier,'ticket.status'),/Invalid loyalty link/);
 await assert.rejects(commit(forge(x=>{x.members.push({id:crypto.randomUUID(),name:'Fake',stamps:0,redeemed:0,customerId:other});}),cashier,'ticket.create'),/Invalid loyalty change/);
 await assert.rejects(commit(forge(x=>{x.members[0].stamps=9;}),owner,'business.update'),/Invalid loyalty change/);
 await assert.rejects(commit(forge(x=>{x.members[0].customerId=other;}),owner,'business.update'),/Invalid loyalty change/);
 await assert.rejects(commit(forge(x=>{x.members.pop();}),owner,'business.update'),/Invalid loyalty change/);

 // Rewards: only inside the card owner's active visit, recorded with the redeeming staff member.
 const redeemed=applyCommand(state,{action:'visit.redeem',id:a},crypto.randomUUID());
 await assert.rejects(commit(redeemed,cashier,'visit.redeem'),/Invalid loyalty change/,'redeem must record the staff actor');
 await accept({action:'visit.redeem',id:a},cashier,undefined,x=>{x.tickets[0].loyaltyRedeem!.by=cashier;return x;});
 assert.equal(state.members[0].stamps,0);

 // Handover earns one stamp for the account card, recorded with the staff actor.
 await accept({action:'ticket.status',id:a,status:'ready'},cashier);
 const collected=applyCommand(state,{action:'ticket.status',id:a,status:'collected'},crypto.randomUUID());
 const double=structuredClone(collected);double.tickets[0].loyaltyAward!.by=cashier;double.members[0].stamps=2;
 await assert.rejects(commit(double,cashier,'ticket.status'),/Invalid loyalty change/);
 await assert.rejects(commit(collected,cashier,'ticket.status'),/Invalid loyalty change/,'award must record the staff actor');
 await accept({action:'ticket.status',id:a,status:'collected'},cashier,undefined,x=>{x.tickets[0].loyaltyAward!.by=cashier;return x;});
 assert.equal(state.members[0].stamps,1);

 // The guest links their own visit; another account can't claim it.
 const enroll={action:'member.enroll' as const,customerId:customer,name:'Guest',kind:'ticket' as const,id:b};
 await assert.rejects(commit(applyCommand(state,enroll,crypto.randomUUID()),'customer:'+other,'member.enroll'),/Invalid loyalty link/);
 await accept(enroll,'customer:'+customer);
 // Same Cairo day: the domain skips the stamp and the database rejects a forged one.
 await accept({action:'ticket.status',id:b,status:'ready'},cashier);
 const sameDay=applyCommand(state,{action:'ticket.status',id:b,status:'collected'},crypto.randomUUID());
 assert.equal(sameDay.members[0].stamps,1);assert.equal(sameDay.tickets[1].loyaltyAward,undefined);
 const forgedDay=structuredClone(sameDay);forgedDay.members[0].stamps=2;forgedDay.tickets[1].loyaltyAward={memberId:forgedDay.members[0].id,programVersion:0,visit:2,note:'',at:Date.now(),by:cashier};
 await assert.rejects(commit(forgedDay,cashier,'ticket.status'),/Invalid loyalty change/);
 await accept({action:'ticket.status',id:b,status:'collected'},cashier);

 // Only the owner voids a stamp.
 const voided=(by:string)=>{const x=applyCommand(state,{action:'loyalty.void',id:a,reason:'Test visit'},crypto.randomUUID());x.tickets[0].loyaltyAward!.voidedBy=by;return x;};
 await assert.rejects(commit(voided(admin),admin,'loyalty.void'),/insufficient role/);
 await assert.rejects(commit(voided(cashier),cashier,'loyalty.void'),/insufficient role/);
 await accept({action:'loyalty.void',id:a,reason:'Test visit'},owner,undefined,x=>{x.tickets[0].loyaltyAward!.voidedBy=owner;return x;});
 assert.equal(state.members[0].stamps,0);
 await assert.rejects(commit(forge(x=>{x.tickets[0].loyaltyAward!.voidedAt=undefined;}),owner,'business.update'),/Invalid loyalty change/);

 for(const role of ['anon','authenticated']){await db.exec('reset role; set role '+role);await assert.rejects(db.query("select public.ranna_check_loyalty('{}','{}','x','y')"),/permission denied/);}
 }finally{await db.close();}
});
