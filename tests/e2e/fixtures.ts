import {cairoDate} from "../../lib/cairo-time.ts";
import {publicCenter} from '../../lib/center-discovery.ts';
import {plans,type PlanId} from '../../lib/plans.ts';
import {rolePresets} from '../../lib/role-presets.ts';
import {test as base,expect,type Locator,type Page} from '@playwright/test';
import {emptyWorkspace,customerWorkspace} from '../../lib/access.ts';
import {applyCommand,type Workspace} from '../../lib/model.ts';
import {liveDevice,phoneAmounts,phoneCommand,phoneTrackingGuest,phoneWorkers,phoneWorkspace} from '../../lib/station-phone.ts';
const withPins=(s:Workspace):Workspace=>({...s,employees:s.employees?.map(e=>e.pinHash?{...e,hasPin:true}:e)});
import {periodRange,periodTotals,reportMonth,summarize,performanceCsv} from '../../lib/reports.ts';
import {weekWindow,weeklyInsights,type InsightVisit} from '../../lib/insights.ts';
import {samePlate} from '../../lib/plate.ts';
type State={knownCar?:{plate:string;carModel:string;name:string;phone?:string};logoUrl?:string;phone?:{device:string;worker?:string};lookup?:{name:string;visits:number;cars:{carModel:string;plate:string}[]}|null;branches?:{id:string;name:string}[];coverage?:Record<string,import("../../lib/wash-passes").VisitCoverage>;workspace:Workspace;role:string;permissions?:string[];selectedPlan:PlanId;members:{id:string;email:string;role:string;role_ids:string[];revoked_at:null;branchIds?:string[];signedIn?:boolean}[];roles:{id:string;name:string;permissions:string[]}[];posts:{path:string;body:any}[];failNext:string;unexpected:string[];joinActiveVisit?:string;session?:{signedIn:boolean;destination?:string};insightsEmpty?:boolean;insightsNow:number;self?:{memberId:string;employeeId?:string}};
export const test=base.extend<{state:State;ar:boolean;t:(en:string,ar:string)=>string;healthy:void}>({
 ar:async({},use,info)=>use(info.project.metadata.language==='ar'),
 t:async({ar},use)=>use((en,arabic)=>ar?arabic:en),
 state:async({page,context,ar,baseURL},use)=>{
  const state:State={workspace:emptyWorkspace('car_wash'),role:'owner',selectedPlan:'business',members:[],roles:[{id:'00000000-0000-4000-8000-000000000001',name:ar?'الاستقبال':'Check-in',permissions:['cashier']},{id:'00000000-0000-4000-8000-000000000002',name:ar?'فريق الخدمة':'Service team',permissions:['counter']},{id:'00000000-0000-4000-8000-000000000003',name:ar?'مدير':'Admin',permissions:['admin']}],posts:[],failNext:'',unexpected:[],
   // Pinned clock for the weekly summary: Saturday 03:00 Cairo, hours into a new week.
   insightsNow:Date.parse('2026-12-05T01:00Z')};let version=1;
  Object.assign(state.workspace.business,{configured:true,name:'Test centre',nameAr:'مركز الاختبار',branch:'Cairo',pickup:'Front desk',loyalty:true,joinEnabled:true,
   // Ticket specs start on live tracking; belongings-reminder.spec covers the reminder screen.
   belongingsReminder:{enabled:false,ar:'',en:''}});
  state.workspace.employees=[{id:'worker-one',name:'أحمد',order:1,availability:'available'},{id:'worker-two',name:'منى',order:2,availability:'available'}];
  state.workspace.tickets=[{id:'ticket-one',number:1,name:'',reference:'',note:'Staff-only note',status:'preparing',phone:'+201012345678',carModel:'Toyota Corolla',plate:'ABC123',createdAt:Date.now()-60000,detailsConfirmedAt:Date.now()-50000}];state.workspace.nextTicket=2;
  await context.addInitScript(language=>{
   localStorage.setItem('ranna-language-v2',language);
   const streams:EventTarget[]=[];
   class SyntheticEventSource extends EventTarget{
    url:string;closed=false;
    constructor(url:string){super();this.url=url;streams.push(this);queueMicrotask(()=>{if(!this.closed)this.dispatchEvent(new Event('ready'));});}
    close(){this.closed=true;}
   }
   Object.assign(window,{EventSource:SyntheticEventSource,__eventStreams:streams});
  },ar?'ar':'en');
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin!==new URL(baseURL!).origin){state.unexpected.push('External request: '+url.origin);return route.abort();}
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const input=req.method()==='POST'?req.postDataJSON():undefined;
   if(input)state.posts.push({path:url.pathname,body:input});
   const json=(data:unknown,status=200)=>route.fulfill({status,json:data});
   const plan=plans.find(p=>p.id===state.selectedPlan)!;
   if(state.failNext===url.pathname){state.failNext='';return json({error:'Synthetic retryable failure'},503);}
   if(url.pathname==='/api/centers'){
    const center=publicCenter({id:'00000000-0000-4000-8000-000000000010',data:state.workspace,selected_plan:plan.id,access_mode:'pilot',trial_ends_at:null,rating:null,review_count:0});
    return json({centers:[center],total:1,page:1,pages:1});
   }
   if(url.pathname==='/api/customer/account')return json({account:null});
   if(url.pathname==='/api/workspace'||url.pathname==='/api/ticket'){
    if(input){state.workspace=applyCommand(state.workspace,input.command,input.requestId);version++;}
    const branchId = state.branches && (req.headers()["x-ranna-branch"] || state.branches[0].id);
    return json({branchId, branches:state.branches, primaryBranchId:state.branches?.[0].id, coverage:state.coverage, workspace:url.pathname==='/api/ticket'?{...customerWorkspace(state.workspace,{kind:'ticket',id:'ticket-one',workspace:'synthetic-workspace',exp:Date.now()/1000+3600}),logoUrl:state.logoUrl}:withPins(state.workspace),version,role:url.pathname==='/api/ticket'?'customer':state.role,permissions:state.permissions,self:url.pathname==='/api/ticket'?undefined:state.self,tokens:Object.fromEntries([...state.workspace.tickets,...state.workspace.guests].map(item=>[item.id,'synthetic-capability'])),joinAccess:'synthetic-join',planAccess:{selected_plan:plan.id,staffLimit:plan.staff}});
   }
   // Station phones: synthetic stand-in for the signed cookie. Codes are 'c'*24, PIN 1234.
   if(url.pathname==='/api/station-qr'){
    if(input.action==='pin'){state.workspace=applyCommand(state.workspace,{action:'employee.pin',id:input.employee,pinHash:input.pin?'p'.repeat(43):null},crypto.randomUUID());version++;return json({});}
    const id=crypto.randomUUID();
    state.workspace=applyCommand(state.workspace,{action:'device.create',id,station:input.station,label:'Synthetic '+input.station,kind:input.kind,expiresAt:Date.now()+86400000,codeHash:'c'.repeat(43)},crypto.randomUUID());version++;
    return json({url:new URL(baseURL!).origin+'/station#pair=00000000-0000-4000-8000-000000000010.'+id+'.'+'c'.repeat(24),id});
   }
   if(url.pathname==='/api/station'){
    const view=()=>{const device=liveDevice(state.workspace,state.phone!.device);if(!device)return json({error:'This phone is no longer paired.'},401);
     const worker=state.workspace.employees?.find(e=>e.id===state.phone!.worker);
     return json({device:{station:device.station,label:device.label,kind:device.kind,expiresAt:device.expiresAt},worker:worker&&{id:worker.id,name:worker.name},needsWorker:!worker&&(device.kind==='wall'||phoneWorkers(state.workspace).length>0),workspace:phoneWorkspace(state.workspace,device,Boolean(worker)||(device.kind!=='wall'&&!phoneWorkers(state.workspace).length)),amounts:phoneAmounts(state.workspace,device,state.coverage)});};
    const pinOk=(worker:string,pin?:string)=>{const e=state.workspace.employees?.find(x=>x.id===worker);return !e?.pinHash||pin==='1234';};
    if(input?.action==='pair'){const device=input.pair.split('.')[1];const d=liveDevice(state.workspace,device);if(!d?.codeHash)return json({error:'This QR has expired or was already used.'},410);
     if(d.kind==='wall'&&!input.worker)return json({needsPin:true,workers:phoneWorkers(state.workspace).filter(e=>e.pinHash).map(e=>({id:e.id,name:e.name}))},428);
     if(input.worker&&!pinOk(input.worker,input.pin))return json({error:'Wrong PIN.'},403);
     state.workspace=applyCommand(state.workspace,{action:'device.pair',id:device},crypto.randomUUID());state.phone={device,worker:input.worker};return view();}
    if(!state.phone)return json({error:'Scan the station QR to pair this phone.'},401);
    if(input?.action==='worker'){if(!pinOk(input.worker,input.pin))return json({error:'Wrong PIN.'},403);state.phone.worker=input.worker;}
    if(input?.action==='signout')state.phone.worker=undefined;
    if(input?.action==='plate'){const known=state.knownCar&&samePlate(state.knownCar.plate,input.plate)?state.knownCar:null;return json({car:known&&{plate:known.plate,carModel:known.carModel,name:known.name}});}
    if(input?.action==='lookup')return json({guest:state.lookup??null});
    if(input?.action==='link'){const device=liveDevice(state.workspace,state.phone.device);if(!device)return view();
     try{const guest=phoneTrackingGuest(state.workspace,device,input.id);return json({url:new URL(baseURL!).origin+'/?view=guest&id='+guest.id+'&access=synthetic'});}catch(e){return json({error:(e as Error).message},403);}}
    if(input?.action==='command'){const device=liveDevice(state.workspace,state.phone.device);if(!device)return view();
     try{state.workspace=applyCommand(state.workspace,phoneCommand(state.workspace,device,input.command,state.phone.worker),input.requestId);version++;}catch(e){return json({error:(e as Error).message},403);}
     if(input.command.action==='guest.create'){const guest=state.workspace.guests.at(-1)!;
      const d=liveDevice(state.workspace,state.phone.device)!,worker=state.workspace.employees?.find(e=>e.id===state.phone!.worker);
      return json({device:{station:d.station,label:d.label,kind:d.kind,expiresAt:d.expiresAt},worker:worker&&{id:worker.id,name:worker.name},needsWorker:false,workspace:phoneWorkspace(state.workspace,d),issued:{id:guest.id,url:new URL(baseURL!).origin+'/?view=guest&id='+guest.id+'&access=synthetic'}});}}
    return view();
   }
   if(url.pathname==='/api/roles'){
    if(input?.action==='save'){
     if(input.id){const role=state.roles.find(r=>r.id===input.id);if(role)Object.assign(role,{name:input.name,permissions:input.permissions});}
     else state.roles.push({id:crypto.randomUUID(),name:input.name,permissions:input.permissions});
    }
    if(input?.action==='presets')for(const preset of rolePresets.filter(p=>input.presets.includes(p.id))){if(!state.roles.some(r=>r.name===preset.name))state.roles.push({id:crypto.randomUUID(),name:preset.name,permissions:[...preset.permissions]});}
    if(input?.action==='delete')state.roles=state.roles.filter(r=>r.id!==input.id);
    return json({roles:state.roles});
   }
   if(url.pathname==='/api/staff'){
    let memberId:string|undefined;
    if(input?.action==='add'){const permissions=new Set(state.roles.filter(r=>input.roles.includes(r.id)).flatMap(r=>r.permissions));memberId=crypto.randomUUID();state.members.push({id:memberId,email:input.email,role:permissions.has('admin')?'admin':permissions.has('cashier')&&permissions.has('counter')?'operator':permissions.has('cashier')?'cashier':'counter',role_ids:input.roles,revoked_at:null,branchIds:input.branches??state.branches?.slice(0,1).map(item=>item.id),signedIn:false});}
    return json(input?{ok:true,memberId}:{members:state.members});
   }
   if(url.pathname==='/api/auth')return json(req.method()==='GET'?state.session??{signedIn:false}:{message:'Synthetic confirmation instructions'});
   if(url.pathname==='/api/alerts/pair')return json({paired:false,enabled:false});
   if(url.pathname==='/api/alerts')return json({enabled:false,publicKey:null,event:null});
   if(url.pathname==='/api/manifest')return json({name:'Ranna E2E',start_url:'/',display:'standalone'});
   if(url.pathname==='/api/location-photos')return json({photos:{center:null,branch:null}});
   if(url.pathname==='/api/plan')return json({plan:{selected_plan:plan.id,billing_cycle:'monthly',access_mode:'pilot',trial_started_at:null,trial_ends_at:null}});
   if(url.pathname==='/api/daily-close'){
    const today=cairoDate(Date.now()),day=url.searchParams.get('day')||today;
    return json({day,today:day===today,branch:state.workspace.business.branch,activeShift:null,
      totals:{completed:0,skipped:0,cancelled:0,outstanding:0,completedDue:0,outstandingDue:0,unknown:0,approximate:0},
      passes:{sold:0,received:0,redeemed:0,coverage:0,released:0},visits:[],count:0});
   }
   if(url.pathname==='/api/loyalty-links')return json({requests:[],total:1});
   if(url.pathname==='/api/customer/profile')return json({profile:null});
   if(url.pathname==='/api/join'&&req.method()==='GET')return json({business:state.workspace.business,activeVisit:state.joinActiveVisit});
   // Reception's returning-guest lookup; specs set state.lookup to simulate a known number.
   if(url.pathname==='/api/guests/lookup'){const plate=url.searchParams.get('plate');return plate===null?json({guest:state.lookup??null}):json({car:state.knownCar&&samePlate(state.knownCar.plate,plate)?state.knownCar:null});}
   if(url.pathname==='/api/guests'){
    const page=Number(url.searchParams.get('page')||1);const all=Array.from({length:25},(_,i)=>({name:'Guest '+i,phone:'+20101234'+String(i).padStart(4,'0'),car_model:'Toyota',plate:'ABC'+i,visits:i+1,last_seen:new Date().toISOString()}));
    const matched=all.filter(g=>g.name.includes(url.searchParams.get('name')||''));return json({guests:matched.slice((page-1)*20,page*20),total:Math.max(1,Math.ceil(matched.length/20)),count:matched.length});
   }
   if(url.pathname==='/api/guest-insights'){
    const days=Number(url.searchParams.get('days')||60),page=Number(url.searchParams.get('page')||1);
    const lapsed=Array.from({length:days===30?11:days===60?9:2},(_,i)=>({name:'Regular '+i,phone:'+20102222'+String(i).padStart(4,'0'),car_model:'Hyundai',plate:'XYZ'+i,visits:12-i,last_seen:new Date(Date.now()-(days+3+i)*86400000).toISOString()}));
    return json({total:40,active:18,frequency:{once:16,few:12,regular:8,loyal:4},days,lapsed:lapsed.length,neverReturned:7,guests:lapsed.slice((page-1)*8,page*8),page,pages:Math.max(1,Math.ceil(lapsed.length/8))});
   }
   if(url.pathname==='/api/insights'){
    // Synthetic week: three cars across two services, one returning phone, one slow handover.
    // Visits sit right after the week starts, so all are in the past at the pinned clock. The real clock is never read.
    const w=weekWindow(url.searchParams.get('week')==='previous'?'previous':'current',state.insightsNow),min=60000,base=w.from+30*min;
    const wash={id:'svc-wash',title:'غسيل خارجي'},vac={id:'svc-vac',title:'مكنسة داخلي'};
    const visit=(i:number,o:Partial<InsightVisit>={}):InsightVisit=>({visitId:'week-'+i,kind:'guest',number:i+1,createdAt:base+i*min*30,phone:'+20101234567'+i,name:'Guest '+i,status:'completed',serviceStartedAt:base+i*min*30+10*min,readyAt:base+i*min*30+40*min,completedAt:base+i*min*30+70*min,employeeId:'worker-one',employeeName:'أحمد',services:{items:[wash]},...o});
    const visits=state.insightsEmpty?[]:[visit(0,{returning:true,services:{items:[wash,vac]}}),visit(1),visit(2,{phone:'+201012345670',employeeId:'worker-two',employeeName:'محمود'})];
    return json({...weeklyInsights(visits,w),partial:false,generatedAt:new Date().toISOString()});
   }
   if(url.pathname==='/api/reports'){
    const period=url.searchParams.get('period')||reportMonth(),page=Number(url.searchParams.get('page')||1);
    const start=Date.parse(periodRange(period).first+'T09:00:00Z'),wash={id:'svc-wash',title:'غسيل خارجي',price:15000,cost:4000},wax={id:'svc-wax',title:'تلميع',price:20050,cost:9000};
    const visits=Array.from({length:25},(_,i)=>({visitId:'visit-'+i,kind:'ticket' as const,number:i+1,createdAt:start+i*1800000,serviceStartedAt:start+i*1800000,readyAt:start+i*1800000+(25+i)*60000,phone:'+201012345678',carModel:'Toyota',plate:'ABC'+i,status:i===24?'preparing':'collected',employeeName:'أحمد',employeeId:'worker-one',returning:i>10,services:{total:i%3?15000:35050,items:i%3?[wash]:[wash,wax]},charged:i%3?15000:35050}));
    const summary=summarize(visits,period);
    if(url.searchParams.has('format'))return route.fulfill({status:200,headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="performance.csv"'},body:performanceCsv(summary)});
    return json({summary,totals:periodTotals(visits,period),previousCars:20,generatedAt:new Date().toISOString(),snapshot:false,partial:false,settings:{captured_since:new Date().toISOString(),email_enabled:false},emailConfigured:false,delivery:null,visits:visits.slice((page-1)*20,page*20),page,pages:2,count:25});
   }
   state.unexpected.push(req.method()+' '+url.pathname);return json({error:'Unmocked API is blocked'},501);
  });
  await use(state);
  // Keep interception installed until background work from this page is gone.
  await page.close();
 },
 healthy:[async({page,state},use,info)=>{
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));page.on('crash',()=>errors.push('Browser renderer crashed'));
  await use();
  await info.attach('browser-errors',{body:JSON.stringify({errors,unexpected:state.unexpected}),contentType:'application/json'});
  expect(errors,'uncaught browser errors').toEqual([]);expect(state.unexpected,'unhandled network requests').toEqual([]);
 },{auto:true}],
});
export {expect};
export async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page must fit viewport').toBe(true);}

