import {test,expect,noOverflow,boardIsWide,openStage,stageColumn,stageTab,fillPlate} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';
import type {Guest} from '../../lib/model.ts';
// Synthetic visits: W-01 waiting (next), W-02 called with an expired allowance,
// plus the fixture's legacy in-service ticket A-001.
function seed(state:{workspace:import('../../lib/model.ts').Workspace}){
 const now=Date.now(),guest=(g:Partial<Guest>&Pick<Guest,'id'|'number'|'status'>):Guest=>({name:'',size:1,createdAt:now-600000,...g});
 state.workspace.guests=[
  guest({id:'guest-called',number:2,status:'called',phone:'+201198765432',carModel:'Hyundai Elantra',plate:'XYZ789',queueOrder:1,calledAt:now-600000,deadlineAt:now-60000,skipMode:'manual'}),
  guest({id:'guest-waiting',number:1,status:'waiting',phone:'+201055500011',carModel:'Kia Rio',plate:'KIA111',queueOrder:2}),
 ];state.workspace.nextGuest=3;
}
test('operator finds a vehicle, sees its status and does the next step from one screen',async({page,t,state})=>{
 state.role='operator';seed(state);await page.goto('/?view=shift');
 const wide=await boardIsWide(page);
 // Phones count each stage on its tab; wider screens count the Waiting column, which leads with Called.
 if(wide)await expect(stageColumn(page,t,'waiting').locator('h2')).toContainText('2');
 else{await expect(stageTab(page,t,'waiting')).toContainText('1');await expect(stageTab(page,t,'called')).toContainText('1');}
 // Search spans every stage by plate, phone (Arabic digits) or ticket number.
 const search=page.getByRole('searchbox',{name:t('Find a visit','دوّر على زيارة')});
 await search.fill('abc 123');await expect(page.locator('.shift-card')).toHaveCount(1);await expect(page.locator('.shift-card')).toContainText('A-001');
 await search.fill('٠١٠٥٥٥');await expect(page.locator('.shift-card')).toContainText('W-01');
 await search.fill('w2');await expect(page.locator('.shift-card')).toContainText('XYZ789');
 await page.getByRole('button',{name:t('Clear search','امسح البحث')}).click();
 // Needs attention jumps to the called visit with the expired allowance.
 const strip=page.getByRole('region',{name:t('Needs attention','محتاج متابعة')});
 await strip.locator("summary").click();
 await strip.getByRole('button',{name:/W-02/}).click();
 if(wide)await expect(stageColumn(page,t,'called').locator('#shift-visit-guest-called')).toBeVisible();
 else await expect(stageTab(page,t,'called')).toHaveAttribute('aria-selected','true');
 const called=page.locator('#shift-visit-guest-called');await expect(called).toBeFocused();
 await expect(called).toContainText(t('Arrival allowance expired','مهلة الوصول خلصت'));
 // Just-in-time: nobody is reserved; the start button names the next free worker.
 await expect(called).toContainText(t('Next free: ','عليه الدور: ')+'أحمد');
 await expect(called.getByText(t('Change employee','غيّر الموظف'))).toBeVisible();
 await called.getByRole('button',{name:t('Start → أحمد','ابدأ ← أحمد'),exact:true}).click();
 await expect.poll(()=>state.workspace.guests.find(g=>g.id==='guest-called')?.status).toBe('in_service');
 expect(state.workspace.tickets.at(-1)!.employeeId).toBe('worker-one');
 // Phones keep the selected tab across a reload; wider screens show the started visit in the In service column.
 await page.reload();
 if(wide)await expect(stageColumn(page,t,'in_service').locator('#shift-visit-guest-called')).toBeVisible();
 else await expect(stageTab(page,t,'called')).toHaveAttribute('aria-selected','true');
 await noOverflow(page);
});
test('handover marks the visit collected from one tap and keeps acknowledgement separate from arrival',async({page,t,state})=>{
 state.role='operator';const now=Date.now();
 Object.assign(state.workspace.tickets[0],{status:'ready',readyAt:now-60000,acknowledgedAt:undefined});
 state.workspace.guests=[{id:'guest-ready',number:1,name:'',size:1,status:'ready',createdAt:now-300000,phone:'+201012345678',carModel:'Toyota Corolla',plate:'ABC123',ticketId:'ticket-one',readyAt:now-60000,acknowledgedAt:now-30000,keysHandedOver:true,queueOrder:1}];
 await page.goto('/?view=shift');const ready=await openStage(page,t,'ready');
 const card=ready.locator('#shift-visit-guest-ready');
 // The guest's acknowledgement is recorded on the visit, not only on the ticket.
 await expect(card).toContainText(t('Guest saw alert · arrival not confirmed','العميل شاف التنبيه · الوصول مش مؤكد'));
 await expect(card).not.toContainText(t('Guest confirmed: keys handed over','العميل أكّد: المفتاح متسلّم'));
 await card.getByRole('button',{name:t('Hand over','سلّم'),exact:true}).click();
 await expect.poll(()=>state.workspace.tickets[0].status).toBe('collected');
 await expect(card).toHaveCount(0);await noOverflow(page);
});
test('service-only staff start with the suggestion but cannot choose; reception-only staff see status without actions',async({page,t,state})=>{
 seed(state);state.role='counter';await page.goto('/?view=shift');await openStage(page,t,'called');
 const called=page.locator('#shift-visit-guest-called');
 // Service staff start with the rotation suggestion but cannot choose another worker.
 await expect(called.getByRole('button',{name:t('Start → أحمد','ابدأ ← أحمد'),exact:true})).toBeVisible();
 await expect(called.getByText(t('Change employee','غيّر الموظف'))).toHaveCount(0);
 state.role='cashier';await page.reload();await openStage(page,t,'waiting');
 await expect(page.locator('#shift-visit-guest-waiting .shift-primary')).toHaveCount(0);await noOverflow(page);
});
test('queue managers bulk-cancel recent unstarted QR check-ins; others never see the panel',async({page,t,state})=>{
 const now=Date.now(),qr=(id:string,number:number,status:Guest['status']='waiting'):Guest=>({id,number,status,name:'',size:1,createdAt:now-120000,phone:'+2010555000'+number,carModel:'Spam',plate:'',queueOrder:number,source:'qr'});
 state.workspace.guests=[qr('00000000-0000-4000-8000-0000000000a1',1),qr('00000000-0000-4000-8000-0000000000a2',2),{...qr('00000000-0000-4000-8000-0000000000a3',3),source:undefined},qr('00000000-0000-4000-8000-0000000000a4',4,'in_service')];state.workspace.nextGuest=5;
 state.role='owner';await page.goto('/?view=shift');
 await expect(page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true})).toBeVisible();
 await expect(page.locator('details.qr-review,.legacy-links')).toHaveCount(0);
 await page.goto('/?view=reception');
 await expect(page.locator('.legacy-links')).toBeVisible();
 const qrCard=page.locator('.vehicle-join-qr');
 await expect(qrCard.getByRole('button',{name:t('Print QR','اطبع الكود')})).toBeVisible();
 await expect(qrCard.getByRole('link')).toHaveCount(0);
 // 3d2526c (PR #105) identifies the branch beside its entrance QR on screen, not only in print.
 await expect(qrCard.locator('.qr-print-branch')).toHaveText(state.workspace.business.branch);
 const panel=page.locator('details.qr-review');await expect(panel.locator('summary')).toContainText('2');
 await panel.locator('summary').click();await expect(panel.getByRole('checkbox')).toHaveCount(2);
 const cancel=panel.getByRole('button',{name:new RegExp(t('Cancel selected','الغي المختار'))});await expect(cancel).toBeDisabled();
 await panel.getByRole('button',{name:t('Select all','اختار الكل')}).click();
 await cancel.click();await page.getByRole('alertdialog').getByRole('button',{name:t('Cancel check-ins','إلغاء التسجيلات')}).click();
 await expect.poll(()=>state.workspace.guests.map(g=>g.status)).toEqual(['cancelled','cancelled','waiting','in_service']);
 await expect(panel).toHaveCount(0);await noOverflow(page);
 state.role='cashier';state.workspace.guests[0].status='waiting';await page.goto('/?view=reception');
 await expect(page.getByRole('heading',{level:1})).toBeVisible();await expect(page.locator('details.qr-review')).toHaveCount(0);
});

