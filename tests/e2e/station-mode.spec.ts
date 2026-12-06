import {test,expect,noOverflow,fillPlate} from './fixtures';
import {defaultStationConfig} from '../../lib/stations.ts';
import type {Guest,Ticket} from '../../lib/model.ts';

// MVP station mode: Reception and Pickup only. Middle stations (Interior/Exterior in the saved
// default config) are hidden, not deleted. Synthetic only: W-01 waits at reception with keys
// handed over (a QR check-in that was not started), A-001 (fixture ticket) is in the wash.
function seed(state:{workspace:import('../../lib/model.ts').Workspace},sectionId='normal'){
 const now=Date.now();
 state.workspace.business.stations={...defaultStationConfig(),sections:[...defaultStationConfig().sections,{id:'trucks',ar:'نقل',en:'Trucks'}]};
 state.workspace.guests=[{id:'guest-reception',number:1,name:'',size:1,status:'waiting',createdAt:now-300000,phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:1,keysHandedOver:true,sectionId} as Guest];
 state.workspace.nextGuest=2;
 // Started before the MVP at an old middle station: it simply shows as in the wash.
 state.workspace.tickets[0].stations=[{id:'interior',name:'الداخلي',startedAt:now-60000}];
 state.workspace.tickets[0].stationId='interior';
}
// A second car, already ready for pickup.
function readyCar(state:{workspace:import('../../lib/model.ts').Workspace}){
 const now=Date.now();
 state.workspace.tickets.push({id:'ticket-ready',number:2,name:'',reference:'',note:'',status:'ready',phone:'+201099988877',carModel:'Hyundai Elantra',plate:'RDY222',createdAt:now-900000,readyAt:now-120000,acknowledgedAt:now-60000,stationId:'wash',stations:[{id:'wash',name:'في الغسيل',startedAt:now-900000,endedAt:now-120000}]} as Ticket);
 state.workspace.nextTicket=3;
}
const shot=(name:string)=>`artifacts/mvp-stations/${name}-${test.info().project.name}.png`;
const pair=async(context:import('@playwright/test').BrowserContext,t:(en:string,ar:string)=>string,state:{workspace:import('../../lib/model.ts').Workspace},station:string)=>{
 const id=crypto.randomUUID();
 state.workspace.stationDevices=[...(state.workspace.stationDevices??[]),{id,station,label:station,kind:'phone',createdAt:Date.now(),expiresAt:Date.now()+86400000,codeHash:'c'.repeat(43)}];
 const phone=await context.newPage();
 await phone.goto(`/station#pair=00000000-0000-4000-8000-000000000010.${id}.${'c'.repeat(24)}`);
 await phone.getByRole('button',{name:t('Pair this phone','وصّل الموبايل')}).click();
 await phone.getByRole('button',{name:'منى'}).click();
 return phone;
};
const register=async(p:import('@playwright/test').Page,t:(en:string,ar:string)=>string,phone:string,plate:string)=>{
 const form=p.locator('.quick-register'),next=form.getByRole('button',{name:t('Next','التالي')});
 // Station reception collects the plate and model on the same screen.
 await expect(form.getByRole("heading",{name:t("Enter the plate number","ادخل رقم العربية")})).toBeVisible();
 await expect(form.locator("[name=carModel]")).toBeVisible();
 await fillPlate(form,plate);
 await form.locator('[name=carModel]').fill('Corolla');
 const model = form.getByRole('option', {name: /Toyota Corolla/}).first();
 await expect(model.locator('img')).toHaveAttribute('src', '/car-logos/reception/toyota.png');
 await expect(form.locator('.guest-car-make')).toHaveCount(0);
 await model.click();
 await next.click();
 const trucks=form.getByRole('button',{name:t('Trucks','نقل'),exact:true});
 if(await trucks.count())await trucks.click();
 const service=form.getByRole('checkbox').first();
 if(await service.count())await service.check();
 await next.click();
 if(phone)await form.locator('[name=phone]').fill(phone);
 await form.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
};

