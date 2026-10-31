import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cookieAuthClient} from '../lib/auth-cookie-client.ts';
const user={id:'00000000-0000-4000-8000-000000000001',email:'creator@example.test',email_confirmed_at:new Date().toISOString(),app_metadata:{},user_metadata:{}};
const jwt=(exp:number)=>[Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),Buffer.from(JSON.stringify({sub:user.id,exp,iat:exp-3600})).toString('base64url'),'synthetic-signature'].join('.');
function fixture(){
 const now=Math.floor(Date.now()/1000);
 const store=new Map([['sb-project-auth-token','base64-'+Buffer.from(JSON.stringify({access_token:jwt(now-60),refresh_token:'synthetic-refresh',expires_at:now-60,user})).toString('base64url')]]);
 const writes:any[]=[];let refreshes=0;
 const fetcher:typeof fetch=async input=>{const url=String(input);if(url.includes('/token')){refreshes++;return Response.json({access_token:jwt(now+3600),refresh_token:'synthetic-next-refresh',expires_in:3600,token_type:'bearer',user});}if(url.includes('/user'))return Response.json(user);throw new Error('Unexpected Auth URL');};
 return {store,writes,fetcher,get refreshes(){return refreshes;},adapter:{getAll:()=>Array.from(store,([name,value])=>({name,value})),setAll:(values:any[])=>{writes.push(...values);values.forEach(({name,value})=>store.set(name,value));}}};
}
test('expired session refresh persists hardened cookies and server rendering reuses refreshed session',async()=>{
 const f=fixture();const proxy=cookieAuthClient('https://project.supabase.co','publishable-fixture',f.adapter,true,false,f.fetcher);
 const result=await proxy.auth.getUser();assert.equal(result.data.user?.id,user.id);assert.equal(f.refreshes,1);assert.ok(f.writes.length>0);
 for(const c of f.writes){assert.equal(c.options.httpOnly,true);assert.equal(c.options.secure,true);assert.equal(c.options.sameSite,'lax');assert.equal(c.options.path,'/');}
 const page=cookieAuthClient('https://project.supabase.co','publishable-fixture',{getAll:f.adapter.getAll,setAll:()=>{throw new Error('Server Components cannot write cookies');}},true,true,f.fetcher);
 assert.equal((await page.auth.getUser()).data.user?.id,user.id);assert.equal(f.refreshes,1,'SSR must not refresh the rotated token again');
});
test('read-only SSR never writes cookies, including a fallback refresh',async()=>{
 const f=fixture();const page=cookieAuthClient('https://project.supabase.co','publishable-fixture',{getAll:f.adapter.getAll,setAll:()=>{throw new Error('Server Components cannot write cookies');}},true,true,f.fetcher);
 assert.equal((await page.auth.getUser()).data.user?.id,user.id);assert.equal(f.refreshes,1);assert.equal(f.writes.length,0);
});
test('invalid refresh tokens clear browser cookies without a rendering write',async()=>{
 const f=fixture();const denied:typeof fetch=async()=>Response.json({code:'refresh_token_not_found',msg:'Invalid Refresh Token'},{status:400});
 const proxy=cookieAuthClient('https://project.supabase.co','publishable-fixture',f.adapter,true,false,denied);
 assert.ok((await proxy.auth.getUser()).error);assert.ok(f.writes.some(c=>c.value===''));
 const page=cookieAuthClient('https://project.supabase.co','publishable-fixture',{getAll:f.adapter.getAll,setAll:()=>{throw new Error('Server Components cannot write cookies');}},true,true,denied);
 const result=await page.auth.getUser();assert.equal(result.data.user,null);assert.ok(result.error);
});