test('a manual check-in shows the guest a private QR to follow their car, and the QR stays available on the visit',async({page,t,state},info)=>{
 await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{(window as any).__copied=text;}}});});
 state.workspace.tickets=[];state.workspace.guests=[];
 await page.goto('/?view=shift');
 await page.getByRole('button',{name:t('Check in a guest','سجّل عميل'),exact:true}).click();
 const intake=page.locator('#shift-intake');
 await fillPlate(intake,'QA123');
 await intake.locator('[name=carModel]').fill('Corolla');
 await intake.getByRole('option').first().click();
 await intake.getByRole('button',{name:t('Next','التالي')}).click();
 await intake.locator('[name=phone]').fill('01012345678');
 await intake.getByRole('button',{name:t('Check in guest','سجّل العميل'),exact:true}).click();
 const card=page.locator('.shift-tracking');
 await expect(card.getByRole('heading')).toBeFocused();
 await expect(card.getByRole('img',{name:t('Scan to follow your car','امسح الكود وتابع عربيتك')})).toBeVisible();
 await card.getByRole('button',{name:t('Copy link','انسخ الرابط')}).click();
 const id=state.workspace.guests[0].id;
 expect(await page.evaluate(()=>(window as any).__copied)).toMatch(new RegExp(`/\\?view=guest&id=${id}&access=synthetic-capability$`));
 await noOverflow(page);await page.screenshot({path:`artifacts/my-shift/${info.project.name}-manual-qr.png`});
 await card.getByRole('button',{name:t('Done','تمام')}).click();await expect(card).toBeHidden();
 const visit=page.locator('#shift-visit-'+id);await expect(visit).toBeFocused();
 await visit.locator('.shift-details > summary').click();await visit.locator('.shift-track-qr > summary').click();
 await expect(visit.getByRole('img',{name:t('Scan to follow your car','امسح الكود وتابع عربيتك')})).toBeVisible();
 await expect(visit.getByRole('link',{name:t('Customer ticket','تذكرة العميل')})).toHaveAttribute('href',new RegExp(`view=guest&id=${id}&access=synthetic-capability`));
});

