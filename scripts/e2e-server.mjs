// Test-only HTTPS front end: exercise production CSP in WebKit without removing
// upgrade-insecure-requests. Certificates are ephemeral and never deployed.
import {performanceCsv,summarize,reportMonth} from '../lib/reports.ts';
import https from 'node:https';
import http from 'node:http';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// Browser fixtures intercept application APIs, but the root layout also reads the
// public plan prices while Next renders the document. Keep that read local so E2E
// never needs a Supabase project or developer credentials.
const pricing={version:0,starter_price:799,growth_price:1499,business_price:2499,starter_discount:0,growth_discount:0,business_discount:0,annual_discount:10};
const pricingServer=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1:3012');
 if(req.method==='GET'&&url.pathname==='/rest/v1/ranna_plan_pricing'){
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(pricing));return;
 }
 res.writeHead(404,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Unexpected synthetic endpoint'}));
});
pricingServer.listen(3012,'127.0.0.1');
const dir=mkdtempSync(join(tmpdir(),'ranna-e2e-tls-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem'),'-days','1','-subj','/CN=127.0.0.1'],{stdio:'ignore'});
const server=https.createServer({key:readFileSync(join(dir,'key.pem')),cert:readFileSync(join(dir,'cert.pem'))},(req,res)=>{
 const url=new URL(req.url,'https://127.0.0.1:3011');
 // WebKit handles downloads outside Playwright's route interception. Keep that
 // request synthetic here too; it must never reach the real report API/database.
 if(url.pathname==='/api/reports'&&url.searchParams.get('format')==='performance'){
  res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="performance.csv"'});
  res.end(performanceCsv(summarize([],url.searchParams.get('period')||reportMonth())));return;
 }
 const upstream=http.request({hostname:'127.0.0.1',port:3010,path:req.url,method:req.method,headers:{...req.headers,'x-forwarded-proto':'https'}},reply=>{res.writeHead(reply.statusCode||502,reply.headers);reply.pipe(res);});
 upstream.on('error',()=>{res.writeHead(503);res.end('E2E server starting');});req.pipe(upstream);
});
server.listen(3011,'127.0.0.1');
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3010'],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_SITE_URL:'https://127.0.0.1:3011',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:3012',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'synthetic-publishable',SUPABASE_SECRET_KEY:'synthetic-service'}});
let stopping=false;
function cleanup(){if(stopping)return;stopping=true;child.kill('SIGTERM');server.close();pricingServer.close();rmSync(dir,{recursive:true,force:true});}
process.on('SIGINT',cleanup);process.on('SIGTERM',cleanup);process.on('exit',cleanup);
child.on('exit',code=>{cleanup();process.exit(code??1);});
