// Test-only HTTPS front end: exercise production CSP in WebKit without removing
// upgrade-insecure-requests. Certificates are ephemeral and never deployed.
import {performanceCsv,summarize,reportMonth} from '../lib/reports.ts';
import https from 'node:https';
import http from 'node:http';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'ranna-e2e-tls-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem'),'-days','1','-subj','/CN=127.0.0.1'],{stdio:'ignore'});
const server=https.createServer({key:readFileSync(join(dir,'key.pem')),cert:readFileSync(join(dir,'cert.pem'))},(req,res)=>{
 const url=new URL(req.url,'https://127.0.0.1:3011');
 // WebKit handles downloads outside Playwright's route interception. Keep that
 // request synthetic here too; it must never reach the real report API/database.
 if(url.pathname==='/api/reports'&&url.searchParams.get('format')==='performance'){
  res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="performance.csv"'});
  res.end(performanceCsv(summarize([],url.searchParams.get('month')||reportMonth())));return;
 }
 const upstream=http.request({hostname:'127.0.0.1',port:3010,path:req.url,method:req.method,headers:{...req.headers,'x-forwarded-proto':'https'}},reply=>{res.writeHead(reply.statusCode||502,reply.headers);reply.pipe(res);});
 upstream.on('error',()=>{res.writeHead(503);res.end('E2E server starting');});req.pipe(upstream);
});
server.listen(3011,'127.0.0.1');
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3010'],{stdio:'inherit',env:process.env});
let stopping=false;
function cleanup(){if(stopping)return;stopping=true;child.kill('SIGTERM');server.close();rmSync(dir,{recursive:true,force:true});}
process.on('SIGINT',cleanup);process.on('SIGTERM',cleanup);process.on('exit',cleanup);
child.on('exit',code=>{cleanup();process.exit(code??1);});
