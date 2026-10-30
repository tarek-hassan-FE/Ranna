import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {emptyWorkspace,canCommand,canCustomerCommand} from '../lib/access.ts';
import {applyCommand} from '../lib/model.ts';
import {employeeQueue,employeeAssignment} from '../lib/vehicle.ts';
import {dashboard} from '../lib/dashboard.ts';
process.on('uncaughtException',e=>{console.error(e.message);process.exit(1);});
const dir='artifacts/demo';mkdirSync(dir,{recursive:true});
const identities=process.env.DEMO_IDENTITIES_FILE?JSON.parse(readFileSync(process.env.DEMO_IDENTITIES_FILE,'utf8')):Object.fromEntries(['owner','reception','service','operator','guest'].map(role=>[role,{id:crypto.randomUUID(),email:role+'@example.test'}]));
const wid=identities.owner.id;const db=new PGlite();
await db.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
const clockSql=readFileSync('supabase/migrations/20261030020525_guest_profiles_and_loyalty_accounts.sql','utf8');await db.exec(clockSql.slice(clockSql.indexOf('create or replace function')).replace(/now\(\)/g,"current_setting('ranna.sim_now')::timestamptz"));
for(const [role,user] of Object.entries(identities))await db.query('insert into auth.users values($1)',[user.id]);
let state=emptyWorkspace('car_wash'),version=0;const start=Date.parse('2026-10-30T06:00:00Z'); // 08:00 Cairo, after DST ends.
await db.query('select public.ranna_provision_owner($1,$2,$3)',[wid,identities.owner.email,JSON.stringify(state)]);
for(const [role,mapped] of [['reception','cashier'],['service','counter'],['operator','operator']])await db.query('insert into public.ranna_members(workspace_id,email,user_id,role) values($1,$2,$3,$4)',[wid,identities[role].email,identities[role].id,mapped]);
await db.query('insert into public.ranna_customer_accounts(id,name,email,phone,consent_at) values($1,$2,$3,$4,now())',[identities.guest.id,'عميل ولاء تجريبي',identities.guest.email,'+12025550100']);
const actions={owner:0,reception:0,service:0,guests:0,system:0};const verified=[];
async function step(role,command,at,claims){const rid=role==='join'?command.id:crypto.randomUUID();let actor=identities[role]?.id;
 if(role==='customer'){actor='customer:'+identities.guest.id;actions.guests++;}
 else if(role==='join'){actor='join:'+wid+':'+(state.business.joinVersion||0);actions.guests++;}
 else if(role==='guest'){assert.equal(canCustomerCommand(claims,command),true);actor='ticket:'+claims.id;actions.guests++;}
 else if(role==='system'){actor='system:queue';actions.system++;}
 else {assert.equal(canCommand(role==='reception'?'cashier':role==='service'?'counter':role,command),true);actions[role]++;}
 await db.query("select set_config('ranna.sim_now',$1,false)",[new Date(at).toISOString()]);
 const next=applyCommand(state,command,rid,at);
 const result=await db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[wid,version,JSON.stringify(next),rid,actor,command.action]);assert.equal(result.rows[0].ranna_commit,true);state=next;version++;await db.query('update public.ranna_commands set created_at=$1 where request_id=$2',[new Date(at).toISOString(),rid]);
 if(['guest.join','ticket.details'].includes(command.action)){const entry=command.action==='guest.join'?state.guests.find(g=>g.id===command.id):state.tickets.find(t=>t.id===command.id);await db.query('update public.ranna_guest_profiles set last_seen=$1 where workspace_id=$2 and phone=$3',[new Date(at).toISOString(),wid,entry.phone]);}
 return rid;
}
await step('owner',{action:'business.update',type:'car_wash',name:'Ranna Test Car Center',nameAr:'مركز رنّة التجريبي',branch:'بيانات تجريبية فقط',pickup:'عربيتك جاهزة. اتفضّل عند الاستقبال للاستلام.',waitlist:true,loyalty:true,target:5},start);
await step('owner',{action:'waiting.configure',policy:{mode:'auto',graceMinutes:3},joinEnabled:true},start);
await step('owner',{action:'loyalty.configure',program:{target:5,milestones:[{visit:1,note:'رحّب بالعميل ووضّح نظام المكافآت'},{visit:5,note:'سلّم مكافأة الزيارة الخامسة بعد التأكيد'}],startAt:null,endAt:null,validityDays:90}},start);
for(const name of ['أحمد — اختبار','منة — اختبار','علي — اختبار'])await step('owner',{action:'employee.create',name},start);
const deferred=[];const waitLinks=[];
for(let i=0;i<36;i++){
 const at=start+(i*12+1)*60000;const returning=i%5===0&&i<=25;const details={name:'عميل تجريبي '+(i+1),phone:returning?'+12025550100':'+120255501'+String(i).padStart(2,'0'),carModel:['Toyota Corolla','Kia Sportage','Hyundai Elantra'][i%3],plate:'TEST '+(100+i)};
 let id,kind;
 if(i%4===0&&i<26){await step('reception',{action:'ticket.create',name:details.name,note:'تجربة فقط — بدون مدفوعات'},at);id=state.tickets.at(-1).id;kind='ticket';await step('guest',{action:'ticket.details',id,details},at+1000,{id,kind,workspace:wid,exp:at+7*86400000});}
 else {id=crypto.randomUUID();kind='guest';await step('join',{action:'guest.join',id,...details},at);waitLinks.push(id);}
 if(returning)await step('customer',{action:'member.enroll',customerId:identities.guest.id,name:'عميل ولاء تجريبي',phone:details.phone,kind,id},at+2000);
 if(i===26||i===27)continue;
 if(i===28||i===29){deferred.push(id);continue;}
 if(i===35){await step('guest',{action:'guest.status',id,status:'cancelled'},at+60000,{id,kind:'guest',workspace:wid,exp:at+7*86400000});continue;}
 if(kind==='guest'){
  await step('service',{action:'guest.status',id,status:'called'},at+10000);
  const called=state.guests.find(g=>g.id===id);await step('guest',{action:'alert.acknowledge',kind,id,readyAt:called.calledAt},at+12000,{id,kind,workspace:wid,exp:at+7*86400000});assert.equal(state.guests.find(g=>g.id===id).status,'called');
  if(i===34){await step('system',{action:'queue.expire'},at+4*60000);assert.equal(state.guests.find(g=>g.id===id).status,'no_show');await step('service',{action:'guest.status',id,status:'waiting'},at+5*60000);await step('service',{action:'guest.status',id,status:'called'},at+6*60000);await step('system',{action:'queue.expire'},at+10*60000);continue;}
 }
 const worker=employeeQueue(state).find(e=>e.availability==='available'&&!employeeAssignment(state,e.id));assert.ok(worker);
 await step('owner',{action:'employee.assign',kind,id,employeeId:worker.id},at+20000);
 if(kind==='guest'){await step('service',{action:'guest.start',id},at+30000);id=state.guests.find(g=>g.id===id).ticketId;}
 if(i===30||i===31)continue;
 await step('service',{action:'ticket.status',id,status:'ready'},at+9*60000);
 if(i===32||i===33)continue;
 await step('guest',{action:'alert.acknowledge',kind:'ticket',id,readyAt:state.tickets.find(t=>t.id===id).readyAt},at+9.5*60000,{id,kind:'ticket',workspace:wid,exp:at+7*86400000});
 await step('service',{action:'ticket.status',id,status:'collected'},at+10*60000);
 if(i===20){assert.equal(state.members[0].stamps,5);await step('reception',{action:'member.redeem',id:state.members[0].id},at+10.1*60000);}
}
for(const id of deferred)await step('service',{action:'guest.status',id,status:'called'},start+479*60000);
for(let i=0;i<2;i++)await step('reception',{action:'ticket.create',name:'في انتظار تسجيل العميل '+i,note:'امسح الكود لتجربة تسجيل البيانات'},start+478*60000);
await step('reception',{action:'ticket.create',name:'طلب ملغي — اختبار',note:'إلغاء اختباري'},start+478*60000);await step('service',{action:'ticket.status',id:state.tickets.at(-1).id,status:'cancelled'},start+479*60000);
assert.equal(state.tickets.filter(t=>t.status==='collected').length,26);assert.equal(state.members[0].stamps,1);assert.equal(state.members[0].redeemed,1);
assert.equal((await db.query('select visits from public.ranna_guest_profiles where workspace_id=$1 and phone=$2',[wid,'+12025550100'])).rows[0].visits,6);
const bad=async(actor,action)=>assert.rejects(db.query('select public.ranna_commit($1,$2,$3,$4,$5,$6,null)',[wid,version,JSON.stringify(state),crypto.randomUUID(),actor,action]));
await bad(identities.service.id,'employee.assign');await bad('customer:'+crypto.randomUUID(),'member.enroll');
for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(db.query('select * from public.ranna_guest_profiles'),/permission denied/);await assert.rejects(db.query('select * from public.ranna_customer_accounts'),/permission denied/);await db.exec('reset role');}
verified.push('Owner configuration and ordered employee rotation','Reception QR handoff and guest-confirmed data','Registered loyalty: six visits, one redemption, one current stamp','Acknowledgement never starts service or awards a visit','Service start, ready and physical handover remain separate','Automatic skip and requeue','Guest cancellation','Phone directory records repeat check-ins','Private tables and wrong-role writes rejected');
const report={duration:'08:00–16:00 Africa/Cairo, simulated clock',checkIns:36,completed:26,pickupDrafts:2,actions,verified,stats:dashboard(state,start+480*60000),limits:'Virtual day with PostgreSQL transactions; not an eight-hour live load or real-phone delivery test.'};
writeFileSync(dir+'/state.json',JSON.stringify(state,null,2));writeFileSync(dir+'/profiles.json',JSON.stringify((await db.query('select * from public.ranna_guest_profiles')).rows,null,2));writeFileSync(dir+'/simulation.json',JSON.stringify(report,null,2));
writeFileSync(dir+'/day-report.md',`# يوم عمل تجريبي — مركز رنّة\n\n${report.duration}\n\n٣٦ تسجيل زيارة، ٢٦ تسليم، استبدال مكافأة واحدة. كل الأسماء والأرقام بيانات اختبار.\n\n${verified.map(v=>'- '+v).join('\n')}\n\n## تحسينات مقترحة من المحاكاة\n\n- عرض وقت انتظار تقديري: ظلّت زيارتان في الانتظار لأكثر من ساعتين أثناء ضغط الشغل.\n- تنبيه للمدير عند طول الخدمة أو تأخر استلام عربية جاهزة؛ في نهاية اليوم توجد خدمات بدأت منذ ساعتين وعربيات جاهزة لم تُسلّم.\n- شاشة لتأكيد ربط الكروت القديمة بالحسابات المسجلة؛ الربط التلقائي برقم فقط مرفوض لحماية العضويات.\n- فلاتر وحالات للمتابعة في سجل العملاء، مع فصل عدد التسجيلات عن عدد الخدمات المكتملة.\n\n${report.limits}\n`);
console.log(JSON.stringify({checkIns:36,completed:26,commands:version,verified:verified.length}));await db.close();
