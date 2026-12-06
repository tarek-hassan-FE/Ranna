import {test,expect,noOverflow} from './fixtures';
import {customerWorkspace} from '../../lib/access.ts';
import type {ServiceSelection} from '../../lib/service-packages.ts';

// Car wash live ticket (variant G): every card is gated by the center's own settings.
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';
const services={items:[{id:'00000000-0000-4000-8000-000000000031',title:'Exterior wash',price:15000,icon:'wash'},{id:'00000000-0000-4000-8000-000000000032',title:'Interior clean',price:12000,icon:'vacuum'}],total:27000,currency:'EGP',note:''} as ServiceSelection;
// Class names of the main cards, in the order they appear.
const order=(page:any)=>page.locator('.guest-g-main > *').evaluateAll((els:Element[])=>els.map(el=>['guest-pickup-policy','guest-services','customer-payment','guest-g-rate','guest-g-rewards','guest-receipt'].find(c=>el.classList.contains(c))).filter(Boolean));
const shot=(name:string,project:string)=>`artifacts/guest-g/${name}-${project}.png`;

test('in line: one figure for the cars ahead, no estimate, and the loyalty invite only when loyalty is on',async({page,t,state},info)=>{
 const id='00000000-0000-4000-8000-000000000094';state.workspace.tickets=[];
 const ahead=(n:number)=>({id:'00000000-0000-4000-8000-00000000009'+n,number:n,name:'',size:1,status:'waiting' as const,createdAt:Date.now()-600000,queueOrder:n,keysHandedOver:true,phone:'+20101234567'+n,carModel:'Sedan',plate:'AHEAD'+n});
 state.workspace.guests=[ahead(1),ahead(2),{id,number:3,name:'',size:1,status:'waiting',createdAt:Date.now(),queueOrder:3,keysHandedOver:true,phone:'+201012345670',carModel:'Toyota Corolla',plate:'ABC123',services}];
 let version=1;
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:version++,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 state.workspace.business.loyalty=false;
 await page.goto('/?view=guest&id='+id+'&access=synthetic');
 await expect(page.locator('.guest-status-hero h1')).toHaveText(t('Your car is in line','عربيتك في الدور'));
 await expect(page.locator('.guest-figure b')).toHaveText(/^[1-9]\d*$/);
 await expect(page.locator('.wait-estimate, .guest-stats')).toHaveCount(0);
 // The hero already says the keys are with the team, so there is no second keys line.
 await expect(page.locator('.guest-status-hero p')).toContainText(t('keys are with the team','المفتاح مع الفريق'));await expect(page.locator('.guest-keys')).toHaveCount(0);
 await expect(page.locator('.guest-ticket-code')).toHaveCount(0);
 await expect(page.locator('section.guest-services')).toContainText('270');
 await expect(page.locator('.guest-g-join')).toHaveCount(0);
 state.workspace.business.loyalty=true;await page.waitForLoadState('networkidle');await page.reload();
 await expect(page.locator('.guest-g-join')).toBeVisible();
 await noOverflow(page);await page.screenshot({path:shot('waiting',info.project.name),fullPage:true});
});

test('in the wash: minutes figure and an open services card, and no pickup policy until the car is ready',async({page,t,state},info)=>{
 await page.clock.install();Object.assign(state.workspace.tickets[0],{createdAt:Date.now()-12*60000,detailsConfirmedAt:undefined,services});
 await page.goto(ticket);
 await expect(page.locator('.guest-status-hero h1')).toHaveText(t('Your car is being washed','عربيتك بتتغسل'));
 await expect(page.locator('.guest-elapsed b')).toHaveText('12');
 await expect(page.locator('.guest-pickup-policy')).toHaveCount(0);
 await expect(page.locator('section.guest-services')).toContainText('150');await expect(page.locator('details')).toHaveCount(0);
 state.workspace.business.pickupPolicy={ar:'افحص العربية قبل ما تمشي.',en:'Check your car before you leave.'} as typeof state.workspace.business.pickupPolicy;
 await page.reload();await expect(page.locator('section.guest-services')).toBeVisible();await expect(page.locator('.guest-pickup-policy')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:shot('washing',info.project.name),fullPage:true});
});