test('owners turn station mode on and Settings offers only Reception and Pickup',async({page,t,state})=>{
 await page.goto('/?view=stations');
 await page.getByRole('button',{name:t('Turn on station mode','شغّل وضع المحطات')}).click();
 await expect.poll(()=>state.workspace.business.stations?.enabled).toBe(true);
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Reception','الاستقبال'));
 await expect(page.locator('.station-tabs button')).toHaveCount(2);
 await page.goto('/?view=settings-stations');
 await expect(page.getByRole('switch',{name:t('Use station mode','شغّل وضع المحطات')})).toHaveAttribute('aria-checked','true');
 const path=page.locator('.station-path').first();
 await expect(path.locator('li')).toHaveCount(2);
 await expect(path).toContainText(t('Reception','الاستقبال'));
 await expect(path).toContainText(t('Pickup','التسليم'));
 // The middle-station, section and route editors are hidden; the saved config keeps them.
 await expect(page.getByRole('button',{name:t('Add a station','ضيف محطة')})).toHaveCount(0);
 await expect(page.locator('.station-settings')).not.toContainText(t('Interior','الداخلي'));
 expect(state.workspace.business.stations!.stations.map(x=>x.id)).toEqual(['interior','exterior']);
 const rows=page.locator('.station-phones > .station-list-rows > li');
 await expect(rows).toHaveCount(2);
 const phones=page.locator('.station-phones .settings-advanced');
 await phones.locator('summary').click();
 await expect(phones.getByRole('combobox',{name:t('Station','المحطة')}).locator('option')).toHaveCount(2);
 await phones.locator('summary').click();
 await page.screenshot({path:shot('settings-stations'),fullPage:true});
 await noOverflow(page);
});

test('a phone paired to a hidden middle station stops and is not listed',async({page,t,state})=>{
 seed(state);
 state.workspace.stationDevices=[{id:crypto.randomUUID(),station:'interior',label:'Interior phone',kind:'phone',createdAt:Date.now(),expiresAt:Date.now()+86400000,pairedAt:Date.now()}];
 await page.goto('/?view=settings-stations');
 await expect(page.locator('.station-phones')).not.toContainText('Interior phone');
});

test('reception registers a car and its wash starts at once, on staff screens and paired phones',async({page,context,t,state})=>{
 seed(state);state.role='operator';
 await page.goto('/?view=stations');
 // The QR check-in that was not started waits here with one button.
 const waiting = page.locator('.mvp-car',{hasText:'W-01'});
 await expect(waiting).toContainText(t('Waiting to start','مستنية تبدأ'));
 // Reception leads with the car; the mobile is one call button beside it.
 await expect(waiting.locator('.car-call')).toHaveAttribute('href','tel:+201055500011');
 await expect(waiting.getByRole('link',{name:new RegExp(t('Call customer','اتصل بالعميل'))})).toHaveCount(1);
 await register(page,t,'01022223333','RNA12');
 await expect(page.locator('.shift-tracking')).toBeVisible();
 const guest=state.workspace.guests.find(g=>g.plate==='RNA12')!;
 await expect.poll(()=>state.workspace.guests.find(g=>g.id===guest.id)!.status).toBe('in_service');
 expect(state.workspace.tickets.find(x=>x.guestId===guest.id)).toMatchObject({status:'preparing',stationId:'wash'});
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 await page.locator('.mvp-car',{hasText:'W-01'}).getByRole('button',{name:new RegExp(t('Start the wash','ابدأ الغسيل'))}).click();
 await expect.poll(()=>state.workspace.guests[0].status).toBe('in_service');

 const phone=await pair(context,t,state,'reception');
 await expect(phone.getByRole('heading',{level:1})).toHaveText(t('Reception','الاستقبال'));
 await expect(phone.locator('.station-tabs')).toHaveCount(0);
 await expect(phone.locator('.mvp-car')).toHaveCount(0);
 await phone.screenshot({path:shot('reception-phone')});
 await register(phone,t,'','PHN77');
 await expect(phone.locator('.shift-tracking img')).toBeVisible();
 const walkIn=state.workspace.guests.find(g=>g.plate==='PHN77')!;
 expect(walkIn.phone).toBeUndefined();
 await expect.poll(()=>state.workspace.guests.find(g=>g.id===walkIn.id)!.status).toBe('in_service');
 await phone.screenshot({path:shot('reception-phone-tracking')});
 await noOverflow(phone);
});

