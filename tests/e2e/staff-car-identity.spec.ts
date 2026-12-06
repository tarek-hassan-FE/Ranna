import {test,expect,noOverflow} from './fixtures';
import {defaultStationConfig} from '../../lib/stations.ts';
import type {Guest,Ticket} from '../../lib/model.ts';

// Staff read every ticket in one order: car, then mobile with a call button, then the ticket number. Synthetic visits only.
async function shot(card:import('@playwright/test').Locator,name:string){
 await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await card.page().screenshot({path:`artifacts/staff-ticket-order/${name}-${test.info().project.name}.png`,animations:'disabled'});
}
test.beforeEach(async({page,state})=>{
 if(test.info().project.name==='chromium-en-desktop')await page.setViewportSize({width:1440,height:900});
 const now=Date.now(),guest=(g:Partial<Guest>&Pick<Guest,'id'|'number'|'status'>):Guest=>({name:'',size:1,createdAt:now-600000,...g});
 state.workspace.guests=[
  guest({id:'guest-called',number:2,status:'called',phone:'+201198765432',carModel:'Hyundai Elantra',plate:'XYZ789',queueOrder:1,calledAt:now-600000,deadlineAt:now-60000,skipMode:'manual'}),
  guest({id:'guest-qr',number:3,status:'waiting',phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:2,source:'qr',keysHandedOver:true}),
  guest({id:'guest-no-mobile',number:4,status:'waiting',carModel:'Toyota Corolla',plate:'NOM404',queueOrder:3,keysHandedOver:true}),
  guest({id:'guest-done',number:1,status:'completed',phone:'+201012300045',carModel:'Nissan Sunny',plate:'DON555',completedAt:now-120000}),
 ];state.workspace.nextGuest=5;
 state.workspace.tickets.push({id:'ticket-ready',number:2,name:'',reference:'',note:'',status:'ready',phone:'+201099988877',carModel:'Hyundai Elantra',plate:'RDY222',createdAt:now-900000,readyAt:now-120000} as Ticket);
 state.workspace.nextTicket=3;
});
/** The card's text, in reading order. */
async function inOrder(card:import('@playwright/test').Locator,...parts:string[]){
 const text=await card.innerText();
 const at=parts.map(part=>text.indexOf(part));
 expect(at.every(i=>i>=0),`${parts} in: ${text}`).toBe(true);
 expect(at).toEqual([...at].sort((a,b)=>a-b));
}
test('My shift cards lead with the car, then the mobile and call button, then the number',async({page,t,state})=>{
 state.role='operator';await page.goto('/?view=shift&id=waiting');
 const card=page.locator('#shift-visit-guest-qr');
 await inOrder(card,'KIA111','+201055500011','W-03');
 const call=card.getByRole('link',{name:new RegExp(t('Call customer','اتصل بالعميل'))});
 await expect(call).toHaveAttribute('href','tel:+201055500011');
 const box=(await call.boundingBox())!;expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
 const none=page.locator('#shift-visit-guest-no-mobile');
 await expect(none).toContainText(t('No mobile','من غير موبايل'));await expect(none.locator('a[href^="tel:"]')).toHaveCount(0);
 await noOverflow(page);await shot(card,'my-shift');
 const strip=page.getByRole('region',{name:t('Needs attention','محتاج متابعة')});await strip.locator('summary').click();
 await inOrder(strip.getByRole('button',{name:/W-02/}),'XYZ789','W-02');
 await noOverflow(page);await shot(strip,'my-shift-attention');
});
test('the overview, reception tools and visit log lead with the car',async({page,t,state})=>{
 state.role='owner';await page.goto('/?view=overview');
 await inOrder(page.getByRole('button',{name:/W-02/}),'XYZ789','W-02');
 await noOverflow(page);await shot(page.getByRole('button',{name:/W-02/}),'overview');
 await page.goto('/?view=reception');
 const review=page.locator('details.qr-review');await review.locator('summary').click();
 await inOrder(review.locator('li'),'KIA111','+201055500011','W-03');
 await expect(review.locator('a[href="tel:+201055500011"]')).toBeVisible();
 await noOverflow(page);await shot(review.locator('li'),'reception-tools');
 state.role='operator';await page.goto('/?view=shift');
 const row=page.locator('.visit-activity-list li').first();
 await inOrder(row,'DON555','+201012300045','W-01');
 await noOverflow(page);await shot(row,'visit-log');
});
test('station cards put the ticket number on top; the paired pickup phone shows the full number to call',async({page,context,t,state})=>{
 state.workspace.business.stations=defaultStationConfig();state.role='operator';
 await page.goto('/?view=stations');
 // Reception leads with the car; the mobile is one call button, not a printed number.
 await inOrder(page.locator('.mvp-car',{hasText:'KIA111'}),'W-03','KIA111');
 await expect(page.locator('.mvp-car',{hasText:'KIA111'}).locator('.car-call')).toHaveAttribute('href','tel:+201055500011');
 await noOverflow(page);await shot(page.locator('.mvp-car',{hasText:'KIA111'}),'stations-reception');
 await page.getByRole('button',{name:new RegExp(t('Pickup','التسليم'))}).first().click();
 const ready=page.locator('.mvp-car',{hasText:'RDY222'});
 await inOrder(ready,'A-002','RDY222','+201099988877');
 await expect(ready.locator('a[href="tel:+201099988877"]')).toBeVisible();
 await noOverflow(page);await shot(ready,'stations-pickup');
 const id=crypto.randomUUID();
 state.workspace.stationDevices=[{id,station:'pickup',label:'pickup',kind:'phone',createdAt:Date.now(),expiresAt:Date.now()+86400000,codeHash:'c'.repeat(43)}];
 const phone=await context.newPage();
 await phone.goto(`/station#pair=00000000-0000-4000-8000-000000000010.${id}.${'c'.repeat(24)}`);
 await phone.getByRole('button',{name:t('Pair this phone','وصّل الموبايل')}).click();
 await phone.getByRole('button',{name:'منى'}).click();
 await inOrder(phone.locator('.mvp-car',{hasText:'RDY222'}),'A-002','RDY222','+201099988877');
 await expect(phone.locator('a[href="tel:+201099988877"]')).toBeVisible();
 await noOverflow(phone);await shot(phone.locator('.mvp-car',{hasText:'RDY222'}),'worker-phone');
});
