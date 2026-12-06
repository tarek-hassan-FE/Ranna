import {test,expect,noOverflow,confirmEntranceKeys,selfNext} from './fixtures';
const ticket='/?view=ticket&id=ticket-one&access=synthetic-capability';

test('saved details come first; Edit opens every screen filled in',async({page,context,t,state},info)=>{
 await context.addInitScript(()=>localStorage.setItem('ranna-guest-memory-v1',JSON.stringify({last:'+201012345678',profiles:{'+201012345678':{name:'Sam',phone:'+201012345678',carModel:'Corolla',plate:'ABC123',savedAt:Date.now()}}})));
 await page.goto('/join?access=synthetic');
 await confirmEntranceKeys(page,t);
 const form=page.locator('.guest-self-register'),card=form.locator('.qr-saved');
 await expect(form.locator('.qr-screen h3')).toBeFocused();
 await expect(card).toContainText(t('Toyota Corolla','تويوتا كورولا'));await expect(card).toContainText('ABC123');await expect(card).toContainText('+201012345678');await expect(card).toContainText('Sam');
 await expect(form.getByRole('combobox')).toHaveCount(0);await expect(form.locator('[name=phone]')).toHaveCount(0);
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-premium/${info.project.name}-saved.png`,fullPage:true});
 await form.getByRole('button',{name:t('Edit details','عدّل البيانات')}).click();
 await expect(form.getByRole('combobox')).toHaveValue(t('Toyota Corolla','تويوتا كورولا'));await expect(form.locator('input[name=plate]')).toHaveValue('ABC123');
 await selfNext(page,t).click();
 await expect(form.locator('[name=phone]')).toHaveValue('+201012345678');await expect(form.locator('[name=name]')).toHaveValue('Sam');
 expect(state.posts).toHaveLength(0);
});

test('Continue on saved details goes straight to services, then checks in with the saved car',async({page,context,t,state})=>{
 await context.addInitScript(()=>localStorage.setItem('ranna-guest-memory-v1',JSON.stringify({last:'+201012345678',profiles:{'+201012345678':{name:'Sam',phone:'+201012345678',carModel:'Corolla',plate:'ABC123',savedAt:Date.now()}}})));
 Object.assign(state.workspace.business,{servicesEnabled:true,services:{revision:1,items:[{id:'00000000-0000-4000-8000-000000000011',title:'Exterior wash',icon:'wash',price:15025,active:true}]}});
 await page.goto('/join?access=synthetic');await confirmEntranceKeys(page,t);
 const form=page.locator('.guest-self-register');
 await form.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();
 await expect(form.locator('.qr-screen h3')).toHaveText(t('Services','الخدمات'));
 await form.getByRole('button',{name:t('Back','رجوع'),exact:true}).click();await expect(form.locator('.qr-saved')).toBeVisible();
 await form.getByRole('button',{name:t('Continue','كمّل'),exact:true}).click();
 await page.getByRole('checkbox',{name:/Exterior wash/}).check();
 let received:any;await page.route('**/api/join?*',async route=>{if(route.request().method()!=='POST')return route.fallback();received=route.request().postDataJSON();return route.fulfill({status:409,json:{error:'Captured'}});});
 await form.getByRole('button',{name:t('Check in','سجّل وصولي'),exact:true}).click();
 await expect.poll(()=>received?.details).toMatchObject({phone:'+201012345678',name:'Sam',carModel:'Toyota Corolla',plate:'ABC123'});expect(received.services.ids).toHaveLength(1);
});

test('saved details without a plate open the full screens, filled in, after the physical key handover',async({page,context,t,state})=>{
 await context.addInitScript(()=>localStorage.setItem('ranna-guest-memory-v1',JSON.stringify({last:'+201012345678',profiles:{'+201012345678':{phone:'+201012345678',carModel:'Corolla',plate:'',savedAt:Date.now()}}})));
 await page.goto('/join?access=synthetic');
 await expect(page.locator('[name=keys]').first()).toBeVisible();
 await expect(page.locator('[name=keys]:checked')).toHaveCount(0);
 await confirmEntranceKeys(page,t);
 const form=page.locator('.guest-self-register');
 await expect(form.locator('.qr-saved')).toHaveCount(0);
 await expect(form.getByRole('combobox')).toHaveValue(t('Toyota Corolla','تويوتا كورولا'));await expect(form.locator('.plate-field')).toBeVisible();
 expect(state.posts).toHaveLength(0);
});

test('ready is citron and completed ticket keeps payment above the fold without progress steps',async({page,state,t},info)=>{
 state.workspace.tickets[0].status='ready';state.workspace.tickets[0].readyAt=Date.now();
 state.workspace.business.payment={enabled:true,instructions:'Pay at reception',url:''};
 await page.goto(ticket);await expect(page.locator('.guest-status-hero.ready')).toBeVisible();
 // Ready follows the forest & citron status colours: the hero is citron with dark ink, paired with the "ready" words.
 expect(await page.locator('.guest-status-hero.ready').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe(await page.evaluate(()=>{const probe=document.createElement('i');probe.style.background='var(--rn-citron)';document.body.append(probe);const value=getComputedStyle(probe).backgroundColor;probe.remove();return value;}));
 // The center has its own card above the ticket.
 const [center,ticketCard]=await Promise.all([page.locator('.guest-center').boundingBox(),page.locator('.customer-ticket').boundingBox()]);expect(center!.y+center!.height).toBeLessThanOrEqual(ticketCard!.y);
 state.workspace.tickets[0].status='collected';state.workspace.tickets[0].collectedAt=Date.now();await page.reload();
 await expect(page.locator('.guest-status-hero.done')).toBeVisible();await expect(page.locator('.guest-journey')).toHaveCount(0);await expect(page.locator('.customer-payment')).toBeInViewport();await noOverflow(page);
 await page.screenshot({path:`artifacts/guest-premium/${info.project.name}-completed.png`,fullPage:true});
});

test('verified membership shows the owner reward at top and a new car stamp only after a counted handover',async({page,state,t},info)=>{
 const now=Date.now();state.workspace.members=[{id:'member-one',customerId:'verified-customer',name:'Sam',stamps:2,redeemed:0,program:{version:1,target:3,milestones:[{visit:3,note:'20% off your next wash'}],startAt:null,endAt:null,validityDays:null}}];
 state.workspace.tickets[0].memberId='member-one';await page.goto(ticket);await expect(page.locator('.guest-reward')).toContainText('20% off your next wash');await expect(page.locator('.guest-stamp.earned')).toHaveCount(2);await expect(page.locator('.guest-stamp.new')).toHaveCount(0);
 state.workspace.members[0].stamps=3;state.workspace.tickets[0].status='collected';state.workspace.tickets[0].loyaltyAward={memberId:'member-one',programVersion:1,visit:3,note:'20% off your next wash',at:now};await page.reload();
 // Done screen (G): the reward banner stays on top; the stamps sit in the citron rewards card.
 await expect(page.locator('.guest-reward')).toContainText(t('Your reward is ready','مكافأتك مستنياك'));
 const rewards=page.locator('details.guest-g-rewards');await expect(rewards.locator('summary')).toContainText('3');
 await rewards.locator('summary').click();await expect(rewards.locator('.guest-g-rewards-stamps > .on')).toHaveCount(3);
 await expect(rewards.getByRole('status')).toContainText(t('Reward available','عندك مكافأة متاحة'));
 await noOverflow(page);await page.screenshot({path:`artifacts/guest-premium/${info.project.name}-reward.png`,fullPage:true});
});

test('installed app auto-enrolls granted push and skips both setup and the notification card',async({page,context,state,t})=>{
 await context.addInitScript(()=>{
  const media=window.matchMedia.bind(window);window.matchMedia=(q:string)=>q.includes('standalone')?{matches:true,media:q,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent:()=>false} as MediaQueryList:media(q);
  Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission:()=>{throw new Error('Permission must not be prompted again');}}});
  Object.defineProperty(window,'PushManager',{value:function(){}});
  const subscription={toJSON:()=>({endpoint:'https://push.example/synthetic',keys:{p256dh:'synthetic',auth:'synthetic'}})};
  const registration={pushManager:{getSubscription:async()=>subscription},getNotifications:async()=>[]};
  Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>registration,ready:Promise.resolve(registration),getRegistration:async()=>registration}});
 });
 await page.route('**/api/alerts?*',route=>route.fulfill({json:{enabled:true,publicKey:'AQID'}}));
 await page.goto(ticket+'&setup=notifications');await expect(page.locator('.guest-status-hero')).toBeVisible();await expect(page).not.toHaveURL(/setup=/);await expect(page.locator('.guest-notification-step')).toHaveCount(0);await expect(page.locator('.customer-alerts')).toHaveCount(0);await expect(page.getByRole('button',{name:t('Connect notifications','توصيل التنبيهات')})).toHaveCount(0);
 expect(state.posts.some(p=>p.path==='/api/alerts/pair'&&p.body.action==='register')).toBe(true);
});
