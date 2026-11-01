import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {z} from 'zod';
import {emptyWorkspace} from '../lib/access.ts';
import {applyCommand,commandSchema} from '../lib/model.ts';
import {query,pageParameter,validateMutationHeaders,contentSecurityPolicy,securityEvent} from '../lib/http-security.ts';
import {recoveryProof,validRecoveryProof,recoverySessionId} from '../lib/recovery-proof.ts';

test('JSON mutations reject CSRF, cross-site metadata and non-JSON content',()=>{
 const request=(headers:Record<string,string>)=>new Request('https://ranna.test/api/auth',{method:'POST',headers});
 const good={origin:'https://ranna.test','content-type':'application/json; charset=utf-8'};
 assert.doesNotThrow(()=>validateMutationHeaders(request(good)));
 assert.doesNotThrow(()=>validateMutationHeaders(new Request('http://localhost:3002/api/auth',{method:'POST',headers:{origin:'http://127.0.0.1:3002',host:'127.0.0.1:3002','content-type':'application/json'}})));
 assert.throws(()=>validateMutationHeaders(new Request('http://localhost:3002/api/auth',{method:'POST',headers:{origin:'https://evil.test',host:'evil.test','content-type':'application/json'}})));
 for(const headers of [{...good,origin:'https://evil.test'},{...good,'sec-fetch-site':'cross-site'},{...good,'content-type':'text/plain'},{'content-type':'application/json'}])assert.throws(()=>validateMutationHeaders(request(headers)));
});
test('query schemas reject duplicate, unknown, oversized and invalid page values',()=>{
 const schema=z.strictObject({page:pageParameter,search:z.string().max(80).optional()});
 assert.equal(query(new Request('https://ranna.test/?page=2'),schema).page,2);
 assert.equal(query(new Request('https://ranna.test/'),schema).page,1);
 for(const suffix of ['?page=1&page=2','?page=-1','?page=1e3','?page=100001','?admin=true','?search='+'x'.repeat(81)])assert.throws(()=>query(new Request('https://ranna.test/'+suffix),schema));
});
test('recovery authorization expires, binds identity and session, rejects forgery',()=>{
 const key='k'.repeat(32),now=2000000,proof=recoveryProof('user','session',key,now);
 assert.equal(validRecoveryProof(proof,'user','session',key,now),true);
 for(const [user,session,secret,time] of [['other','session',key,now],['user','other',key,now],['user','session','x'.repeat(32),now],['user','session',key,now+900000]] as const)assert.equal(validRecoveryProof(proof,user,session,secret,time),false);
 assert.equal(validRecoveryProof(proof+'.extra','user','session',key,now),false);
 assert.equal(recoverySessionId('not-a-jwt'),'');
});
test('production CSP requires script nonces; security logs discard unsafe route data',()=>{
 const csp=contentSecurityPolicy('unique',false);
 assert.match(csp,/script-src 'self' 'nonce-unique' 'strict-dynamic';/);
 assert.doesNotMatch(csp,/unsafe-eval/);assert.match(csp,/frame-ancestors 'none'/);
 assert.match(contentSecurityPolicy('dev',true),/unsafe-eval/);
 const logs:string[]=[];const original=console.warn;console.warn=value=>logs.push(value);
 try{securityEvent('auth_failed','/api/auth?email=private&access=secret',401);}finally{console.warn=original;}
 assert.equal(logs.length,1);assert.doesNotMatch(logs[0],/private|secret|email/);assert.equal(JSON.parse(logs[0]).event,'auth_failed');
});
test('durable rate limits are atomic, expire and deny browser database roles',async()=>{
 const db=new PGlite();try{
 await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 const key='a'.repeat(64),limit=()=>db.query<{result:{allowed:boolean;retryAfter:number}}>('select public.ranna_rate_limit($1,3,60) result',[key]);
 const attempts=await Promise.all(Array.from({length:8},limit));assert.equal(attempts.filter(r=>r.rows[0].result.allowed).length,3);assert.ok(attempts[7].rows[0].result.retryAfter>0);
 await db.query("update public.ranna_rate_buckets set expires_at=now()-interval '1 second' where bucket=$1",[key]);assert.equal((await limit()).rows[0].result.allowed,true);
 const mailKey='b'.repeat(64);
 const mail=()=>db.query<{result:{allowed:boolean;retryAfter:number}}>('select public.ranna_rate_limit($1,1,60) result',[mailKey]);
 const mailAttempts=await Promise.all([mail(),mail(),mail()]);
 assert.equal(mailAttempts.filter(r=>r.rows[0].result.allowed).length,1);
 assert.ok(mailAttempts[1].rows[0].result.retryAfter<=60);
 await db.query("update public.ranna_rate_buckets set expires_at=now()-interval '1 second' where bucket=$1",[mailKey]);
 assert.equal((await mail()).rows[0].result.allowed,true);
 await assert.rejects(db.query("select public.ranna_rate_limit('bad',3,60)"),/Invalid rate policy/);
 for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(limit(),/permission denied/);await assert.rejects(db.query('select * from public.ranna_rate_buckets'),/permission denied/);await db.exec('reset role');}
 }finally{await db.close();}
});

test('legacy full settings payloads cannot overwrite dedicated program or queue configuration',()=>{
 const state=emptyWorkspace('car_wash');state.business.program={target:8,milestones:[],startAt:null,endAt:null,validityDays:30,version:2};state.business.joinVersion=3;
 const raw={action:'business.update' as const,...state.business,program:{...state.business.program,target:10,version:99},joinVersion:9};
 const command=commandSchema.parse(raw);assert.equal('program' in command,false);assert.equal('joinVersion' in command,false);
 const next=applyCommand(state,raw,crypto.randomUUID());assert.equal(next.business.program?.version,2);assert.equal(next.business.joinVersion,3);assert.equal(next.business.configured,true);
 assert.throws(()=>commandSchema.parse({...raw,unexpected:true}));
});