test('the pickup phone marks a car ready, then handed off, in two taps with undo',async({context,t,state})=>{
 seed(state);readyCar(state);
 state.workspace.tickets.find(x=>x.id==='ticket-one')!.detailsConfirmedAt=Date.now()-12*60000;
 const phone=await pair(context,t,state,'pickup');
 await expect(phone.getByRole('heading',{level:1})).toHaveText(t('Pickup','التسليم'));
 const cards=phone.locator('.mvp-car');
 await expect(cards).toHaveCount(2);
 // Ready first, then the wash; each card has exactly one button, and the mobile is a call link.
 await expect(cards.nth(0)).toContainText('A-002');
 await expect(cards.nth(0)).toContainText(t('Customer saw the alert','العميل شاف التنبيه'));
 await expect(cards.nth(1)).toContainText('A-001');
 await expect(cards.nth(1)).toContainText(t('In the wash','في الغسيل'));
 await expect(cards.nth(1).locator('.mvp-elapsed')).toHaveText(t('Started 12 min ago','بقالها 12 دقيقة'));
 // These two tickets have no guest record, so there is no QR to reopen.
 for(const i of [0,1])await expect(cards.nth(i).getByRole('button')).toHaveCount(1);
 await expect(cards.nth(0).locator('.mvp-top')).toContainText('A-002');
 await expect(cards.nth(0).locator('a.car-phone-link')).toHaveAttribute('href','tel:+201099988877');
 await expect(phone.locator('.station-filters, .station-search, select')).toHaveCount(0);
 await phone.screenshot({path:shot('pickup-phone')});
 await phone.screenshot({path:`artifacts/elapsed-time/pickup-phone-${test.info().project.name}.png`});
 await noOverflow(phone);
 const washing=phone.locator('.mvp-car',{hasText:'A-001'});
 await washing.getByRole('button',{name:new RegExp(t('Confirm service completion','أكّد انتهاء الخدمة'))}).click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')!.status).toBe('ready');
 expect(state.workspace.tickets.find(x=>x.id==='ticket-one')!.collectedAt).toBeUndefined();
 // A mistaken tap can be undone.
 await phone.locator('.station-undo').click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')!.status).toBe('preparing');
 await washing.getByRole('button',{name:new RegExp(t('Confirm service completion','أكّد انتهاء الخدمة'))}).click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')!.status).toBe('ready');
 await phone.locator('.mvp-car',{hasText:'A-002'}).getByRole('button',{name:new RegExp(t('Confirm handover','أكّد التسليم للعميل'))}).click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-ready')!.status).toBe('collected');
 expect(state.workspace.tickets.find(x=>x.id==='ticket-ready')!.handedOverBy).toBe('worker-two');
 await expect(cards).toHaveCount(1);
});

test('pickup search finds a car for the customer at the counter',async({context,t,state})=>{
 seed(state);readyCar(state);
 const phone=await pair(context,t,state,'pickup');
 const cards=phone.locator('.mvp-car'),box=phone.getByRole('searchbox',{name:t('Find a car','دوّر على عربية')});
 await expect(cards).toHaveCount(2);
 await box.fill('RDY');
 await expect(cards).toHaveCount(1);
 await expect(cards.first()).toContainText('A-002');
 await expect(phone.locator('.station-head')).toContainText(t('1 ready · 1 in the wash','1 جاهزة · 1 في الغسيل'));
 await box.fill('zzzz');
 await expect(cards).toHaveCount(0);
 await expect(phone.getByText(t('No car matches','مفيش عربية مطابقة'))).toBeVisible();
 await phone.getByRole('button',{name:t('Clear search','امسح البحث')}).first().click();
 await expect(cards).toHaveCount(2);
 await box.fill('٢');
 await cards.first().getByRole('button',{name:new RegExp(t('Confirm handover','أكّد التسليم للعميل'))}).click();
 await expect(box).toHaveValue('');
 await expect(cards).toHaveCount(1);
 await noOverflow(phone);await phone.screenshot({path:shot('pickup-search'),fullPage:true});
});

