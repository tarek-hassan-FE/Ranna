// Isolated pricing verification: real Next routes and SQL, synthetic Auth/PostgREST.
// No hosted credentials or data are used.
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db = new PGlite();
const actor = '11111111-1111-4111-8111-111111111111';
await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;');
await db.exec(readFileSync(new URL('../supabase/migrations/20261105123642_creator_plan_pricing.sql', import.meta.url), 'utf8'));
await db.query('insert into auth.users values($1)', [actor]);
const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  const url = new URL(req.url, 'http://127.0.0.1:3034');
  const send = (value, status = 200) => { res.statusCode = status; res.end(JSON.stringify(value)); };
  try {
    if (url.pathname === '/auth/v1/user') {
      const denied = req.headers.authorization?.includes('noncreator');
      return send({ id: actor, aud: 'authenticated', role: 'authenticated', email: denied ? 'owner@example.test' : 'creator@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' });
    }
    if (url.pathname === '/rest/v1/ranna_plan_pricing') { const { id, ...pricing } = (await db.query('select * from public.ranna_plan_pricing')).rows[0]; return send(pricing); }
    if (url.pathname === '/rest/v1/ranna_plan_pricing_history') return send((await db.query('select * from public.ranna_plan_pricing_history order by version desc limit 10')).rows);
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    if (url.pathname === '/rest/v1/rpc/ranna_rate_limit') return send({ allowed: true });
    if (url.pathname === '/rest/v1/rpc/ranna_update_plan_pricing') return send((await db.query('select public.ranna_update_plan_pricing($1,$2,$3) result', [body.expected_version, JSON.stringify(body.new_values), body.actor])).rows[0].result);
    return send({ message: 'Unexpected synthetic endpoint' }, 404);
  } catch (error) { return send({ message: error.message, code: 'P0001' }, 400); }
});
await new Promise(resolve => server.listen(3034, '127.0.0.1', resolve));
const tlsDir = mkdtempSync(join(tmpdir(), 'ranna-pricing-tls-'));
execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(tlsDir,'key.pem'),'-out',join(tlsDir,'cert.pem'),'-days','1','-subj','/CN=127.0.0.1'], {stdio:'ignore'});
const front = https.createServer({key:readFileSync(join(tlsDir,'key.pem')),cert:readFileSync(join(tlsDir,'cert.pem'))}, (req,res) => {
  // Translate only this TLS front's own Origin to Next's local listener.
  // Foreign origins are preserved so the application's origin rejection is tested.
  const upstream = http.request({hostname:'127.0.0.1',port:3033,path:req.url,method:req.method,headers:{...req.headers,host:'127.0.0.1:3033','x-forwarded-proto':'https',...(req.headers.origin === 'https://127.0.0.1:3035' ? {origin:'https://127.0.0.1:3033'} : {})}}, reply => {res.writeHead(reply.statusCode || 502, reply.headers);reply.pipe(res);});
  upstream.on('error',()=>{res.writeHead(503);res.end('Starting');});req.pipe(upstream);
});
await new Promise(resolve=>front.listen(3035,'127.0.0.1',resolve));
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '3033'], {
  stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3034', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'synthetic-publishable', SUPABASE_SECRET_KEY: 'synthetic-service', CREATOR_EMAIL: 'creator@example.test', TICKET_SIGNING_SECRET: 'synthetic-pricing-test-signing-secret-32-chars' },
});
let stopping = false;
async function stop() { if (stopping) return; stopping = true; child.kill('SIGTERM'); server.close(); front.close(); rmSync(tlsDir,{recursive:true,force:true}); await db.close(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
child.on('exit', async code => { await stop(); process.exit(code ?? 1); });