test('ready: amount, payment and pickup policy appear only when set, and the acknowledgement stays at the bottom',async({page,t,state},info)=>{
 Object.assign(state.workspace.tickets[0],{status:'ready',readyAt:Date.now()});
 await page.goto(ticket);
 await expect(page.locator('.guest-status-hero.ready h1')).toHaveText(t('Your car is ready','عربيتك جاهزة'));
 // A center with nothing configured: no amount, no payment card, no policy.
 await expect(page.locator('.guest-due, .customer-payment, .guest-pickup-policy')).toHaveCount(0);
 await expect(page.locator('.guest-handover, .guest-ticket-code')).toHaveCount(0);
 const ack=page.locator('.guest-action-bar').getByRole('button',{name:t('Noted, on my way','تمام، جاي')});await expect(ack).toBeInViewport();
 Object.assign(state.workspace.tickets[0],{services});
 state.workspace.business.payment={enabled:true,instructions:'InstaPay to shine@instapay or cash at reception',url:'https://ipn.eg/S/shine/instapay/abc123'};
 state.workspace.business.pickupPolicy={ar:'افحص العربية قبل ما تمشي. أي ملاحظة بعد الاستلام مش هتتقبل.',en:'Check your car before you leave.'} as typeof state.workspace.business.pickupPolicy;
 await page.reload();
 await expect(page.locator('.guest-due')).toContainText('270');
 await expect(page.locator('.customer-payment')).toContainText('shine@instapay');
 await expect(page.locator('section.guest-pickup-policy')).toContainText(t('Check your car','افحص العربية'));
 // Pickup rules first, then what was done, then how to pay.
 expect(await order(page)).toEqual(['guest-pickup-policy','guest-services','customer-payment']);
 await expect(page.locator('.other-ticket')).toHaveCount(0);
 await expect(ack).toBeInViewport();
 await noOverflow(page);await page.screenshot({path:shot('ready',info.project.name),fullPage:true});
 Object.assign(state.workspace.tickets[0],{acknowledgedAt:Date.now()});await page.reload();
 await expect(page.locator('.guest-action-bar .acknowledgement-saved')).toHaveText(t('The team knows you’re on your way','الفريق عرف إنك جاي'));
 await page.screenshot({path:shot('on-the-way',info.project.name),fullPage:true});
});

test('a redeemed reward leaves the amount to staff, so no amount is shown',async({page,state})=>{
 Object.assign(state.workspace.tickets[0],{status:'ready',readyAt:Date.now(),services,loyaltyRedeem:{memberId:'m',programVersion:1,at:Date.now()}});
 await page.goto(ticket);
 // A redeemed reward means staff confirm the amount, so the ticket does not guess one.
 await expect(page.locator('.guest-status-hero.ready')).toBeVisible();await expect(page.locator('.guest-due')).toHaveCount(0);
});

test('done: rating card with its own send button, rewards, then a plain receipt card',async({page,t,state},info)=>{
 Object.assign(state.workspace.tickets[0],{status:'collected',readyAt:Date.now()-60000,collectedAt:Date.now(),services});
 state.workspace.business.payment={enabled:true,instructions:'Pay at reception',url:''};
 state.workspace.members=[{id:'member-one',customerId:'verified-customer',name:'Sam',stamps:4,redeemed:0,program:{version:1,target:6,milestones:[],startAt:null,endAt:null,validityDays:null}}];state.workspace.tickets[0].memberId='member-one';
 // A decodable capability: the review needs to know which center this visit belongs to.
 const access=btoa(JSON.stringify({workspace:'00000000-0000-4000-8000-000000000010',id:'ticket-one',kind:'ticket'})).replace(/=+$/,'')+'.synthetic';
 await page.route('**/api/customer/reviews',route=>route.fulfill({json:{ok:true}}));
 await page.goto('/?view=ticket&id=ticket-one&access='+access);
 await expect(page.locator('.guest-status-hero h1')).toHaveText(t('Thanks for your visit','شكراً لزيارتك'));
 expect(await order(page)).toEqual(['guest-g-rate','guest-g-rewards','guest-receipt','customer-payment']);
 await expect(page.locator('.other-ticket')).toHaveCount(0);
 const send=page.locator('.guest-g-rate').getByRole('button',{name:t('Send rating','ابعت التقييم')});await expect(send).toBeDisabled();
 await page.locator('.guest-g-rate-stars button').nth(3).click();await expect(send).toBeEnabled();
 await expect(page.locator('section.guest-receipt')).toContainText('270');await expect(page.locator('details.guest-receipt')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:shot('done',info.project.name),fullPage:true});
 await send.click();await expect(page.locator('.guest-review-success')).toContainText(t('Thank you.','شكرًا ليك.'));
 await expect(page.locator('.guest-journey')).toHaveCount(0);
});