test('switching stations drops the pickup search',async({page,t,state})=>{
 seed(state);readyCar(state);state.role='operator';
 await page.goto('/?view=stations');
 const tab=(name:string)=>page.locator('.station-tabs button',{hasText:name});
 await tab(t('Pickup','التسليم')).click();
 const box=page.getByRole('searchbox',{name:t('Find a car','دوّر على عربية')});
 await box.fill('RDY');
 await tab(t('Reception','الاستقبال')).click();
 await expect(box).toHaveCount(0);
 await tab(t('Pickup','التسليم')).click();
 await expect(box).toHaveValue('');
});

test('pickup cards show the amount to collect, on the paired phone and the staff screen',async({page,context,t,state})=>{
 seed(state);readyCar(state);
 const services=(total:number)=>({items:[{id:crypto.randomUUID(),title:'غسيل كامل',icon:'wash' as const,price:total}],total,currency:'EGP' as const,note:''});
 state.workspace.tickets.find(x=>x.id==='ticket-ready')!.services=services(35050);
 Object.assign(state.workspace.tickets.find(x=>x.id==='ticket-one')!,{services:services(120000),washPassId:'synthetic-pass'});
 const currency=t('EGP','ج.م');
 const check=async(p:import('@playwright/test').Page,name:string)=>{
  await expect(p.locator('.mvp-car',{hasText:'A-002'}).locator('.mvp-due strong')).toHaveText(`350.5 ${currency}`);
  // A wash pass whose coverage is unknown never shows the full price.
  await expect(p.locator('.mvp-car',{hasText:'A-001'}).locator('.mvp-due')).toContainText(t('Check the amount with reception','أكّد المبلغ مع الاستقبال'));
  await expect(p.locator('.mvp-car',{hasText:'A-001'})).not.toContainText('1,200');
  state.coverage={'ticket-one':{coveredPrice:20000,state:'reserved'}};
  await p.reload();
  await expect(p.locator('.mvp-car',{hasText:'A-001'}).locator('.mvp-due strong')).toHaveText(`1,000 ${currency}`);
  if(test.info().project.name==='chromium-en-desktop')await p.setViewportSize({width:1440,height:900});
  await p.screenshot({animations:'disabled',path:`artifacts/pickup-amount/${name}-${test.info().project.name}.png`,fullPage:true});
  await noOverflow(p);
  state.coverage=undefined;
 };
 await check(await pair(context,t,state,'pickup'),'pickup-phone');
 await page.addInitScript(()=>localStorage.setItem('ranna:station','pickup'));
 await page.goto('/?view=stations');
 await check(page,'pickup-staff');
 state.workspace.tickets.find(x=>x.id==='ticket-ready')!.services=undefined;
 await page.reload();
 await expect(page.locator('.mvp-car',{hasText:'A-002'})).toBeVisible();
 await expect(page.locator('.mvp-car',{hasText:'A-002'}).locator('.mvp-due')).toHaveCount(0);
});