export async function confirmEntranceKeys(page: Page, t: (en: string, ar: string) => string) {
  const handover = page.getByRole('button', {name: t('I’ve handed over my keys', 'سلّمت المفتاح'), exact: true});
  const handedChoice = page.getByRole('radio', {name: t('Handed to the team', 'سلّمته للفريق'), exact: true});
  await expect(handover.or(handedChoice)).toBeVisible();
  if (await handover.isVisible()) await handover.click();
  else {
    await handedChoice.check();
    await page.locator('.guest-key-step').getByRole('button', {name: t('Continue', 'كمّل'), exact: true}).click();
  }
}

// Walks the owner setup from wherever it resumes to the overview, following the flow from
// "Refine owner onboarding and workspace setup UX" (f579fd9, PR #106): pickup → pricing (counter)
// → policy (none) → duration → payment instructions (required) → Finish setup. Team assignment
// moved to Settings in that change, so there is no staffing step any more.
export const setupPaymentInstructions = "Pay in cash at reception.";
export async function finishSetupAtCounter(page: Page, t: (en: string, ar: string) => string) {
  const setup = page.locator(".onboarding-content");
  const next = setup.locator(".onboarding-next");
  const heading = setup.getByRole("heading", { level: 1 });
  const titles = {
    pickup: t("Where should customers collect?", "العملاء يستلموا منين؟"),
    pricing: t("Where will you record the wash and its price?", "هتسجّل الغسلة وسعرها فين؟"),
    policy: t("Do customers need to accept a center policy before check-in?", "هل العميل لازم يأكّد إنه قرأ سياسة المركز قبل التسجيل؟"),
    duration: t("How long does service usually take?", "الخدمة عندك بتاخد وقت قد إيه؟"),
    payment: t("How should customers pay?", "العملاء يدفعوا إزاي؟"),
  };
  for (let step = 0; step < 8; step++) {
    await expect(heading).toHaveText(new RegExp(Object.values(titles).map(title => title.replace(/[?؟]/g, "\\$&")).join("|")));
    const title = (await heading.textContent())?.trim();
    if (title === titles.pickup) {
      const choices = setup.getByRole("radio");
      if (!await setup.getByRole("radio", { checked: true }).count()) await choices.first().check();
      expect(await choices.count()).toBeGreaterThan(0);
    } else if (title === titles.pricing) {
      await setup.getByRole("radio", { name: new RegExp(t("At my counter", "عند الكاشير")) }).check();
    } else if (title === titles.policy) {
      await setup.getByRole("radio", { name: t("No, we can start without one", "لأ، نقدر نبدأ من غير سياسة"), exact: true }).check();
    } else if (title === titles.payment) {
      const instructions = setup.getByLabel(t("Payment instructions", "تعليمات الدفع"), { exact: true });
      if (!(await instructions.inputValue()).trim()) await instructions.fill(setupPaymentInstructions);
      await setup.getByRole("button", { name: t("Finish setup", "خلّص الإعداد"), exact: true }).click();
      break;
    }
    await next.click();
    await expect(heading).not.toHaveText(title!);
  }
  await page.getByRole("button", { name: t("Go to overview", "افتح النظرة العامة"), exact: true }).click();
}

