// Local UI fixtures only. No authentication bypass is included in the application.
// Run: node --experimental-strip-types scripts/mobile-qa-server.mjs
import http from 'node:http';
import {emptyWorkspace,staffWorkspace,customerWorkspace} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
import {summarize,reportMonth,previousMonth,performanceCsv,visitsCsv,employeesCsv} from '../lib/reports.ts';
import {plans} from '../lib/plans.ts';
if(process.env.NODE_ENV==='production')throw new Error('Local synthetic QA only.');
let state=emptyWorkspace('car_wash');Object.assign(state.business,{name:'Demo car centre',nameAr:'مركز تجريبي',branch:'القاهرة',pickup:'الاستلام من المدخل',configured:true,loyalty:true,joinEnabled:true});
state.employees=[{id:crypto.randomUUID(),name:'أحمد',availability:'available',order:1},{id:crypto.randomUUID(),name:'منى',availability:'available',order:2}];
for(let i=0;i<12;i++)state.tickets.push({id:crypto.randomUUID(),number:i+1,status:i<8?'preparing':i<10?'ready':'collected',phone:'+120255501'+String(i).padStart(2,'0'),carModel:'Toyota Corolla',plate:'ABC '+(100+i),name:'عميل تجريبي',note:'ملاحظة تجريبية للفريق',reference:'',createdAt:Date.now()-i*60000,employeeId:i===0?state.employees?.[0]?.id||'fixture-worker':undefined});
state.guests=[{id:'demo-waiting',number:1,name:'عميل تجريبي',phone:'+12025550199',carModel:'Toyota Corolla',plate:'ABC 999',status:'waiting',size:1,createdAt:Date.now()-60000}];
state.nextTicket=13;let version=1,selected='growth';
const fixtureMembers=[];let intakeSubmitted=false,onboardingInitialized=false;
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://127.0.0.1:3102');
 const fixture=url.searchParams.get('qa');if(fixture==='onboarding'&&url.pathname==='/'&&!onboardingInitialized){state=emptyWorkspace('car_wash');state.employees=[];version++;onboardingInitialized=true;}if(fixture){res.setHeader('Set-Cookie','ranna-qa='+encodeURIComponent(fixture)+'; HttpOnly; SameSite=Strict; Path=/');}
 const mode=fixture||decodeURIComponent((req.headers.cookie||'').match(/ranna-qa=([^;]+)/)?.[1]||'owner');const role=['admin','counter','cashier','operator'].includes(mode)?mode:'owner';const planId=['starter','limit'].includes(mode)?'starter':mode==='business'?'business':selected;const plan=plans.find(p=>p.id===planId);
 const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 let body='';for await(const chunk of req)body+=chunk;
 const input=body?JSON.parse(body):{};
 if(url.pathname==='/api/reports'){
  if(role!=='owner'||planId!=='business')return json({error:'Business owner access required'},403);
  const month=url.searchParams.get('month')||reportMonth();const page=Number(url.searchParams.get('page')||1);
  const visits=Array.from({length:26},(_,i)=>({visitId:'fixture-visit-'+i,kind:'ticket',number:i+1,createdAt:Date.parse(month+'-'+String(i%26+1).padStart(2,'0')+'T08:00:00Z'),phone:'+120255501'+String(i).padStart(2,'0'),carModel:'Toyota Corolla',plate:'ABC '+i,status:i<20?'collected':'ready',serviceStartedAt:Date.parse(month+'-'+String(i%26+1).padStart(2,'0')+'T08:05:00Z'),readyAt:Date.parse(month+'-'+String(i%26+1).padStart(2,'0')+'T08:25:00Z'),employeeId:state.employees?.[0]?.id||'fixture-worker',employeeName:'أحمد',returning:i>14}));
  const summary=summarize(visits,month);const format=url.searchParams.get('format');
  if(format){res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="fixture-'+format+'.csv"'});return res.end(format==='visits'?visitsCsv(visits):format==='employees'?employeesCsv(summary):performanceCsv(summary));}
  return json({summary,previous:summarize(visits.slice(0,15),previousMonth(month)),generatedAt:new Date().toISOString(),snapshot:month<reportMonth(),partial:true,settings:{captured_since:new Date().toISOString(),email_enabled:false},emailConfigured:false,delivery:null,visits:visits.slice((page-1)*20,page*20),page,pages:2,count:26});
 }
 if(url.pathname==='/api/alerts')return json({enabled:false,publicKey:null,event:null});
 if(url.pathname==='/api/manifest')return json({name:'Ranna UI fixture',start_url:'/',display:'standalone'});
 if(url.pathname==='/api/ticket'){
  const preview=structuredClone(state);const ticket=preview.tickets[0];ticket.id='demo-ticket';
  ticket.status=mode==='ready'?'ready':mode==='done'?'collected':'preparing';ticket.readyAt=Date.now()-60000;
  if(mode==='intake'&&!intakeSubmitted)delete ticket.phone;if(req.method==='POST'){const c=input.command;if(c?.action==='ticket.details'){Object.assign(state.tickets[0],c.details);Object.assign(ticket,c.details);intakeSubmitted=true;version++;}}
  return json({workspace:customerWorkspace(preview,{kind:'ticket',id:ticket.id}),version,role:'customer'});
 }
 if(url.pathname==='/api/workspace'){
  if(req.method==='POST'){state=applyCommand(state,input.command,input.requestId);version++;}
  return json({workspace:staffWorkspace(state,role),version,role,tokens:Object.fromEntries(state.tickets.map(t=>[t.id,'fixture'])),joinAccess:'fixture',planAccess:{selected_plan:planId,used:mode==='onboarding'?0:mode==='quiet'?100:mode==='limit'?750:mode==='starter'?600:2150,limit:plan.tickets,staffLimit:plan.staff,premium:planId!=='starter',period:'2026-10',resetsAt:'2026-11-01T00:00:00+02:00'}});
 }
 if(url.pathname==='/api/plan'){if(req.method==='POST')selected=input.selected_plan;return json({plan:{selected_plan:selected,billing_cycle:'monthly',access_mode:'pilot',trial_started_at:null,trial_ends_at:null}});}
 if(url.pathname==='/api/staff'){if(req.method==='POST'){fixtureMembers.push({id:crypto.randomUUID(),email:input.email,role:input.roles.includes('admin')?'admin':input.roles.length===2?'operator':input.roles[0],revoked_at:null});}return json({members:fixtureMembers});}
 if(url.pathname==='/api/guests')return json({guests:[{phone:'+12025550100',name:'عميل تجريبي',car_model:'Toyota Corolla',plate:'ABC123',visits:4,last_seen:new Date().toISOString()}],count:1,total:1});
 if(url.pathname==='/api/loyalty-links')return json({requests:[],total:1});
 if(url.pathname==='/api/customer/profile')return json({profile:null});
 if(url.pathname==='/api/join')return json({business:state.business});
 if(url.pathname.startsWith('/api/')&&url.pathname!=='/api/manifest')return json({error:'Unavailable in local UI fixture'},403);
 const upstream=await fetch('http://127.0.0.1:3002'+url.pathname+url.search,{headers:{'accept':req.headers.accept||'*/*'}});
 for(const [key,val]of upstream.headers)if(!['content-encoding','transfer-encoding','content-length'].includes(key))res.setHeader(key,val);
 res.statusCode=upstream.status;res.end(Buffer.from(await upstream.arrayBuffer()));
}catch(e){res.writeHead(500);res.end('Local fixture error');}});
server.listen(3102,'127.0.0.1',()=>console.log('Local synthetic UI QA only: http://127.0.0.1:3102/?view=counter&qa=owner'));