test('pickup cards break the price down and carry no QR button',async({page,context,t,state})=>{
 seed(state);readyCar(state);
 const ready=state.workspace.tickets.find(x=>x.id==='ticket-ready')!;
 state.workspace.guests.push({id:'guest-ready',number:2,name:'',size:1,status:'ready',createdAt:Date.now()-900000,phone:'+201099988877',carModel:'Hyundai Elantra',plate:'RDY222',ticketId:ready.id} as Guest);
 ready.guestId='guest-ready';state.workspace.nextGuest=3;
 const item=(title:string,price:number)=>({id:crypto.randomUUID(),title,icon:'wash' as const,price});
 ready.services={items:[item('غسيل خارجي',15000),item('تنظيف داخلي كامل مع تعقيم الفرش',20050)],total:35050,currency:'EGP',note:''};
 const currency=t('EGP','ج.م');
 const check=async(p:import('@playwright/test').Page,name:string)=>{
  const card=p.locator('.mvp-car',{hasText:'RDY222'});
  await expect(card.locator('.mvp-items li')).toHaveText([`غسيل خارجي150 ${currency}`,`تنظيف داخلي كامل مع تعقيم الفرش200.5 ${currency}`]);
  await expect(card.locator('.mvp-due strong')).toHaveText(`350.5 ${currency}`);
  await expect(card.getByRole('button')).toHaveCount(1);
  await noOverflow(p);await card.screenshot({animations:'disabled',path:shot(name+'-card')});
 };
 await check(await pair(context,t,state,'pickup'),'pickup-phone');
 await page.addInitScript(()=>localStorage.setItem('ranna:station','pickup'));
 state.role='operator';await page.goto('/?view=stations');
 await check(page,'pickup-staff');
 // A wash pass paying for everything leaves nothing to collect.
 ready.washPassId='synthetic-pass';state.coverage={'ticket-ready':{coveredPrice:35050,state:'redeemed'}};
 await page.reload();
 const card=page.locator('.mvp-car',{hasText:'RDY222'});
 await expect(card.locator('.mvp-covered')).toContainText(`350.5 ${currency}`);
 await expect(card.locator('.mvp-due strong')).toHaveText(`0 ${currency}`);
});

test('reception cards put the QR icon beside the main button, three parts to nine',async({page,context,t,state})=>{
 seed(state);
 const label=new RegExp(t('Show tracking QR','اعرض كود المتابعة'));
 const check=async(p:import('@playwright/test').Page,name:string)=>{
  const card=p.locator('.mvp-car',{hasText:'KIA111'}),main=card.locator('.station-go').first(),qr=card.getByRole('button',{name:label});
  const a=(await main.boundingBox())!,b=(await qr.boundingBox())!;
  expect(Math.abs(a.y-b.y)).toBeLessThan(1);
  expect(a.width/b.width).toBeGreaterThan(2.8);expect(a.width/b.width).toBeLessThan(3.2);
  expect(b.width).toBeGreaterThanOrEqual(44);
  await noOverflow(p);await card.screenshot({animations:'disabled',path:shot(name+'-card')});
  await qr.click();
  const dialog=p.locator('dialog.tracking-dialog');
  await expect(dialog.locator('img')).toBeVisible();
  await expect(dialog.getByRole('button',{name:t('Copy link','انسخ الرابط')})).toBeVisible();
  await noOverflow(p);await p.screenshot({animations:'disabled',path:shot(name+'-qr')});
  await dialog.getByRole('button',{name:t('Close','اقفل')}).click();
  await expect(dialog).toHaveCount(0);
 };
 // The paired phone did not register this car, so the server signs the link on request.
 await check(await pair(context,t,state,'reception'),'reception-phone');
 state.role='operator';await page.goto('/?view=stations');
 await check(page,'reception-staff');
});