test('tablets show every stage as its own scrolling column, with search and attention above',async({page,t,state})=>{
 await page.setViewportSize({width:1024,height:768});
 state.role='operator';seed(state);await page.goto('/?view=shift');
 // No tabs at this width: three labelled columns, each with its own count.
 await expect(page.getByRole('tablist',{name:t('Visit status','حالة الزيارة')})).toHaveCount(0);
 const waiting=stageColumn(page,t,'waiting'),service=stageColumn(page,t,'in_service'),ready=stageColumn(page,t,'ready');
 await expect(page.locator('.shift-columns > section')).toHaveCount(3);
 await expect(waiting.locator('h2')).toContainText('2');await expect(service.locator('h2')).toContainText('1');await expect(ready.locator('h2')).toContainText('0');
 // Called visits lead the Waiting column, ahead of the queue.
 await expect(waiting.locator('.shift-card')).toHaveCount(2);
 await expect(waiting.locator('.shift-card').first()).toHaveAttribute('id','shift-visit-guest-called');
 await expect(service.locator('#shift-visit-ticket-one')).toBeVisible();
 await expect(ready).toContainText(t('No vehicles in this stage','مفيش عربيات في المرحلة دي'));
 // Columns sit side by side and each list scrolls on its own.
 const [a,b,c]=await Promise.all([waiting,service,ready].map(column=>column.boundingBox()));
 expect(Math.abs(a!.y-b!.y)).toBeLessThan(2);expect(Math.abs(b!.y-c!.y)).toBeLessThan(2);
 await expect(service.locator('.shift-column-list')).toHaveCSS('overflow-y','auto');
 // Cards keep their full height inside a column; the column scrolls instead of squashing them.
 for(const card of await waiting.locator('.shift-card').all())expect(await card.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
 // The attention strip and search stay above the columns, and search spans every stage.
 const columnsTop=(await page.locator('.shift-columns').boundingBox())!.y;
 expect((await page.getByRole('region',{name:t('Needs attention','محتاج متابعة')}).boundingBox())!.y).toBeLessThan(columnsTop);
 await page.getByRole('searchbox',{name:t('Find a visit','دوّر على زيارة')}).fill('abc 123');
 await expect(page.locator('.shift-columns')).toHaveCount(0);
 await expect(page.locator('.shift-card')).toHaveCount(1);await expect(page.locator('.shift-card')).toContainText('A-001');
 await page.getByRole('button',{name:t('Clear search','امسح البحث')}).click();
 await expect(page.locator('.shift-columns > section')).toHaveCount(3);
 await noOverflow(page);
});
test('old check-in and service-team links open the shift board',async({page,t,state})=>{
 seed(state);
 for(const view of ['cashier','counter','waitlist']){
  await page.goto('/?view='+view);
  await expect(page).toHaveURL(/view=shift/);
  await expect(page.locator('.my-shift')).toBeVisible();
 }
});

test('a missed call is moved to the end of the line first, then removed',async({page,t,state})=>{
 state.role='operator';seed(state);await page.goto('/?view=shift');
 if(!await boardIsWide(page))await stageTab(page,t,'called').click();
 const card=page.locator('#shift-visit-guest-called');
 const move=card.getByRole('button',{name:t('Missed: move to end','فاته: لآخر الدور'),exact:true});await expect(move).toBeVisible();await noOverflow(page);
 if(test.info().project.name==='chromium-en-desktop')await page.setViewportSize({width:1440,height:900});
 const shot=(name:string)=>page.screenshot({animations:'disabled',path:`artifacts/missed-turn/${name}-${test.info().project.name}.png`});
 await card.scrollIntoViewIfNeeded();await shot('staff-missed');await move.click();
 await expect.poll(()=>state.workspace.guests.find(g=>g.id==='guest-called')?.status).toBe('waiting');
 if(!await boardIsWide(page))await stageTab(page,t,'waiting').click();
 await expect(card).toContainText(t('Missed one call','فاته نداء'));await noOverflow(page);await card.scrollIntoViewIfNeeded();await shot('staff-moved');
});
test('the guest ticket says the turn was missed and moved to the end of the line',async({page,t,state})=>{
 seed(state);Object.assign(state.workspace.guests[0],{status:'waiting',queueOrder:3,missedCount:1,missedAt:Date.now()-60000,calledAt:undefined,deadlineAt:undefined});
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:1,role:'customer',workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id:'guest-called',kind:'guest',exp:Date.now()+60000}),tokens:{}}}));
 await page.goto('/?view=guest&id=guest-called&access=synthetic-capability');
 if(test.info().project.name==='chromium-en-desktop')await page.setViewportSize({width:1440,height:900});
 await expect(page.getByRole('heading',{name:t('You missed your turn','فاتك الدور')})).toBeVisible();
 await expect(page.locator('.guest-hero-copy')).toContainText(t('moved you to the end of the line','رجّعناك لآخر الدور'));
 await noOverflow(page);await page.screenshot({animations:'disabled',path:`artifacts/missed-turn/guest-ticket-${test.info().project.name}.png`});
});