test('before tracking: the belongings reminder and center policy share one screen with the accept button at the bottom',async({page,t,state},info)=>{
 state.workspace.business.belongingsReminder={enabled:true,ar:'قبل ما تسيب عربيتك خد الموبايل والمحفظة.',en:'Before you leave your car, take your phone and wallet.'};
 state.workspace.business.placePolicy={ar:'المركز مش مسؤول عن الحاجات اللي بتتساب جوّه العربية.\nالخدش القديم بيتسجّل قبل الغسيل.',en:'The center is not responsible for items left in the car.\nExisting scratches are noted before the wash.',assisted:false,version:'00000000-0000-4000-8000-0000000000ab'};
 Object.assign(state.workspace.tickets[0],{policyRequired:true});
 await page.goto(ticket);
 await expect(page.getByRole('heading',{name:t('Take your belongings','خد حاجاتك المهمة')})).toBeVisible();
 await expect(page.getByRole('heading',{name:t('Center policy','سياسة المركز')})).toBeVisible();
 await expect(page.locator('.guest-gate-policy li')).toHaveCount(2);
 const accept=page.getByRole('button',{name:t('I’ve read the policy and taken my things','قريت السياسة وخدت حاجتي')});
 await expect(accept).toBeInViewport();
 await noOverflow(page);await page.screenshot({path:shot('before-tracking',info.project.name)});
});

test('called to bring the car in: no pickup screen yet, acknowledgement at the bottom',async({page,t,state})=>{
 const id='00000000-0000-4000-8000-000000000095';state.workspace.tickets=[];
 state.workspace.guests=[{id,number:4,name:'',size:1,status:'called',createdAt:Date.now()-60000,calledAt:Date.now(),deadlineAt:Date.now()+10*60000,phone:'+201012345670',carModel:'Toyota Corolla',plate:'ABC123',services}];
 state.workspace.business.payment={enabled:true,instructions:'Pay at reception',url:''};
 state.workspace.business.pickupPolicy={ar:'افحص العربية قبل ما تمشي.',en:'Check your car before you leave.'} as typeof state.workspace.business.pickupPolicy;
 let version=1;
 await page.route('**/api/ticket?*',route=>route.fulfill({json:{version:version++,workspace:customerWorkspace(state.workspace,{workspace:'synthetic',id,kind:'guest',exp:Date.now()+60000})}}));
 await page.goto('/?view=guest&id='+id+'&access=synthetic');
 await expect(page.locator('.guest-status-hero.called')).toBeVisible();
 await expect(page.locator('.guest-pickup-policy, .guest-due, .guest-handover, .customer-payment')).toHaveCount(0);
 await expect(page.locator('.guest-ticket-code, .guest-handover')).toHaveCount(0);
 // The arrival allowance counts down inside the called card; no fixed clock time anywhere.
 const timer=page.locator('.guest-status-hero.called .guest-countdown [role=timer]');
 await expect(timer).toHaveText(/^(10:00|09:[0-5]\d)$/);
 const first=await timer.textContent();await expect(timer).not.toHaveText(first!);
 await expect(page.getByText(t('Please arrive before','الوصول قبل'))).toHaveCount(0);
 await expect(page.locator('.guest-action-bar').getByRole('button',{name:t('Noted, on my way','تمام، جاي')})).toBeVisible();
 // Leaving sits last in the bottom bar, in red, and asks before it does anything.
 const leave=page.locator('.guest-action-bar .btn.danger').getByText(t('Leave the list','اخرج من القائمة'));await expect(leave).toBeInViewport();
 await leave.click();const dialog=page.getByRole('alertdialog');await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:t('Go back','رجوع')}).click();await expect(dialog).toHaveCount(0);
 expect(state.posts.some(p=>p.body?.command?.action==='guest.status')).toBe(false);
 await noOverflow(page);
});

test('the notification card is one row and a full-width dark button, pinned at the bottom while it can be enabled',async({page,context,state,t},info)=>{
 await context.addInitScript(()=>{
  Object.defineProperty(window,'Notification',{value:{permission:'default',requestPermission:async()=>'default'}});
  Object.defineProperty(window,'PushManager',{value:function(){}});
  const registration={pushManager:{getSubscription:async()=>null},getNotifications:async()=>[]};
  Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>registration,ready:Promise.resolve(registration),getRegistration:async()=>registration}});
 });
 await page.route('**/api/alerts?*',route=>route.fulfill({json:{enabled:true,publicKey:'AQID'}}));
 Object.assign(state.workspace.tickets[0],{services});
 await page.goto(ticket);
 const bar=page.locator('.guest-action-bar.pinned');const button=bar.getByRole('button',{name:t('Enable notifications','فعّل الإشعارات'),exact:true});
 await expect(button).toBeInViewport();
 const [card,box]=await Promise.all([bar.locator('.customer-alerts').boundingBox(),button.boundingBox()]);
 expect(box!.width).toBeGreaterThan(card!.width-40);
 expect(await button.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.evaluate(()=>{const probe=document.createElement('i');probe.style.background='var(--rn-ink)';document.body.append(probe);const value=getComputedStyle(probe).backgroundColor;probe.remove();return value;}));
 await expect(bar.getByRole('button',{name:t('Enable vibration while this page is open','فعّل الاهتزاز والصفحة مفتوحة')})).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:shot('notifications',info.project.name)});
});