test('reception cards list the selected services and the notes',async({page,context,t,state})=>{
 seed(state);
 const item=(title:string,price:number)=>({id:crypto.randomUUID(),title,icon:'wash' as const,price});
 Object.assign(state.workspace.guests[0],{note:'خدش في الباب الأيمن',services:{items:[item('غسيل خارجي',15000),item('تلميع',20050)],total:35050,currency:'EGP',note:'من غير معطر'}});
 const currency=t('EGP','ج.م');
 const check=async(p:import('@playwright/test').Page,name:string)=>{
  const card=p.locator('.mvp-car',{hasText:'KIA111'});
  await expect(card.locator('.mvp-items li')).toHaveText([`غسيل خارجي150 ${currency}`,`تلميع200.5 ${currency}`]);
  await expect(card.locator('.mvp-due strong')).toHaveText(`350.5 ${currency}`);
  await expect(card.locator('.mvp-notes dd')).toHaveText(['من غير معطر','خدش في الباب الأيمن']);
  await noOverflow(p);await card.screenshot({animations:'disabled',path:shot(name+'-services')});
 };
 await check(await pair(context,t,state,'reception'),'reception-phone');
 state.role='operator';await page.goto('/?view=stations');
 await check(page,'reception-staff');
});

test('the guest sees three plain states: being washed, ready, collected',async({page,t,state})=>{
 seed(state);
 const check=async(title:string,name:string)=>{
  await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
  await expect(page.locator('.guest-hero-copy h1')).toHaveText(title);
  await expect(page.locator('.guest-journey, .guest-stats')).toHaveCount(0);
  await page.screenshot({path:shot(name),fullPage:true});
  await noOverflow(page);
 };
 await check(t('Your car is being washed','بنغسل عربيتك'),'guest-washing');
 Object.assign(state.workspace.tickets[0],{status:'ready',readyAt:Date.now()});
 await check(t('Your car is ready','عربيتك جاهزة'),'guest-ready');
 await expect(page.locator('.guest-hero-copy p')).toHaveText(t('Head to pickup to collect it.','اتجه للاستلام علشان تستلمها.'));
 await expect(page.getByRole('button',{name:t('Noted, on my way','تمام، جاي')})).toBeVisible();
 Object.assign(state.workspace.tickets[0],{status:'collected',collectedAt:Date.now()});
 await check(t('Collected','اتسلّمت'),'guest-collected');
 await expect(page.locator('.guest-hero-copy p')).toHaveText(t('Thanks for visiting.','شكراً لزيارتك.'));
});

test('the owner sets a pickup policy on the center policy page and the guest reads it, without station mode',async({page,t,state})=>{
 // Stations are off here: the policy does not depend on them.
 expect(state.workspace.business.stations).toBeUndefined();
 await page.goto('/?view=settings-policy');
 const panel=page.locator('.pickup-policy-settings');
 // Its own field under the center policy, saved for this branch.
 await expect(page.getByRole('heading',{level:2})).toHaveText([t('Policy text','نص السياسة'),t('Pickup policy','سياسة الاستلام')]);
 await expect(panel).toContainText('Cairo');
 await panel.getByLabel(t('Pickup policy in Arabic','سياسة الاستلام بالعربي')).fill('العربيات اللي متستلمش لحد 11 بالليل بتفضل في المغسلة لتاني يوم. هات التذكرة معاك.');
 await panel.getByLabel(t('Pickup policy in English (optional)','سياسة الاستلام بالإنجليزي (اختياري)')).fill('Cars not collected by 11 pm stay at the center until the next morning. Bring your ticket.');
 await panel.getByRole('button',{name:t('Save pickup policy','احفظ سياسة الاستلام')}).click();
 await expect.poll(()=>state.workspace.business.pickupPolicy?.ar).toContain('11 بالليل');
 expect(state.workspace.business.placePolicy).toBeUndefined();
 await expect(page.locator('.toast')).toHaveCount(0);
 await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
 await page.screenshot({path:shot('settings-pickup-policy'),fullPage:true});
 await noOverflow(page);
 const policy=t('Cars not collected by 11 pm','العربيات اللي متستلمش لحد 11 بالليل');
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
 const folded=page.locator('details.guest-pickup-policy');
 await expect(folded).not.toHaveAttribute('open','');
 await expect(folded.locator('summary')).toHaveText(t('Pickup policy','سياسة الاستلام'));
 await folded.locator('summary').click();
 await expect(folded).toContainText(policy);
 Object.assign(state.workspace.tickets[0],{status:'ready',readyAt:Date.now()});
 await page.goto('/?view=ticket&id=ticket-one&access=synthetic');
 const open=page.locator('section.guest-pickup-policy');
 await expect(open.getByRole('heading',{name:t('Pickup policy','سياسة الاستلام')})).toBeVisible();
 await expect(open).toContainText(policy);
 await page.screenshot({path:shot('guest-ready-pickup-policy'),fullPage:true});
 await noOverflow(page);
});