// Shift board helpers. Phones show one stage at a time behind tabs; tablets and wider (≥768px)
// show Waiting (with Called), In service and Ready as labelled columns side by side.
export type ShiftStage = "waiting" | "called" | "in_service" | "ready";
type T = (en: string, ar: string) => string;
const stageNames = (t: T): Record<ShiftStage, string> => ({
  waiting: t("Waiting", "مستني"), called: t("Called", "اتنادى"), in_service: t("In service", "في الخدمة"), ready: t("Ready", "جاهزة"),
});
export const boardIsWide = (page: Page) => page.evaluate(() => matchMedia("(min-width: 768px)").matches);
export function stageColumn(page: Page, t: T, stage: ShiftStage) {
  const column = stage === "called" ? "waiting" : stage;
  return page.getByRole("region", { name: new RegExp("^" + stageNames(t)[column]) });
}
export function stageTab(page: Page, t: T, stage: ShiftStage) {
  return page.getByRole("tablist", { name: t("Visit status", "حالة الزيارة") }).getByRole("tab", { name: new RegExp(stageNames(t)[stage]) });
}
/** Shows a stage and returns the container that holds its cards. */
export async function openStage(page: Page, t: T, stage: ShiftStage) {
  if (await boardIsWide(page)) {
    const column = stageColumn(page, t, stage);
    await expect(column).toBeVisible();
    await expect(stageTab(page, t, stage)).toHaveCount(0);
    return column;
  }
  await stageTab(page, t, stage).click();
  await expect(stageTab(page, t, stage)).toHaveAttribute("aria-selected", "true");
  return page.locator("#shift-panel");
}

/** Reception's plate field opens as Egyptian letters and numbers; test plates like QA123 use its free-text link. */
export async function fillPlate(form: Page | Locator, plate: string) {
  const free = form.locator("input[name=plate]:not([type=hidden])");
  if (!await free.count()) await form.getByRole("button", { name: /Type a different plate|اكتب لوحة مش مصرية/ }).click();
  await free.fill(plate);
}

/** The entrance-QR check-in (after the keys question): car screen in reception's order. */
export const selfNext = (page: Page, t: T) => page.getByRole("button", { name: t("Next", "التالي"), exact: true });
export async function selfCheckInCar(page: Page, t: T, { plate = "ABC123", model = "Lada 2107 Classic" } = {}) {
  const form = page.locator(".guest-self-register");
  await fillPlate(form, plate);
  await form.getByRole("combobox").fill(model);
  await selfNext(page, t).click();
}
