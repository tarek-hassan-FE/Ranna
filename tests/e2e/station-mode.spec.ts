import {test,expect,noOverflow} from './fixtures';
import {defaultStationConfig} from '../../lib/stations.ts';
import type {Guest} from '../../lib/model.ts';

// Synthetic only: W-01 is at reception with keys handed over, A-001 (fixture ticket) is at Interior.
function seed(state:{workspace:import('../../lib/model.ts').Workspace},sectionId='normal'){
 const now=Date.now();
 // VIP is its own branch; a second line at this branch is for trucks.
 state.workspace.business.stations={...defaultStationConfig(),sections:[...defaultStationConfig().sections,{id:'trucks',ar:'نقل',en:'Trucks'}]};
 state.workspace.guests=[{id:'guest-reception',number:1,name:'',size:1,status:'waiting',createdAt:now-300000,phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:1,keysHandedOver:true,sectionId} as Guest];
 state.workspace.nextGuest=2;
 state.workspace.tickets[0].stations=[{id:'interior',name:'الداخلي',startedAt:now-60000}];
}
const shot=(name:string)=>`artifacts/station-mode/${name}-${test.info().project.name}.png`;

test('a phone set to a station shows only its cars and moves them on with one button',async({page,t,state})=>{
 state.role='counter';seed(state);await page.goto('/?view=stations');
 // Reception only registers cars; service staff can't, so it points them elsewhere.
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Reception','الاستقبال'));
 await expect(page.locator('.station-car')).toHaveCount(0);
 const go=page.locator('.station-go');
 // The registered car waits on Interior, the first station of its route, which starts it.
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Interior','الداخلي'))}).click();
 await expect(page.locator('.station-car')).toHaveCount(2);
 await page.locator('.station-car',{hasText:'W-01'}).click();
 await expect(page.locator('.station-car',{hasText:'W-01'})).toContainText(t('Waiting to start','مستنية تبدأ'));
 await expect(go).toContainText(t('Start here','ابدأ هنا'));
 await page.screenshot({path:shot('interior-waiting'),fullPage:false});
 await go.click();
 await expect.poll(()=>state.workspace.guests[0].status).toBe('in_service');
 const started=state.workspace.tickets.find(x=>x.guestId==='guest-reception')!;
 expect(started.stationId).toBe('interior');
 expect(started.employeeId).toBeUndefined();
 await expect(page.locator('.station-car')).toHaveCount(2);
 // The station choice is remembered on this phone.
 await page.reload();
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Interior','الداخلي'));
 await page.getByRole('combobox',{name:t('Who is working here?','مين شغال هنا؟')}).selectOption('worker-two');
 await page.locator('.station-car',{hasText:'A-001'}).click();
 await page.screenshot({path:shot('interior'),fullPage:false});
 await go.click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')?.stationId).toBe('exterior');
 expect(state.workspace.tickets.find(x=>x.id==='ticket-one')!.stations!.find(x=>x.id==='interior')!.by).toBe('worker-two');
 // A mistaken tap can be undone from the dock.
 await page.locator('.station-undo').click();
 await expect.poll(()=>state.workspace.tickets.find(x=>x.id==='ticket-one')?.stationId).toBe('interior');
 await noOverflow(page);
});

test('section filter and the last station hand the car to pickup',async({page,t,state})=>{
 state.role='operator';seed(state,'trucks');
 Object.assign(state.workspace.tickets[0],{stationId:'exterior'});
 await page.goto('/?view=stations');
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Interior','الداخلي'))}).click();
 await page.getByRole('combobox',{name:t('Section','القسم')}).selectOption('trucks');
 await expect(page.locator('.station-car')).toHaveCount(1);
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Exterior','الخارجي'))}).click();
 await expect(page.locator('.station-car')).toHaveCount(0);
 await page.getByRole('combobox',{name:t('Section','القسم')}).selectOption('');
 await expect(page.locator('.station-go')).toContainText(t('Ready for pickup','جاهزة للتسليم'));
 await page.locator('.station-go').click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('ready');
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Pickup','التسليم'))}).click();
 await page.screenshot({path:shot('pickup'),fullPage:false});
 await page.locator('.station-go').click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('collected');
 await noOverflow(page);
});