test('a manager edits only the pickup policy there, and the Stations page has no policy field',async({page,t,state})=>{
 seed(state);state.role='admin';
 await page.goto('/?view=settings-stations');
 await expect(page.getByRole('switch',{name:t('Use station mode','شغّل وضع المحطات')})).toBeVisible();
 await expect(page.locator('.pickup-policy-settings')).toHaveCount(0);
 await page.goto('/?view=settings-policy');
 await expect(page.getByRole('heading',{level:2})).toHaveText([t('Pickup policy','سياسة الاستلام')]);
 await page.getByLabel(t('Pickup policy in Arabic','سياسة الاستلام بالعربي')).fill('هات التذكرة معاك.');
 await page.getByRole('button',{name:t('Save pickup policy','احفظ سياسة الاستلام')}).click();
 await expect.poll(()=>state.workspace.business.pickupPolicy?.ar).toBe('هات التذكرة معاك.');
});

test('a printed QR pairs only with a worker PIN',async({page,context,t,state})=>{
 seed(state);
 state.workspace.employees![0].pinHash='p'.repeat(43);
 const id=crypto.randomUUID();
 state.workspace.stationDevices=[{id,station:'pickup',label:'Pickup wall',kind:'wall',createdAt:Date.now(),expiresAt:Date.now()+86400000,codeHash:'c'.repeat(43)}];
 const phone=await context.newPage();
 await phone.goto(`/station#pair=00000000-0000-4000-8000-000000000010.${id}.${'c'.repeat(24)}`);
 await phone.getByRole('button',{name:t('Pair this phone','وصّل الموبايل')}).click();
 await expect(phone.getByRole('button',{name:'منى'})).toHaveCount(0);
 await phone.getByRole('button',{name:'أحمد'}).click();
 const pin=phone.getByLabel(t('Your 4-digit PIN','الرقم السري (4 أرقام)'));
 await pin.fill('9999');await phone.getByRole('button',{name:t('Continue','كمّل')}).click();
 await expect(phone.locator('.toast.is-error')).toBeVisible();
 await pin.fill('1234');await phone.getByRole('button',{name:t('Continue','كمّل')}).click();
 await expect(phone.getByRole('heading',{level:1})).toHaveText(t('Pickup','التسليم'));
 await noOverflow(phone);
 void page;
});

test('VIP runs as its own branch: an old VIP section is never offered at registration or shown on cars',async({page,t,state})=>{
 seed(state);state.role='operator';
 // A branch saved before VIP became a branch still has the old VIP section, and one car in it.
 state.workspace.business.stations={...defaultStationConfig(),sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'vip',ar:'VIP',en:'VIP'}]};
 state.workspace.guests[0].sectionId='vip';
 await page.goto('/?view=stations');
 await expect(page.locator('.mvp-car')).toHaveCount(1);
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Pickup','التسليم'))}).click();
 await expect(page.locator('.mvp-car')).toHaveCount(1);
 await expect(page.locator('.station-mode')).not.toContainText('VIP');
 await noOverflow(page);
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await fillPlate(intake,'VIP01');
 await intake.locator('[name=carModel]').fill('Corolla');
 await intake.getByRole('option').first().click();
 // No section step: the car goes straight to services.
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await expect(intake.locator('.qr-dots li')).toHaveCount(3);
 await noOverflow(page);
 await page.screenshot({path:`artifacts/vip-branch/registration-services-${test.info().project.name}.png`,fullPage:false});
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(state.workspace.guests.at(-1)!.sectionId).toBeUndefined();
});