test('owners turn station mode on; locations without it keep the old board',async({page,t,state})=>{
 await page.goto('/?view=stations');
 await page.getByRole('button',{name:t('Turn on with Interior and Exterior','شغّله بالداخلي والخارجي')}).click();
 await expect.poll(()=>state.workspace.business.stations?.enabled).toBe(true);
 await expect(page.getByRole('heading',{level:1})).toHaveText(t('Reception','الاستقبال'));
 await page.goto('/?view=settings-stations');
 const toggle=page.getByRole('switch',{name:t('Use station mode','شغّل وضع المحطات')});
 await expect(toggle).toHaveAttribute('aria-checked','true');
 // Good defaults: the route is shown, the editors stay folded away.
 await expect(page.locator('.station-path').first()).toContainText(t('Interior','الداخلي'));
 await expect(page.locator('.settings-advanced').first()).not.toHaveAttribute('open','');
 await page.screenshot({path:shot('settings'),fullPage:true});
 await noOverflow(page);
});

test('a manager shows a station QR and a worker pairs their own phone without an account',async({page,context,t,state})=>{
 seed(state);
 await page.goto('/?view=settings-stations');
 await page.locator('.station-list-rows li',{hasText:t('Interior','الداخلي')}).getByRole('button',{name:'QR'}).click();
 await expect(page.locator('.station-qr img')).toBeVisible();
 await page.screenshot({path:shot('manager-qr'),fullPage:false});
 const url=state.posts.findLast(p=>p.path==='/api/station-qr')&&await page.evaluate(()=>document.querySelector('.station-qr img')?.getAttribute('alt'));
 expect(url).toBeTruthy();
 // Phones get the QR as a full-screen sheet with a thumb-reach Done button.
 if((page.viewportSize()?.width??1280)<768){
  const sheet=page.getByRole('dialog',{name:new RegExp(t('Interior','الداخلي'))});
  await expect(sheet).toHaveCSS('position','fixed');
  await sheet.getByRole('button',{name:t('Done','تمام')}).click();
  await expect(sheet).toHaveCount(0);
 }
 const device=state.workspace.stationDevices![0];
 // The worker's phone opens the QR link: confirm, then tap a name.
 const phone=await context.newPage();
 await phone.goto(`/station#pair=00000000-0000-4000-8000-000000000010.${device.id}.${'c'.repeat(24)}`);
 await phone.getByRole('button',{name:t('Pair this phone','وصّل الموبايل')}).click();
 await expect(phone.getByRole('heading',{level:1})).toContainText(t('who is working?','مين شغال؟'));
 await phone.screenshot({path:shot('phone-worker')});
 await phone.getByRole('button',{name:'منى'}).click();
 await expect(phone.getByRole('heading',{level:1})).toHaveText(t('Interior','الداخلي'));
 await expect(phone.locator('.station-tabs')).toHaveCount(0);
 // Its own car plus the registered car waiting to start here.
 await expect(phone.locator('.station-car')).toHaveCount(2);
 await expect(phone.locator('.station-car').first()).not.toContainText('+20');
 await phone.locator('.station-car',{hasText:'A-001'}).click();
 await phone.screenshot({path:shot('phone-station')});
 await phone.locator('.station-go').click();
 await expect.poll(()=>state.workspace.tickets[0].stationId).toBe('exterior');
 expect(state.workspace.tickets[0].stations!.find(x=>x.id==='interior')!.by).toBe('worker-two');
 await expect(phone.locator('.station-car')).toHaveCount(1);
 // The manager unpairs the phone; it stops at once.
 await page.reload();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:t('Unpair','افصل')}).click();
 await expect.poll(()=>state.workspace.stationDevices![0].revokedAt).toBeTruthy();
 await phone.reload();
 await expect(phone.getByRole('heading',{level:1})).toHaveText(t('Pair this phone','وصّل الموبايل ده بمحطة'));
 await noOverflow(phone);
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

test('managers rename stations and make a printed QR from Advanced',async({page,t,state})=>{
 seed(state);
 // Default stations and sections, so Advanced starts closed.
 state.workspace.business.stations=defaultStationConfig();
 await page.goto('/?view=settings-stations');
 const advanced=page.locator('.settings-advanced').first();
 await advanced.locator('summary').click();
 await advanced.getByRole('button',{name:t('Add a station','ضيف محطة')}).click();
 await advanced.locator('.station-names').first().locator('input').last().fill('تلميع');
 await advanced.getByRole('button',{name:t('Save stations','احفظ المحطات')}).click();
 await expect.poll(()=>state.workspace.business.stations!.stations.map(x=>x.ar)).toEqual(['الداخلي','الخارجي','تلميع']);
 await page.screenshot({path:shot('settings-advanced'),fullPage:true});
 const phones=page.locator('.station-phones .settings-advanced');
 await phones.locator('summary').click();
 await phones.getByRole('button',{name:t('Make a printed QR','اعمل كود للطباعة')}).click();
 await expect(page.locator('.station-qr img')).toBeVisible();
 await expect.poll(()=>state.workspace.stationDevices?.[0]?.kind).toBe('wall');
 await noOverflow(page);
});

test('the reception station registers a car with the My shift flow, on staff screens and paired phones',async({page,context,t,state})=>{
 seed(state);state.role='operator';
 const register=async(p:import('@playwright/test').Page,phone:string,plate:string)=>{
  const form=p.locator('.quick-register'),next=form.getByRole('button',{name:t('Next','التالي')});
  // A new number moves on to the car screen by itself.
  if(phone){await form.locator('[name=phone]').fill(phone);await expect(form.locator('[name=plate]')).toBeVisible();}
  else await form.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
  await form.locator('[name=plate]').fill(plate);await next.click();
  await form.getByRole('button',{name:t('Trucks','نقل'),exact:true}).click();
  await form.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 };
 await page.goto('/?view=stations');
 await register(page,'01022223333','RNA12');
 await expect(page.locator('.shift-tracking')).toBeVisible();
 await page.screenshot({path:shot('reception-tracking'),fullPage:false});
 expect(state.workspace.guests.at(-1)).toMatchObject({phone:'+201022223333',plate:'RNA12',sectionId:'trucks'});
 // Reception had the car in hand, so the first station can start it straight away.
 expect(state.workspace.guests.at(-1)!.keysHandedOver).toBe(true);
 await page.locator('.shift-tracking').getByRole('button',{name:t('Done','تمام')}).click();
 await expect(page.locator('.quick-register [name=phone]')).toBeVisible();
 await expect(page.locator('.station-car')).toHaveCount(0);
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Interior','الداخلي'))}).click();
 await expect(page.locator('.station-car',{hasText:'RNA12'})).toContainText(t('Waiting to start','مستنية تبدأ'));

 // A phone paired to reception gets the same flow and the guest's tracking QR.
 const id=crypto.randomUUID();
 state.workspace.stationDevices=[{id,station:'reception',label:'Reception phone',kind:'phone',createdAt:Date.now(),expiresAt:Date.now()+86400000,codeHash:'c'.repeat(43)}];
 const phone=await context.newPage();
 await phone.goto(`/station#pair=00000000-0000-4000-8000-000000000010.${id}.${'c'.repeat(24)}`);
 await phone.getByRole('button',{name:t('Pair this phone','وصّل الموبايل')}).click();
 await phone.getByRole('button',{name:'منى'}).click();
 await register(phone,'','PHN77');
 await expect(phone.locator('.shift-tracking img')).toBeVisible();
 await phone.screenshot({path:shot('phone-reception-tracking')});
 // The mobile is optional on the reception phone too.
 expect(state.workspace.guests.at(-1)).toMatchObject({plate:'PHN77'});
 expect(state.workspace.guests.at(-1)!.phone).toBeUndefined();
 await noOverflow(phone);
});

test('VIP runs as its own branch: an old VIP section is never offered at registration or shown on cars',async({page,t,state})=>{
 seed(state);state.role='operator';
 // A branch saved before VIP became a branch still has the old VIP section, and one car in it.
 state.workspace.business.stations={...defaultStationConfig(),sections:[{id:'normal',ar:'عادي',en:'Normal'},{id:'vip',ar:'VIP',en:'VIP'}]};
 state.workspace.guests[0].sectionId='vip';
 await page.goto('/?view=stations');
 await page.locator('.station-tabs').getByRole('button',{name:new RegExp(t('Interior','الداخلي'))}).click();
 await expect(page.locator('.station-car')).toHaveCount(2);
 await expect(page.getByRole('combobox',{name:t('Section','القسم')})).toHaveCount(0);
 await expect(page.locator('.station-section')).toHaveCount(0);
 await expect(page.locator('.station-mode')).not.toContainText('VIP');
 await noOverflow(page);
 await page.screenshot({path:`artifacts/vip-branch/station-cars-${test.info().project.name}.png`,fullPage:false});
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await intake.getByRole('button',{name:t('Skip, no mobile','تخطّي من غير موبايل')}).click();
 await intake.locator('[name=plate]').fill('VIP01');await intake.getByRole('button',{name:t('Next','التالي')}).click();
 // No section step: the car goes straight to services, and the car line has no section.
 await expect(intake.getByRole('heading',{name:t('Services','الخدمات'),exact:true})).toBeVisible();
 await expect(intake.locator('.qr-dots li')).toHaveCount(3);
 await expect(intake.locator('.qr-card-chip')).toHaveCount(0);
 await noOverflow(page);
 await page.screenshot({path:`artifacts/vip-branch/registration-services-${test.info().project.name}.png`,fullPage:false});
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 await expect(page.locator('.shift-tracking')).toBeVisible();
 expect(state.workspace.guests.at(-1)!.sectionId).toBeUndefined();
});
